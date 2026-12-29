import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ArrowUpCircle, BellOff, Boxes, Loader2, RefreshCcw, Server, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  DOCKER_UPGRADE_FINISHED,
  type DockerEngineStatus,
  type DockerEngineUpdate,
  type DockerUpgradePhase,
  type DockerUpgradeRun,
  type ImageUpdate,
  type ImageUpdatesView,
} from '@vercio/shared'
import { PageHeader } from '@/components/layout/app-layout'
import { ImageSnoozeMenu } from '@/components/projects/image-snooze-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'
import { translateMessage } from '@/lib/i18n'
import { useImageUpdates } from '@/lib/monitoring'

/**
 * Mises à jour des images tierces (postgres, redis…) et du moteur Docker. Vercio vérifie
 * toutes les 6 h ; le bouton relance tout de suite.
 */
export function ImageUpdatesPage() {
  return (
    <>
      <PageHeader title="Mises à jour" description="Images des services et moteur Docker" />
      <div className="p-4 md:px-8 md:py-4">
        <ImageUpdates />
      </div>
    </>
  )
}

function ImageUpdates() {
  const { canDeploy } = useWorkbench()
  const updates = useImageUpdates()
  const client = useQueryClient()
  const check = useMutation({
    mutationFn: api.system.checkImageUpdates,
    onSuccess: (data) => {
      client.setQueryData(['system', 'image-updates'], data)
      void client.invalidateQueries({ queryKey: ['update-check'] })
      const count = data.images.filter((item) => item.status === 'rebuilt').length
      toast.success(
        count ? `${count} image${count > 1 ? 's' : ''} à mettre à jour` : 'Vérification terminée',
      )
    },
    onError: (error) => toast.error(error.message),
  })

  if (updates.isPending) return <Skeleton className="h-72 w-full" />
  if (updates.error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {updates.error.message}
      </p>
    )
  const data: ImageUpdatesView = updates.data
  const busy = check.isPending || data.checking

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground max-w-2xl text-sm">
          Images des services que Vercio ne construit pas (postgres, redis, adminer…) comparées à
          leur registry toutes les 6 h, et version du moteur Docker de l’hôte.
          {data.checkedAt && ` Dernière vérification ${formatRelative(data.checkedAt)}.`}
        </p>
        {canDeploy && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !data.enabled}
            onClick={() => check.mutate()}
          >
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCcw />}
            Vérifier maintenant
          </Button>
        )}
      </div>
      {!data.enabled && (
        <p className="text-muted-foreground text-sm">
          Vérification désactivée (VERCIO_UPDATE_CHECK=false) : Vercio n’interroge aucun service
          extérieur.
        </p>
      )}
      <DockerCard docker={data.docker} />
      <ImagesCard images={data.images} checked={data.checkedAt !== null} />
    </div>
  )
}

const PHASES: Record<DockerUpgradePhase, string> = {
  starting: 'Démarrage sur l’hôte…',
  upgrading: 'Installation de la nouvelle version…',
  restarting: 'Redémarrage de Docker (les conteneurs redémarrent)…',
  checking: 'Vérification : Docker et Vercio repartent…',
  rolling_back: 'Problème détecté : réinstallation de la version précédente…',
  done: 'Terminé',
  rolled_back: 'Annulé : version précédente rétablie',
  failed: 'Échec',
}

type Confirm = 'upgrade' | 'rollback' | 'live-restore' | null

