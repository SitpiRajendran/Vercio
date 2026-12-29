import type { HomeStats, OverviewProject } from '@vercio/shared'
import { useWorkbench } from '@/components/workbench/workbench'
import type { Checks } from '@/lib/dashboard'
import {
  useBackupHistory,
  useDiskUsage,
  useDockerInfo,
  useImageUpdates,
  useVulnerabilities,
} from '@/lib/monitoring'
import { useUsage } from '@/lib/overview'
import { usePendingUpdates } from '@/lib/pending'

const reading = <T>({ data, isError }: { data: T | undefined; isError: boolean }) =>
  data ?? (isError ? null : undefined)

/** Relevés de l'accueil ; `stats` évite de mesurer ce qui n'est pas affiché. */
export function useChecks(
  projects: OverviewProject[],
  dockerError: string | null,
  stats: HomeStats,
): Checks {
  const { canDeploy } = useWorkbench()
  const measured = stats.includes('cpu') || stats.includes('memory')
  const checks = {
    pending: usePendingUpdates(projects, canDeploy),
    vulnerabilities: reading(useVulnerabilities()),
    updates: reading(useImageUpdates()),
    backups: reading(useBackupHistory()),
    disks: reading(useDiskUsage()),
    usage: reading(useUsage(measured)),
    docker: reading(useDockerInfo(measured)),
    dockerError: dockerError !== null,
  }
  return dockerError
    ? { ...checks, vulnerabilities: null, updates: null, usage: null, docker: null }
    : checks
}
