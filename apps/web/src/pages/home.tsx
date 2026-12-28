import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import type { OverviewProject } from '@vercio/shared'
import { useContainerActions } from '@/components/containers/container-actions'
import { ActivityList } from '@/components/events/activity-list'
import { BackupChart } from '@/components/home/backup-chart'
import { Hero } from '@/components/home/hero'
import { TodoAction, TodoList } from '@/components/home/todo-list'
import { EnvironmentAlert } from '@/components/projects/environment-alerts'
import { envTarget } from '@/components/projects/environment-parts'
import { ProjectRow } from '@/components/projects/project-row'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import {
  byUrgency,
  headline,
  metersOf,
  needsRepair,
  placesOf,
  situation,
  todosOf,
  type Checks,
  type Place,
  type Todo,
} from '@/lib/dashboard'
import { translateMessage } from '@/lib/i18n'
import {
  useBackupHistory,
  useDiskUsage,
  useImageUpdates,
  useVulnerabilities,
} from '@/lib/monitoring'
import { useOverview, useUsage } from '@/lib/overview'
import { isDeploying, usePendingUpdates } from '@/lib/pending'

const FILTER_FROM = 4
const ACTIVITY_SHOWN = 5

function matches(project: OverviewProject, needle: string): boolean {
  return (
    project.name.toLowerCase().includes(needle) ||
    project.environments.some((env) =>
      env.containers.some((container) => container.service.toLowerCase().includes(needle)),
    )
  )
}

const reading = <T,>({ data, isError }: { data: T | undefined; isError: boolean }) =>
  data ?? (isError ? null : undefined)

function useChecks(projects: OverviewProject[]): Checks {
  const { canDeploy } = useWorkbench()
  return {
    pending: usePendingUpdates(projects, canDeploy),
    vulnerabilities: reading(useVulnerabilities()),
    updates: reading(useImageUpdates()),
    backups: reading(useBackupHistory()),
    disks: reading(useDiskUsage()),
  }
}

export function HomePage() {
  const overview = useOverview()
  const { isAdmin } = useWorkbench()
  const projects = overview.data?.projects ?? []
  const checks = useChecks(projects)

  if (overview.isPending) {
    return (
      <>
        <Hero title="Un instant…" meters={[]} isAdmin={isAdmin}>
          Vercio lit l’état du serveur.
        </Hero>
        <div className="p-4 md:px-8 md:py-7 lg:px-11">
          <Skeleton className="h-64 w-full rounded-3xl" />
        </div>
      </>
    )
  }
  if (!overview.data) {
    return (
      <Hero title="Vercio ne répond pas." meters={[]} isAdmin={isAdmin}>
        <span role="alert">{overview.error?.message}</span>
      </Hero>
    )
  }
  if (!projects.length) {
    return (
      <Hero
        title="Tout est prêt."
        meters={metersOf([], checks)}
        isAdmin={isAdmin}
        actions={
          isAdmin && (
            <Button size="lg" className="bg-ink hover:bg-ink/85 text-white" asChild>
              <Link to="/projets/nouveau">
                <Plus />
                Nouveau projet
              </Link>
            </Button>
          )
        }
      >
        Un site, une API, une base de données : un projet regroupe un fichier Compose et ses
        conteneurs.
      </Hero>
    )
  }
  const { dockerError } = overview.data
  return (
    <Dashboard
      projects={projects}
      dockerError={dockerError}
      checks={dockerError ? { ...checks, vulnerabilities: null, updates: null } : checks}
    />
  )
}