function DockerCard({ docker }: { docker: DockerEngineUpdate | null }) {
  const client = useQueryClient()
  const { isAdmin } = useWorkbench()
  const [confirm, setConfirm] = useState<Confirm>(null)
  const engine = useQuery({
    queryKey: ['system', 'docker-engine'],
    queryFn: () => api.system.dockerEngine(),
    enabled: isAdmin,
    // Opération en cours : relue souvent ; Vercio peut être injoignable le temps du redémarrage.
    refetchInterval: (query) => {
      const phase = query.state.data?.run?.phase
      return phase && !DOCKER_UPGRADE_FINISHED.includes(phase) ? 3000 : false
    },
    retry: (count) => count < 100,
    retryDelay: 3000,
  })
  const action = useMutation({
    mutationFn: (kind: Exclude<Confirm, null>) =>
      kind === 'upgrade'
        ? api.system.upgradeDocker()
        : kind === 'rollback'
          ? api.system.rollbackDocker()
          : api.system.enableLiveRestore(),
    onSuccess: (data, kind) => {
      client.setQueryData(['system', 'docker-engine'], data)
      setConfirm(null)
      if (kind === 'live-restore')
        toast.success('live-restore activé, sans redémarrer les conteneurs')
    },
    onError: (error) => toast.error(error.message),
  })
  const status: DockerEngineStatus | undefined = engine.data
  const run = status?.run ?? null
  const running = run !== null && !DOCKER_UPGRADE_FINISHED.includes(run.phase)
  const previous = status?.previous ?? null
  const canUpgrade = Boolean(status?.supported && docker?.status === 'available' && !running)

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4">
          <Server className="text-muted-foreground" />
          Moteur Docker
        </CardTitle>
        <CardDescription>
          Mise à jour par le gestionnaire de paquets de l’hôte (apt ou dnf), confiée à systemd :
          elle continue pendant le redémarrage de Docker et de Vercio. Les versions installées sont
          notées avant ; si Docker ou Vercio ne repart pas dans les 3 minutes, elles sont
          réinstallées automatiquement.
        </CardDescription>
        {docker && (
          <CardAction>
            {docker.status === 'available' ? (
              <Badge>Docker {docker.latest} disponible</Badge>
            ) : docker.status === 'up_to_date' ? (
              <Badge variant="secondary">À jour</Badge>
            ) : (
              <Badge variant="outline">Non vérifié</Badge>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {docker ? (
          <div className="space-y-1">
            <p>
              Version installée : <span className="font-mono">{docker.current ?? '—'}</span>
              {docker.latest && (
                <>
                  {' '}
                  · dernière version stable : <span className="font-mono">{docker.latest}</span>
                </>
              )}
            </p>
            {docker.message && (
              <p className="text-muted-foreground">{translateMessage(docker.message)}</p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">Pas encore vérifié.</p>
        )}

        {!isAdmin ? null : engine.isPending && !running ? (
          <Skeleton className="h-8 w-full" />
        ) : engine.error && !running ? (
          <p className="text-muted-foreground">
            Accès à l’hôte impossible : {engine.error.message}
          </p>
        ) : status && !status.supported ? (
          <div className="text-muted-foreground space-y-1">
            <p>{translateMessage(status.reason)}</p>
            <p>
              À la main, sur le serveur :{' '}
              <code className="text-xs">
                sudo apt update &amp;&amp; sudo apt install --only-upgrade docker-ce docker-ce-cli
                containerd.io docker-buildx-plugin docker-compose-plugin
              </code>
            </p>
          </div>
        ) : null}

        {run && <RunState run={run} offline={running && engine.isError} />}

        {status?.liveRestore === false && !running && (
          <p className="text-muted-foreground">
            live-restore est désactivé : pendant une mise à jour, tous les conteneurs s’arrêtent le
            temps que Docker redémarre. Activé, ils continuent de tourner (sauf changement de
            version majeure, où ils peuvent quand même redémarrer).
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {canUpgrade && (
            <Button size="sm" onClick={() => setConfirm('upgrade')}>
              <ArrowUpCircle />
              Mettre à jour Docker
            </Button>
          )}
          {previous && !running && (
            <Button size="sm" variant="outline" onClick={() => setConfirm('rollback')}>
              <Undo2 />
              Revenir à Docker {previous.version ?? 'précédent'}
            </Button>
          )}
          {status?.liveRestore === false && !running && status.packageManager && (
            <Button size="sm" variant="outline" onClick={() => setConfirm('live-restore')}>
              Activer live-restore
            </Button>
          )}
        </div>
      </CardContent>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === 'upgrade'
                ? `Mettre à jour Docker${docker?.latest ? ` vers ${docker.latest}` : ''} ?`
                : confirm === 'rollback'
                  ? `Revenir à Docker ${previous?.version ?? 'précédent'} ?`
                  : 'Activer live-restore ?'}
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2">
                {confirm === 'live-restore' ? (
                  <p>
                    Vercio ajoute <code>&quot;live-restore&quot;: true</code> à
                    /etc/docker/daemon.json (copie gardée en daemon.json.vercio-bak) puis recharge
                    Docker, sans arrêter les conteneurs. Si Docker refuse, le fichier d’origine est
                    remis.
                  </p>
                ) : (
                  <>
                    <p>
                      Docker va redémarrer :{' '}
                      {status?.liveRestore
                        ? 'avec live-restore, les conteneurs devraient continuer de tourner.'
                        : 'tous les projets et Vercio seront coupés environ une minute.'}{' '}
                      Cette page se reconnecte toute seule.
                    </p>
                    <p>
                      {confirm === 'upgrade'
                        ? 'Si Docker ou Vercio ne repart pas dans les 3 minutes, les versions actuelles sont réinstallées automatiquement. Vous pourrez aussi revenir en arrière plus tard depuis cette page.'
                        : 'Les versions notées avant la dernière mise à jour sont réinstallées.'}
                    </p>
                    {status && Object.keys(status.packages).length > 0 && (
                      <p className="font-mono text-xs">
                        {Object.entries(
                          confirm === 'rollback' && previous ? previous.packages : status.packages,
                        )
                          .map(([name, version]) => `${name} ${version}`)
                          .join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button disabled={action.isPending} onClick={() => confirm && action.mutate(confirm)}>
              {action.isPending && <Loader2 className="animate-spin" />}
              {confirm === 'upgrade'
                ? 'Mettre à jour'
                : confirm === 'rollback'
                  ? 'Revenir en arrière'
                  : 'Activer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RunState({ run, offline }: { run: DockerUpgradeRun; offline: boolean }) {
  const finished = DOCKER_UPGRADE_FINISHED.includes(run.phase)
  const title =
    run.action === 'upgrade' ? 'Mise à jour de Docker' : 'Retour à la version précédente'
  return (
    <div
      className={cn(
        'space-y-1 rounded-lg border p-3',
        run.phase === 'failed' && 'border-destructive/50',
        run.phase === 'rolled_back' && 'border-warning/50',
      )}
    >
      <p className="flex items-center gap-2 font-medium">
        {!finished && <Loader2 className="size-4 animate-spin" />}
        {title} : {offline ? 'Docker et Vercio redémarrent, reconnexion…' : PHASES[run.phase]}
      </p>
      <p className="text-muted-foreground text-xs">
        {run.from ?? '?'} → {run.to ?? 'dernière version'} ·{' '}
        {formatRelative(run.finishedAt ?? run.startedAt)}
      </p>
      {run.message && (
        <p className={run.phase === 'failed' ? 'text-destructive' : undefined}>
          {translateMessage(run.message)}
        </p>
      )}
      {run.log && (
        <details>
          <summary className="text-muted-foreground cursor-pointer text-xs">
            Journal de l’hôte
          </summary>
          <pre className="bg-muted mt-1 max-h-64 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
            {run.log}
          </pre>
        </details>
      )}
    </div>
  )
}

const isCurrent = ({ status, newer }: ImageUpdate) =>
  status === 'up_to_date' && !newer.minor && !newer.major

function ImagesCard({ images, checked }: { images: ImageUpdate[]; checked: boolean }) {
  const rebuilt = images.filter((item) => item.status === 'rebuilt').length
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4">
          <Boxes className="text-muted-foreground" />
          Images des services
        </CardTitle>
        <CardDescription>
          « Nouvelle image » : le même tag a été reconstruit (correctifs de sécurité) ; un
          redéploiement du projet la télécharge. Une version plus récente (postgres 16 → 17) se
          choisit en changeant le tag dans le fichier Compose : pour une base de données, lisez
          d’abord sa procédure de migration.
        </CardDescription>
        {rebuilt > 0 ? (
          <CardAction>
            <Badge>{rebuilt} à mettre à jour</Badge>
          </CardAction>
        ) : (
          images.length > 0 &&
          images.every(isCurrent) && (
            <CardAction>
              <Badge variant="secondary">Tout est à jour</Badge>
            </CardAction>
          )
        )}
      </CardHeader>
      <CardContent>
        {images.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {checked
              ? 'Aucune image tierce : tous les services sont construits par vos sources.'
              : 'Pas encore vérifié.'}
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {images.map((item) => (
              <ImageRow key={`${item.environmentId}|${item.image}`} item={item} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function ImageRow({ item }: { item: ImageUpdate }) {
  const newer = [item.newer.minor, item.newer.major].filter(Boolean)
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
      <div className="min-w-0 space-y-0.5">
        <p className="font-mono text-xs break-all">{item.image}</p>
        <p className="text-muted-foreground text-xs">
          <Link
            to="/projets/$slug"
            params={{ slug: item.projectSlug }}
            className="hover:text-foreground underline-offset-4 hover:underline"
          >
            {item.projectName}
          </Link>{' '}
          · {item.environmentName} · {item.services.join(', ')}
        </p>
        {item.message && (
          <p className="text-muted-foreground text-xs">{translateMessage(item.message)}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={item.status} />
        {newer.length > 0 && (
          <ImageSnoozeMenu
            item={item}
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs font-medium',
              item.newerSnoozedUntil && 'text-muted-foreground border-dashed',
            )}
          >
            {item.newerSnoozedUntil && <BellOff className="size-3" aria-label="en sourdine" />}
            {newer.join(' · ')} disponible
          </ImageSnoozeMenu>
        )}
      </div>
    </li>
  )
}

function StatusBadge({ status }: { status: ImageUpdate['status'] }) {
  switch (status) {
    case 'rebuilt':
      return <Badge>Nouvelle image</Badge>
    case 'up_to_date':
      return <Badge variant="secondary">À jour</Badge>
    case 'local':
      return <Badge variant="outline">Image locale</Badge>
    default:
      return <Badge variant="destructive">Erreur</Badge>
  }
}
