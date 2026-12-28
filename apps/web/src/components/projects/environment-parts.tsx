import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  DatabaseBackup,
  ExternalLink,
  Loader2,
  Lock,
  Play,
  RefreshCcw,
  Rocket,
  RotateCw,
  ShieldAlert,
  Square,
} from 'lucide-react'
import {
  emptyCounts,
  type ContainerUsage,
  type EnvironmentUpdateCheck,
  type OverviewEnvironment,
  type OverviewProject,
} from '@vercio/shared'
import { useContainerActions } from '@/components/containers/container-actions'
import { ContainerList } from '@/components/containers/container-list'
import { deployedTags } from '@/components/projects/deployment-status'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { Button } from '@/components/ui/button'
import { useWorkbench, type EnvTarget } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { ImageSnoozeMenu, newerLabel } from './image-snooze-menu'
import { countsLabel } from '@/components/security/vulnerability-parts'
import { formatDateTime, formatRelative } from '@/lib/format'
import { environmentStatus, TONE_TEXT } from '@/lib/overview'
import { StatusDot } from '@/components/common/status-dot'
import { cn } from '@/lib/utils'
import { translateMessage } from '@/lib/i18n'

const STORAGE_KEY = 'vercio:environnement'

/** Environnement affiché pour un projet : le dernier choisi, sinon le premier. */
export function useChosenEnvironment<E extends { id: string; slug: string }>(
  project: { id: string; environments: E[] },
  initialSlug?: string,
) {
  const [chosen, setChosen] = useState<string | null>(() => {
    if (initialSlug) return project.environments.find((env) => env.slug === initialSlug)?.id ?? null
    try {
      return localStorage.getItem(`${STORAGE_KEY}:${project.id}`)
    } catch {
      return null
    }
  })
  const env =
    project.environments.find((item) => item.id === chosen) ?? project.environments[0] ?? null
  const choose = (id: string) => {
    setChosen(id)
    try {
      localStorage.setItem(`${STORAGE_KEY}:${project.id}`, id)
    } catch {
      // Stockage indisponible (navigation privée) : le choix vaut pour cette page.
    }
  }
  return [env, choose] as const
}

export function envTarget(
  project: { id: string; slug: string; name: string },
  env: { id: string; name: string },
): EnvTarget {
  return {
    projectId: project.id,
    projectSlug: project.slug,
    projectName: project.name,
    envId: env.id,
    envName: env.name,
  }
}