function Dashboard({
  projects,
  dockerError,
  checks,
}: {
  projects: OverviewProject[]
  dockerError: string | null
  checks: Checks
}) {
  const { isAdmin } = useWorkbench()
  const places = placesOf(projects)
  const repairs = places.filter(needsRepair)
  const deploying = places.filter(({ env }) => isDeploying(env))
  const todos = todosOf(places, checks, isAdmin)
  const settled = Boolean(checks.vulnerabilities && checks.updates && checks.disks)
  return (
    <>
      <Hero
        title={headline(places, dockerError)}
        meters={metersOf(places, checks)}
        isAdmin={isAdmin}
        actions={!dockerError && <HeroActions repairs={repairs} todos={todos} />}
      >
        {dockerError
          ? 'Les projets tournent peut-être encore, mais Vercio ne les voit plus.'
          : situation(places, repairs.length, todos, settled)}
      </Hero>
      <div className="@container space-y-9 p-4 md:px-8 md:py-9 lg:px-11">
        {dockerError && <DockerError message={dockerError} />}
        {repairs.length + todos.length + deploying.length > 0 && (
          <section aria-labelledby="titre-a-faire" className="space-y-3">
            <h2 id="titre-a-faire" className="text-[1.375rem] font-semibold">
              À faire
            </h2>
            {repairs.map((place) => (
              <PlaceAlert key={place.env.id} place={place} />
            ))}
            <TodoList todos={todos} deploying={deploying} />
          </section>
        )}
        <Projects projects={projects} checks={checks} />
        <div className="grid gap-4 @3xl:grid-cols-2">
          {checks.backups && <BackupChart history={checks.backups} />}
          <LatestActivity />
        </div>
      </div>
    </>
  )
}

function HeroActions({ repairs, todos }: { repairs: Place[]; todos: Todo[] }) {
  const [broken] = repairs
  if (!broken && !todos.length) {
    return (
      <Button size="lg" className="bg-ink hover:bg-ink/85 text-white" asChild>
        <Link to="/evenements">Voir l’activité</Link>
      </Button>
    )
  }
  const [first] = todos
  const second = todos.find(
    (todo) =>
      todo !== first && !(first?.kind === 'critical' && ['critical', 'high'].includes(todo.kind)),
  )
  return (
    <>
      {broken && (
        <Button size="lg" className="bg-ink hover:bg-ink/85 text-white" asChild>
          <Link
            to="/projets/$slug"
            params={{ slug: broken.project.slug }}
            search={{ env: broken.env.slug }}
          >
            {`Réparer ${broken.name}`}
          </Link>
        </Button>
      )}
      {first && <TodoAction todo={first} hero={broken ? 'second' : 'first'} />}
      {!broken && second && <TodoAction todo={second} hero="second" />}
    </>
  )
}

function Projects({ projects, checks }: { projects: OverviewProject[]; checks: Checks }) {
  const { isAdmin } = useWorkbench()
  const usage = useUsage()
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase()
  const sorted = byUrgency(projects, checks)
  const shown = needle ? sorted.filter((project) => matches(project, needle)) : sorted
  return (
    <section aria-labelledby="titre-projets" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="titre-projets" className="mr-auto text-[1.375rem] font-semibold">
          Projets
        </h2>
        {projects.length >= FILTER_FROM && (
          <div className="relative w-full sm:w-56">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              aria-label="Filtrer les projets"
              placeholder="Filtrer…"
              className="pl-10.5"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </div>
        )}
        {isAdmin && (
          <Button variant="outline" asChild>
            <Link to="/projets/nouveau">
              <Plus />
              Nouveau projet
            </Link>
          </Button>
        )}
      </div>
      {shown.length > 0 ? (
        <ul className="bg-card divide-y rounded-3xl">
          {shown.map((project) => (
            <ProjectRow key={project.id} project={project} checks={checks} usage={usage.data} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Aucun projet ne correspond.</p>
      )}
    </section>
  )
}

function LatestActivity() {
  const activity = useQuery({
    queryKey: ['events', 'activity', 'latest'],
    queryFn: () => api.events.activity({ limit: ACTIVITY_SHOWN }),
    refetchInterval: 30_000,
  })
  return (
    <section aria-labelledby="titre-activite" className="bg-card rounded-3xl p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="titre-activite" className="text-lg font-semibold">
          Dernière activité
        </h2>
        <Link to="/evenements" className="text-brand text-sm underline underline-offset-4">
          Tout voir
        </Link>
      </div>
      {activity.isPending && <Skeleton className="mt-3 h-40 w-full" />}
      {activity.error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {activity.error.message}
        </p>
      )}
      {activity.data?.length === 0 && (
        <p className="text-muted-foreground mt-2 text-sm">Rien pour l’instant.</p>
      )}
      {activity.data && activity.data.length > 0 && <ActivityList items={activity.data} compact />}
    </section>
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
