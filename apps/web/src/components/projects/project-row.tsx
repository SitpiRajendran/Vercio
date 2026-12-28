import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown, ScrollText } from 'lucide-react'
import type { ContainerUsage, OverviewEnvironment, OverviewProject } from '@vercio/shared'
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
  VulnerabilityLine,
} from '@/components/projects/environment-parts'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { Button } from '@/components/ui/button'
import { deployedCommit, deploymentTitle, hasVersion } from '@/lib/commits'
import { environmentStatus, TONE_TEXT } from '@/lib/overview'
import type { PendingUpdate } from '@/lib/pending'
import { cn } from '@/lib/utils'

export function ProjectRow({
  project,
  pending,
  usage,
}: {
  project: OverviewProject
  pending: Map<string, PendingUpdate>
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
      pending={pending.get(env.id)}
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
  pending,
  usage,
}: {
  project: OverviewProject
  env: OverviewEnvironment
  onChoose: (id: string) => void
  open: boolean
  onToggle: () => void
  pending: PendingUpdate | undefined
  usage?: Map<string, ContainerUsage>
}) {
  const target = envTarget(project, env)
  const actions = useContainerActions(target)
  const status = environmentStatus(env)
  const count = env.containers.length
  const panelId = `services-${project.slug}`
  const search = { onglet: 'logs', env: env.slug }
  return (
    <li className="px-4 py-2.5 md:px-5">
      <div className="grid items-center gap-x-6 gap-y-3 lg:grid-cols-[minmax(12rem,3fr)_minmax(0,5fr)_21rem]">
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
        <VersionInService project={project} env={env} />
        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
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
              size="sm"
              variant="outline"
              className="min-w-32"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={onToggle}
            >
              {count} service{count > 1 ? 's' : ''}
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
        <div className="mt-2 lg:ml-13.5">
          <EnvironmentPills
            environments={project.environments}
            value={env.id}
            onChange={onChoose}
          />
        </div>
      )}
      {open && count > 0 && (
        <div id={panelId} className="mt-3 border-t pt-1 lg:ml-13.5">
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
              <VulnerabilityLine target={target} env={env} projectSlug={project.slug} />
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
