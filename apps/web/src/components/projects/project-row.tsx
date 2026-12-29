import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check, ChevronDown, CircleArrowUp, Rocket, ScrollText, ShieldAlert } from 'lucide-react'
import type {
  ContainerUsage,
  EnvironmentVulnerabilitySummary,
  OverviewEnvironment,
  OverviewProject,
} from '@vercio/shared'
import { StatusDot } from '@/components/common/status-dot'
import { useContainerActions } from '@/components/containers/container-actions'
import { ContainerList } from '@/components/containers/container-list'
import { CommitMeta, LockedMark } from '@/components/projects/commit-thread'
import {
  BackupLine,
  EnvironmentActions,
  EnvironmentPills,
  envTarget,
  ImageUpdatesLine,
  OpenSiteButton,
  useChosenEnvironment,
} from '@/components/projects/environment-parts'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { Button } from '@/components/ui/button'
import { deployedCommit, deploymentTitle, hasVersion } from '@/lib/commits'
import { newerVersion, type Checks } from '@/lib/dashboard'
import { isSafe } from '@/lib/meters'
import { environmentStatus, TONE_TEXT } from '@/lib/overview'
import { isReady, type PendingUpdate } from '@/lib/pending'
import { cn } from '@/lib/utils'

export function ProjectRow({
  project,
  checks,
  usage,
}: {
  project: OverviewProject
  checks: Checks
  usage?: Map<string, ContainerUsage>
}) {
  const [env, choose] = useChosenEnvironment(project)
  const [open, setOpen] = useState(false)
  if (!env) return null
  return (
    <EnvironmentRow
      key={env.id}
      project={project}
      env={env}
      onChoose={choose}
      open={open}
      onToggle={() => setOpen(!open)}
      checks={checks}
      usage={usage}
    />
  )
}

function EnvironmentRow({
  project,
  env,
  onChoose,
  open,
  onToggle,
  checks,
  usage,
}: {
  project: OverviewProject
  env: OverviewEnvironment
  onChoose: (id: string) => void
  open: boolean
  onToggle: () => void
  checks: Checks
  usage?: Map<string, ContainerUsage>
}) {
  const target = envTarget(project, env)
  const actions = useContainerActions(target)
  const status = environmentStatus(env)
  const pending = checks.pending.get(env.id)
  const count = env.containers.length
  const panelId = `services-${project.slug}`
  const search = { onglet: 'logs', env: env.slug }
  return (
    <li className="px-4 py-2.5 md:px-5">
      <div className="grid items-center gap-x-4 gap-y-3 @xl:grid-cols-[minmax(0,1fr)_auto] @5xl:grid-cols-[minmax(9.5rem,1.1fr)_minmax(0,1.8fr)_10.5rem_8rem_13rem]">
        <div className="flex min-w-0 items-center gap-3.5">
          <ProjectAvatar project={project} />
          <div className="min-w-0">
            <h3 className="truncate text-lg leading-snug font-semibold">
              <Link
                to="/projets/$slug"
                params={{ slug: project.slug }}
                className="underline-offset-4 hover:underline"
              >
                {project.name}
              </Link>
            </h3>
            <p
              className={cn(
                'flex items-center gap-1.5 text-sm font-medium',
                TONE_TEXT[status.tone],
              )}
            >
              <StatusDot tone={status.tone} />
              {status.label}
            </p>
          </div>
        </div>
        <div className="min-w-0 @xl:order-2 @5xl:order-none">
          <VersionInService project={project} env={env} />
        </div>
        <div className="flex flex-wrap gap-1.5 empty:hidden @xl:order-3 @xl:justify-end @5xl:contents">
          <div className="flex flex-wrap gap-1.5">
            <VulnerabilityPills project={project} env={env} checks={checks} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <UpdatePills env={env} pending={pending} checks={checks} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 @xl:order-1 @xl:justify-end @5xl:order-none">
          <OpenSiteButton url={project.url} />
          {count > 0 && (
            <Button size="sm" variant="outline" asChild>
              <Link to="/projets/$slug" params={{ slug: project.slug }} search={search}>
                <ScrollText />
                Logs
              </Link>
            </Button>
          )}
          {count > 0 ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={`Services de ${project.name}`}
              title={`Services de ${project.name}`}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={onToggle}
            >
              <ChevronDown
                className={cn('ease-glide transition-transform duration-350', open && 'rotate-180')}
              />
            </Button>
          ) : (
            <EnvironmentActions target={target} env={env} actions={actions} />
          )}
        </div>
      </div>
      {project.environments.length > 1 && (
        <div className="mt-2 @5xl:ml-13.5">
          <EnvironmentPills
            environments={project.environments}
            value={env.id}
            onChange={onChoose}
          />
        </div>
      )}
      {open && count > 0 && (
        <div id={panelId} className="mt-3 border-t pt-1 @5xl:ml-13.5">
          <ContainerList
            target={target}
            containers={env.containers}
            usage={usage}
            alerts={env.alerts}
            incidents={env.incidents}
            actions={actions}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 text-xs">
              <BackupLine env={env} projectSlug={project.slug} />
              <ImageUpdatesLine check={pending?.check} />
            </div>
            <EnvironmentActions target={target} env={env} actions={actions} />
          </div>
        </div>
      )}
      {actions.dialog}
    </li>
  )
}

