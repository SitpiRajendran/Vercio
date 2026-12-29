import {
  BACKUP_HISTORY_DAYS,
  imageName,
  parseVersionTag,
  resolveImageReference,
  type BackupHistory,
  type BackupRun,
  type BackupSummary,
  type ContainerUsage,
  type DiskUsageView,
  type DockerInfo,
  type ImageUpdate,
  type ImageUpdatesView,
  type OverviewEnvironment,
  type OverviewProject,
  type ResourceAlert,
  type VulnerabilityOverview,
} from '@vercio/shared'
import { containerStatus, environmentStatus } from '@/lib/overview'
import { isDeploying, isReady, rebuiltImages, type PendingUpdate } from '@/lib/pending'

export interface Place {
  project: OverviewProject
  env: OverviewEnvironment
  /** « Boutique », ou « Boutique · Préproduction » si le projet a plusieurs environnements. */
  name: string
}

/** Un relevé absent n'est pas encore arrivé ; `null` : il n'a pas pu être lu. */
export interface Checks {
  pending: Map<string, PendingUpdate>
  vulnerabilities: VulnerabilityOverview | null | undefined
  updates: ImageUpdatesView | null | undefined
  backups: BackupHistory | null | undefined
  disks: DiskUsageView[] | null | undefined
  usage: Map<string, ContainerUsage> | null | undefined
  docker: DockerInfo | null | undefined
  dockerError: boolean
}

export type Todo = { id: string } & (
  | { kind: 'critical'; place: Place; count: number }
  | { kind: 'disk'; disk: DiskUsageView }
  | { kind: 'backup'; place: Place; backup: BackupSummary }
  | { kind: 'high'; places: Place[]; count: number }
  | { kind: 'resource'; place: Place; alert: ResourceAlert }
  | { kind: 'version'; version: NewerVersion; images: ImageUpdate[] }
  | { kind: 'ready'; place: Place; pending: PendingUpdate }
  | { kind: 'rebuilt'; place: Place; images: string[] }
  | { kind: 'engine'; current: string | null; latest: string }
)

export interface NewerVersion {
  /** « PostgreSQL 19 ». */
  label: string
  tag: string
  major: boolean
}

const PRODUCT_NAMES: Record<string, string> = {
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  mongo: 'MongoDB',
  redis: 'Redis',
  nginx: 'Nginx',
}

const NOTABLE_EPISODES = 3

export const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0)

export const projectIds = (places: Place[]) => new Set(places.map(({ project }) => project.id))

export const runningIn = (env: OverviewEnvironment) =>
  env.containers.filter((container) => container.state === 'running').length

export function placesOf(projects: OverviewProject[]): Place[] {
  return projects.flatMap((project) =>
    project.environments.map((env) => ({
      project,
      env,
      name: project.environments.length > 1 ? `${project.name} · ${env.name}` : project.name,
    })),
  )
}

export function failingContainers(env: OverviewEnvironment) {
  return env.containers.filter(
    (container) => containerStatus(container, env.incidents).tone === 'error',
  )
}

export function lastDeploymentRejected(env: OverviewEnvironment) {
  return (
    !isDeploying(env) &&
    !failingContainers(env).length &&
    (env.refused !== null || env.lastDeployment?.status === 'failed')
  )
}

export const needsRepair = ({ env }: Place) =>
  !isDeploying(env) && (failingContainers(env).length > 0 || lastDeploymentRejected(env))

export function newerVersion(item: ImageUpdate): NewerVersion | null {
  const tag = item.newer.major ?? item.newer.minor
  const reference = resolveImageReference(item.image)
  if (!tag || !reference || item.newerSnoozedUntil) return null
  const name = imageName(reference)
  const numbers = parseVersionTag(tag)?.numbers.join('.') ?? tag
  return {
    label: `${PRODUCT_NAMES[name] ?? name} ${numbers}`,
    tag,
    major: item.newer.major !== null,
  }
}

export const isOfficialPostgres = (image: string) => {
  const reference = resolveImageReference(image)
  return reference !== null && imageName(reference) === 'postgres'
}

const summaryOf = (vulnerabilities: Checks['vulnerabilities'], env: OverviewEnvironment) =>
  vulnerabilities?.environments.find((item) => item.environmentId === env.id)

