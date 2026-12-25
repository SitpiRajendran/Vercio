import { z } from 'zod'

// --- Mises à jour des images tierces (postgres, redis…) et du moteur Docker -----------------

/** Image d'un service, décomposée comme le fait Docker (`postgres:16` → docker.io/library/postgres:16). */
export interface ImageReference {
  /** Hôte du registry : `docker.io`, `ghcr.io`, `registry.example.com:5000`. */
  registry: string
  /** Chemin dans le registry : `library/postgres`, `groupe/app`. */
  repository: string
  tag: string
}

/** Référence d'image Docker → registry, chemin, tag ; null si épinglée par digest ou invalide. */
export function resolveImageReference(image: string): ImageReference | null {
  const value = image.trim()
  if (!value || value.includes('@') || /\s/.test(value)) return null
  const slash = value.indexOf('/')
  const first = slash === -1 ? '' : value.slice(0, slash)
  const hasRegistry =
    first !== '' && (first.includes('.') || first.includes(':') || first === 'localhost')
  let registry = hasRegistry ? first : 'docker.io'
  let rest = hasRegistry ? value.slice(slash + 1) : value
  const colon = rest.lastIndexOf(':')
  let tag = 'latest'
  if (colon > rest.lastIndexOf('/')) {
    tag = rest.slice(colon + 1)
    rest = rest.slice(0, colon)
  }
  if (!rest || !tag) return null
  if (registry === 'index.docker.io' || registry === 'registry-1.docker.io') registry = 'docker.io'
  const repository = registry === 'docker.io' && !rest.includes('/') ? `library/${rest}` : rest
  return { registry, repository: repository.toLowerCase(), tag }
}

/** Nom court affiché : `postgres`, `ghcr.io/org/app`. */
export function imageName(reference: Pick<ImageReference, 'registry' | 'repository'>): string {
  if (reference.registry !== 'docker.io') return `${reference.registry}/${reference.repository}`
  return reference.repository.replace(/^library\//, '')
}

/** Tag versionné : `16.4-alpine` → [16, 4] + `-alpine` ; null pour `latest`, `alpine`… */
export function parseVersionTag(
  tag: string,
): { prefix: string; numbers: number[]; suffix: string } | null {
  const match = /^(v?)(\d+(?:\.\d+)*)(.*)$/.exec(tag)
  if (!match) return null
  const numbers = match[2]!.split('.').map(Number)
  if (numbers.some((value) => !Number.isSafeInteger(value))) return null
  return { prefix: match[1]!, numbers, suffix: match[3]! }
}

function compareNumbers(left: number[], right: number[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0)
    if (delta) return delta
  }
  return 0
}

/**
 * Versions plus récentes de même forme que `tag` (même nombre de chiffres, même suffixe :
 * `16-alpine` → `17-alpine`, jamais `17beta1` ni `17-bookworm`).
 * `minor` : la plus récente de la même version majeure ; `major` : la plus récente au-delà.
 */
export function newerTags(
  tag: string,
  tags: string[],
): { minor: string | null; major: string | null } {
  const current = parseVersionTag(tag)
  if (!current) return { minor: null, major: null }
  let minor: { tag: string; numbers: number[] } | null = null
  let major: { tag: string; numbers: number[] } | null = null
  for (const candidate of tags) {
    const parsed = parseVersionTag(candidate)
    if (
      !parsed ||
      parsed.prefix !== current.prefix ||
      parsed.suffix !== current.suffix ||
      parsed.numbers.length !== current.numbers.length ||
      compareNumbers(parsed.numbers, current.numbers) <= 0
    ) {
      continue
    }
    const best = parsed.numbers[0] === current.numbers[0] ? minor : major
    if (best && compareNumbers(parsed.numbers, best.numbers) <= 0) continue
    const entry = { tag: candidate, numbers: parsed.numbers }
    if (parsed.numbers[0] === current.numbers[0]) minor = entry
    else major = entry
  }
  return { minor: minor?.tag ?? null, major: major?.tag ?? null }
}

/**
 * Image tierce d'un environnement (service non suivi par Vercio : postgres, redis, adminer…).
 * `rebuilt` : le registry propose une image plus récente pour le même tag (correctifs) ; un
 * redéploiement la télécharge.
 */
export interface ImageUpdate {
  projectId: string
  projectSlug: string
  projectName: string
  environmentId: string
  environmentSlug: string
  environmentName: string
  services: string[]
  /** Telle qu'écrite dans le fichier Compose : `postgres:16-alpine`. */
  image: string
  status: 'up_to_date' | 'rebuilt' | 'local' | 'error'
  /** Versions plus récentes de même forme, à choisir en modifiant le tag. */
  newer: { minor: string | null; major: string | null }
  /** Versions plus récentes mises en sourdine jusqu'à cette date (ni affichées ni notifiées). */
  newerSnoozedUntil: string | null
  currentDigest: string | null
  latestDigest: string | null
  /** Explication : erreur du registry, image construite sur l'hôte… */
  message: string | null
}

