import { existsSync } from 'node:fs'
import type { FastifyBaseLogger } from 'fastify'
import { and, eq, gt, inArray } from 'drizzle-orm'
import {
  emptyCounts,
  imageRepository,
  type EnvironmentImageScan,
  type EnvironmentVulnerabilities,
  type EnvironmentVulnerabilitySummary,
  type ImageCoverage,
  type ImageVisibility,
  type ScannerStatus,
  type SeverityCounts,
  type VulnerabilityIgnore,
  type Vulnerability,
  type VulnKind,
  type VulnSeverity,
  type VulnerabilityOverview,
  VULN_SEVERITIES,
} from '@vercio/shared'
import type { Database } from '../db/client.js'
import {
  appSettings,
  environments,
  imageScans,
  projects,
  vulnerabilityIgnores,
} from '../db/schema.js'
import type { CommandRunner } from '../deploy/command.js'
import type { HostDriver, RunningImage } from '../docker/host-driver.js'
import { buildMessage } from '../notifications/message.js'
import type { NotificationService } from '../notifications/service.js'

/**
 * Trivy, épinglé par digest : en mars 2026, des images Trivy piégées (0.69.4 à 0.69.6) ont été
 * publiées sous des tags existants. Un digest ne peut pas être remplacé.
 */
export const TRIVY_VERSION = '0.76.2'
export const TRIVY_IMAGE = `aquasec/trivy:${TRIVY_VERSION}@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb`
/** Base des failles, gardée d'une analyse à l'autre. */
export const TRIVY_CACHE_VOLUME = 'vercio-trivy-cache'
export const SCANNER_SETTINGS_KEY = 'vulnerability-scanner'

const TICK_MS = 5 * 60 * 1000
const FIRST_TICK_MS = 3 * 60 * 1000
/** Base des failles relue une fois par jour (Trivy la publie toutes les 6 h environ). */
const DATABASE_TTL_MS = 24 * 3600 * 1000
/** Analyse échouée : nouvel essai automatique au plus toutes les 6 h. */
const RETRY_FAILED_MS = 6 * 3600 * 1000
const SCAN_TIMEOUT_MS = 20 * 60 * 1000
/** Outils livrés avec l'image de base (npm, corepack, yarn) : pas les dépendances de l'appli. */
const TOOL_PATHS = [
  /^usr\/local\/lib\/node_modules\//,
  /^usr\/lib\/node_modules\//,
  /^opt\/yarn[^/]*\//,
  /^usr\/local\/share\/\.config\/yarn\//,
  /^usr\/local\/lib\/python[^/]*\/(site|dist)-packages\/(pip|setuptools|wheel)[-/]/,
]
const PROXY_VARIABLES = [
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  'https_proxy',
  'http_proxy',
  'no_proxy',
]

export class ScanError extends Error {}

export interface VulnerabilityScannerOptions {
  db: Database
  host: HostDriver
  runner: CommandRunner
  /** Socket Docker vu par Vercio. */
  dockerSocket: string
  notifications?: NotificationService | null
  log: FastifyBaseLogger
  enabled: boolean
  /** Miroir de la base des failles (VERCIO_TRIVY_DB_REPOSITORY). */
  databaseRepository?: string
}

interface StoredState {
  databaseUpdatedAt: string | null
  /** Dernier téléchargement réussi de la base. */
  refreshedAt: string | null
  error: string | null
  /** Failles critiques déjà signalées (environnement|dépôt|faille). */
  notified: string[]
}

interface Target {
  projectId: string
  projectSlug: string
  projectName: string
  environmentId: string
  environmentSlug: string
  environmentName: string
}

interface ScanRow {
  imageId: string
  image: string
  status: 'done' | 'failed'
  scannedAt: Date
  databaseUpdatedAt: Date | null
  coverage: unknown
  vulnerabilities: unknown
  error: string | null
}

