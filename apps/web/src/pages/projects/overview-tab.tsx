import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Rocket } from 'lucide-react'
import type { EnvironmentView, OverviewEnvironment, ProjectView } from '@vercio/shared'
import { useContainerActions } from '@/components/containers/container-actions'
import { ContainerList } from '@/components/containers/container-list'
import { ResourcesCard } from '@/components/containers/resources-card'
import { ActivityList } from '@/components/events/activity-list'
import { CommitThread, deployLabel } from '@/components/projects/commit-thread'
import { ConfigurationBanner } from '@/components/projects/configuration-banner'
import { EnvironmentAlert } from '@/components/projects/environment-alerts'
import { lastDeploymentRejected } from '@/lib/dashboard'
import { ImageUpdatesLine } from '@/components/projects/environment-parts'
import { EnvironmentPorts } from '@/components/projects/environment-ports'
import { EnvironmentNetworks } from '@/components/networks/environment-networks'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AddServiceDialog } from '@/components/projects/add-service-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench, type EnvTarget } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { hasVersion } from '@/lib/commits'
import { useOverview, useUsage } from '@/lib/overview'
import { isDeploying, isReady, usePendingUpdates, type PendingUpdate } from '@/lib/pending'

/** Vue d'ensemble d'un environnement : conteneurs, consommation, liens et activité. */
export function OverviewTab({
  project,
  environment,
  live,
  target,
  actions,
  isAdmin,
}: {
  project: ProjectView
  environment: EnvironmentView
  /** Conteneurs à jour (vue d'ensemble) ; absent pendant le chargement. */
  live: OverviewEnvironment | undefined
  target: EnvTarget
  actions: ReturnType<typeof useContainerActions>
  isAdmin: boolean
}) {
  const usage = useUsage()
  const activity = useQuery({
    queryKey: ['events', 'activity', 'project', project.slug],
    queryFn: () => api.events.activity({ project: project.slug, limit: 15 }),
    refetchInterval: 15_000,
    select: (items) => items.filter((item) => item.environment.slug === environment.slug),
  })
  const overview = useOverview()
  const workbench = useWorkbench()
  const pending = usePendingUpdates(
    overview.data?.projects.filter((item) => item.id === project.id) ?? [],
    workbench.canDeploy,
  ).get(environment.id)
  const [adding, setAdding] = useState(false)

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        {live && <EnvironmentAlert target={target} env={live} actions={actions} />}
        {live && lastDeploymentRejected(live) && (
          <ConfigurationBanner project={project} environment={environment} belowAlert />
        )}
        {live?.current && hasVersion(live.current) && (
          <CommitsCard target={target} env={live} pending={pending} />
        )}
        <Card className="gap-3">
          <CardHeader>
            {isAdmin && project.compose.source === 'inline' && (
              <CardAction>
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                  <Plus />
                  Ajouter un service
                </Button>
              </CardAction>
            )}
            <CardTitle>Services</CardTitle>
          </CardHeader>
          <CardContent>
            {!live && <Skeleton className="h-24 w-full" />}
            {live && live.containers.length === 0 && (
              <p className="text-muted-foreground py-6 text-center text-sm">
                Aucun conteneur : l’environnement n’a pas encore été déployé.
              </p>
            )}
            {live && live.containers.length > 0 && (
              <ContainerList
                target={target}
                containers={live.containers}
                usage={usage.data}
                alerts={live.alerts}
                incidents={live.incidents}
                actions={actions}
              />
            )}
            <div className="text-muted-foreground text-xs">
              <ImageUpdatesLine check={pending?.check} />
            </div>
          </CardContent>
        </Card>
        <ResourcesCard projectId={project.id} envId={environment.id} />
        {adding && (
          <AddServiceDialog
            project={project}
            environment={environment}
            onClose={() => setAdding(false)}
          />
        )}
      </div>
      <aside className="min-w-0 space-y-4">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle>Liens avec d’autres projets</CardTitle>
            <CardDescription>
              Services d’autres projets joints par un nom, et ceux que ce projet partage.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EnvironmentNetworks project={project} environment={environment} canEdit={isAdmin} />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle>Ports ouverts</CardTitle>
            <CardDescription>Ports du serveur ouverts vers les conteneurs.</CardDescription>
          </CardHeader>
          <CardContent>
            <EnvironmentPorts
              project={project}
              environment={environment}
              live={live}
              target={target}
            />
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle>Activité</CardTitle>
            <CardDescription>Déploiements, pushs, redémarrages et pannes.</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.isPending && <Skeleton className="h-24 w-full" />}
            {activity.data?.length === 0 && (
              <p className="text-muted-foreground text-sm">Rien pour le moment.</p>
            )}
            {activity.data && activity.data.length > 0 && (
              <ActivityList items={activity.data} compact showProject={false} />
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  )
}

function commitsTitle(pending: PendingUpdate | undefined, deploying: boolean): string {
  if (deploying) return 'Déploiement en cours'
  if (!isReady(pending)) return 'Commits'
  const count = pending.commits.length
  return count > 1 ? `${count} commits prêts` : 'Un commit prêt'
}

function CommitsCard({
  target,
  env,
  pending,
}: {
  target: EnvTarget
  env: OverviewEnvironment
  pending: PendingUpdate | undefined
}) {
  const workbench = useWorkbench()
  const deploying = isDeploying(env)
  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle>{commitsTitle(pending, deploying)}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <CommitThread env={env} pending={pending} past={env.previous ? [env.previous] : []} />
        {workbench.canDeploy && (deploying || isReady(pending)) && (
          <Button
            variant={deploying ? 'outline' : 'deploy'}
            onClick={() => workbench.openDeploy(target)}
          >
            <Rocket />
            {deploying ? 'Suivre le déploiement' : deployLabel(pending)}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