function versionTodos(images: ImageUpdate[]): Todo[] {
  const groups = new Map<string, Extract<Todo, { kind: 'version' }>>()
  for (const item of images) {
    const version = newerVersion(item)
    if (!version) continue
    const id = `version-${item.image}-${version.tag}`
    const group = groups.get(id)
    if (group) group.images.push(item)
    else groups.set(id, { id, kind: 'version', version, images: [item] })
  }
  return [...groups.values()]
}

const PRIORITIES: Todo['kind'][] = [
  'critical',
  'disk',
  'backup',
  'high',
  'resource',
  'version',
  'ready',
  'rebuilt',
  'engine',
]

/** Ce qui attend quelqu'un, du plus urgent au moins urgent. */
export function todosOf(places: Place[], checks: Checks, isAdmin: boolean): Todo[] {
  const { pending, vulnerabilities, updates, disks } = checks
  const todos: Todo[] = [
    ...(disks ?? [])
      .filter((disk) => disk.level !== 'ok')
      .map((disk): Todo => ({ id: `disk-${disk.path}`, kind: 'disk', disk })),
    ...versionTodos(updates?.images ?? []),
  ]
  const exposed: { place: Place; count: number }[] = []
  for (const place of places) {
    const { env } = place
    const fixable = summaryOf(vulnerabilities, env)?.fixable
    if (fixable?.critical) {
      const count = fixable.critical
      todos.push({ id: `critical-${env.id}`, kind: 'critical', place, count })
    } else if (fixable?.high) {
      exposed.push({ place, count: fixable.high })
    }
    const backup = env.lastBackup
    if (backup?.status === 'failed' || backup?.status === 'partial') {
      todos.push({ id: `backup-${env.id}`, kind: 'backup', place, backup })
    }
    for (const alert of env.alerts) {
      if (!alert.active && alert.episodes < NOTABLE_EPISODES) continue
      const id = `resource-${env.id}-${alert.service}-${alert.metric}`
      todos.push({ id, kind: 'resource', place, alert })
    }
    if (isDeploying(env)) continue
    const update = pending.get(env.id)
    const images = rebuiltImages(update?.check)
    if (isReady(update)) {
      todos.push({ id: `ready-${env.id}`, kind: 'ready', place, pending: update })
    } else if (images.length) {
      todos.push({ id: `rebuilt-${env.id}`, kind: 'rebuilt', place, images })
    }
  }
  if (exposed.length) {
    todos.push({
      id: 'high',
      kind: 'high',
      places: exposed.map((item) => item.place),
      count: sum(exposed, (item) => item.count),
    })
  }
  const docker = updates?.docker
  if (isAdmin && docker?.status === 'available' && docker.latest) {
    todos.push({ id: 'engine', kind: 'engine', current: docker.current, latest: docker.latest })
  }
  return todos.sort((a, b) => PRIORITIES.indexOf(a.kind) - PRIORITIES.indexOf(b.kind))
}

export type HeroTone = 'neutral' | 'ok' | 'partial' | 'broken' | 'down' | 'stopped'

export interface Headline {
  title: string
  tone: HeroTone
}

export function lateProjects(
  places: Place[],
  updates: ImageUpdatesView,
  pending: Checks['pending'],
) {
  return new Set([
    ...updates.images
      .filter((item) => item.status === 'rebuilt' || newerVersion(item))
      .map((item) => item.projectId),
    ...places
      .filter(({ env }) => env.containers.length > 0 && isReady(pending.get(env.id)))
      .map(({ project }) => project.id),
  ])
}

export function headline(places: Place[], checks: Checks, dockerError: string | null): Headline {
  if (dockerError) return { title: 'Docker ne répond plus.', tone: 'down' }
  const broken = places.filter(({ env }) => environmentStatus(env).tone === 'error')
  const [first] = broken
  if (first) {
    const touched = projectIds(broken).size
    if (touched === 1) {
      const name = broken.length > 1 ? first.project.name : first.name
      return { title: `${name} a un problème.`, tone: 'broken' }
    }
    return {
      title:
        touched === projectIds(places).size
          ? 'Tous vos projets ont un problème.'
          : `${touched} projets ont un problème.`,
      tone: 'down',
    }
  }
  const containers = places.flatMap(({ env }) => env.containers)
  if (!containers.length) return { title: 'Tout est prêt.', tone: 'neutral' }
  const running = sum(places, ({ env }) => runningIn(env))
  if (!running) return { title: 'Tout est arrêté.', tone: 'stopped' }
  if (running < containers.length) return { title: 'Presque tout tourne.', tone: 'partial' }
  const { updates, pending } = checks
  const upToDate = updates && !lateProjects(places, updates, pending).size
  return { title: 'Tout tourne.', tone: upToDate ? 'ok' : 'neutral' }
}

