import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, History, ScrollText, Search } from 'lucide-react'
import { hasChanges, type DeploymentHistoryItem, type ProjectView } from '@vercio/shared'
import { ChangeSummary, describeChanges } from '@/components/projects/configuration-changes'
import {
  DeploymentStatusBadge,
  duration,
  isFinal,
  TRIGGER_LABELS,
} from '@/components/projects/deployment-status'
import { RollbackButton } from '@/components/projects/rollback-button'
import { CommitMeta } from '@/components/projects/commit-thread'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { deployedCommit, deploymentTitle, hasVersion } from '@/lib/commits'
import { formatDateTime } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'

export function DeploymentsTab({
  project,
  envId,
  canDeploy,
}: {
  project: ProjectView
  envId: string
  canDeploy: boolean
}) {
  const environment = project.environments.find((env) => env.id === envId)
  const history = useQuery({
    queryKey: ['deployments', 'list', envId],
    queryFn: () => api.deployments.list(project.id, envId),
    enabled: Boolean(envId),
    // En cours : suivi rapproché ; sinon de quoi voir les déploiements lancés ailleurs (webhook).
    refetchInterval: (query) =>
      query.state.data?.some((d) => d.status === 'running' || d.status === 'queued')
        ? 3000
        : 30_000,
  })

  if (!environment) {
    return <p className="text-muted-foreground text-sm">Aucun environnement.</p>
  }

  return (
    <div className="space-y-4">
      {history.isPending && <Skeleton className="h-40 w-full" />}
      {history.error && (
        <p role="alert" className="text-destructive text-sm">
          {history.error.message}
        </p>
      )}
      {history.data?.length === 0 && (
        <div className="flex flex-col items-center gap-2 bg-card rounded-2xl py-12 text-center">
          <History className="text-muted-foreground size-8" />
          <p className="font-medium">Aucun déploiement</p>
          <p className="text-muted-foreground text-sm">
            L’historique de {environment.name} apparaîtra ici.
          </p>
        </div>
      )}
      {Boolean(history.data?.length) && (
        <DeploymentHistory
          project={project}
          deployments={history.data!}
          currentId={environment.current?.id ?? null}
          canDeploy={canDeploy}
        />
      )}
    </div>
  )
}

const PAGE_SIZES = [10, 25, 50]

/** Texte cherché : changements, commit, message, version, auteur, erreur. */
function searchable(deployment: DeploymentHistoryItem): string {
  const versions = Object.values(deployment.versions)
  return [
    ...(deployment.changes ? describeChanges(deployment.changes) : []),
    ...versions.flatMap((version) => [
      version.tag,
      version.version,
      version.commit?.sha,
      version.commit?.message,
      version.commit?.author,
    ]),
    deployment.username,
    deployment.error,
    TRIGGER_LABELS[deployment.trigger],
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function DeploymentHistory({
  project,
  deployments,
  currentId,
  canDeploy,
}: {
  project: ProjectView
  deployments: DeploymentHistoryItem[]
  currentId: string | null
  canDeploy: boolean
}) {
  const [query, setQuery] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(0)
  const filtered = query.trim()
    ? deployments.filter((item) => searchable(item).includes(query.trim().toLowerCase()))
    : deployments
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * pageSize, (current + 1) * pageSize)

  return (
    <div className="bg-card overflow-hidden rounded-2xl">
      <div className="border-b px-4 py-3 md:px-5">
        <div className="relative max-w-sm">
          <Search className="text-muted-foreground absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
          <Input
            className="pl-10"
            placeholder="Chercher un changement, un commit, une personne…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(0)
            }}
          />
        </div>
      </div>
      <ol aria-label="Historique des déploiements" className="divide-y">
        {shown.map((deployment) => (
          <DeploymentRow
            key={deployment.id}
            project={project}
            deployment={deployment}
            history={deployments}
            isCurrent={currentId === deployment.id}
            canDeploy={canDeploy}
          />
        ))}
      </ol>
      {shown.length === 0 && (
        <p className="text-muted-foreground px-6 py-8 text-center text-sm">
          Aucun déploiement ne correspond.
        </p>
      )}
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs md:px-5">
        <div className="flex items-center gap-2">
          <span>
            {filtered.length ? current * pageSize + 1 : 0}–
            {Math.min((current + 1) * pageSize, filtered.length)} sur {filtered.length}
          </span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              setPageSize(Number(value))
              setPage(0)
            }}
          >
            <SelectTrigger size="sm" className="w-auto gap-1 text-xs" aria-label="Par page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size} / page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Page précédente"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Page suivante"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Sans commit connu, une version se reconnaît à ce qu'elle a changé. */
