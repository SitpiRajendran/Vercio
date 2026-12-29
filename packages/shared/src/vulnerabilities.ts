import { z } from 'zod'

// --- Failles connues des images en service (analyse Trivy) ----------------------------------

export const VULN_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const
export type VulnSeverity = (typeof VULN_SEVERITIES)[number]

export const VULN_SEVERITY_LABELS: Record<VulnSeverity, string> = {
  CRITICAL: 'Critique',
  HIGH: 'Haute',
  MEDIUM: 'Moyenne',
  LOW: 'Faible',
  UNKNOWN: 'Inconnue',
}

/**
 * Où se trouve le paquet : `os` (système de l'image), `app` (dépendances de l'application :
 * node_modules, pip…), `tool` (outils livrés avec l'image de base : npm, corepack, yarn).
 */
export type VulnKind = 'os' | 'app' | 'tool'

export interface Vulnerability {
  id: string
  pkg: string
  installed: string
  /** Version qui corrige ; null : pas encore de correctif. */
  fixed: string | null
  severity: VulnSeverity
  title: string | null
  url: string | null
  kind: VulnKind
  /** Fichier où le paquet a été trouvé (`app/node_modules/next/package.json`), si connu. */
  path: string | null
}

export interface SeverityCounts {
  critical: number
  high: number
  medium: number
  low: number
  unknown: number
}

/** Ce que l'analyse a pu voir de l'image. */
export interface ImageCoverage {
  os: { family: string; name: string; eosl: boolean } | null
  osPackages: number
  /** Dépendances de l'application, par type (`node-pkg` : 412). */
  app: { type: string; packages: number }[]
  /** Paquets des outils de l'image de base (npm, corepack…), hors application. */
  toolPackages: number
}

/**
 * Lecture d'une image :
 * - `full` : système et dépendances de l'application analysés ;
 * - `system_only` : système analysé, aucune dépendance de l'application trouvée (code compilé,
 *   front servi par nginx…) : ses failles éventuelles ne sont PAS visibles ;
 * - `nothing` : rien d'analysable (image vide, système inconnu).
 */
export type ImageVisibility = 'full' | 'system_only' | 'nothing'

export type ImageScanState = 'pending' | 'scanning' | 'done' | 'failed'

/** Risque accepté sur une faille, pour un dépôt d'images, jusqu'à une date. */
export interface VulnerabilityIgnore {
  id: string
  repository: string
  vulnerabilityId: string
  reason: string
  expiresAt: string
  createdBy: string | null
  createdAt: string
}

export interface EnvironmentImageScan {
  services: string[]
  /** Image en service (`postgres:16-alpine`, `registry/app@sha256:…`). */
  image: string
  /** Dépôt (`docker.io/library/postgres`) : portée des risques acceptés. */
  repository: string
  /** Image construite par vos sources (suivie par Vercio). */
  tracked: boolean
  imageId: string
  state: ImageScanState
  scannedAt: string | null
  error: string | null
  coverage: ImageCoverage | null
  visibility: ImageVisibility | null
  /** Failles non acceptées. */
  counts: SeverityCounts
  /** Dont corrigeables (une version corrige). */
  fixable: SeverityCounts
  vulnerabilities: (Vulnerability & { ignore: VulnerabilityIgnore | null })[]
}

export interface ScannerStatus {
  enabled: boolean
  trivyVersion: string
  /** Date de la base des failles (mise à jour chaque jour). */
  databaseUpdatedAt: string | null
  /** Dernière erreur (base non téléchargée, Docker…). */
  error: string | null
  /** Analyses en attente ou en cours. */
  queued: number
}

export interface EnvironmentVulnerabilities {
  scanner: ScannerStatus
  /** Refuser un déploiement dont une image a une faille critique corrigeable. */
  blockCritical: boolean
  images: EnvironmentImageScan[]
}

/** Résumé par environnement (carte du projet, vue d'ensemble). */
export interface EnvironmentVulnerabilitySummary {
  projectId: string
  projectSlug: string
  projectName: string
  environmentId: string
  environmentSlug: string
  environmentName: string
  images: number
  scanned: number
  failed: number
  /** Images construites par vos sources dont le code n'est pas visible. */
  hidden: number
  counts: SeverityCounts
  fixable: SeverityCounts
}

export interface VulnerabilityOverview {
  scanner: ScannerStatus
  environments: EnvironmentVulnerabilitySummary[]
}

export const VULN_IGNORE_DURATIONS = {
  '1m': { label: '1 mois', days: 30 },
  '3m': { label: '3 mois', days: 91 },
  '6m': { label: '6 mois', days: 182 },
  '1y': { label: '1 an', days: 365 },
} as const
export type VulnIgnoreDuration = keyof typeof VULN_IGNORE_DURATIONS

export const VULN_IGNORE_REASONS = {
  not_applicable: 'Non applicable à notre système ou à notre configuration',
  not_used: 'Fonction concernée non utilisée',
  not_exposed: 'Service non exposé',
  mitigated: 'Déjà protégé autrement (pare-feu, proxy…)',
  planned: 'Correction prévue plus tard',
} as const
export type VulnIgnoreReason = keyof typeof VULN_IGNORE_REASONS

export const vulnerabilityIgnoreSchema = z.object({
  repository: z.string().trim().min(1).max(300),
  vulnerabilityId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{2,80}$/, { message: 'Identifiant de faille invalide' }),
  reason: z.string().trim().min(3, { message: 'Motif requis' }).max(500),
  duration: z.enum(['1m', '3m', '6m', '1y']),
})
export type VulnerabilityIgnoreInput = z.infer<typeof vulnerabilityIgnoreSchema>

export const vulnerabilityPolicySchema = z.object({ blockCritical: z.boolean() })

export function emptyCounts(): SeverityCounts {
  return { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 }
}

/** Dépôt d'une image, sans tag ni digest : `postgres:16` → `docker.io/library/postgres`. */
export function imageRepository(image: string): string {
  let rest = image.trim()
  const at = rest.indexOf('@')
  if (at !== -1) rest = rest.slice(0, at)
  const colon = rest.lastIndexOf(':')
  if (colon > rest.lastIndexOf('/')) rest = rest.slice(0, colon)
  const slash = rest.indexOf('/')
  const first = slash === -1 ? '' : rest.slice(0, slash)
  const hasRegistry =
    first !== '' && (first.includes('.') || first.includes(':') || first === 'localhost')
  if (hasRegistry) return rest.toLowerCase()
  return `docker.io/${rest.includes('/') ? rest : `library/${rest}`}`.toLowerCase()
}
