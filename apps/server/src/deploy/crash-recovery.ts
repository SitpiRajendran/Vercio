import { and, desc, eq, gt, inArray, isNotNull, lt, ne, or } from 'drizzle-orm'
import { parse } from 'yaml'
import { autoRollbackSchema, type AutoRollbackSettings } from '@vercio/shared'
import type { Database } from '../db/client.js'
import { deployments, environments } from '../db/schema.js'

type DeploymentRow = typeof deployments.$inferSelect

export interface Crash {
  environmentId: string
  /** Déploiement qui a créé le conteneur (étiquette `vercio.deployment`). */
  deploymentId: string
  service: string
  containerId: string
  at: number
  /** « tué (code 137 …) » : repris dans le journal et la notification. */
  detail: string
}

export interface CrashRollback {
  environmentId: string
  deploymentId: string
  service: string
  reason: string
}

/** Ce qui fait tourner un service dans une version : son image suivie et sa définition Compose. */
function serviceVersion(row: DeploymentRow, service: string): string | null {
  const compose = parse(row.composeRendered ?? '') as {
    services?: Record<string, unknown>
  } | null
  const definition = compose?.services?.[service]
  if (!definition) return null
  return JSON.stringify([(row.digests as Record<string, string>)[service], definition])
}

/**
 * Version à remettre si `service` plante : celle d'avant, quand elle change ce service.
 * Rien après un retour, automatique ou manuel : Vercio ne remonte pas l'historique de proche en
 * proche, et ne défait pas un choix fait à la main. Rien non plus si un déploiement plus récent
 * est en ligne ou attend son tour.
 */
export async function crashRollbackTarget(
  db: Database,
  deploymentId: string,
  service: string,
): Promise<{ online: DeploymentRow; previous: DeploymentRow } | null> {
  const [online] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.id, deploymentId))
    .limit(1)
  if (online?.status !== 'succeeded' || online.crashedAt) return null
  if (online.trigger === 'rollback' || online.trigger === 'auto_rollback') return null
  const [newer] = await db
    .select({ id: deployments.id })
    .from(deployments)
    .where(
      and(
        eq(deployments.environmentId, online.environmentId),
        ne(deployments.id, online.id),
        inArray(deployments.status, ['queued', 'running', 'succeeded']),
        gt(deployments.createdAt, online.createdAt),
      ),
    )
    .limit(1)
  if (newer) return null
  const [previous] = await db
    .select()
    .from(deployments)
    .where(
      and(
        eq(deployments.environmentId, online.environmentId),
        eq(deployments.status, 'succeeded'),
        isNotNull(deployments.composeRendered),
        or(
          ne(deployments.digests, online.digests),
          ne(deployments.composeRendered, online.composeRendered ?? ''),
        ),
        lt(deployments.createdAt, online.createdAt),
      ),
    )
    .orderBy(desc(deployments.createdAt))
    .limit(1)
  if (!previous) return null
  const [now, before] = [serviceVersion(online, service), serviceVersion(previous, service)]
  return now && before && now !== before ? { online, previous } : null
}

/** Décide, à chaque plantage d'un service en ligne, s'il faut remettre la version d'avant. */
export class CrashRecovery {
  readonly #crashes = new Map<string, number[]>()

  constructor(
    private readonly db: Database,
    private readonly engine: { rollbackAfterCrash(rollback: CrashRollback): void },
  ) {}

  async crashed(crash: Crash): Promise<void> {
    const settings = await this.settings(crash.environmentId)
    if (!settings) return
    const crashes = this.record(crash, settings.afterRestarts.minutes)
    const target = await crashRollbackTarget(this.db, crash.deploymentId, crash.service)
    if (!target?.online.finishedAt) return
    const reason = this.reason(crash, crashes, target.online.finishedAt.getTime(), settings)
    if (!reason) return
    this.#crashes.delete(crash.containerId)
    this.engine.rollbackAfterCrash({
      environmentId: crash.environmentId,
      deploymentId: target.online.id,
      service: crash.service,
      reason,
    })
  }

  private async settings(environmentId: string): Promise<AutoRollbackSettings | null> {
    const [row] = await this.db
      .select({ autoRollback: environments.autoRollback })
      .from(environments)
      .where(eq(environments.id, environmentId))
      .limit(1)
    return row ? autoRollbackSchema.parse(row.autoRollback) : null
  }

  private record(crash: Crash, windowMinutes: number): number {
    const since = crash.at - windowMinutes * 60_000
    const recent = (this.#crashes.get(crash.containerId) ?? []).filter((at) => at > since)
    this.#crashes.set(crash.containerId, [...recent, crash.at])
    return recent.length + 1
  }

  private reason(
    crash: Crash,
    crashes: number,
    onlineSince: number,
    { afterDeploy, afterRestarts }: AutoRollbackSettings,
  ): string | null {
    if (afterDeploy.enabled && crash.at - onlineSince <= afterDeploy.minutes * 60_000) {
      return `${crash.service} a planté moins de ${afterDeploy.minutes} min après la mise en ligne : ${crash.detail}`
    }
    if (afterRestarts.enabled && crashes > afterRestarts.restarts) {
      return `${crash.service} plante encore après ${afterRestarts.restarts} redémarrage(s) en moins de ${afterRestarts.minutes} min : ${crash.detail}`
    }
    return null
  }
}
