import type { FastifyBaseLogger } from 'fastify'
import { and, desc, eq, or } from 'drizzle-orm'
import {
  compareDockerVersions,
  imageName,
  latestDockerVersion,
  newerTags,
  resolveImageReference,
  parseVersionTag,
  type DockerEngineUpdate,
  type ImageReference,
  type ImageUpdate,
  type ImageUpdatesView,
} from '@vercio/shared'
import type { Database } from '../db/client.js'
import { appSettings, deployments, environments, projects, registries } from '../db/schema.js'
import { registryHost } from '../deploy/render.js'
import type { HostDriver, RunningImage } from '../docker/host-driver.js'
import type { SecretBox } from '../lib/crypto.js'
import { describeNetworkError, httpRequest } from '../lib/http.js'
import { buildMessage } from '../notifications/message.js'
import type { NotificationService } from '../notifications/service.js'
import { registryClientFor } from '../providers/registry-access.js'
import { OciRegistryClient, RegistryError } from '../providers/registry.js'

export const IMAGE_UPDATES_KEY = 'image-updates'
const CHECK_INTERVAL_MS = 6 * 3600 * 1000
const FIRST_CHECK_DELAY_MS = 2 * 60 * 1000
/** Liste des tags d'un dépôt : relue au plus toutes les 6 h (postgres en compte des milliers). */
const TAGS_TTL_MS = 6 * 3600 * 1000
/** Après un déploiement, l'environnement est revérifié au plus une fois par minute. */
const ENV_REFRESH_MS = 60_000
/** Index des binaires Docker publiés : la version la plus récente du moteur. */
const DOCKER_RELEASES_URL = 'https://download.docker.com/linux/static/stable/x86_64/'

/** Registry interrogé : clients, tags et digests sont mis en commun pendant une vérification. */
export interface ImageRegistry {
  tagDigest(path: string, tag: string): Promise<string | null>
  allTags(path: string): Promise<string[] | null>
}

export interface ImageUpdateCheckerOptions {
  db: Database
  box: SecretBox
  host: HostDriver
  notifications?: NotificationService | null
  log: FastifyBaseLogger
  /** VERCIO_UPDATE_CHECK=false : aucun accès sortant. */
  enabled: boolean
  /** Tests : registry simulé, par hôte (`docker.io`, `ghcr.io`…). */
  registryFor?: (registry: string) => Promise<ImageRegistry>
  /** Tests : versions publiées du moteur Docker. */
  fetchDockerVersions?: () => Promise<string[]>
}

interface StoredState {
  checkedAt: string | null
  images: ImageUpdate[]
  docker: DockerEngineUpdate | null
  /** Dernier déploiement vu par environnement : un nouveau déploiement relance sa vérification. */
  deployments: Record<string, string | null>
  /** Mises à jour déjà signalées (une notification par nouveauté, même après redémarrage). */
  notified: string[]
  /** Versions plus récentes en sourdine : `environnement|image` → fin (ISO). */
  snoozes: Record<string, string>
}

const EMPTY: StoredState = {
  checkedAt: null,
  images: [],
  docker: null,
  deployments: {},
  notified: [],
  snoozes: {},
}

interface Target {
  projectId: string
  projectSlug: string
  projectName: string
  environmentId: string
  environmentSlug: string
  environmentName: string
}

/**
 * Mises à jour des images tierces (postgres, redis, adminer… : services sans source suivie par
 * Vercio) et du moteur Docker. Toutes les 6 h et à la demande, Vercio compare le digest de
 * l'image en service à celui du tag sur le registry (requête HEAD, non décomptée par Docker
 * Hub) et cherche des versions plus récentes de même forme (`16-alpine` → `17-alpine`).
 */
export class ImageUpdateChecker {
  #state: StoredState = structuredClone(EMPTY)
  #running: Promise<ImageUpdatesView> | null = null
  #envRuns = new Map<string, Promise<void>>()
  #envCheckedAt = new Map<string, number>()
  #tags = new Map<string, { tags: string[] | null; at: number }>()
  #timer: NodeJS.Timeout | null = null
  #first: NodeJS.Timeout | null = null

  constructor(private readonly options: ImageUpdateCheckerOptions) {}

