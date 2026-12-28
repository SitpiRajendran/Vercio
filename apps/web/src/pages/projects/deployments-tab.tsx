import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, History, ScrollText, Search } from 'lucide-react'
import { hasChanges, type DeploymentHistoryItem, type ProjectView } from '@vercio/shared'
import { ChangeSummary, describeChanges } from '@/components/projects/configuration-changes'
import {
  DeploymentStatusBadge,
  deployedTags,
  duration,
  isFinal,
  TRIGGER_LABELS,
} from '@/components/projects/deployment-status'
import { RollbackButton } from '@/components/projects/rollback-button'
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
import { formatDateTime, formatRelative } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'
import { cn } from '@/lib/utils'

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
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-12 text-center">
          <History className="text-muted-foreground size-8" />
          <p className="font-medium">Aucun déploiement</p>
          <p className="text-muted-foreground text-sm">
            L’historique de {environment.name} apparaîtra ici.
          </p>
        </div>
      )}
      {Boolean(history.data?.length) && (
        <DeploymentTable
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

const COLUMNS =
  'md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,11rem)_13rem] md:items-start md:gap-3'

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

/** Une ligne par version (une carte sur téléphone), avec ce qu'elle a changé. */
function DeploymentTable({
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
    <div className="overflow-hidden rounded-lg border">
      <div className="border-b p-2">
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
      <div
        aria-hidden
        className={cn('text-muted-foreground hidden border-b px-3 py-2 text-xs', COLUMNS)}
      >
        <span>Version</span>
        <span>Résultat</span>
        <span>Lancé</span>
      </div>
      <ul aria-label="Historique des déploiements" className="divide-y">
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
        {shown.length === 0 && (
          <li className="text-muted-foreground px-3 py-6 text-center text-sm">
            Aucun déploiement ne correspond.
          </li>
        )}
      </ul>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs">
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
            size="icon"
            variant="outline"
            className="size-7"
            aria-label="Page précédente"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon"
            variant="outline"
            className="size-7"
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

/** Titre d'une version : ce qu'elle a changé, à défaut ce qui l'a produite. */
function VersionTitle({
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
  const commit = Object.values(deployment.versions).find((version) => version.commit)?.commit
  const tracked = Object.keys(deployment.versions).length > 0

  return (
    <li className={cn('space-y-2 p-3 text-sm md:space-y-0', COLUMNS)}>
      <div className="min-w-0">
        <p className="font-medium">
          <VersionTitle deployment={deployment} history={history} />
        </p>
        {tracked && (
          <p className="text-muted-foreground flex min-w-0 items-baseline gap-2 text-xs">
            <span className="shrink-0 font-mono">{deployedTags(deployment)}</span>
            {commit && (
              <>
                <a
                  href={commit.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 font-mono underline-offset-4 hover:underline"
                  title={commit.sha}
                >
                  {commit.shortSha.slice(0, 7)}
                </a>
                <span className="truncate" title={commit.message ?? undefined}>
                  {commit.message}
                  {commit.author && ` · ${commit.author}`}
                </span>
              </>
            )}
          </p>
        )}
        {deployment.error && (
          <p
            className="text-destructive line-clamp-2 text-xs"
            title={translateMessage(deployment.error)}
          >
            {translateMessage(deployment.error)}
          </p>
        )}
      </div>
      <div>
        {isCurrent ? (
          <Badge variant="outline" className="text-success gap-1.5">
            <CheckCircle2 className="size-3.5" />
            En service
          </Badge>
        ) : (
          <DeploymentStatusBadge status={deployment.status} className="whitespace-normal" />
        )}
      </div>
      <div className="text-muted-foreground text-xs">
        <p title={formatDateTime(deployment.createdAt)}>{formatRelative(deployment.createdAt)}</p>
        <p>
          {TRIGGER_LABELS[deployment.trigger]}
          {deployment.username ? ` · ${deployment.username}` : ''}
          {duration(deployment) ? ` · ${duration(deployment)}` : ''}
        </p>
      </div>
      <div className="flex flex-wrap gap-1 md:justify-end">
        <Button variant="ghost" size="sm" asChild>
          <Link
            to="/projets/$slug/deploiements/$deploymentId"
            params={{ slug: project.slug, deploymentId: deployment.id }}
          >
            <ScrollText />
            Journal
          </Link>
        </Button>
        {canDeploy && deployment.status === 'succeeded' && !isCurrent && (
          <RollbackButton
            project={project}
            deployment={deployment}
            history={history}
            label="Revenir"
            variant="outline"
            size="sm"
          />
        )}
      </div>
    </li>
  )
}