function VersionInService({
  project,
  env,
}: {
  project: OverviewProject
  env: OverviewEnvironment
}) {
  const { current } = env
  if (!current) return <p className="text-muted-foreground text-sm">Pas encore mis en ligne</p>
  const tracked = hasVersion(current)
  const images = [...new Set(env.containers.map((container) => container.image))]
  const backupProblem = env.lastBackup?.status === 'failed' || env.lastBackup?.status === 'partial'
  return (
    <div className="min-w-0">
      <p
        className={cn('truncate font-medium', !tracked && 'font-mono text-sm')}
        title={tracked ? deploymentTitle(current) : images.join('\n')}
      >
        {tracked ? deploymentTitle(current) : (images[0] ?? 'Images fixes')}
        {!tracked && images.length > 1 && (
          <span className="text-muted-foreground font-sans"> et {images.length - 1} de plus</span>
        )}
      </p>
      <CommitMeta commit={deployedCommit(current)} at={current.finishedAt ?? current.createdAt}>
        {env.locked && <LockedMark />}
        {backupProblem && <BackupLine env={env} projectSlug={project.slug} />}
      </CommitMeta>
    </div>
  )
}

function VulnerabilityPills({
  project,
  env,
  checks,
}: {
  project: OverviewProject
  env: OverviewEnvironment
  checks: Checks
}) {
  const { vulnerabilities } = checks
  const summary = vulnerabilities?.environments.find((item) => item.environmentId === env.id)
  if (!summary || !vulnerabilities?.scanner.enabled) return null
  const { critical, high } = summary.fixable
  return (
    <Link
      to="/projets/$slug"
      params={{ slug: project.slug }}
      search={{ onglet: 'securite', env: env.slug }}
      title="Failles corrigeables dans les images en ligne"
      className="flex flex-wrap gap-1.5 rounded-full"
    >
      {critical > 0 && (
        <span className={cn(PILL, 'bg-destructive-soft text-destructive')}>
          <ShieldAlert />
          {critical > 1 ? `${critical} critiques` : '1 critique'}
        </span>
      )}
      {high > 0 && (
        <span className={cn(PILL, 'bg-warning-soft text-warning')}>
          {high > 1 ? `${high} hautes` : '1 haute'}
        </span>
      )}
      {!critical && !high && <SafetyPill summary={summary} />}
    </Link>
  )
}

const PILL =
  'inline-flex min-h-6.5 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5'

function SafetyPill({ summary }: { summary: EnvironmentVulnerabilitySummary }) {
  if (!isSafe(summary)) {
    const label = summary.scanned + summary.failed < summary.images ? 'À analyser' : 'Non analysé'
    return <span className={cn(PILL, 'bg-muted text-muted-foreground')}>{label}</span>
  }
  if (summary.hidden) {
    return (
      <span
        className={cn(PILL, 'bg-muted text-muted-foreground')}
        title="Le code d’une image au moins n’est pas visible par l’analyse"
      >
        Aucune visible
      </span>
    )
  }
  return (
    <span className={cn(PILL, 'bg-success-soft text-success')}>
      <Check />
      Aucune faille
    </span>
  )
}

function UpdatePills({
  env,
  pending,
  checks,
}: {
  env: OverviewEnvironment
  pending: PendingUpdate | undefined
  checks: Checks
}) {
  const images = checks.updates?.images.filter((item) => item.environmentId === env.id) ?? []
  const versions = [...new Set(images.flatMap((item) => newerVersion(item)?.label ?? []))]
  const rebuilt = images.some((item) => item.status === 'rebuilt')
  const commits = pending?.commits.length ?? 0
  return (
    <>
      {isReady(pending) && (
        <span className={cn(PILL, 'bg-accent text-accent-foreground')}>
          <Rocket />
          {commits > 1 ? `${commits} commits` : commits === 1 ? '1 commit' : 'Nouvelle version'}
        </span>
      )}
      {versions.map((version) => (
        <span key={version} className={cn(PILL, 'bg-accent text-accent-foreground')}>
          <CircleArrowUp />
          {version}
        </span>
      ))}
      {rebuilt && !isReady(pending) && (
        <span className={cn(PILL, 'bg-accent text-accent-foreground')}>
          <CircleArrowUp />
          Nouvelle image
        </span>
      )}
    </>
  )
}
