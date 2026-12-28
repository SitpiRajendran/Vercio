import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  DatabaseBackup,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Play,
  Rocket,
  RotateCw,
  ShieldAlert,
  Square,
} from 'lucide-react'
import { emptyCounts, type EnvironmentUpdateCheck, type OverviewEnvironment } from '@vercio/shared'
import { useContainerActions } from '@/components/containers/container-actions'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useWorkbench, type EnvTarget } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { ImageSnoozeMenu, newerLabel } from './image-snooze-menu'
import { countsLabel } from '@/components/security/vulnerability-parts'
import { formatDateTime, formatRelative } from '@/lib/format'
import { environmentStatus } from '@/lib/overview'
import { isDeploying } from '@/lib/pending'
import { StatusDot } from '@/components/common/status-dot'
import { cn } from '@/lib/utils'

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
      className="bg-soft inline-flex rounded-full p-1"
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
              'flex min-h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium',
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

export function EnvironmentActions({
  target,
  env,
  actions,
  url,
}: {
  target: EnvTarget
  env: OverviewEnvironment
  actions: ReturnType<typeof useContainerActions>
  url?: string | null
}) {
  const workbench = useWorkbench()
  const deploying = isDeploying(env)
  const hasContainers = env.containers.length > 0
  const anyRunning = env.containers.some((container) => container.state === 'running')
  const disabled = actions.busy || deploying
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <OpenSiteButton url={url} />
      {workbench.canDeploy && !hasContainers && !deploying && (
        <Button size="sm" variant="deploy" onClick={() => workbench.openDeploy(target)}>
          <Rocket />
          Déployer
        </Button>
      )}
      {workbench.canDeploy && deploying && (
        <Button size="sm" variant="outline" onClick={() => workbench.openDeploy(target)}>
          <Loader2 className="animate-spin" />
          Suivre le déploiement
        </Button>
      )}
      {workbench.canDeploy && hasContainers && !anyRunning && (
        <Button size="sm" disabled={disabled} onClick={() => actions.run('start')}>
          {actions.busy ? <Loader2 className="animate-spin" /> : <Play />}
          Démarrer
        </Button>
      )}
      {workbench.canDeploy && hasContainers && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={`Actions sur ${target.projectName}`}
            >
              {actions.busy ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={disabled} onSelect={() => workbench.openDeploy(target)}>
              <Rocket />
              Déployer…
            </DropdownMenuItem>
            {anyRunning && (
              <>
                <DropdownMenuItem disabled={disabled} onSelect={() => actions.run('restart')}>
                  <RotateCw />
                  Redémarrer
                </DropdownMenuItem>
                <DropdownMenuItem disabled={disabled} onSelect={() => actions.run('stop')}>
                  <Square />
                  Arrêter…
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

export function OpenSiteButton({ url }: { url?: string | null }) {
  if (!url) return null
  return (
    <Button size="sm" variant="outline" asChild>
      <a href={url} target="_blank" rel="noreferrer" title={url}>
        <ExternalLink />
        Ouvrir
      </a>
    </Button>
  )
}

/**
 * Images tierces de l'environnement : nouvelle image pour le même tag (mise à jour par un
 * redéploiement) ou version plus récente à choisir dans le fichier Compose.
 */
export function ImageUpdatesLine({ check }: { check: EnvironmentUpdateCheck | undefined }) {
  const images = check?.images ?? []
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
          title="Le même tag a été reconstruit (correctifs) : « Déployer » télécharge la nouvelle image"
        >
          Nouvelle image : {rebuilt.map((item) => item.image).join(', ')}
        </span>
      )}
      {newer.length === 1 && (
        <ImageSnoozeMenu item={newer[0]!}>
          {newer[0]!.image} → {newerLabel(newer[0]!)} disponible
        </ImageSnoozeMenu>
      )}
      {newer.length > 1 && (
        <details>
          <summary className="hover:text-foreground min-h-6 underline-offset-4 hover:underline">
            {newer.length} images ont une version plus récente
          </summary>
          <ul className="mt-1 mb-2 space-y-1">
            {newer.map((item) => (
              <li key={item.image}>
                <ImageSnoozeMenu item={item}>
                  {item.image} → {newerLabel(item)}
                </ImageSnoozeMenu>
              </li>
            ))}
          </ul>
        </details>
      )}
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