function ChangeTitle({
  deployment,
  history,
}: {
  deployment: DeploymentHistoryItem
  history: DeploymentHistoryItem[]
}) {
  const { changes } = deployment
  if (changes && hasChanges(changes)) return <ChangeSummary changes={changes} />
  if (changes) {
    const restored = history.find((item) => item.id === deployment.rollbackOfId)
    if (deployment.trigger === 'user' || !restored) return 'Redéploiement sans changement'
    return `Retour à la version du ${formatDateTime(restored.createdAt)}`
  }
  if (!isFinal(deployment.status)) return 'Déploiement en préparation'
  const older = history.slice(history.indexOf(deployment) + 1)
  return older.some((item) => item.status === 'succeeded')
    ? 'Arrêté avant la lecture de la configuration'
    : 'Première version'
}

function DeploymentRow({
  project,
  deployment,
  history,
  isCurrent,
  canDeploy,
}: {
  project: ProjectView
  deployment: DeploymentHistoryItem
  history: DeploymentHistoryItem[]
  isCurrent: boolean
  canDeploy: boolean
}) {
  const commit = deployedCommit(deployment)
  const elapsed = duration(deployment)
  return (
    <li className="grid items-center gap-x-5 gap-y-2.5 px-4 py-3 md:px-5 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">
          {hasVersion(deployment) ? (
            deploymentTitle(deployment)
          ) : (
            <ChangeTitle deployment={deployment} history={history} />
          )}
        </p>
        {hasVersion(deployment) && deployment.changes && hasChanges(deployment.changes) && (
          <p className="text-muted-foreground text-xs wrap-anywhere">
            <ChangeSummary changes={deployment.changes} />
          </p>
        )}
        <CommitMeta commit={commit} at={deployment.createdAt}>
          <span>
            {TRIGGER_LABELS[deployment.trigger]}
            {deployment.username ? ` (${deployment.username})` : ''}
          </span>
          {elapsed && <span>{elapsed}</span>}
        </CommitMeta>
        {deployment.error && (
          <p
            className="text-destructive mt-1 truncate text-xs"
            title={translateMessage(deployment.error)}
          >
            {translateMessage(deployment.error)}
          </p>
        )}
      </div>
      {isCurrent ? (
        <Badge className="bg-success-soft text-success w-fit">En ligne</Badge>
      ) : (
        <DeploymentStatusBadge status={deployment.status} />
      )}
      <div className="flex flex-wrap gap-1.5 lg:w-80 lg:justify-end">
        {canDeploy && deployment.status === 'succeeded' && !isCurrent && (
          <RollbackButton
            project={project}
            deployment={deployment}
            history={history}
            label={commit ? 'Revenir à ce commit' : 'Revenir à cette version'}
            variant="outline"
            size="sm"
          />
        )}
        <Button variant="outline" size="sm" asChild>
          <Link
            to="/projets/$slug/deploiements/$deploymentId"
            params={{ slug: project.slug, deploymentId: deployment.id }}
          >
            <ScrollText />
            Journal
          </Link>
        </Button>
      </div>
    </li>
  )
}
