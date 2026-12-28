import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Play, RotateCw, ScrollText } from 'lucide-react'
import type { OverviewEnvironment, OverviewIncident } from '@vercio/shared'
import { StatusDot } from '@/components/common/status-dot'
import type { useContainerActions } from '@/components/containers/container-actions'
import { dependentsOf, envLabel, useSharedNetworks } from '@/components/networks/dependencies'
import { RollbackButton } from '@/components/projects/rollback-button'
import { Button } from '@/components/ui/button'
import { useWorkbench, type EnvTarget } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { deployedCommit, hasVersion, quotedTitle } from '@/lib/commits'
import { formatRelative } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'
import { containerStatus, incidentOf, isRunning } from '@/lib/overview'
import { isDeploying } from '@/lib/pending'
import { cn } from '@/lib/utils'

interface AlertProps {
  target: EnvTarget
  env: OverviewEnvironment
  actions: ReturnType<typeof useContainerActions>
  /** Projet nommé dans l'alerte : utile hors de sa propre page. */
  where?: string
}

export function failingContainers(env: OverviewEnvironment) {
  return env.containers.filter(
    (container) => containerStatus(container, env.incidents).tone === 'error',
  )
}

export function lastDeploymentRejected(env: OverviewEnvironment) {
  return (
    !isDeploying(env) &&
    !failingContainers(env).length &&
    (env.refused !== null || env.lastDeployment?.status === 'failed')
  )
}

export function EnvironmentAlert(props: AlertProps) {
  const { env } = props
  if (isDeploying(env)) return null
  if (failingContainers(env).length) return <FailureAlert {...props} />
  if (env.refused) return <RefusedAlert {...props} refused={env.refused} />
  if (env.lastDeployment?.status === 'failed') return <FailedDeploymentAlert {...props} />
  return null
}

function AlertFrame({
  tone,
  title,
  where,
  children,
  actions,
}: {
  tone: 'error' | 'warning'
  title: string
  where?: string
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        'bg-card flex flex-wrap items-end justify-between gap-x-8 gap-y-3 rounded-2xl p-4 ring-2 ring-inset md:px-5',
        tone === 'error' ? 'ring-destructive' : 'ring-warning',
      )}
    >
      <div className="min-w-0 flex-1 basis-96 space-y-1.5">
        {where && <p className="text-muted-foreground text-sm font-medium">{where}</p>}
        <h2 className="flex items-baseline gap-2.5 text-xl leading-tight font-semibold">
          <StatusDot tone={tone} className="translate-y-px" />
          {title}
        </h2>
        <div className="max-w-[74ch] space-y-2 text-sm">{children}</div>
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </section>
  )
}

function ErrorLine({ children }: { children: string }) {
  return (
    <pre
      tabIndex={0}
      className="bg-console overflow-x-auto rounded-lg px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#ffb3ad]"
    >
      {children}
    </pre>
  )
}

function failureTitle(service: string, label: string, incident?: OverviewIncident): string {
  switch (incident?.type) {
    case 'down':
      return `${service} s’est arrêté ${formatRelative(incident.openedAt)}`
    case 'restarting':
      return `${service} redémarre en boucle`
    case 'unhealthy':
      return `${service} ne répond plus`
    case undefined:
      return `${service} : ${label.toLowerCase()}`
  }
}

