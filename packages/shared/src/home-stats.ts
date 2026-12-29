import { z } from 'zod'

export const HOME_STATS = [
  'security',
  'critical',
  'updates',
  'ready',
  'projects',
  'containers',
  'incidents',
  'saturation',
  'deployments',
  'last-deployment',
  'backups',
  'unprotected',
  'backup-size',
  'disk',
  'cpu',
  'memory',
] as const
export type HomeStat = (typeof HOME_STATS)[number]

export const HOME_STAT_SLOTS = 4

/** Statistiques du bandeau d'accueil, de haut en bas ; null : emplacement vide. */
export const homeStatsSchema = z
  .array(z.enum(HOME_STATS).nullable())
  .length(HOME_STAT_SLOTS)
  .refine((stats) => {
    const chosen = stats.filter((stat) => stat !== null)
    return new Set(chosen).size === chosen.length
  }, 'Une statistique ne peut occuper qu’un emplacement')
export type HomeStats = z.infer<typeof homeStatsSchema>

export const DEFAULT_HOME_STATS: HomeStats = ['security', 'updates', 'backups', 'disk']
