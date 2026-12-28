import {
  BACKUP_HISTORY_DAYS,
  emptyCounts,
  imageName,
  parseVersionTag,
  resolveImageReference,
  type BackupHistory,
  type BackupRun,
  type BackupSummary,
  type DiskUsageView,
  type EnvironmentVulnerabilitySummary,
  type ImageUpdate,
  type ImageUpdatesView,
  type OverviewEnvironment,
  type OverviewProject,
  type ResourceAlert,
  type VulnerabilityOverview,
} from '@vercio/shared'
import { countsLabel } from '@/lib/vulnerabilities'
import { formatBytes, formatRelative } from '@/lib/format'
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

export interface Meter {
  id: 'security' | 'updates' | 'backups' | 'disk'
  label: string
  value: string
  detail: string
  /** De 0 à 1. */
  ratio: number
  alert: boolean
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

const plural = (count: number) => (count > 1 ? 's' : '')

const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0)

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

export function headline(places: Place[], dockerError: string | null): string {
  if (dockerError) return 'Docker ne répond plus.'
  const broken = places.filter(({ env }) => environmentStatus(env).tone === 'error')
  if (broken.length === 1) return `${broken[0]!.name} a un problème.`
  if (broken.length > 1) return `${broken.length} projets ont un problème.`
  const containers = places.flatMap(({ env }) => env.containers)
  if (!containers.length) return 'Tout est prêt.'
  const running = containers.filter((container) => container.state === 'running').length
  if (!running) return 'Tout est arrêté.'
  return running < containers.length ? 'Presque tout tourne.' : 'Tout tourne.'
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
  const projects = new Set(places.map(({ project }) => project.id)).size
  const containers = sum(
    places,
    ({ env }) => env.containers.filter((container) => container.state === 'running').length,
  )
  const running = `${projects} projet${plural(projects)}, ${containers} conteneur${plural(containers)} en marche.`
  return settled ? `${running} Rien ne vous attend.` : running
}

const unread = (
  meter: Pick<Meter, 'id' | 'label'>,
  data: null | undefined,
  detail = data === null ? 'Lecture impossible' : 'Lecture en cours',
): Meter => ({ ...meter, value: '–', ratio: 0, alert: data === null, detail })

const fraction = (part: number, total: number) => ({
  value: `${part}/${total}`,
  ratio: total ? part / total : 0,
})

export const isSafe = ({ fixable, images, scanned }: EnvironmentVulnerabilitySummary) =>
  !fixable.critical && !fixable.high && scanned === images

function securityMeter(data: Checks['vulnerabilities']): Meter {
  const meter = { id: 'security', label: 'Sans faille grave' } as const
  if (!data) return unread(meter, data)
  if (!data.scanner.enabled) return unread(meter, undefined, 'Analyse désactivée')
  const { environments, scanner } = data
  if (!environments.length) return unread(meter, undefined, 'Aucun conteneur déployé')
  const projects = [...new Set(environments.map((item) => item.projectId))].map((id) =>
    environments.filter((item) => item.projectId === id),
  )
  const counts = {
    ...emptyCounts(),
    critical: sum(environments, (item) => item.fixable.critical),
    high: sum(environments, (item) => item.fixable.high),
  }
  const unseen = sum(environments, (item) => item.images - item.scanned)
  return {
    ...meter,
    ...fraction(projects.filter((items) => items.every(isSafe)).length, projects.length),
    alert: counts.critical > 0 || scanner.error !== null,
    detail:
      countsLabel(counts, true) ??
      (scanner.error
        ? 'Analyse en erreur'
        : unseen > 1
          ? `${unseen} images à analyser`
          : unseen === 1
            ? 'Une image à analyser'
            : 'Analyse chaque jour'),
  }
}

function updatesMeter(places: Place[], { pending, updates }: Checks): Meter {
  const meter = { id: 'updates', label: 'Projets à jour' } as const
  if (!updates) return unread(meter, updates)
  const online = places.filter(({ env }) => env.containers.length > 0)
  const total = new Set(online.map(({ project }) => project.id)).size
  if (!total) return unread(meter, undefined, 'Aucun conteneur déployé')
  const versions = updates.images.flatMap((item) => newerVersion(item) ?? [])
  const ready = online.filter(({ env }) => isReady(pending.get(env.id)))
  const late = new Set([
    ...updates.images
      .filter((item) => item.status === 'rebuilt' || newerVersion(item))
      .map((item) => item.projectId),
    ...ready.map(({ project }) => project.id),
  ])
  const first = versions.find((version) => version.major) ?? versions[0]
  return {
    ...meter,
    ...fraction(total - late.size, total),
    alert: false,
    detail: first
      ? `${first.label} disponible`
      : ready.length > 1
        ? `${ready.length} versions à déployer`
        : ready.length === 1
          ? 'Une version à déployer'
          : late.size
            ? 'Nouvelles images'
            : !updates.enabled
              ? 'Vérification désactivée'
              : updates.checkedAt
                ? `Vérifié ${formatRelative(updates.checkedAt)}`
                : 'Pas encore vérifié',
  }
}

function backupsMeter(places: Place[], data: Checks['backups']): Meter {
  const meter = { id: 'backups', label: 'Sauvegardes' } as const
  if (!data) return unread(meter, data)
  const finished = data.runs.filter((run) => run.status !== 'running')
  if (!finished.length) {
    return unread(meter, undefined, `Aucune depuis ${BACKUP_HISTORY_DAYS} jours`)
  }
  const failing = places.some(({ env }) => env.lastBackup?.status === 'failed')
  const checked = data.lastVerification?.status
  return {
    ...meter,
    ...fraction(finished.filter((run) => run.status === 'succeeded').length, finished.length),
    alert: failing || checked === 'failed',
    detail: failing
      ? 'La dernière a échoué'
      : checked === 'failed'
        ? 'Restauration en échec'
        : checked === 'succeeded'
          ? 'Restauration vérifiée'
          : `Dernière ${formatRelative(finished.at(-1)!.startedAt)}`,
  }
}

const occupied = (disk: DiskUsageView) => 1 - disk.freeBytes / disk.totalBytes

function diskMeter(data: Checks['disks']): Meter {
  const meter = { id: 'disk', label: 'Disque occupé' } as const
  if (!data) return unread(meter, data)
  const [fullest] = [...data].sort((a, b) => occupied(b) - occupied(a))
  if (!fullest) return unread(meter, null)
  return {
    ...meter,
    value: `${Math.round(occupied(fullest) * 100)} %`,
    ratio: occupied(fullest),
    alert: fullest.level !== 'ok',
    detail: `${formatBytes(fullest.freeBytes)} libres sur ${formatBytes(fullest.totalBytes)}`,
  }
}

export const metersOf = (places: Place[], checks: Checks): Meter[] => [
  securityMeter(checks.vulnerabilities),
  updatesMeter(places, checks),
  backupsMeter(places, checks.backups),
  diskMeter(checks.disks),
]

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
