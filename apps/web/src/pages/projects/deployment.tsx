import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { hasRole, type DeploymentDetail } from '@vercio/shared'
import { PageHeader } from '@/components/layout/app-layout'
import { DeploymentLog, useDeploymentStream } from '@/components/projects/deployment-log'
import {
  DeploymentStatusBadge,
  deployedLabel,
  duration,
  isFinal,
  TRIGGER_LABELS,
} from '@/components/projects/deployment-status'
import { DeploymentVariables } from '@/components/projects/deployment-variables'
import { RollbackButton } from '@/components/projects/rollback-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { deploymentTitle } from '@/lib/commits'
import { useCurrentUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'

export function DeploymentPage() {
  const { slug, deploymentId } = useParams({
    from: '/app/projets/$slug/deploiements/$deploymentId',
  })
  const { data: user } = useCurrentUser()
  const detail = useQuery({
    queryKey: ['deployments', deploymentId],
    queryFn: () => api.deployments.get(deploymentId),
  })

  if (detail.isPending) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }
  if (detail.error)
    return (
      <p role="alert" className="text-destructive p-6 text-sm">
        {detail.error.message}
      </p>
    )
  return (
    <DeploymentView
      key={detail.data.id}
      detail={detail.data}
      slug={slug}
      canDeploy={user ? hasRole(user.roles, 'vercio-deployer') : false}
    />
  )
}

/** Remonté pour chaque déploiement : l'état du flux en direct part du détail chargé. */
function DeploymentView({
  detail,
  slug,
  canDeploy,
}: {
  detail: DeploymentDetail
  slug: string
  canDeploy: boolean
}) {
  const project = useQuery({ queryKey: ['projects', slug], queryFn: () => api.projects.get(slug) })
  const { logs, summary } = useDeploymentStream(detail)
  // Retour automatique lancé par l'échec de ce déploiement (connu en direct par le journal).
  const autoRollbackId =
    detail.autoRollbackId ??
    logs
      .map((log) => /Retour automatique.*\(déploiement ([0-9a-f-]{36})\)/.exec(log.line)?.[1])
      .find(Boolean) ??
    null
  const environment = project.data?.environments.find((env) => env.id === summary.environmentId)
  const isCurrent = environment?.current?.id === summary.id

  const history = useQuery({
    queryKey: ['deployments', 'list', summary.environmentId],
    queryFn: () => api.deployments.list(project.data!.id, summary.environmentId),
    enabled: Boolean(project.data),
  })

  return (
    <>
      <PageHeader
        title={deploymentTitle(summary)}
        documentTitle={`Déploiement ${detail.environmentName}`}
        description={`${project.data?.name ?? slug} · ${formatDateTime(summary.createdAt)}`}
        actions={<DeploymentStatusBadge status={summary.status} />}
      />
      <div className="space-y-4 p-4 md:px-10 md:py-6">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/projets/$slug" params={{ slug }}>
            <ArrowLeft />
            Retour au projet
          </Link>
        </Button>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <DeploymentLog logs={logs} live={!isFinal(summary.status)} />

          <Card className="gap-3 self-start">
            <CardHeader>
              <CardTitle>Détails</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Info label="Déclenchement">
                {TRIGGER_LABELS[summary.trigger]}
                {summary.username ? ` par ${summary.username}` : ''}
              </Info>
              <Info label="Version">{deployedLabel(summary)}</Info>
              {Object.values(summary.versions)
                .flatMap((version) => (version.commit ? [version.commit] : []))
                .map((commit) => (
                  <Info key={commit.sha} label="Commit">
                    <a
                      href={commit.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-xs underline-offset-4 hover:underline"
                    >
                      {commit.shortSha.slice(0, 7)}
                    </a>{' '}
                    {commit.message}
                    {commit.author && (
                      <span className="text-muted-foreground block text-xs">{commit.author}</span>
                    )}
                  </Info>
                ))}
              {duration(summary) && <Info label="Durée">{duration(summary)}</Info>}
              {Object.keys(summary.images).length > 0 && (
                <Info label="Images">
                  <ul className="space-y-1">
                    {Object.entries(summary.images).map(([service, image]) => (
                      <li key={service} className="break-all">
                        <span className="font-medium">{service}</span>{' '}
                        <span className="text-muted-foreground font-mono text-xs" title={image}>
                          {image.split('@')[1]?.slice(0, 19)}…
                        </span>
                      </li>
                    ))}
                  </ul>
                </Info>
              )}
              {autoRollbackId && (
                <Button variant="secondary" className="w-full" asChild>
                  <Link
                    to="/projets/$slug/deploiements/$deploymentId"
                    params={{ slug, deploymentId: autoRollbackId }}
                  >
                    <Undo2 />
                    Voir le retour automatique
                  </Link>
                </Button>
              )}
              {summary.error && (
                <p className="border-destructive/40 bg-destructive/5 text-destructive rounded-md border p-2 text-xs">
                  {translateMessage(summary.error)}
                </p>
              )}
              {canDeploy &&
                summary.status === 'succeeded' &&
                !isCurrent &&
                environment &&
                project.data &&
                history.data && (
                  <RollbackButton
                    project={project.data}
                    deployment={summary}
                    history={history.data}
                    label="Revenir à cette version"
                    variant="secondary"
                    className="w-full"
                  />
                )}
              {summary.backupId && environment && (
                <Info label="Données">
                  <Link
                    to="/projets/$slug"
                    params={{ slug }}
                    search={{ env: environment.slug, onglet: 'sauvegardes' }}
                    className="underline-offset-4 hover:underline"
                  >
                    Bases sauvegardées juste avant
                  </Link>
                </Info>
              )}
              {summary.restoreBackupId && summary.status === 'succeeded' && (
                <p className="text-warning text-xs">
                  Les données de cette version ont aussi été restaurées.
                </p>
              )}
              {isCurrent && (
                <p className="text-success text-xs">Version actuellement en service.</p>
              )}
            </CardContent>
          </Card>
        </div>
        <DeploymentVariables variables={detail.variables} />
      </div>
    </>
  )
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <div>{children}</div>
    </div>
  )
}