/**
 * Failles connues des images en service, par Trivy lancé dans un conteneur à part (image
 * épinglée, base des failles dans un volume). Chaque image est analysée une fois par contenu
 * (identifiant Docker), puis de nouveau quand la base des failles change (chaque jour).
 * Distingue « aucune faille trouvée » de « rien de visible » (code compilé sans dépendances).
 */
export class VulnerabilityScanner {
  #state: StoredState = { databaseUpdatedAt: null, refreshedAt: null, error: null, notified: [] }
  /** File d'analyse : identifiant d'image → référence à afficher. */
  #queue = new Map<string, string>()
  #current: string | null = null
  #draining: Promise<void> | null = null
  #ticking: Promise<void> | null = null
  #timer: NodeJS.Timeout | null = null
  #first: NodeJS.Timeout | null = null
  #socketOnHost: string | null = null
  #certificate: string | null | undefined = undefined

  constructor(private readonly options: VulnerabilityScannerOptions) {}

  async load(): Promise<void> {
    const [row] = await this.options.db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, SCANNER_SETTINGS_KEY))
    if (row) this.#state = { ...this.#state, ...(row.value as Partial<StoredState>) }
  }

  start(): void {
    if (!this.options.enabled) return
    const run = () => void this.tick().catch(() => {})
    this.#first = setTimeout(run, FIRST_TICK_MS)
    this.#first.unref()
    this.#timer = setInterval(run, TICK_MS)
    this.#timer.unref()
  }

  stop(): void {
    if (this.#first) clearTimeout(this.#first)
    if (this.#timer) clearInterval(this.#timer)
  }

  /** Attend la fin des analyses en cours (tests, arrêt). */
  async idle(): Promise<void> {
    await this.#ticking
    await this.#draining
  }

  status(): ScannerStatus {
    return {
      enabled: this.options.enabled,
      trivyVersion: TRIVY_VERSION,
      databaseUpdatedAt: this.#state.databaseUpdatedAt,
      error: this.#state.error,
      queued: this.#queue.size + (this.#current ? 1 : 0),
    }
  }

  /**
   * Passage régulier : base des failles du jour, puis analyse des images jamais vues, des
   * analyses faites avec une base plus ancienne et des échecs de plus de 6 h.
   */
  tick(): Promise<void> {
    if (!this.options.enabled) return Promise.resolve()
    this.#ticking ??= (async () => {
      const running = await this.#running()
      if (!running.length) return
      const ids = [...new Set(running.map((item) => item.row.imageId))]
      const rows = await this.#rows(ids)
      const database = this.#state.databaseUpdatedAt ? Date.parse(this.#state.databaseUpdatedAt) : 0
      const stale = (row: ScanRow | undefined) =>
        !row ||
        (row.status === 'failed' && Date.now() - row.scannedAt.getTime() > RETRY_FAILED_MS) ||
        (row.status === 'done' &&
          (!row.databaseUpdatedAt || row.databaseUpdatedAt.getTime() < database))
      for (const { row } of running) {
        if (stale(rows.get(row.imageId))) this.#queue.set(row.imageId, row.image)
      }
      await this.#drain()
    })().finally(() => {
      this.#ticking = null
    })
    return this.#ticking
  }

  /** « Analyser maintenant » : toutes les images de l'environnement (ou toutes), sans attendre. */
  async scanNow(environmentId: string | null): Promise<number> {
    if (!this.options.enabled) throw new ScanError('Analyse désactivée (VERCIO_VULN_SCAN=false)')
    const running = await this.#running()
    let count = 0
    for (const { row, target } of running) {
      if (environmentId && target.environmentId !== environmentId) continue
      if (!this.#queue.has(row.imageId)) count++
      this.#queue.set(row.imageId, row.image)
    }
    // Base relue au passage si elle date de plus d'un jour.
    void this.#drain().catch(() => {})
    return count
  }

  async #drain(): Promise<void> {
    this.#draining ??= (async () => {
      try {
        if (!this.#queue.size) return
        await this.#ensureDatabase()
        while (this.#queue.size) {
          const [imageId, image] = this.#queue.entries().next().value as [string, string]
          this.#queue.delete(imageId)
          this.#current = imageId
          try {
            await this.scanImage(imageId, image)
          } finally {
            this.#current = null
          }
        }
        await this.#notify()
      } catch (error) {
        // Base des failles absente : rien n'est analysable, la file est vidée (erreur affichée).
        this.#queue.clear()
        this.options.log.warn({ err: error }, 'Analyse des failles interrompue')
      }
    })().finally(() => {
      this.#draining = null
    })
    return this.#draining
  }

  /** Analyse d'une image (par son identifiant Docker) ; le résultat est gardé en base. */
  async scanImage(imageId: string, image: string): Promise<ScanRow> {
    const started = Date.now()
    let row: ScanRow
    try {
      const output = await this.#trivy(
        [
          'image',
          '--format',
          'json',
          '--list-all-pkgs',
          '--scanners',
          'vuln',
          '--quiet',
          '--skip-db-update',
          '--timeout',
          '15m',
          '--image-src',
          'docker',
          imageId,
        ],
        SCAN_TIMEOUT_MS,
      )
      const report = parseTrivyReport(JSON.parse(output))
      row = {
        imageId,
        image,
        status: 'done',
        scannedAt: new Date(),
        databaseUpdatedAt: this.#state.databaseUpdatedAt
          ? new Date(this.#state.databaseUpdatedAt)
          : null,
        coverage: report.coverage,
        vulnerabilities: report.vulnerabilities,
        error: null,
      }
    } catch (error) {
      row = {
        imageId,
        image,
        status: 'failed',
        scannedAt: new Date(),
        databaseUpdatedAt: null,
        coverage: null,
        vulnerabilities: [],
        error: error instanceof SyntaxError ? 'Rapport de Trivy illisible' : errorMessage(error),
      }
      this.options.log.warn({ image, err: error }, 'Analyse de l’image impossible')
    }
    const values = { ...row, durationMs: Date.now() - started }
    await this.options.db
      .insert(imageScans)
      .values(values)
      .onConflictDoUpdate({ target: imageScans.imageId, set: values })
    return row
  }

  /** Base des failles téléchargée si elle a plus d'un jour, et sa date relue. */
  async #ensureDatabase(): Promise<void> {
    const refreshed = this.#state.refreshedAt ? Date.parse(this.#state.refreshedAt) : 0
    if (Date.now() - refreshed < DATABASE_TTL_MS && this.#state.databaseUpdatedAt) return
    try {
      await this.#trivy(['image', '--download-db-only', '--quiet'], 10 * 60 * 1000)
      const version = JSON.parse(await this.#trivy(['version', '--format', 'json'], 120_000)) as {
        VulnerabilityDB?: { UpdatedAt?: string }
      }
      this.#state.databaseUpdatedAt = version.VulnerabilityDB?.UpdatedAt ?? null
      this.#state.refreshedAt = new Date().toISOString()
      this.#state.error = null
    } catch (error) {
      this.#state.error = `Base des failles non téléchargée : ${errorMessage(error)}`
      await this.#save()
      // Sans base du tout, aucune analyse n'est possible.
      if (!this.#state.databaseUpdatedAt) throw new ScanError(this.#state.error)
      return
    }
    await this.#save()
  }

  /** `docker run` de Trivy ; sortie standard renvoyée, erreur lisible sinon. */
  async #trivy(args: string[], timeoutMs: number): Promise<string> {
    const socket = await this.#hostSocket()
    const proxies = PROXY_VARIABLES.filter((name) => process.env[name])
    // Proxy sur l'hôte lui-même (127.0.0.1) : injoignable depuis le réseau du conteneur.
    const localProxy = proxies.some((name) =>
      /^(\w+:\/\/)?([^@/]*@)?(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i.test(
        process.env[name]!,
      ),
    )
    // Autorité de certification interne (proxy d'entreprise) : ajoutée à celles de Trivy.
    const ca = await this.#hostCertificate()
    const out: string[] = []
    const errors: string[] = []
    const { code } = await this.options.runner.run(
      'docker',
      [
        'run',
        '--rm',
        '-v',
        `${socket}:/var/run/docker.sock`,
        '-v',
        `${TRIVY_CACHE_VOLUME}:/root/.cache/trivy`,
        '--label',
        'vercio.managed=true',
        '--label',
        'vercio.scanner=trivy',
        ...(localProxy ? ['--network', 'host'] : []),
        ...(ca
          ? ['-v', `${ca}:/vercio-ca/extra.pem:ro`, '-e', 'SSL_CERT_DIR=/etc/ssl/certs:/vercio-ca']
          : []),
        // Proxy d'entreprise : valeurs passées par l'environnement, pas en ligne de commande.
        ...proxies.flatMap((name) => ['-e', name]),
        TRIVY_IMAGE,
        ...args,
        ...(this.options.databaseRepository
          ? ['--db-repository', this.options.databaseRepository]
          : []),
      ],
      {
        cwd: '/',
        env: {
          PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
          DOCKER_HOST: `unix://${this.options.dockerSocket}`,
          ...Object.fromEntries(proxies.map((name) => [name, process.env[name]!])),
        },
        timeoutMs,
        onLine: (line, stream) => {
          if (stream === 'stdout') out.push(line)
          else if (line.trim()) errors.push(line.trim())
        },
      },
    )
    if (code !== 0) throw new ScanError(describeTrivyError(errors, code))
    return out.join('\n')
  }

  /**
   * Autorité interne (NODE_EXTRA_CA_CERTS, SSL_CERT_FILE) vue depuis l'hôte : Vercio dans un
   * conteneur la voit par un montage, dont on retrouve la source. Null si absente.
   */
  async #hostCertificate(): Promise<string | null> {
    if (this.#certificate !== undefined) return this.#certificate
    const path = process.env.NODE_EXTRA_CA_CERTS || process.env.SSL_CERT_FILE || null
    this.#certificate = null
    if (path && existsSync(path)) {
      const self = await this.options.host.selfContainer().catch(() => null)
      if (!self) this.#certificate = path
      else {
        const mount = self.mounts
          .filter((item) => path === item.destination || path.startsWith(`${item.destination}/`))
          .sort((a, b) => b.destination.length - a.destination.length)[0]
        if (mount) this.#certificate = mount.source + path.slice(mount.destination.length)
        else
          this.options.log.warn(
            { path },
            'Autorité interne non montée depuis l’hôte : non transmise à Trivy',
          )
      }
    }
    return this.#certificate
  }

  /** Chemin du socket Docker sur l'hôte (Trivy y lit l'image), Vercio étant dans un conteneur. */
  async #hostSocket(): Promise<string> {
    if (this.#socketOnHost) return this.#socketOnHost
    const self = await this.options.host.selfContainer().catch(() => null)
    const mount = self?.mounts.find(
      (item) =>
        item.destination === this.options.dockerSocket ||
        item.destination === '/var/run/docker.sock',
    )
    this.#socketOnHost = mount?.source ?? this.options.dockerSocket
    return this.#socketOnHost
  }

  // --- Lecture -------------------------------------------------------------------------------

  async environment(
    environmentId: string,
    blockCritical: boolean,
  ): Promise<EnvironmentVulnerabilities> {
    const running = (await this.#running()).filter(
      (item) => item.target.environmentId === environmentId,
    )
    return {
      scanner: this.status(),
      blockCritical,
      images: await this.#images(running),
    }
  }

  async overview(): Promise<VulnerabilityOverview> {
    const running = await this.#running()
    const images = await this.#images(running)
    const byEnvironment = new Map<string, EnvironmentVulnerabilitySummary>()
    for (const { target } of running) {
      if (!byEnvironment.has(target.environmentId)) {
        byEnvironment.set(target.environmentId, {
          ...target,
          images: 0,
          scanned: 0,
          failed: 0,
          hidden: 0,
          counts: emptyCounts(),
          fixable: emptyCounts(),
        })
      }
    }
    for (const image of images) {
      const summary = byEnvironment.get(image.environmentId)!
      addToSummary(summary, image)
    }
    return {
      scanner: this.status(),
      environments: [...byEnvironment.values()].sort(
        (a, b) =>
          b.fixable.critical - a.fixable.critical ||
          b.fixable.high - a.fixable.high ||
          a.projectName.localeCompare(b.projectName) ||
          a.environmentName.localeCompare(b.environmentName),
      ),
    }
  }

  async summary(environmentId: string): Promise<EnvironmentVulnerabilitySummary | null> {
    const overview = await this.overview()
    return overview.environments.find((item) => item.environmentId === environmentId) ?? null
  }

  /** Images en service regroupées par environnement et contenu, avec leur analyse. */
  async #images(
    running: { row: RunningImage; target: Target }[],
  ): Promise<(EnvironmentImageScan & { environmentId: string })[]> {
    const groups = new Map<string, { target: Target; row: RunningImage; services: Set<string> }>()
    for (const item of running) {
      const key = `${item.target.environmentId}|${item.row.imageId}`
      const group = groups.get(key) ?? { ...item, services: new Set<string>() }
      group.services.add(item.row.service)
      groups.set(key, group)
    }
    const rows = await this.#rows([...new Set(running.map((item) => item.row.imageId))])
    const repositories = [
      ...new Set([...groups.values()].map((item) => imageRepository(item.row.image))),
    ]
    const ignores = await this.ignores(repositories)
    const result: (EnvironmentImageScan & { environmentId: string })[] = []
    for (const { target, row, services } of groups.values()) {
      const scan = rows.get(row.imageId)
      const repository = imageRepository(row.image)
      // Image déjà analysée et de nouveau en file : l'ancien résultat reste affiché.
      const state = this.#current === row.imageId ? 'scanning' : scan ? scan.status : 'pending'
      const coverage = scan?.status === 'done' ? (scan.coverage as ImageCoverage) : null
      const vulnerabilities = (
        scan?.status === 'done' ? (scan.vulnerabilities as Vulnerability[]) : []
      ).map((item) => ({
        ...item,
        ignore:
          ignores.find(
            (entry) => entry.repository === repository && entry.vulnerabilityId === item.id,
          ) ?? null,
      }))
      const counted = vulnerabilities.filter((item) => !item.ignore && item.kind !== 'tool')
      result.push({
        environmentId: target.environmentId,
        services: [...services].sort(),
        image: row.image,
        repository,
        tracked: row.image.includes('@sha256:'),
        imageId: row.imageId,
        state,
        scannedAt: scan ? scan.scannedAt.toISOString() : null,
        error: scan?.status === 'failed' ? scan.error : null,
        coverage,
        visibility: coverage ? visibilityOf(coverage) : null,
        counts: countBySeverity(counted),
        fixable: countBySeverity(counted.filter((item) => item.fixed)),
        vulnerabilities: sortVulnerabilities(vulnerabilities),
      })
    }
    return result.sort(
      (a, b) =>
        Number(b.tracked) - Number(a.tracked) ||
        (a.services[0] ?? '').localeCompare(b.services[0] ?? ''),
    )
  }

  async ignores(repositories?: string[]): Promise<VulnerabilityIgnore[]> {
    if (repositories && !repositories.length) return []
    const rows = await this.options.db
      .select()
      .from(vulnerabilityIgnores)
      .where(
        and(
          gt(vulnerabilityIgnores.expiresAt, new Date()),
          repositories ? inArray(vulnerabilityIgnores.repository, repositories) : undefined,
        ),
      )
    return rows.map((row) => ({
      id: row.id,
      repository: row.repository,
      vulnerabilityId: row.vulnerabilityId,
      reason: row.reason,
      expiresAt: row.expiresAt.toISOString(),
      createdBy: row.username,
      createdAt: row.createdAt.toISOString(),
    }))
  }

  // --- Déploiement ---------------------------------------------------------------------------

  /**
   * Failles critiques corrigeables (hors risques acceptés et outils de l'image) des images
   * qu'un déploiement va lancer ; analysées au besoin. Une analyse impossible ne bloque pas :
   * elle est signalée dans le journal du déploiement.
   */
  async blockingFindings(
    images: { service: string; image: string; imageId: string }[],
    log: (line: string) => Promise<void>,
  ): Promise<string[]> {
    if (!this.options.enabled) return []
    const findings: string[] = []
    const rows = await this.#rows(images.map((item) => item.imageId))
    let ensured = false
    for (const item of images) {
      let row = rows.get(item.imageId)
      const database = this.#state.databaseUpdatedAt ? Date.parse(this.#state.databaseUpdatedAt) : 0
      if (!row || row.status === 'failed' || (row.databaseUpdatedAt?.getTime() ?? 0) < database) {
        if (!ensured) {
          try {
            await this.#ensureDatabase()
          } catch (error) {
            await log(
              `⚠ Analyse des failles impossible : ${errorMessage(error)}. Déploiement autorisé.`,
            )
            return []
          }
          ensured = true
        }
        await log(`  Analyse de ${item.service} (${item.image})…`)
        row = await this.scanImage(item.imageId, item.image)
      }
      if (row.status === 'failed') {
        await log(`  ⚠ ${item.service} : analyse impossible (${row.error}). Non bloquant.`)
        continue
      }
      const ignores = await this.ignores([imageRepository(item.image)])
      const critical = (row.vulnerabilities as Vulnerability[]).filter(
        (vuln) =>
          vuln.severity === 'CRITICAL' &&
          vuln.fixed &&
          vuln.kind !== 'tool' &&
          !ignores.some((entry) => entry.vulnerabilityId === vuln.id),
      )
      for (const vuln of critical.slice(0, 10)) {
        findings.push(
          `${item.service} : ${vuln.id} dans ${vuln.pkg} ${vuln.installed} (corrigé en ${vuln.fixed})`,
        )
      }
      if (critical.length > 10) findings.push(`${item.service} : et ${critical.length - 10} autres`)
      if (!critical.length) await log(`  ${item.service} : aucune faille critique corrigeable`)
    }
    return findings
  }

  // --- Notifications -------------------------------------------------------------------------

  /** Nouvelles failles critiques corrigeables : un message par environnement, une seule fois. */
  async #notify(): Promise<void> {
    const running = await this.#running()
    const images = await this.#images(running)
    const targets = new Map(running.map((item) => [item.target.environmentId, item.target]))
    const notified = new Set(this.#state.notified)
    const seen = new Set<string>()
    const fresh = new Map<string, string[]>()
    for (const image of images) {
      for (const vuln of image.vulnerabilities) {
        if (vuln.severity !== 'CRITICAL' || !vuln.fixed || vuln.ignore || vuln.kind === 'tool')
          continue
        const key = `${image.environmentId}|${image.repository}|${vuln.id}`
        seen.add(key)
        if (notified.has(key)) continue
        const lines = fresh.get(image.environmentId) ?? []
        lines.push(
          `${image.services.join(', ')} : ${vuln.id} dans ${vuln.pkg} ${vuln.installed} → ${vuln.fixed}`,
        )
        fresh.set(image.environmentId, lines)
      }
    }
    // Faille corrigée (ou acceptée) puis revenue : signalée de nouveau.
    this.#state.notified = [...seen]
    await this.#save()
    const notifications = this.options.notifications
    if (!notifications) return
    for (const [environmentId, lines] of fresh) {
      const target = targets.get(environmentId)!
      try {
        await notifications.notify(
          buildMessage({
            event: 'vulnerability.critical',
            severity: 'critical',
            title: `Faille critique · ${target.projectName} / ${target.environmentName}`,
            summary: `${lines.length} faille${lines.length > 1 ? 's' : ''} critique${lines.length > 1 ? 's' : ''} avec correctif dans les images en service : mettez à jour le paquet ou l’image, puis redéployez.`,
            facts: lines.slice(0, 8).map((line) => {
              const [service, ...rest] = line.split(' : ')
              return { label: service!, value: rest.join(' : ') }
            }),
            url: notifications.link(`/projets/${target.projectSlug}?onglet=securite`),
            linkLabel: 'Voir les failles',
            project: { id: target.projectId, slug: target.projectSlug, name: target.projectName },
            environment: {
              id: target.environmentId,
              slug: target.environmentSlug,
              name: target.environmentName,
            },
            incident: null,
            data: { findings: lines },
          }),
        )
      } catch (error) {
        this.options.log.warn({ err: error }, 'Notification de faille non créée')
      }
    }
  }

  // --- Outils --------------------------------------------------------------------------------

  async #running(): Promise<{ row: RunningImage; target: Target }[]> {
    const [rows, targets] = await Promise.all([this.options.host.runningImages(), this.#targets()])
    const result: { row: RunningImage; target: Target }[] = []
    for (const row of rows) {
      const project = row.labels['vercio.project']
      const environment = row.labels['vercio.environment']
      // Le relais (nginx) et les conteneurs d'outils appartiennent à Vercio.
      if (!project || !environment || row.labels['vercio.relay-for']) continue
      const target = targets.get(`${project}/${environment}`)
      if (target) result.push({ row, target })
    }
    return result
  }

  async #targets(): Promise<Map<string, Target>> {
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

  async #rows(ids: string[]): Promise<Map<string, ScanRow>> {
    if (!ids.length) return new Map()
    const rows = await this.options.db
      .select()
      .from(imageScans)
      .where(inArray(imageScans.imageId, ids))
    return new Map(rows.map((row) => [row.imageId, row as ScanRow]))
  }

  async #save(): Promise<void> {
    try {
      await this.options.db
        .insert(appSettings)
        .values({ key: SCANNER_SETTINGS_KEY, value: this.#state })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: this.#state, updatedAt: new Date() },
        })
    } catch (error) {
      this.options.log.warn({ err: error }, 'État de l’analyse des failles non enregistré')
    }
  }
}

