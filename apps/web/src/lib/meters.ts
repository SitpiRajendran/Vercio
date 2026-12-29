import {
  BACKUP_HISTORY_DAYS,
  emptyCounts,
  type DiskUsageView,
  type EnvironmentVulnerabilitySummary,
  type HomeStat,
  type HomeStats,
} from '@vercio/shared'
import {
  lateProjects,
  newerVersion,
  projectIds,
  runningIn,
  sum,
  type Checks,
  type Place,
} from '@/lib/dashboard'
import { formatBytes, formatElapsed, formatRelative, plural } from '@/lib/format'
import { environmentStatus } from '@/lib/overview'
import { isReady } from '@/lib/pending'
import { countsLabel } from '@/lib/vulnerabilities'

export interface Meter {
  id: HomeStat
  label: string
  value: string
  detail: string
  /** De 0 à 1. */
  ratio: number
  alert: boolean
  /** Tout va bien : une coche remplace le chiffre. */
  done?: boolean
}

const NOTHING_DEPLOYED = 'Aucun conteneur déployé'

const unread = (
  meter: Pick<Meter, 'id' | 'label'>,
  data: null | undefined,
  detail = data === null ? 'Lecture impossible' : 'Lecture en cours',
): Meter => ({ ...meter, value: '–', ratio: 0, alert: data === null, detail })

const fraction = (part: number, total: number) => ({
  value: `${part}/${total}`,
  ratio: total ? part / total : 0,
})

const hasSevereFlaw = ({ fixable }: EnvironmentVulnerabilitySummary) =>
  fixable.critical > 0 || fixable.high > 0

export const isSafe = (summary: EnvironmentVulnerabilitySummary) =>
  !hasSevereFlaw(summary) && summary.scanned === summary.images