function sentence(text: string): string {
  const trimmed = text.trim().replace(/\.$/, '')
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`
}

function FailureAlert({ target, env, actions, where }: AlertProps) {
  const workbench = useWorkbench()
  const networks = useSharedNetworks()
  const failing = failingContainers(env)
  const [first] = failing
  const titles = failing.map((container) =>
    failureTitle(
      container.service,
      containerStatus(container, env.incidents).label,
      incidentOf(container, env.incidents),
    ),
  )
  const details = failing.flatMap((container) => incidentOf(container, env.incidents)?.detail ?? [])
  const dependents = failing.flatMap((container) =>
    dependentsOf(networks.data, [env.id], container.service).flatMap((network) =>
      network.subscribers.filter((subscriber) => subscriber.environmentId !== env.id),
    ),
  )
  const { previous } = env
  const history = useQuery({
    queryKey: ['deployments', 'list', env.id],
    queryFn: () => api.deployments.list(target.projectId, env.id),
    enabled: workbench.canDeploy && Boolean(previous),
  })
  const service = failing.length === 1 ? first!.service : undefined
  const restart = failing.some(isRunning) ? 'restart' : 'start'

  return (
    <AlertFrame
      tone="error"
      where={where}
      title={titles.length === 1 ? titles[0]! : `${titles.length} services en erreur`}
      actions={
        <>
          {workbench.canDeploy && previous && history.data && (
            <RollbackButton
              project={{ id: target.projectId, slug: target.projectSlug, name: target.projectName }}
              deployment={previous}
              history={history.data}
              label={
                deployedCommit(previous)
                  ? 'Revenir au commit d’avant'
                  : 'Revenir à la version d’avant'
              }
              variant="deploy"
            />
          )}
          {workbench.canDeploy && (
            <Button
              variant={previous ? 'outline' : 'default'}
              disabled={actions.busy}
              onClick={() => actions.run(restart, service)}
            >
              {restart === 'start' ? <Play /> : <RotateCw />}
              {restart === 'start' ? 'Démarrer' : 'Redémarrer'}
            </Button>
          )}
          <Button variant="outline" onClick={() => workbench.openLogs(target, first!.service)}>
            <ScrollText />
            Lire les logs
          </Button>
        </>
      }
    >
      {titles.length > 1 && (
        <ul className="space-y-1">
          {titles.map((title) => (
            <li key={title}>{title}</li>
          ))}
        </ul>
      )}
      {[...new Set(details)].map((detail) => (
        <p key={detail}>{sentence(translateMessage(detail))}</p>
      ))}
      {env.current && hasVersion(env.current) && (
        <p className="text-muted-foreground">
          En ligne : {quotedTitle(env.current)},{' '}
          {formatRelative(env.current.finishedAt ?? env.current.createdAt)}.
        </p>
      )}
      {previous && hasVersion(previous) && (
        <p className="text-muted-foreground">
          Juste avant : {quotedTitle(previous)}, {formatRelative(previous.createdAt)}.
        </p>
      )}
      {dependents.length > 0 && (
        <p>Projets qui en dépendent : {[...new Set(dependents.map(envLabel))].join(', ')}.</p>
      )}
    </AlertFrame>
  )
}

function JournalLink({ target, deploymentId }: { target: EnvTarget; deploymentId: string }) {
  return (
    <Button variant="outline" asChild>
      <Link
        to="/projets/$slug/deploiements/$deploymentId"
        params={{ slug: target.projectSlug, deploymentId }}
      >
        <ScrollText />
        Voir pourquoi
      </Link>
    </Button>
  )
}

function RetryButton({ target }: { target: EnvTarget }) {
  const workbench = useWorkbench()
  if (!workbench.canDeploy) return null
  return (
    <Button variant="outline" onClick={() => workbench.openDeploy(target)}>
      <RotateCw />
      Réessayer
    </Button>
  )
}

function RefusedAlert({
  target,
  env,
  where,
  refused,
}: AlertProps & { refused: NonNullable<OverviewEnvironment['refused']> }) {
  return (
    <AlertFrame
      tone="warning"
      where={where}
      title={
        hasVersion(refused)
          ? refused.crashedAt
            ? `${quotedTitle(refused)} a planté en ligne`
            : `${quotedTitle(refused)} n’a pas démarré`
          : refused.crashedAt
            ? 'La dernière version a planté en ligne'
            : 'Le dernier déploiement n’a pas démarré'
      }
      actions={
        <>
          <JournalLink target={target} deploymentId={refused.id} />
          <RetryButton target={target} />
        </>
      }
    >
      <p>
        Vercio a remis{' '}
        {env.current && hasVersion(env.current) ? quotedTitle(env.current) : 'la version d’avant'}{' '}
        {formatRelative(refused.crashedAt ?? refused.finishedAt ?? refused.createdAt)}.
      </p>
      {refused.error && <ErrorLine>{translateMessage(refused.error)}</ErrorLine>}
    </AlertFrame>
  )
}

function FailedDeploymentAlert({ target, env, where }: AlertProps) {
  const failed = env.lastDeployment!
  return (
    <AlertFrame
      tone={env.containers.length ? 'warning' : 'error'}
      where={where}
      title="Le dernier déploiement a échoué"
      actions={
        <>
          <JournalLink target={target} deploymentId={failed.id} />
          <RetryButton target={target} />
        </>
      }
    >
      {env.current && (
        <p>
          La version déployée {formatRelative(env.current.finishedAt ?? env.current.createdAt)} n’a
          pas été remplacée.
        </p>
      )}
      {failed.error && <ErrorLine>{translateMessage(failed.error)}</ErrorLine>}
    </AlertFrame>
  )
}