/** Sélecteur discret d'environnement : affiché seulement s'il y en a plusieurs. */
export function EnvironmentPills({
  environments,
  value,
  onChange,
}: {
  environments: OverviewEnvironment[]
  value: string
  onChange: (id: string) => void
}) {
  if (environments.length < 2) return null
  return (
    <div
      role="radiogroup"
      aria-label="Environnement"
      className="bg-muted inline-flex rounded-lg p-1"
    >
      {environments.map((env) => {
        const tone = environmentStatus(env).tone
        return (
          <button
            key={env.id}
            type="button"
            role="radio"
            aria-checked={env.id === value}
            onClick={() => onChange(env.id)}
            className={cn(
              'flex min-h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium',
              env.id === value ? 'bg-background' : 'text-muted-foreground',
            )}
          >
            <StatusDot tone={tone} />
            {env.name}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Boutons selon l'état de l'environnement : jamais déployé (ou sans conteneur) → « Déployer » ;
 * arrêté → « Démarrer » ; en marche → « Redémarrer », « Arrêter ». « Mettre à jour » n'apparaît
 * que si le registry a de nouvelles images ; sinon un bouton discret « Redéployer » (après un
 * changement de variables, par exemple).
 */
export function EnvironmentActions({
  target,
  env,
  actions,
  compact = false,
  url,
}: {
  target: EnvTarget
  env: OverviewEnvironment
  actions: ReturnType<typeof useContainerActions>
  compact?: boolean
  /** Adresse du site : bouton « Ouvrir le site ». */
  url?: string | null
}) {
  const workbench = useWorkbench()
  const update = useUpdateCheck(
    target,
    env.current?.id ?? null,
    workbench.canDeploy &&
      env.containers.length > 0 &&
      env.lastDeployment?.status !== 'queued' &&
      env.lastDeployment?.status !== 'running',
  )
  const open = url && (
    <Button size="sm" variant="outline" asChild>
      <a href={url} target="_blank" rel="noreferrer" title={url}>
        <ExternalLink />
        {compact ? 'Ouvrir' : 'Ouvrir le site'}
      </a>
    </Button>
  )
  if (!workbench.canDeploy) return open || null
  const deploying =
    env.lastDeployment?.status === 'queued' || env.lastDeployment?.status === 'running'
  const hasContainers = env.containers.length > 0
  const anyRunning = env.containers.some((container) => container.state === 'running')
  const stopped = hasContainers && !anyRunning
  const whole = actions.pending && !actions.pending.service ? actions.pending.action : null
  const disabled = actions.busy || deploying
  const rebuilt = rebuiltImages(update.data)
  const available = update.data?.status === 'available' || rebuilt.length > 0

  const deploy =
    deploying || !hasContainers || available ? (
      <Button
        size="sm"
        variant={stopped && !available ? 'outline' : 'default'}
        title={available ? availableTitle(update.data!) : undefined}
        onClick={() => workbench.openDeploy(target)}
      >
        {deploying ? <Loader2 className="animate-spin" /> : <Rocket />}
        {deploying ? 'Déploiement…' : hasContainers ? 'Mettre à jour' : 'Déployer'}
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        title={redeployTitle(update.data)}
        aria-label="Redéployer"
        onClick={() => workbench.openDeploy(target)}
      >
        <RefreshCcw />
        {!compact && 'Redéployer'}
      </Button>
    )
  return (
    <div className="flex flex-wrap items-center gap-2">
      {open}
      {stopped && (
        <Button
          size="sm"
          disabled={disabled}
          onClick={() => actions.run('start')}
          aria-label="Démarrer"
        >
          {whole === 'start' ? <Loader2 className="animate-spin" /> : <Play />}
          {!compact && 'Démarrer'}
        </Button>
      )}
      {deploy}
      {anyRunning && (
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => actions.run('restart')}
            aria-label="Redémarrer"
          >
            {whole === 'restart' ? <Loader2 className="animate-spin" /> : <RotateCw />}
            {!compact && 'Redémarrer'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:text-destructive"
            disabled={disabled}
            onClick={() => actions.run('stop')}
            aria-label="Arrêter"
          >
            <Square />
            {!compact && 'Arrêter'}
          </Button>
        </>
      )}
    </div>
  )
}

/** Images tierces reconstruites pour le même tag (postgres:16…) : un redéploiement les télécharge. */
function rebuiltImages(check: EnvironmentUpdateCheck | undefined): string[] {
  return (check?.images ?? []).filter((item) => item.status === 'rebuilt').map((item) => item.image)
}

function availableTitle(check: EnvironmentUpdateCheck): string {
  const parts: string[] = []
  if (check.status === 'available') parts.push(`Nouvelle version : ${check.tags.join(', ')}`)
  const rebuilt = rebuiltImages(check)
  if (rebuilt.length) parts.push(`Nouvelle image : ${rebuilt.join(', ')}`)
  return parts.join(' · ')
}

/**
 * Images tierces de l'environnement : nouvelle image pour le même tag (mise à jour par un
 * redéploiement) ou version plus récente à choisir dans le fichier Compose.
 */
export function ImageUpdatesLine({ target, env }: { target: EnvTarget; env: OverviewEnvironment }) {
  const workbench = useWorkbench()
  const update = useUpdateCheck(
    target,
    env.current?.id ?? null,
    workbench.canDeploy &&
      env.containers.length > 0 &&
      env.lastDeployment?.status !== 'queued' &&
      env.lastDeployment?.status !== 'running',
  )
  const images = update.data?.images ?? []
  const rebuilt = images.filter((item) => item.status === 'rebuilt')
  // Versions plus récentes en sourdine : plus affichées sur le projet (Paramètres → Mises à jour).
  const newer = images.filter(
    (item) => (item.newer.minor || item.newer.major) && !item.newerSnoozedUntil,
  )
  if (!rebuilt.length && !newer.length) return null
  return (
    <>
      {rebuilt.length > 0 && (
        <span
          className="text-brand font-medium"
          title="Le même tag a été reconstruit (correctifs) : « Mettre à jour » télécharge la nouvelle image"
        >
          Nouvelle image : {rebuilt.map((item) => item.image).join(', ')}
        </span>
      )}
      {newer.map((item) => (
        <ImageSnoozeMenu key={item.image} item={item}>
          {item.image} → {newerLabel(item)} disponible
        </ImageSnoozeMenu>
      ))}
    </>
  )
}

/** Failles critiques ou hautes corrigeables des images en service : lien vers l'onglet Sécurité. */
export function VulnerabilityLine({
  target,
  env,
  projectSlug,
}: {
  target: EnvTarget
  env: OverviewEnvironment
  projectSlug: string
}) {
  const summary = useQuery({
    queryKey: ['vulnerability-summary', target.envId],
    queryFn: () => api.vulnerabilities.summary(target.projectId, target.envId),
    enabled: env.containers.length > 0,
    staleTime: 60_000,
    refetchInterval: 300_000,
    retry: false,
  })
  const data = summary.data?.summary
  if (!data) return null
  const critical = data.fixable.critical
  const high = data.fixable.high
  if (!critical && !high) return null
  return (
    <Link
      to="/projets/$slug"
      params={{ slug: projectSlug }}
      search={{ onglet: 'securite', env: env.slug }}
      className={cn(
        'flex min-h-6 items-center gap-1 font-medium underline-offset-4 hover:underline',
        critical ? 'text-destructive' : 'text-warning',
      )}
      title="Failles corrigeables dans les images en service"
    >
      <ShieldAlert className="size-3.5" />
      {countsLabel({ ...emptyCounts(), critical, high }, true)}
    </Link>
  )
}

/** Nouvelle version à déployer ? Relu toutes les 2 min et au retour sur l'onglet. */
function useUpdateCheck(target: EnvTarget, currentId: string | null, enabled: boolean) {
  return useQuery({
    // Nouvelle clé après chaque déploiement : l'état est relu tout de suite.
    queryKey: ['update-check', target.envId, currentId],
    queryFn: () => api.deployments.updateCheck(target.projectId, target.envId),
    enabled,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: false,
  })
}

function redeployTitle(check: EnvironmentUpdateCheck | undefined): string {
  switch (check?.status) {
    case 'up_to_date':
      return `À jour (${check.tags.join(', ')}) : redéployer la même version`
    case 'fixed':
      return 'Images fixes : redéployer (relit le fichier Compose et les variables)'
    case 'locked':
      return 'Version verrouillée : redéployer la même version'
    case 'error':
      return `Nouvelle version non vérifiée : ${check.message ?? 'registry injoignable'}`
    default:
      return 'Redéployer'
  }
}

/** Ligne « version en service », discrète. */
export function VersionLine({ env }: { env: OverviewEnvironment }) {
  if (!env.current) return null
  const at = env.current.finishedAt ?? env.current.createdAt
  const tags = Object.keys(env.current.versions).length ? deployedTags(env.current) : null
  return (
    <span title={formatDateTime(at)}>
      {tags ? (
        <>
          <span className="text-foreground font-mono">{tags}</span> en service depuis{' '}
        </>
      ) : (
        'Déployé '
      )}
      {formatRelative(at)}
      {env.locked && <Lock className="ml-1 inline size-3" aria-label="version verrouillée" />}
    </span>
  )
}

/** « Sauvegardé il y a 3 h », en rouge si la dernière a échoué. */
export function BackupLine({
  env,
  projectSlug,
}: {
  env: OverviewEnvironment
  projectSlug: string
}) {
  const backup = env.lastBackup
  if (!backup) return null
  const at = backup.finishedAt ?? backup.startedAt
  const label =
    backup.status === 'running'
      ? 'Sauvegarde en cours'
      : backup.status === 'failed'
        ? `Sauvegarde échouée ${formatRelative(at)}`
        : backup.status === 'partial'
          ? `Sauvegarde incomplète ${formatRelative(at)}`
          : `Sauvegardé ${formatRelative(at)}`
  return (
    <Link
      to="/projets/$slug"
      params={{ slug: projectSlug }}
      search={{ onglet: 'sauvegardes', env: env.slug }}
      title={formatDateTime(at)}
      className={cn(
        'inline-flex min-h-6 items-center gap-1 hover:underline',
        backup.status === 'failed' && 'text-destructive',
        backup.status === 'partial' && 'text-warning',
      )}
    >
      <DatabaseBackup className="size-3" />
      {label}
    </Link>
  )
}

/** Carte d'un projet sur l'accueil : son état, ses conteneurs et les actions courantes. */
export function ProjectOverviewCard({
  project,
  usage,
}: {
  project: OverviewProject
  usage?: Map<string, ContainerUsage>
}) {
  const [env, choose] = useChosenEnvironment(project)
  if (!env) return null
  return <CardBody key={env.id} project={project} env={env} onChoose={choose} usage={usage} />
}

function CardBody({
  project,
  env,
  onChoose,
  usage,
}: {
  project: OverviewProject
  env: OverviewEnvironment
  onChoose: (id: string) => void
  usage?: Map<string, ContainerUsage>
}) {
  const target = envTarget(project, env)
  const actions = useContainerActions(target)
  const status = environmentStatus(env)
  return (
    <article className="bg-card flex flex-col gap-4 rounded-2xl p-4 md:p-5">
      <header className="flex flex-wrap items-start gap-3">
        <Link
          to="/projets/$slug"
          params={{ slug: project.slug }}
          className="shrink-0"
          tabIndex={-1}
          aria-hidden
        >
          <ProjectAvatar project={project} size="lg" />
        </Link>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-semibold">
              <Link to="/projets/$slug" params={{ slug: project.slug }} className="hover:underline">
                {project.name}
              </Link>
            </h2>
            <EnvironmentPills
              environments={project.environments}
              value={env.id}
              onChange={onChoose}
            />
          </div>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
            <span className={cn('flex items-center gap-1.5 font-medium', TONE_TEXT[status.tone])}>
              <StatusDot tone={status.tone} />
              {status.label}
            </span>
            <VersionLine env={env} />
            <BackupLine env={env} projectSlug={project.slug} />
            <ImageUpdatesLine target={target} env={env} />
            <VulnerabilityLine target={target} env={env} projectSlug={project.slug} />
          </p>
        </div>
        <div className="w-full sm:w-auto">
          <EnvironmentActions
            target={target}
            env={env}
            actions={actions}
            url={project.url}
            compact
          />
        </div>
      </header>
      {env.lastDeployment?.status === 'failed' && (
        <p className="text-destructive text-xs">
          Dernier déploiement échoué
          {env.lastDeployment.error ? ` : ${translateMessage(env.lastDeployment.error)}` : ''}{' '}
          <Link
            to="/projets/$slug/deploiements/$deploymentId"
            params={{ slug: project.slug, deploymentId: env.lastDeployment.id }}
            className="underline underline-offset-4"
          >
            Journal
          </Link>
        </p>
      )}
      {env.containers.length > 0 ? (
        <ContainerList
          target={target}
          containers={env.containers}
          usage={usage}
          alerts={env.alerts}
          actions={actions}
        />
      ) : (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-4 text-center text-sm">
          {env.current ? 'Aucun conteneur.' : 'Jamais déployé : cliquez sur « Déployer ».'}
        </p>
      )}
      {actions.dialog}
    </article>
  )
}
