import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

const MINUTE = 60_000

export const HOME_STATS_KEY = ['overview', 'stats']

export function useHomeStats() {
  return useQuery({ queryKey: HOME_STATS_KEY, queryFn: api.overview.stats })
}

export function useDockerInfo(enabled = true) {
  return useQuery({
    queryKey: ['system', 'docker'],
    queryFn: api.dockerInfo,
    refetchInterval: 15_000,
    retry: false,
    enabled,
  })
}

export function useVulnerabilities() {
  return useQuery({
    queryKey: ['vulnerabilities', 'overview'],
    queryFn: api.vulnerabilities.overview,
    refetchInterval: (query) => ((query.state.data?.scanner.queued ?? 0) > 0 ? 4000 : 2 * MINUTE),
  })
}

export function useImageUpdates() {
  return useQuery({
    queryKey: ['system', 'image-updates'],
    queryFn: api.system.imageUpdates,
    refetchInterval: (query) => (query.state.data?.checking ? 3000 : 2 * MINUTE),
  })
}

export function useBackupHistory() {
  return useQuery({
    queryKey: ['overview', 'backups'],
    queryFn: api.overview.backups,
    refetchInterval: MINUTE,
  })
}

export function useDiskUsage() {
  return useQuery({
    queryKey: ['system', 'disk'],
    queryFn: api.diskUsage,
    refetchInterval: MINUTE,
    retry: false,
  })
}
