import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Eye, FolderGit2, Plus, Rocket, ScrollText, Search, Server } from 'lucide-react'
import type { OverviewEnvironment, OverviewProject } from '@vercio/shared'
import { useContainerActions } from '@/components/containers/container-actions'
import { AlertChip } from '@/components/containers/container-list'
import { PageHeader } from '@/components/layout/app-layout'
import { CommitThread, deployLabel } from '@/components/projects/commit-thread'
import { EnvironmentAlert } from '@/components/projects/environment-alerts'
import { envTarget } from '@/components/projects/environment-parts'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { ProjectRow } from '@/components/projects/project-row'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'
import { environmentStatus, useOverview, useUsage } from '@/lib/overview'
import { isDeploying, isReady, usePendingUpdates, type PendingUpdate } from '@/lib/pending'
import { cn } from '@/lib/utils'

interface Place {
  project: OverviewProject
  env: OverviewEnvironment
  /** « Boutique », ou « Boutique · Préproduction » si le projet a plusieurs environnements. */
  name: string
}

function placesOf(projects: OverviewProject[]): Place[] {
  return projects.flatMap((project) =>
    project.environments.map((env) => ({
      project,
      env,
      name: project.environments.length > 1 ? `${project.name} · ${env.name}` : project.name,
    })),
  )
}

function matches(project: OverviewProject, needle: string): boolean {
  return (
    project.name.toLowerCase().includes(needle) ||
    project.environments.some((env) =>
      env.containers.some((container) => container.service.toLowerCase().includes(needle)),
    )
  )
}

const plural = (count: number) => (count > 1 ? 's' : '')

function headline(places: Place[], dockerError: string | null): string {
  if (dockerError) return 'Docker ne répond plus.'
  const statuses = places.map((place) => ({ ...place, ...environmentStatus(place.env) }))
  const broken = statuses.filter((place) => place.tone === 'error')
  if (broken.length === 1) return `${broken[0]!.name} a un problème.`
  if (broken.length > 1) return `${broken.length} projets ont un problème.`
  const rejected = places.filter(
    ({ env }) => env.refused || env.lastDeployment?.status === 'failed',
  )
  if (rejected.length === 1) return 'Tout tourne, un déploiement a échoué.'
  if (rejected.length > 1) return `Tout tourne, ${rejected.length} déploiements ont échoué.`
  if (statuses.some((place) => place.tone === 'warning')) return 'Tout tourne, avec une réserve.'
  if (statuses.some((place) => place.tone === 'stopped')) return 'Rien à signaler.'
  return 'Tout tourne.'
}

function summary(projects: OverviewProject[], ready: number): string {
  const containers = placesOf(projects).flatMap(({ env }) => env.containers)
  const running = containers.filter((container) => container.state === 'running').length
  const stopped = containers.length - running
  return [
    `${projects.length} projet${plural(projects.length)}, ${running} conteneur${plural(running)} en marche.`,
    stopped > 0 && `${stopped} arrêté${plural(stopped)}.`,
    ready === 1 && 'Un projet a du nouveau à mettre en ligne.',
    ready > 1 && `${ready} projets ont du nouveau à mettre en ligne.`,
  ]
    .filter(Boolean)
    .join(' ')
}