  async load(): Promise<void> {
    const [row] = await this.options.db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, IMAGE_UPDATES_KEY))
    if (row) this.#state = { ...structuredClone(EMPTY), ...(row.value as Partial<StoredState>) }
  }

  start(): void {
    if (!this.options.enabled) return
    const run = () => void this.check().catch(() => {})
    this.#first = setTimeout(run, FIRST_CHECK_DELAY_MS)
    this.#first.unref()
    this.#timer = setInterval(run, CHECK_INTERVAL_MS)
    this.#timer.unref()
  }

  stop(): void {
    if (this.#first) clearTimeout(this.#first)
    if (this.#timer) clearInterval(this.#timer)
  }

  view(): ImageUpdatesView {
    return {
      checkedAt: this.#state.checkedAt,
      checking: this.#running !== null,
      enabled: this.options.enabled,
      images: sortImages(this.#withSnoozes(this.#state.images)),
      docker: this.#state.docker,
    }
  }

  /**
   * Images tierces d'un environnement. Après un nouveau déploiement, elles sont revérifiées
   * (digests en service changés) avant d'être renvoyées.
   */
  async environment(environmentId: string): Promise<ImageUpdate[]> {
    if (this.options.enabled) {
      const deploymentId = await this.lastDeployment(environmentId)
      const known = this.#state.deployments[environmentId]
      const recent = Date.now() - (this.#envCheckedAt.get(environmentId) ?? 0) < ENV_REFRESH_MS
      if (deploymentId && known !== deploymentId && !recent) {
        await this.checkEnvironment(environmentId).catch((error: unknown) =>
          this.options.log.warn({ err: error, environmentId }, 'Images non vérifiées'),
        )
      }
    }
    return this.#withSnoozes(
      this.#state.images.filter((item) => item.environmentId === environmentId),
    )
  }

  /**
   * Met en sourdine les versions plus récentes d'une image (1 semaine à 1 an), ou lève la
   * sourdine (`days: null`). Les nouvelles images pour le même tag restent signalées.
   */
  async snooze(
    environmentId: string,
    image: string,
    days: number | null,
  ): Promise<ImageUpdate | null> {
    const key = snoozeKey(environmentId, image)
    const snoozes = { ...this.#state.snoozes }
    if (days === null) delete snoozes[key]
    else snoozes[key] = new Date(Date.now() + days * 86_400_000).toISOString()
    // Sourdines échues : oubliées.
    for (const [entry, until] of Object.entries(snoozes)) {
      if (Date.parse(until) <= Date.now()) delete snoozes[entry]
    }
    this.#state = { ...this.#state, snoozes }
    await this.#save()
    const item = this.#state.images.find(
      (entry) => entry.environmentId === environmentId && entry.image === image,
    )
    return item ? this.#withSnoozes([item])[0]! : null
  }

  #snoozedUntil(environmentId: string, image: string): string | null {
    const until = this.#state.snoozes[snoozeKey(environmentId, image)]
    return until && Date.parse(until) > Date.now() ? until : null
  }

  #withSnoozes(images: ImageUpdate[]): ImageUpdate[] {
    return images.map((item) => ({
      ...item,
      newerSnoozedUntil: this.#snoozedUntil(item.environmentId, item.image),
    }))
  }

  /** Vérification complète (toutes les images, moteur Docker) ; une seule à la fois. */
  check(): Promise<ImageUpdatesView> {
    if (!this.options.enabled) return Promise.resolve(this.view())
    this.#running ??= this.#checkAll().finally(() => {
      this.#running = null
    })
    return this.#running
  }

  async #checkAll(): Promise<ImageUpdatesView> {
    const [images, docker] = await Promise.all([this.#checkImages(null), this.#checkDocker()])
    const deployments = await this.lastDeployments()
    const previous = this.#state
    this.#state = {
      checkedAt: new Date().toISOString(),
      images,
      docker,
      deployments,
      notified: previous.notified,
      snoozes: previous.snoozes,
    }
    await this.#notify(previous)
    await this.#save()
    return this.view()
  }

  private checkEnvironment(environmentId: string): Promise<void> {
    let pending = this.#envRuns.get(environmentId)
    if (!pending) {
      this.#envCheckedAt.set(environmentId, Date.now())
      pending = (async () => {
        const images = await this.#checkImages(environmentId)
        const previous = this.#state
        this.#state = {
          ...previous,
          images: [
            ...previous.images.filter((item) => item.environmentId !== environmentId),
            ...images,
          ],
          deployments: {
            ...previous.deployments,
            [environmentId]: await this.lastDeployment(environmentId),
          },
        }
        await this.#notify(previous)
        await this.#save()
      })().finally(() => this.#envRuns.delete(environmentId))
      this.#envRuns.set(environmentId, pending)
    }
    return pending
  }

  async #checkImages(onlyEnvironment: string | null): Promise<ImageUpdate[]> {
    const running = await this.options.host.runningImages()
    const targets = await this.targets()
    // Une entrée par environnement et par image (plusieurs services peuvent la partager).
    const groups = new Map<string, { target: Target; image: string; rows: RunningImage[] }>()
    for (const row of running) {
      const projectSlug = row.labels['vercio.project']
      const environmentSlug = row.labels['vercio.environment']
      // Le relais (nginx) appartient à Vercio ; une image épinglée (@sha256) est suivie ailleurs.
      if (!projectSlug || !environmentSlug || row.labels['vercio.relay-for']) continue
      if (!resolveImageReference(row.image)) continue
      const target = targets.get(`${projectSlug}/${environmentSlug}`)
      if (!target || (onlyEnvironment && target.environmentId !== onlyEnvironment)) continue
      const key = `${target.environmentId}|${row.image}`
      const group = groups.get(key) ?? { target, image: row.image, rows: [] }
      group.rows.push(row)
      groups.set(key, group)
    }

    const registries = new Map<string, Promise<ImageRegistry>>()
    const digests = new Map<string, Promise<string | null>>()
    const results: ImageUpdate[] = []
    for (const { target, image, rows } of groups.values()) {
      const reference = resolveImageReference(image)!
      const services = [...new Set(rows.map((row) => row.service))].sort()
      const base = { ...target, services, image }
      const current = currentDigests(reference, rows)
      if (!current.length) {
        results.push({
          ...base,
          status: 'local',
          newer: { minor: null, major: null },
          newerSnoozedUntil: null,
          currentDigest: null,
          latestDigest: null,
          message: 'Image construite ou importée sur l’hôte : pas de registry à comparer',
        })
        continue
      }
      try {
        let client = registries.get(reference.registry)
        if (!client) {
          client = this.registryFor(reference.registry)
          registries.set(reference.registry, client)
        }
        const registry = await client
        const digestKey = `${reference.registry}/${reference.repository}:${reference.tag}`
        let digest = digests.get(digestKey)
        if (!digest) {
          digest = registry.tagDigest(reference.repository, reference.tag)
          digests.set(digestKey, digest)
        }
        const latest = await digest
        const tags = parseVersionTag(reference.tag)
          ? await this.tags(registry, reference).catch(() => null)
          : null
        const newer = tags ? newerTags(reference.tag, tags) : { minor: null, major: null }
        results.push({
          ...base,
          status: latest === null ? 'error' : current.includes(latest) ? 'up_to_date' : 'rebuilt',
          newer,
          newerSnoozedUntil: null,
          currentDigest: current[0]!,
          latestDigest: latest,
          message: latest === null ? `Le tag ${reference.tag} n’existe plus sur le registry` : null,
        })
      } catch (error) {
        results.push({
          ...base,
          status: 'error',
          newer: { minor: null, major: null },
          newerSnoozedUntil: null,
          currentDigest: current[0]!,
          latestDigest: null,
          message:
            error instanceof RegistryError
              ? error.message
              : `${imageName(reference)} : ${describeNetworkError(error)}`,
        })
      }
    }
    return results
  }

  /** L'image en service est-elle la dernière publiée pour son tag ? null : impossible à dire. */
  async isLatest(row: RunningImage): Promise<boolean | null> {
    const reference = resolveImageReference(row.image)
    const current = reference ? currentDigests(reference, [row]) : []
    if (!reference || !current.length) return null
    const registry = await this.registryFor(reference.registry)
    const latest = await registry.tagDigest(reference.repository, reference.tag)
    return latest === null ? null : current.includes(latest)
  }

  private async tags(registry: ImageRegistry, reference: ImageReference): Promise<string[] | null> {
    const key = `${reference.registry}/${reference.repository}`
    const cached = this.#tags.get(key)
    if (cached && Date.now() - cached.at < TAGS_TTL_MS) return cached.tags
    const tags = await registry.allTags(reference.repository)
    this.#tags.set(key, { tags, at: Date.now() })
    return tags
  }

  /** Client du registry : identifiants enregistrés dans Vercio s'il y en a, sinon anonyme. */
  private async registryFor(host: string): Promise<ImageRegistry> {
    if (this.options.registryFor) return this.options.registryFor(host)
    const hosts =
      host === 'docker.io'
        ? ['docker.io', 'index.docker.io', 'registry-1.docker.io', 'registry.hub.docker.com']
        : [host]
    const rows = await this.options.db.select().from(registries)
    const stored = rows.find((row) => hosts.includes(registryHost(row.url).toLowerCase()))
    if (stored) {
      const client = await registryClientFor(this.options.db, this.options.box, {
        ...stored,
        url: host === 'docker.io' ? 'registry-1.docker.io' : stored.url,
        password: stored.passwordEnc ? this.options.box.decrypt(stored.passwordEnc) : null,
      })
      return client
    }
    return new OciRegistryClient({ url: host === 'docker.io' ? 'registry-1.docker.io' : host })
  }

  async #checkDocker(): Promise<DockerEngineUpdate> {
    let current: string | null = null
    try {
      current = (await this.options.host.info()).serverVersion
    } catch {
      return { current: null, latest: null, status: 'unknown', message: 'Démon Docker injoignable' }
    }
    try {
      const versions = await (this.options.fetchDockerVersions ?? fetchDockerVersions)()
      const latest = latestDockerVersion(versions)
      if (!latest) {
        return {
          current,
          latest: null,
          status: 'unknown',
          message: 'Versions de Docker illisibles',
        }
      }
      const order = compareDockerVersions(current, latest)
      if (order === null) {
        return {
          current,
          latest,
          status: 'unknown',
          message: 'Version du moteur non comparable (Docker Desktop ou version de distribution)',
        }
      }
      return { current, latest, status: order < 0 ? 'available' : 'up_to_date', message: null }
    } catch (error) {
      return {
        current,
        latest: this.#state.docker?.latest ?? null,
        status: 'unknown',
        message: `download.docker.com : ${describeNetworkError(error)}`,
      }
    }
  }

  /** Une notification par environnement pour ses nouveautés, une pour Docker. */
  async #notify(previous: StoredState): Promise<void> {
    const notified = new Set(previous.notified)
    const seen = new Set<string>()
    const byEnvironment = new Map<string, { target: ImageUpdate; lines: string[] }>()
    for (const item of this.#state.images) {
      const keys: [string, string][] = []
      if (item.status === 'rebuilt' && item.latestDigest) {
        keys.push([
          `image:${item.environmentId}:${item.image}:${item.latestDigest}`,
          `${item.image} : nouvelle image pour le même tag (correctifs) — un redéploiement la télécharge`,
        ])
      }
      if (item.newer.minor || item.newer.major) {
        const tags = [item.newer.minor, item.newer.major].filter(Boolean).join(', ')
        const key = `version:${item.environmentId}:${item.image}:${tags}`
        // En sourdine : pas de notification ; signalée à la fin si elle n'a jamais été envoyée.
        if (this.#snoozedUntil(item.environmentId, item.image)) {
          if (notified.has(key)) seen.add(key)
        } else {
          keys.push([
            key,
            `${item.image} : version plus récente disponible (${tags}) — à choisir dans le fichier Compose`,
          ])
        }
      }
      for (const [key, line] of keys) {
        seen.add(key)
        if (notified.has(key)) continue
        const entry = byEnvironment.get(item.environmentId) ?? { target: item, lines: [] }
        entry.lines.push(line)
        byEnvironment.set(item.environmentId, entry)
      }
    }
    const docker = this.#state.docker
    let dockerKey: string | null = null
    if (docker?.status === 'available' && docker.latest) {
      dockerKey = `docker:${docker.latest}`
      seen.add(dockerKey)
    }
    // Une mise à jour disparue (appliquée) est oubliée : si elle revient, elle est signalée.
    this.#state.notified = [...seen]

    const notifications = this.options.notifications
    if (!notifications) return
    try {
      for (const { target, lines } of byEnvironment.values()) {
        await notifications.notify(
          buildMessage({
            event: 'image.update_available',
            severity: 'info',
            title: `Mise à jour d’image disponible · ${target.projectName} / ${target.environmentName}`,
            summary: lines.join('\n'),
            facts: lines.slice(0, 8).map((line) => {
              const [image, ...rest] = line.split(' : ')
              return { label: image!, value: rest.join(' : ') }
            }),
            url: notifications.link(`/projets/${target.projectSlug}`),
            linkLabel: 'Ouvrir le projet',
            project: { id: target.projectId, slug: target.projectSlug, name: target.projectName },
            environment: {
              id: target.environmentId,
              slug: target.environmentSlug,
              name: target.environmentName,
            },
            incident: null,
            data: { images: lines },
          }),
        )
      }
      if (dockerKey && docker && !notified.has(dockerKey)) {
        await notifications.notify(
          buildMessage({
            event: 'docker.update_available',
            severity: 'info',
            title: `Docker ${docker.latest} disponible`,
            summary: `Le moteur Docker de l’hôte est en version ${docker.current}. La mise à jour se fait sur l’hôte (gestionnaire de paquets), pas depuis Vercio.`,
            facts: [
              { label: 'Version installée', value: docker.current ?? '' },
              { label: 'Dernière version', value: docker.latest ?? '' },
            ],
            url: notifications.link('/mises-a-jour'),
            linkLabel: 'Voir les mises à jour',
            project: null,
            environment: null,
            incident: null,
            data: { current: docker.current, latest: docker.latest },
          }),
        )
      }
    } catch (error) {
      this.options.log.warn({ err: error }, 'Notification de mise à jour non envoyée')
    }
  }

  async #save(): Promise<void> {
    try {
      await this.options.db
        .insert(appSettings)
        .values({ key: IMAGE_UPDATES_KEY, value: this.#state })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: this.#state, updatedAt: new Date() },
        })
    } catch (error) {
      this.options.log.warn({ err: error }, 'État des mises à jour d’images non enregistré')
    }
  }

  private async targets(): Promise<Map<string, Target>> {
    const rows = await this.options.db
      .select({
        projectId: projects.id,
        projectSlug: projects.slug,
        projectName: projects.name,
        environmentId: environments.id,
        environmentSlug: environments.slug,
        environmentName: environments.name,
      })
      .from(environments)
      .innerJoin(projects, eq(projects.id, environments.projectId))
    return new Map(rows.map((row) => [`${row.projectSlug}/${row.environmentSlug}`, row]))
  }

  private async lastDeployment(environmentId: string): Promise<string | null> {
    const [row] = await this.options.db
      .select({ id: deployments.id })
      .from(deployments)
      .where(
        and(
          eq(deployments.environmentId, environmentId),
          or(eq(deployments.status, 'succeeded'), eq(deployments.status, 'running')),
        ),
      )
      .orderBy(desc(deployments.createdAt))
      .limit(1)
    return row?.id ?? null
  }

  private async lastDeployments(): Promise<Record<string, string | null>> {
    const rows = await this.options.db.select({ id: environments.id }).from(environments)
    const entries = await Promise.all(
      rows.map(async (row) => [row.id, await this.lastDeployment(row.id)] as const),
    )
    return Object.fromEntries(entries)
  }
}