// --- Rapport de Trivy ----------------------------------------------------------------------

interface TrivyReport {
  Metadata?: { OS?: { Family?: string; Name?: string; EOSL?: boolean } }
  Results?: {
    Target?: string
    Class?: string
    Type?: string
    Packages?: { FilePath?: string }[] | null
    Vulnerabilities?:
      | {
          VulnerabilityID?: string
          PkgName?: string
          PkgPath?: string
          InstalledVersion?: string
          FixedVersion?: string
          Severity?: string
          Title?: string
          PrimaryURL?: string
        }[]
      | null
  }[]
}

const isTool = (path: string | undefined | null) =>
  Boolean(path && TOOL_PATHS.some((pattern) => pattern.test(path.replace(/^\/+/, ''))))

/** Rapport JSON de Trivy → ce qui a été vu de l'image et ses failles (format compact). */
export function parseTrivyReport(input: unknown): {
  coverage: ImageCoverage
  vulnerabilities: Vulnerability[]
} {
  const report = (input ?? {}) as TrivyReport
  const os = report.Metadata?.OS
  const coverage: ImageCoverage = {
    os: os?.Family ? { family: os.Family, name: os.Name ?? '', eosl: Boolean(os.EOSL) } : null,
    osPackages: 0,
    app: [],
    toolPackages: 0,
  }
  const app = new Map<string, number>()
  const vulnerabilities: Vulnerability[] = []
  const seen = new Set<string>()
  for (const result of report.Results ?? []) {
    const osClass = result.Class === 'os-pkgs'
    for (const pkg of result.Packages ?? []) {
      if (osClass) coverage.osPackages++
      else if (isTool(pkg.FilePath)) coverage.toolPackages++
      else app.set(result.Type ?? 'autre', (app.get(result.Type ?? 'autre') ?? 0) + 1)
    }
    for (const vuln of result.Vulnerabilities ?? []) {
      if (!vuln.VulnerabilityID || !vuln.PkgName) continue
      const kind: VulnKind = osClass ? 'os' : isTool(vuln.PkgPath) ? 'tool' : 'app'
      const key = `${vuln.VulnerabilityID}|${vuln.PkgName}|${vuln.InstalledVersion}|${vuln.PkgPath ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      const severity = (VULN_SEVERITIES as readonly string[]).includes(vuln.Severity ?? '')
        ? (vuln.Severity as VulnSeverity)
        : 'UNKNOWN'
      vulnerabilities.push({
        id: vuln.VulnerabilityID,
        pkg: vuln.PkgName,
        installed: vuln.InstalledVersion ?? '',
        fixed: vuln.FixedVersion?.trim() || null,
        severity,
        title: vuln.Title ? vuln.Title.slice(0, 240) : null,
        url: vuln.PrimaryURL && /^https:\/\//.test(vuln.PrimaryURL) ? vuln.PrimaryURL : null,
        kind,
        path: vuln.PkgPath ?? (osClass ? null : (result.Target ?? null)),
      })
    }
  }
  coverage.app = [...app].map(([type, packages]) => ({ type, packages }))
  return { coverage, vulnerabilities: sortVulnerabilities(vulnerabilities) }
}

export function visibilityOf(coverage: ImageCoverage): ImageVisibility {
  if (coverage.app.some((item) => item.packages > 0)) return 'full'
  if (coverage.os || coverage.osPackages > 0 || coverage.toolPackages > 0) return 'system_only'
  return 'nothing'
}

const RANK: Record<VulnSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, UNKNOWN: 4 }

function sortVulnerabilities<T extends Vulnerability>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      RANK[a.severity] - RANK[b.severity] ||
      Number(!a.fixed) - Number(!b.fixed) ||
      a.pkg.localeCompare(b.pkg) ||
      a.id.localeCompare(b.id),
  )
}

function countBySeverity(items: Vulnerability[]): SeverityCounts {
  const counts = emptyCounts()
  for (const item of items) counts[item.severity.toLowerCase() as keyof SeverityCounts]++
  return counts
}

function addToSummary(summary: EnvironmentVulnerabilitySummary, image: EnvironmentImageScan) {
  summary.images++
  if (image.state === 'done') summary.scanned++
  if (image.state === 'failed') summary.failed++
  if (image.tracked && image.visibility && image.visibility !== 'full') summary.hidden++
  for (const key of Object.keys(summary.counts) as (keyof SeverityCounts)[]) {
    summary.counts[key] += image.counts[key]
    summary.fixable[key] += image.fixable[key]
  }
}

/** Erreur de Trivy → message compréhensible. */
export function describeTrivyError(lines: string[], code: number): string {
  const text = lines.join('\n')
  if (/failed to download (vulnerability|artifact)|DB error|db download/i.test(text)) {
    return 'base des failles injoignable (mirror.gcr.io et ghcr.io) : vérifiez l’accès sortant ou définissez VERCIO_TRIVY_DB_REPOSITORY'
  }
  if (/unable to find the specified image|No such image/i.test(text)) {
    return 'image introuvable sur l’hôte (supprimée depuis ?)'
  }
  if (/pull access denied|manifest unknown|toomanyrequests/i.test(text)) {
    return `image de Trivy non téléchargée (${TRIVY_IMAGE.split('@')[0]}) : accès à Docker Hub ?`
  }
  if (/no space left/i.test(text)) return 'disque plein'
  if (/context deadline exceeded|timeout/i.test(text)) return 'analyse trop longue (délai dépassé)'
  const last = lines
    .filter((line) => !/^\d{4}-\d{2}-\d{2}T/.test(line) || /FATAL|ERROR/.test(line))
    .at(-1)
  return last
    ? last.replace(/^.*?(FATAL|ERROR)\s*/, '').slice(0, 300)
    : `Trivy a échoué (code ${code})`
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