function securityMeter(_places: Place[], { vulnerabilities: data }: Checks): Meter {
  const meter = { id: 'security', label: 'Projets avec des failles graves' } as const
  if (!data) return unread(meter, data)
  if (!data.scanner.enabled) return unread(meter, undefined, 'Analyse désactivée')
  const { environments, scanner } = data
  if (!environments.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const projects = [...new Set(environments.map((item) => item.projectId))].map((id) =>
    environments.filter((item) => item.projectId === id),
  )
  const counts = {
    ...emptyCounts(),
    critical: sum(environments, (item) => item.fixable.critical),
    high: sum(environments, (item) => item.fixable.high),
  }
  const exposed = projects.filter((items) => items.some(hasSevereFlaw)).length
  const unseen = sum(environments, (item) => item.images - item.scanned)
  const done = !exposed && !unseen && !scanner.error
  return {
    ...meter,
    done,
    label: done
      ? 'Aucune faille grave à corriger'
      : exposed > 1
        ? exposed === projects.length
          ? 'Tous vos projets ont des failles graves'
          : meter.label
        : 'Projet avec des failles graves',
    value: String(exposed),
    ratio: exposed / projects.length,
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

const allVerified = (online: Place[], pending: Checks['pending']) =>
  online.every(({ env }) => {
    const update = pending.get(env.id)
    return update && update.check.status !== 'error'
  })

function updatesMeter(places: Place[], { pending, updates }: Checks): Meter {
  const meter = { id: 'updates', label: 'Projets à mettre à jour' } as const
  if (!updates) return unread(meter, updates)
  const online = places.filter(({ env }) => env.containers.length > 0)
  const total = projectIds(online).size
  if (!total) return unread(meter, undefined, NOTHING_DEPLOYED)
  const versions = updates.images.flatMap((item) => newerVersion(item) ?? [])
  const ready = online.filter(({ env }) => isReady(pending.get(env.id)))
  const late = lateProjects(places, updates, pending)
  const first = versions.find((version) => version.major) ?? versions[0]
  const verified =
    updates.enabled &&
    updates.checkedAt !== null &&
    allVerified(online, pending) &&
    updates.images.every((item) => item.status !== 'error')
  const done = verified && !late.size
  return {
    ...meter,
    done,
    label: done
      ? total > 1
        ? 'Tous vos projets sont à jour'
        : 'Votre projet est à jour'
      : late.size > 1
        ? late.size === total
          ? 'Tous vos projets sont à mettre à jour'
          : meter.label
        : 'Projet à mettre à jour',
    value: String(late.size),
    ratio: late.size / total,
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

function backupsMeter(places: Place[], { backups: data }: Checks): Meter {
  const meter = { id: 'backups', label: 'Sauvegardes' } as const
  if (!data) return unread(meter, data)
  const finished = data.runs.filter((run) => run.status !== 'running')
  if (!finished.length) {
    return unread(meter, undefined, `Aucune depuis ${BACKUP_HISTORY_DAYS} jours`)
  }
  const failing = places.some(({ env }) => env.lastBackup?.status === 'failed')
  const checked = data.lastVerification?.status
  const succeeded = finished.filter((run) => run.status === 'succeeded').length
  const alert = failing || checked === 'failed'
  const done = succeeded === finished.length && !alert
  return {
    ...meter,
    ...fraction(succeeded, finished.length),
    done,
    label: done
      ? finished.length > 1
        ? 'Toutes vos sauvegardes ont réussi'
        : 'Votre sauvegarde a réussi'
      : meter.label,
    alert,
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

function diskMeter(_places: Place[], { disks: data }: Checks): Meter {
  const meter = { id: 'disk', label: 'Disque occupé' } as const
  if (!data) return unread(meter, data)
  const [fullest] = [...data].sort((a, b) => occupied(b) - occupied(a))
  if (!fullest) return unread(meter, null)
  return {
    ...meter,
    label: fullest.level === 'ok' ? meter.label : 'Disque presque plein',
    value: `${Math.round(occupied(fullest) * 100)} %`,
    ratio: occupied(fullest),
    alert: fullest.level !== 'ok',
    detail: `${formatBytes(fullest.freeBytes)} libres sur ${formatBytes(fullest.totalBytes)}`,
  }
}

const deployed = (places: Place[]) => places.filter(({ env }) => env.containers.length > 0)

/** « Boutique », ou « Boutique et 2 autres ». */
function namesOf(names: string[]): string {
  const others = names.length - 1
  if (others < 1) return names[0] ?? ''
  return others > 1 ? `${names[0]} et ${others} autres` : `${names[0]} et un autre`
}

function criticalMeter(_places: Place[], { vulnerabilities }: Checks): Meter {
  const meter = { id: 'critical', label: 'Failles critiques' } as const
  if (!vulnerabilities) return unread(meter, vulnerabilities)
  const { environments, scanner } = vulnerabilities
  if (!scanner.enabled) return unread(meter, undefined, 'Analyse désactivée')
  if (!environments.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const touched = environments.filter((item) => item.fixable.critical > 0)
  const count = sum(touched, (item) => item.fixable.critical)
  const complete = environments.every((item) => item.scanned === item.images)
  const done = !count && complete && !scanner.error
  return {
    ...meter,
    done,
    label: done ? 'Aucune faille critique à corriger' : count > 1 ? meter.label : 'Faille critique',
    value: String(count),
    ratio: touched.length / environments.length,
    alert: count > 0 || scanner.error !== null,
    detail: count
      ? namesOf([...new Set(touched.map((item) => item.projectName))])
      : scanner.error
        ? 'Analyse en erreur'
        : complete
          ? 'Analyse chaque jour'
          : 'Analyse incomplète',
  }
}

function readyMeter(places: Place[], { pending, dockerError }: Checks): Meter {
  const meter = { id: 'ready', label: 'Versions à déployer' } as const
  if (dockerError) return unread(meter, null)
  const online = deployed(places)
  if (!online.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const checked = online.filter(({ env }) => pending.has(env.id))
  if (!checked.length) return unread(meter, undefined, 'Non vérifié')
  const ready = checked.filter(({ env }) => isReady(pending.get(env.id)))
  const done = !ready.length && allVerified(online, pending)
  return {
    ...meter,
    done,
    label: done ? 'Tout est déployé' : ready.length > 1 ? meter.label : 'Version à déployer',
    value: String(ready.length),
    ratio: ready.length / checked.length,
    alert: false,
    detail: ready.length
      ? namesOf(ready.map(({ name }) => name))
      : done
        ? 'Aucune version en attente'
        : 'Vérification incomplète',
  }
}

function projectsMeter(places: Place[], { dockerError }: Checks): Meter {
  const meter = { id: 'projects', label: 'Projets en ligne' } as const
  if (dockerError) return unread(meter, null)
  const online = deployed(places)
  if (!online.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const offline = online.filter(({ env }) =>
    ['error', 'stopped'].includes(environmentStatus(env).tone),
  )
  const total = projectIds(online).size
  const present = total - projectIds(offline).size
  const containers = sum(online, ({ env }) => runningIn(env))
  const done = present === total
  return {
    ...meter,
    ...fraction(present, total),
    done,
    label: done
      ? total > 1
        ? 'Tous vos projets sont en ligne'
        : 'Votre projet est en ligne'
      : present
        ? meter.label
        : 'Aucun projet en ligne',
    alert: offline.some(({ env }) => environmentStatus(env).tone === 'error'),
    detail: done
      ? `${total} projet${plural(total)}, ${containers} conteneur${plural(containers)}`
      : present
        ? `Tous sauf ${namesOf(offline.map(({ name }) => name))}`
        : namesOf(offline.map(({ name }) => name)),
  }
}

function containersMeter(places: Place[], { dockerError }: Checks): Meter {
  const meter = { id: 'containers', label: 'Conteneurs en marche' } as const
  if (dockerError) return unread(meter, null)
  const containers = places.flatMap(({ env }) => env.containers)
  if (!containers.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const running = sum(places, ({ env }) => runningIn(env))
  const stopped = containers.length - running
  return {
    ...meter,
    ...fraction(running, containers.length),
    done: !stopped,
    label: stopped
      ? running
        ? meter.label
        : 'Aucun conteneur en marche'
      : running > 1
        ? 'Tous vos conteneurs tournent'
        : 'Votre conteneur tourne',
    alert: false,
    detail: stopped ? (stopped > 1 ? `${stopped} arrêtés` : 'Un arrêté') : `${running} en marche`,
  }
}

function incidentsMeter(places: Place[], { dockerError }: Checks): Meter {
  const meter = { id: 'incidents', label: 'Pannes en cours' } as const
  if (dockerError) return unread(meter, null)
  const touched = places.filter(({ env }) => env.incidents.length > 0)
  const count = sum(touched, ({ env }) => env.incidents.length)
  return {
    ...meter,
    done: !count,
    label: count > 1 ? meter.label : count ? 'Panne en cours' : 'Aucune panne en cours',
    value: String(count),
    ratio: places.length ? touched.length / places.length : 0,
    alert: count > 0,
    detail: count ? namesOf(touched.map(({ name }) => name)) : 'Rien à signaler',
  }
}

function saturationMeter(places: Place[]): Meter {
  const alerts = places.flatMap(({ env }) => env.alerts)
  const services = places.flatMap(({ name, env }) =>
    [...new Set(env.alerts.map((alert) => alert.service))].map((service) => `${name} · ${service}`),
  )
  const total = sum(places, ({ env }) => env.containers.length)
  return {
    id: 'saturation',
    done: !services.length,
    label:
      services.length > 1
        ? 'Services saturés'
        : services.length
          ? 'Service saturé'
          : 'Aucune saturation signalée',
    value: String(services.length),
    ratio: total ? services.length / total : 0,
    alert: alerts.some((alert) => alert.active),
    detail: services.length ? namesOf(services) : 'Processeur et mémoire, sur 24 h',
  }
}

function deploymentsMeter(places: Place[]): Meter {
  const meter = { id: 'deployments', label: 'Derniers déploiements réussis' } as const
  const finished = places.filter(({ env }) => env.lastDeployment?.finishedAt)
  if (!finished.length) return unread(meter, undefined, 'Aucun déploiement')
  const failed = finished.filter(({ env }) => env.lastDeployment!.status !== 'succeeded')
  return {
    ...meter,
    ...fraction(finished.length - failed.length, finished.length),
    done: !failed.length,
    label: failed.length
      ? meter.label
      : finished.length > 1
        ? 'Vos derniers déploiements ont réussi'
        : 'Votre dernier déploiement a réussi',
    alert: failed.length > 0,
    detail: failed.length ? `Tous sauf ${namesOf(failed.map(({ name }) => name))}` : 'Aucun échec',
  }
}

function lastDeploymentMeter(places: Place[]): Meter {
  const meter = { id: 'last-deployment', label: 'Dernier déploiement' } as const
  const [latest] = places
    .flatMap(({ name, env }) => {
      const { finishedAt, status } = env.lastDeployment ?? {}
      return finishedAt ? [{ name, finishedAt, failed: status !== 'succeeded' }] : []
    })
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
  if (!latest) return unread(meter, undefined, 'Aucun déploiement')
  return {
    ...meter,
    value: formatElapsed(latest.finishedAt),
    ratio: 0,
    alert: latest.failed,
    detail: latest.failed ? `${latest.name}, échoué` : latest.name,
  }
}

function unprotectedMeter(places: Place[], { dockerError }: Checks): Meter {
  const meter = { id: 'unprotected', label: 'Projets jamais sauvegardés' } as const
  if (dockerError) return unread(meter, null)
  const online = deployed(places)
  if (!online.length) return unread(meter, undefined, NOTHING_DEPLOYED)
  const forgotten = online.filter(({ env }) => !env.lastBackup)
  const count = projectIds(forgotten).size
  const total = projectIds(online).size
  const done = online.every(({ env }) => env.lastBackup?.status === 'succeeded')
  return {
    ...meter,
    done,
    label: done
      ? total > 1
        ? 'Tous vos projets sont sauvegardés'
        : 'Votre projet est sauvegardé'
      : count > 1
        ? count === total
          ? 'Aucun projet n’est sauvegardé'
          : meter.label
        : 'Projet jamais sauvegardé',
    value: String(count),
    ratio: count / total,
    alert: false,
    detail: count ? namesOf(forgotten.map(({ name }) => name)) : 'Aucun oubli',
  }
}

function backupSizeMeter(_places: Place[], { backups }: Checks): Meter {
  const meter = { id: 'backup-size', label: 'Taille des sauvegardes' } as const
  if (!backups) return unread(meter, backups)
  return {
    ...meter,
    value: formatBytes(
      sum(backups.runs, (run) => run.sizeBytes),
      0,
    ),
    ratio: 0,
    alert: false,
    detail: `Sur ${BACKUP_HISTORY_DAYS} jours`,
  }
}

const NEARLY_FULL = 0.9

const share = (ratio: number) => ({
  value: `${Math.round(ratio * 100)} %`,
  ratio,
  alert: ratio >= NEARLY_FULL,
})

function cpuMeter(_places: Place[], { usage, docker }: Checks): Meter {
  const meter = { id: 'cpu', label: 'Processeur' } as const
  if (!usage || !docker) return unread(meter, usage === null || docker === null ? null : undefined)
  const percent = sum([...usage.values()], (item) => item.cpuPercent ?? 0)
  const load = share(percent / 100 / docker.cpus)
  return {
    ...meter,
    ...load,
    label: load.alert ? 'Processeur presque saturé' : meter.label,
    detail: docker.cpus > 1 ? `Vos projets, sur ${docker.cpus} cœurs` : 'Vos projets, sur un cœur',
  }
}

function memoryMeter(_places: Place[], { usage, docker }: Checks): Meter {
  const meter = { id: 'memory', label: 'Mémoire' } as const
  if (!usage || !docker) return unread(meter, usage === null || docker === null ? null : undefined)
  const used = sum([...usage.values()], (item) => item.memoryBytes)
  const load = share(used / docker.memoryBytes)
  return {
    ...meter,
    ...load,
    label: load.alert ? 'Mémoire presque pleine' : meter.label,
    detail: `Vos projets : ${formatBytes(used)} sur ${formatBytes(docker.memoryBytes)}`,
  }
}

const METERS: Record<HomeStat, (places: Place[], checks: Checks) => Meter> = {
  security: securityMeter,
  critical: criticalMeter,
  updates: updatesMeter,
  ready: readyMeter,
  projects: projectsMeter,
  containers: containersMeter,
  incidents: incidentsMeter,
  saturation: saturationMeter,
  deployments: deploymentsMeter,
  'last-deployment': lastDeploymentMeter,
  backups: backupsMeter,
  unprotected: unprotectedMeter,
  'backup-size': backupSizeMeter,
  disk: diskMeter,
  cpu: cpuMeter,
  memory: memoryMeter,
}

export const metersOf = (stats: HomeStats, places: Place[], checks: Checks): Meter[] =>
  stats.flatMap((stat) => (stat ? METERS[stat](places, checks) : []))