function snoozeKey(environmentId: string, image: string): string {
  return `${environmentId}|${image}`
}

/** Digests de l'image en service pour ce dépôt (`postgres@sha256:…` → `sha256:…`). */
function currentDigests(reference: ImageReference, rows: RunningImage[]): string[] {
  const digests = new Set<string>()
  for (const row of rows) {
    for (const entry of row.repoDigests) {
      const at = entry.lastIndexOf('@')
      if (at === -1) continue
      const name = resolveImageReference(entry.slice(0, at))
      if (
        name &&
        name.registry === reference.registry &&
        name.repository === reference.repository
      ) {
        digests.add(entry.slice(at + 1))
      }
    }
  }
  return [...digests]
}

function sortImages(images: ImageUpdate[]): ImageUpdate[] {
  const rank: Record<ImageUpdate['status'], number> = {
    rebuilt: 0,
    error: 1,
    up_to_date: 2,
    local: 3,
  }
  return [...images].sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      Number(!(b.newer.minor || b.newer.major)) - Number(!(a.newer.minor || a.newer.major)) ||
      a.projectName.localeCompare(b.projectName) ||
      a.environmentName.localeCompare(b.environmentName) ||
      a.image.localeCompare(b.image),
  )
}

async function fetchDockerVersions(): Promise<string[]> {
  const response = await httpRequest(DOCKER_RELEASES_URL, {}, { timeoutMs: 15_000 })
  if (!response.ok) throw new Error(`réponse ${response.status}`)
  const html = await response.text()
  return [...html.matchAll(/docker-(\d+\.\d+\.\d+)\.tgz/g)].map((match) => match[1]!)
}
