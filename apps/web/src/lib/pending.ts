import { useQueries } from '@tanstack/react-query'
import type {
  CommitInfo,
  EnvironmentUpdateCheck,
  OverviewEnvironment,
  OverviewProject,
} from '@vercio/shared'
import { api } from '@/lib/api'
import { deployedCommit, pendingCommits } from '@/lib/commits'

export interface PendingUpdate {
  check: EnvironmentUpdateCheck
  commits: CommitInfo[]
  truncated: boolean
  /** Les images qui attendent sont celles que Vercio vient de refuser. */
  refused: boolean
}

export const isDeploying = (env: OverviewEnvironment) =>
  env.lastDeployment?.status === 'queued' || env.lastDeployment?.status === 'running'

export const isReady = (pending: PendingUpdate | undefined): pending is PendingUpdate =>
  pending?.check.status === 'available' && !pending.refused

export function rebuiltImages(check: EnvironmentUpdateCheck | undefined): string[] {
  return (check?.images ?? []).filter((item) => item.status === 'rebuilt').map((item) => item.image)
}

export function usePendingUpdates(
  projects: OverviewProject[],
  enabled: boolean,
): Map<string, PendingUpdate> {
  const targets = projects.flatMap((project) =>
    project.environments.map((env) => ({ projectId: project.id, env })),
  )
  const checks = useQueries({
    queries: targets.map(({ projectId, env }) => ({
      queryKey: ['update-check', env.id, env.current?.id ?? null],
      queryFn: () => api.deployments.updateCheck(projectId, env.id),
      enabled: enabled && env.containers.length > 0 && !isDeploying(env),
      staleTime: 60_000,
      refetchInterval: 120_000,
      retry: false,
    })),
  })

  const sources = targets.flatMap(({ projectId, env }, index) =>
    checks[index]?.data?.status === 'available' && env.current
      ? Object.entries(env.current.versions).map(([sourceId, version]) => ({
          projectId,
          envId: env.id,
          sourceId,
          version,
        }))
      : [],
  )
  const choices = useQueries({
    queries: sources.map(({ projectId, sourceId, version }) => ({
      queryKey: ['projects', projectId, 'versions', sourceId, version.branch],
      queryFn: () => api.projects.versions(projectId, sourceId, version.branch),
      enabled,
      staleTime: 60_000,
      retry: false,
    })),
  })

  return new Map(
    targets.flatMap(({ env }, index) => {
      const check = checks[index]?.data
      if (!check) return []
      const pending = sources.flatMap((source, position) => {
        const data = choices[position]?.data
        return source.envId === env.id && data
          ? [pendingCommits(data, source.version.commit?.sha)]
          : []
      })
      const commits = pending.flatMap((item) => item.commits)
      const refusedSha = env.refused && deployedCommit(env.refused)?.sha
      return [
        [
          env.id,
          {
            check,
            commits,
            truncated: pending.some((item) => item.truncated),
            refused: Boolean(refusedSha) && commits[0]?.sha === refusedSha,
          },
        ] as const,
      ]
    }),
  )
}
