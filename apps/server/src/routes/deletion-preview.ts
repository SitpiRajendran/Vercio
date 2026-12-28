import { and, count, eq, inArray, isNull, or } from 'drizzle-orm'
import { composeProjectName, type DeletionPreview } from '@vercio/shared'
import type { Database } from '../db/client.js'
import {
  backupDestinations,
  backups,
  deployments,
  envVariables,
  type environments,
  type projects,
} from '../db/schema.js'
import type { DeploymentEngine } from '../deploy/engine.js'
import type { HostDriver } from '../docker/host-driver.js'

const ANONYMOUS_VOLUME = /^[0-9a-f]{64}$/

export async function deletionPreview(
  { db, host, engine }: { db: Database; host: HostDriver; engine: DeploymentEngine },
  project: typeof projects.$inferSelect,
  targets: (typeof environments.$inferSelect)[],
  wholeProject: boolean,
): Promise<DeletionPreview> {
  const ids = targets.map((env) => env.id)
  const [variableRows, deploymentRows, backupRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(envVariables)
      .where(
        and(
          eq(envVariables.projectId, project.id),
          or(
            inArray(envVariables.environmentId, ids),
            wholeProject ? isNull(envVariables.environmentId) : undefined,
          ),
        ),
      ),
    db.select({ total: count() }).from(deployments).where(inArray(deployments.environmentId, ids)),
    db
      .select({ destination: backupDestinations.name })
      .from(backups)
      .innerJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(
        and(inArray(backups.environmentId, ids), inArray(backups.status, ['succeeded', 'partial'])),
      ),
  ])

  const containers: string[] = []
  const volumes = new Set(
    targets.flatMap((env) => Object.values(env.volumeMap as Record<string, string>)),
  )
  let dockerError: string | null = null
  try {
    for (const env of targets) {
      for (const container of await host.listContainers(
        composeProjectName(project.slug, env.slug),
      )) {
        containers.push(container.name)
        const details = await host.containerDetails(container.id)
        for (const mount of details?.mounts ?? []) {
          if (mount.type === 'volume' && mount.source) volumes.add(mount.source)
        }
      }
    }
  } catch (error) {
    dockerError = `Docker injoignable : ${error instanceof Error ? error.message : String(error)}`
  }
  const folders = await Promise.all(
    targets.map((env) => engine.environmentFiles(project.slug, env.slug)),
  )
  const named = [...volumes].filter((name) => !ANONYMOUS_VOLUME.test(name))
  return {
    containers: containers.sort(),
    variables: variableRows[0]!.total,
    deployments: deploymentRows[0]!.total,
    folders: [...new Set(folders.flat())].sort(),
    volumes: named.sort(),
    anonymousVolumes: volumes.size - named.length,
    backups: {
      count: backupRows.length,
      destinations: [...new Set(backupRows.map((row) => row.destination))].sort(),
    },
    dockerError,
  }
}