export function HomePage() {
  const overview = useOverview()
  const usage = useUsage()
  const workbench = useWorkbench()
  const [filter, setFilter] = useState('')
  const projects = overview.data?.projects ?? []
  const pending = usePendingUpdates(projects, workbench.canDeploy)
  const places = placesOf(projects)
  const ready = places.filter(({ env }) => isDeploying(env) || isReady(pending.get(env.id)))
  const needle = filter.trim().toLowerCase()
  const shown = needle ? projects.filter((project) => matches(project, needle)) : projects

  return (
    <>
      <PageHeader
        documentTitle="Projets"
        title={
          projects.length > 0 ? headline(places, overview.data?.dockerError ?? null) : 'Projets'
        }
        description={
          projects.length > 0
            ? summary(projects, ready.filter(({ env }) => !isDeploying(env)).length)
            : undefined
        }
        actions={
          workbench.isAdmin &&
          projects.length > 0 && (
            <Button variant="outline" asChild>
              <Link to="/projets/nouveau">
                <Plus />
                Nouveau projet
              </Link>
            </Button>
          )
        }
      />
      <div className="space-y-7 p-4 md:px-8 md:py-4">
        {overview.isPending && <Skeleton className="h-64 w-full rounded-2xl" />}
        {overview.error && (
          <p role="alert" className="text-destructive text-sm">
            {overview.error.message}
          </p>
        )}
        {overview.data?.dockerError && <DockerError message={overview.data.dockerError} />}
        {overview.data && projects.length === 0 && <EmptyProjects canCreate={workbench.isAdmin} />}
        <Alerts places={places} />
        {ready.length > 0 && (
          <section aria-labelledby="titre-prets" className="space-y-2.5">
            <h2 id="titre-prets" className="text-2xl font-semibold">
              Prêt à mettre en ligne
            </h2>
            <div className="grid gap-3.5 xl:grid-cols-2">
              {ready.map((place) => (
                <ReadyCard key={place.env.id} place={place} pending={pending.get(place.env.id)} />
              ))}
            </div>
          </section>
        )}
        <ResourceWatch places={places} />
        {projects.length > 0 && (
          <section aria-labelledby="titre-projets" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="titre-projets" className="text-2xl font-semibold">
                Projets
              </h2>
              {projects.length > 3 && (
                <div className="relative w-full sm:w-64">
                  <Search className="text-muted-foreground absolute top-1/2 left-3 -translate-y-1/2 size-4" />
                  <Input
                    aria-label="Filtrer les projets"
                    placeholder="Filtrer…"
                    className="pl-10.5"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  />
                </div>
              )}
            </div>
            {shown.length > 0 ? (
              <ul className="bg-card divide-y rounded-2xl">
                {shown.map((project) => (
                  <ProjectRow
                    key={project.id}
                    project={project}
                    pending={pending}
                    usage={usage.data}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Aucun projet ne correspond.</p>
            )}
          </section>
        )}
        <HostLine />
      </div>
    </>
  )
}

function DockerError({ message }: { message: string }) {
  return (
    <section
      role="alert"
      className="bg-card ring-destructive space-y-1 rounded-2xl p-4 text-sm ring-2 ring-inset"
    >
      <h2 className="text-xl font-semibold">Démon Docker injoignable</h2>
      <p className="text-muted-foreground">
        {translateMessage(message)}. Vérifiez que le socket Docker est monté dans le conteneur
        Vercio (<code>/var/run/docker.sock</code>).
      </p>
    </section>
  )
}

function Alerts({ places }: { places: Place[] }) {
  return (
    <div className="space-y-2.5 empty:hidden">
      {places.map((place) => (
        <PlaceAlert key={place.env.id} place={place} />
      ))}
    </div>
  )
}

function PlaceAlert({ place: { project, env, name } }: { place: Place }) {
  const target = envTarget(project, env)
  const actions = useContainerActions(target)
  return (
    <>
      <EnvironmentAlert target={target} env={env} actions={actions} where={name} />
      {actions.dialog}
    </>
  )
}

function ReadyCard({
  place: { project, env, name },
  pending,
}: {
  place: Place
  pending: PendingUpdate | undefined
}) {
  const workbench = useWorkbench()
  const target = envTarget(project, env)
  const deploying = isDeploying(env)
  const branches = [
    ...new Set(Object.values(env.current?.versions ?? {}).map((version) => version.branch)),
  ]
  return (
    <article className="bg-card flex flex-col gap-4 rounded-2xl p-4">
      <header className="flex items-center gap-3.5">
        <ProjectAvatar project={project} />
        <h3 className="min-w-0 flex-1 truncate text-xl font-semibold">
          <Link
            to="/projets/$slug"
            params={{ slug: project.slug }}
            search={{ env: env.slug }}
            className="underline-offset-4 hover:underline"
          >
            {name}
          </Link>
        </h3>
        <span className="text-muted-foreground truncate text-sm">
          {deploying ? 'Déploiement' : branches.join(', ')}
        </span>
      </header>
      <CommitThread env={env} pending={pending} />
      <footer className="mt-auto flex flex-wrap items-center gap-4">
        {deploying ? (
          <>
            <span
              aria-hidden
              className="bg-muted h-2.5 min-w-40 flex-1 overflow-hidden rounded-full"
            >
              <span className="bg-lagoon animate-fill block h-full w-full rounded-full" />
            </span>
            <Button variant="outline" size="sm" onClick={() => workbench.openDeploy(target)}>
              <Eye />
              Suivre
            </Button>
          </>
        ) : (
          <Button variant="deploy" onClick={() => workbench.openDeploy(target)}>
            <Rocket />
            {deployLabel(pending)}
          </Button>
        )}
      </footer>
    </article>
  )
}

function ResourceWatch({ places }: { places: Place[] }) {
  const workbench = useWorkbench()
  const watched = places.flatMap((place) =>
    place.env.alerts
      .filter((alert) => alert.active || alert.episodes >= 3)
      .map((alert) => ({ ...place, alert })),
  )
  if (!watched.length) return null
  return (
    <section aria-labelledby="titre-consommation" className="space-y-2.5">
      <h2 id="titre-consommation" className="text-2xl font-semibold">
        Consommation à surveiller
      </h2>
      <ul className="bg-card divide-y rounded-2xl">
        {watched.map(({ project, env, name, alert }) => (
          <li
            key={`${env.id}-${alert.service}-${alert.metric}`}
            className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm"
          >
            <ProjectAvatar project={project} size="sm" />
            <span className="font-semibold">{alert.service}</span>
            <span className="text-muted-foreground">{name}</span>
            <AlertChip alert={alert} />
            <span className="text-muted-foreground text-xs">pic à {alert.peak} %</span>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => workbench.openLogs(envTarget(project, env), alert.service)}
            >
              <ScrollText />
              Logs
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function HostLine() {
  const docker = useQuery({
    queryKey: ['system', 'docker'],
    queryFn: api.dockerInfo,
    refetchInterval: 60_000,
    retry: false,
  })
  const disk = useQuery({
    queryKey: ['system', 'disk'],
    queryFn: api.diskUsage,
    refetchInterval: 60_000,
    retry: false,
  })
  const low = disk.data?.some((item) => item.level !== 'ok')
  return (
    <p className="text-muted-foreground flex flex-wrap items-center gap-x-6 gap-y-1.5 px-1 text-sm">
      <Server className="size-4" aria-hidden />
      {docker.data && (
        <span>
          {docker.data.cpus} processeurs, {formatBytes(docker.data.memoryBytes)} de mémoire
        </span>
      )}
      {disk.data?.map((item) => (
        <span
          key={item.path}
          className={cn(
            item.level === 'critical' && 'text-destructive font-medium',
            item.level === 'low' && 'text-warning font-medium',
          )}
        >
          Disque {translateMessage(item.label)} : {formatBytes(item.freeBytes)} libres sur{' '}
          {formatBytes(item.totalBytes)}
        </span>
      ))}
      <Link to="/conteneurs" className="text-brand font-medium underline underline-offset-4">
        {low ? 'Libérer de l’espace' : 'Détails de l’hôte'}
      </Link>
    </p>
  )
}

function EmptyProjects({ canCreate }: { canCreate: boolean }) {
  return (
    <div className="bg-card flex flex-col items-center gap-4 rounded-2xl px-6 py-16 text-center">
      <FolderGit2 className="text-muted-foreground size-8" />
      <div className="space-y-1">
        <p className="text-lg font-semibold">Aucun projet</p>
        <p className="text-muted-foreground text-sm">
          Un site, une API, une base de données : un projet regroupe un fichier Compose et ses
          conteneurs.
        </p>
      </div>
      {canCreate && (
        <Button asChild>
          <Link to="/projets/nouveau">
            <Plus />
            Nouveau projet
          </Link>
        </Button>
      )}
    </div>
  )
}
