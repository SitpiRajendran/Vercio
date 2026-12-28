import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ConfigurationChanges, EnvironmentView, ProjectView } from '@vercio/shared'
import { api } from '@/lib/api'

export function useDeploymentPreview(
  project: Pick<ProjectView, 'id' | 'updatedAt'>,
  environment: EnvironmentView,
  chosen: Record<string, string> = {},
) {
  const state = JSON.stringify([
    project.updatedAt,
    environment.current?.id,
    environment.lastDeployment?.status,
    environment.sources,
    environment.publishedPorts,
    chosen,
  ])
  return useQuery({
    queryKey: ['projects', project.id, 'preview', environment.id, state],
    queryFn: () => api.deployments.preview(project.id, environment.id, chosen),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

export const countChanges = (changes: ConfigurationChanges): number =>
  changes.services.length + changes.sections.length + (changes.variables?.length ?? 0)