/** Version du moteur Docker de l'hôte comparée à la dernière version stable publiée. */
export interface DockerEngineUpdate {
  current: string | null
  latest: string | null
  status: 'up_to_date' | 'available' | 'unknown'
  message: string | null
}

export interface ImageUpdatesView {
  checkedAt: string | null
  checking: boolean
  /** Vérification désactivée (VERCIO_UPDATE_CHECK=false : pas d'accès sortant). */
  enabled: boolean
  images: ImageUpdate[]
  docker: DockerEngineUpdate | null
}

/** Résumé pour un environnement (carte du projet). */
export function imageUpdateSummary(images: ImageUpdate[]): {
  rebuilt: ImageUpdate[]
  newer: ImageUpdate[]
} {
  return {
    rebuilt: images.filter((item) => item.status === 'rebuilt'),
    newer: images.filter((item) => item.newer.minor || item.newer.major),
  }
}

/** Version Docker la plus récente d'une liste (`29.10.0`), versions de test exclues. */
export function latestDockerVersion(versions: string[]): string | null {
  let best: number[] | null = null
  let label: string | null = null
  for (const version of versions) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) continue
    const numbers = version.split('.').map(Number)
    if (!best || compareNumbers(numbers, best) > 0) {
      best = numbers
      label = version
    }
  }
  return label
}

/** `28.3.2` < `29.10.0` ; null si l'une des versions n'est pas lisible (Docker Desktop…). */
export function compareDockerVersions(a: string, b: string): number | null {
  const parse = (value: string) => /^v?(\d+)\.(\d+)\.(\d+)/.exec(value)?.slice(1).map(Number)
  const left = parse(a)
  const right = parse(b)
  if (!left || !right) return null
  return compareNumbers(left, right)
}

// --- Mise à jour du moteur Docker depuis Vercio ----------------------------------------------

export type DockerUpgradePhase =
  | 'starting'
  | 'upgrading'
  | 'restarting'
  | 'checking'
  | 'rolling_back'
  | 'done'
  | 'rolled_back'
  | 'failed'

export const DOCKER_UPGRADE_FINISHED: DockerUpgradePhase[] = ['done', 'rolled_back', 'failed']

/** Mise à jour (ou retour arrière) du moteur Docker, exécutée sur l'hôte par systemd. */
export interface DockerUpgradeRun {
  action: 'upgrade' | 'rollback'
  phase: DockerUpgradePhase
  /** Version du moteur au départ. */
  from: string | null
  /** Version visée (mise à jour) ou réinstallée (retour arrière), si connue. */
  to: string | null
  message: string | null
  startedAt: string
  finishedAt: string | null
  /** Fin du journal de l'hôte (apt, dnf, systemctl), en cas d'échec. */
  log: string | null
}

export interface DockerEngineStatus {
  /** Mise à jour possible depuis Vercio ; sinon `reason` dit pourquoi et quoi faire. */
  supported: boolean
  reason: string | null
  packageManager: 'apt' | 'dnf' | 'yum' | null
  /** Paquets Docker installés et leur version exacte. */
  packages: Record<string, string>
  /** Versions d'avant la dernière mise à jour : « Revenir à la version précédente ». */
  previous: { version: string | null; packages: Record<string, string> } | null
  /** Option live-restore du démon ; null si inconnue. */
  liveRestore: boolean | null
  run: DockerUpgradeRun | null
  probedAt: string | null
}

// --- Mise en sourdine des versions plus récentes -------------------------------------------

export const IMAGE_SNOOZE_DURATIONS = {
  '1w': { label: '1 semaine', days: 7 },
  '1m': { label: '1 mois', days: 30 },
  '3m': { label: '3 mois', days: 91 },
  '6m': { label: '6 mois', days: 182 },
  '1y': { label: '1 an', days: 365 },
} as const
export type ImageSnoozeDuration = keyof typeof IMAGE_SNOOZE_DURATIONS

/** Sourdine d'une image d'un environnement ; `duration: null` la lève. */
export const imageSnoozeSchema = z.object({
  environmentId: z.uuid(),
  image: z.string().trim().min(1).max(300),
  duration: z.enum(['1w', '1m', '3m', '6m', '1y']).nullable(),
})
export type ImageSnoozeInput = z.infer<typeof imageSnoozeSchema>