function presenceOf(places: Place[]): string {
  const containers = places.flatMap(({ env }) => env.containers).length
  const alive = places.filter(({ env }) => runningIn(env) > 0)
  const running = sum(alive, ({ env }) => runningIn(env))
  if (!running) return 'Aucun conteneur en marche.'
  const projects = projectIds(places).size
  const active = projectIds(alive).size
  const subject =
    projects === 1
      ? 'Votre projet tourne'
      : active === projects
        ? `Vos ${projects} projets tournent`
        : active === 1
          ? `Un projet sur ${projects} tourne`
          : `${active} projets sur ${projects} tournent`
  if (running < containers) {
    return running > 1
      ? `${subject}, avec ${running} conteneurs sur ${containers}.`
      : `${subject}, avec un conteneur sur ${containers}.`
  }
  return running > 1 ? `${subject}, avec ${running} conteneurs.` : `${subject}, avec un conteneur.`
}

/** Phrase sous le titre. `settled` : tous les relevés sont arrivés, « rien » veut bien dire rien. */
export function situation(
  places: Place[],
  repairs: number,
  todos: Todo[],
  settled: boolean,
): string {
  const count = repairs + todos.length
  const critical = todos.filter((todo) => todo.kind === 'critical')
  if (critical.length === 1) {
    const { place, count: flaws } = critical[0]!
    if (count === 1) {
      return flaws > 1
        ? `${flaws} failles critiques sont à corriger sur ${place.name}.`
        : `Une faille critique est à corriger sur ${place.name}.`
    }
    return flaws > 1
      ? `${count} points vous attendent, dont ${flaws} failles critiques sur ${place.name}.`
      : `${count} points vous attendent, dont une faille critique sur ${place.name}.`
  }
  if (critical.length > 1) {
    return `${count} points vous attendent, dont des failles critiques sur ${critical.length} environnements.`
  }
  if (count > 1) return `${count} points vous attendent.`
  if (count === 1) return 'Un point vous attend.'
  const presence = presenceOf(places)
  return settled ? `${presence} Rien ne vous attend, profitez-en.` : presence
}

/** Projets où agir en premier d'abord ; l'ordre d'origine départage. */
export function byUrgency(projects: OverviewProject[], checks: Checks): OverviewProject[] {
  const weight = (project: OverviewProject): number[] => {
    const summaries = project.environments.flatMap(
      (env) => summaryOf(checks.vulnerabilities, env) ?? [],
    )
    return [
      placesOf([project]).filter(needsRepair).length,
      sum(summaries, (item) => item.fixable.critical),
      sum(summaries, (item) => item.fixable.high),
      project.environments.filter((env) => isReady(checks.pending.get(env.id))).length,
    ]
  }
  const weights = new Map(projects.map((project) => [project.id, weight(project)]))
  return [...projects].sort((a, b) => {
    const left = weights.get(a.id)!
    const difference = weights.get(b.id)!.map((value, index) => value - left[index]!)
    return difference.find((value) => value !== 0) ?? 0
  })
}

export interface BackupDay {
  date: Date
  sizeBytes: number
  succeeded: number
  failed: number
}

export function backupDays(runs: BackupRun[], now = new Date()): BackupDay[] {
  return Array.from({ length: BACKUP_HISTORY_DAYS }, (_, index) => {
    const date = new Date(now)
    date.setDate(now.getDate() - (BACKUP_HISTORY_DAYS - 1 - index))
    const finished = runs.filter(
      (run) =>
        run.status !== 'running' && new Date(run.startedAt).toDateString() === date.toDateString(),
    )
    const succeeded = finished.filter((run) => run.status === 'succeeded').length
    return {
      date,
      sizeBytes: sum(finished, (run) => run.sizeBytes),
      succeeded,
      failed: finished.length - succeeded,
    }
  })
}
