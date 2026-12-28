import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CheckCircle2, ExternalLink, Loader2, Lock, Rocket, RotateCw, XCircle } from 'lucide-react'
import {
  hasChanges,
  type DeploymentDetail,
  type DeploymentInput,
  type ProjectView,
} from '@vercio/shared'
import { LogViewer } from '@/components/containers/log-viewer'
import { DeploymentLog, useDeploymentStream } from '@/components/projects/deployment-log'
import { DeploymentPreviewDetails } from '@/components/projects/deployment-preview'
import { DeploymentStatusBadge, isFinal } from '@/components/projects/deployment-status'
import { DeploymentSteps } from '@/components/projects/deployment-steps'
import { VersionPicker } from '@/components/projects/version-picker'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { deploymentTitle } from '@/lib/commits'
import { useDeploymentPreview } from '@/lib/deployment-preview'
import type { EnvTarget } from './workbench'
import { translateMessage } from '@/lib/i18n'

type ChosenVersions = Record<string, string>
type DeployedVersion = NonNullable<NonNullable<DeploymentInput>['version']>

/**
 * Mise à jour d'un environnement sans quitter la page : confirmation, journal en direct,
 * puis logs des conteneurs démarrés.
 */
export function DeploySheet({
  target,
  onClose,
}: {
  target: EnvTarget | null
  onClose: () => void
}) {
  return (
    <Sheet open={!!target} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-3xl">
        {target && <DeployPanel key={target.envId} target={target} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  )
}

function DeployPanel({ target, onClose }: { target: EnvTarget; onClose: () => void }) {
  const queryClient = useQueryClient()
  const project = useQuery({
    queryKey: ['projects', target.projectSlug],
    queryFn: () => api.projects.get(target.projectSlug),
  })
  const environment = project.data?.environments.find((env) => env.id === target.envId)
  // Un déploiement déjà en cours est suivi directement.
  const running =
    environment?.lastDeployment &&
    (environment.lastDeployment.status === 'queued' ||
      environment.lastDeployment.status === 'running')
      ? environment.lastDeployment.id
      : null
  const [started, setStarted] = useState<string | null>(null)
  const deploymentId = started ?? running

  const deploy = useMutation({
    mutationFn: async ({
      version,
      chosen,
    }: {
      version: DeployedVersion
      chosen: ChosenVersions
    }) => {
      if (environment && version === 'saved' && Object.keys(chosen).length > 0) {
        const updated = await api.projects.updateEnvironment(target.projectId, target.envId, {
          name: environment.name,
          sources: environment.sources.map((source) => {
            const ref = chosen[source.appSourceId]
            return {
              source: source.appSourceId,
              branch: source.branch,
              ref: ref ?? source.ref,
              mode: ref === undefined ? source.mode : ref === 'latest' ? 'tracking' : 'locked',
            }
          }),
        })
        queryClient.setQueryData(['projects', target.projectSlug], updated)
      }
      return api.deployments.start(target.projectId, target.envId, { version })
    },
    onSuccess: (deployment) => {
      setStarted(deployment.id)
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['deployments', 'list', target.envId] })
    },
  })

  return (
    <>
      <SheetHeader className="pr-10">
        <SheetTitle className="flex items-center gap-2">
          <Rocket className="size-4" />
          Déployer {target.projectName}
        </SheetTitle>
        <SheetDescription>{target.envName}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        {project.isPending && <Skeleton className="h-32 w-full" />}
        {project.data && environment && !deploymentId && (
          <Confirm
            project={project.data}
            envId={target.envId}
            pending={deploy.isPending ? deploy.variables.version : null}
            error={deploy.error?.message ?? null}
            onDeploy={(version, chosen) => deploy.mutate({ version, chosen })}
            onCancel={onClose}
          />
        )}
        {deploymentId && <Progress target={target} deploymentId={deploymentId} />}
      </div>
    </>
  )
}

function Confirm({
  project,
  envId,
  pending,
  error,
  onDeploy,
  onCancel,
}: {
  project: ProjectView
  envId: string
  pending: DeployedVersion | null
  error: string | null
  onDeploy: (version: DeployedVersion, chosen: ChosenVersions) => void
  onCancel: () => void
}) {
  const environment = project.environments.find((env) => env.id === envId)!
  const [chosen, setChosen] = useState<ChosenVersions>({})
  const preview = useDeploymentPreview(project, environment, chosen)
  const differs = Boolean(
    environment.current && preview.data?.changes && hasChanges(preview.data.changes),
  )
  const failedBefore = differs && preview.data!.failed !== null
  const frozen = environment.sources.some(
    (source) => (chosen[source.appSourceId] ?? source.ref) !== 'latest',
  )
  return (
    <div className="space-y-5">
      {environment.sources.map((source) => {
        const info = project.sources.find((item) => item.id === source.appSourceId)
        return (
          <div key={source.appSourceId} className="space-y-2">
            <p className="text-muted-foreground text-sm">
              {info?.repository}, branche {source.branch}
            </p>
            <VersionPicker
              projectId={project.id}
              project={project}
              sourceId={source.appSourceId}
              branch={source.branch}
              value={chosen[source.appSourceId] ?? source.ref}
              onlineSha={environment.current?.versions[source.appSourceId]?.commit?.sha}
              onChange={(ref) => setChosen({ ...chosen, [source.appSourceId]: ref })}
            />
          </div>
        )
      })}
      {frozen && (
        <p className="flex items-start gap-2 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0" />
          Le projet restera figé sur ce commit : les suivants ne partiront pas tout seuls.
        </p>
      )}
      {preview.isPending && <Skeleton className="h-32 w-full" />}
      {preview.error && (
        <p role="alert" className="text-destructive text-sm">
          {preview.error.message}
        </p>
      )}
      {preview.data && (
        <DeploymentPreviewDetails preview={preview.data} environment={environment} />
      )}
      <p className="text-muted-foreground text-sm">
        {environment.current
          ? environment.autoRollback.onStartFailure
            ? 'Si le nouveau commit ne démarre pas, Vercio remet tout seul la version d’avant.'
            : 'Retour automatique coupé : si le nouveau commit ne démarre pas, il reste en place.'
          : 'Vercio télécharge les images, puis crée et démarre les conteneurs.'}
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        {differs && (
          <Button
            variant={failedBefore ? 'deploy' : 'outline'}
            onClick={() => onDeploy('current', {})}
            disabled={pending !== null}
          >
            {pending === 'current' ? <Loader2 className="animate-spin" /> : <RotateCw />}
            Redéployer la version en ligne
          </Button>
        )}
        <Button
          variant={failedBefore ? 'outline' : 'deploy'}
          onClick={() => onDeploy('saved', chosen)}
          disabled={pending !== null || preview.isPending}
        >
          {pending === 'saved' ? <Loader2 className="animate-spin" /> : <Rocket />}
          {differs ? 'Déployer ces modifications' : 'Déployer'}
        </Button>
      </div>
    </div>
  )
}

function Progress({ target, deploymentId }: { target: EnvTarget; deploymentId: string }) {
  const detail = useQuery({
    queryKey: ['deployments', deploymentId],
    queryFn: () => api.deployments.get(deploymentId),
  })
  if (detail.isPending) return <Skeleton className="h-64 w-full" />
  if (detail.error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {detail.error.message}
      </p>
    )
  return <Stream key={detail.data.id} target={target} detail={detail.data} />
}

function Stream({ target, detail }: { target: EnvTarget; detail: DeploymentDetail }) {
  const queryClient = useQueryClient()
  const { logs, summary } = useDeploymentStream(detail)
  const done = isFinal(summary.status)
  const [refreshed, setRefreshed] = useState(false)
  if (done && !refreshed) {
    setRefreshed(true)
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
    void queryClient.invalidateQueries({ queryKey: ['projects', target.projectSlug] })
    void queryClient.invalidateQueries({ queryKey: ['events'] })
    void queryClient.invalidateQueries({ queryKey: ['deployments', 'list', target.envId] })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <DeploymentStatusBadge status={summary.status} />
        <span className="text-muted-foreground text-xs">{done ? '' : 'Journal en direct'}</span>
        <Button variant="ghost" size="sm" className="ml-auto" asChild>
          <Link
            to="/projets/$slug/deploiements/$deploymentId"
            params={{ slug: target.projectSlug, deploymentId: summary.id }}
          >
            <ExternalLink />
            Page du déploiement
          </Link>
        </Button>
      </div>
      <DeploymentSteps logs={logs} status={summary.status} />
      {done && summary.status === 'succeeded' && (
        <p className="text-success flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="size-4" />
          En ligne : {deploymentTitle(summary)}
        </p>
      )}
      {done && summary.status !== 'succeeded' && (
        <div className="bg-destructive-soft rounded-xl p-4 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <XCircle className="text-destructive size-4" />
            Le déploiement a échoué
          </p>
          {logs.some((log) => /^↺ Retour automatique/.test(log.line)) && (
            <p className="mt-1">Vercio remet tout seul la version d’avant.</p>
          )}
          {summary.error && (
            <p className="text-muted-foreground mt-1 text-xs">{translateMessage(summary.error)}</p>
          )}
        </div>
      )}
      <DeploymentLog logs={logs} live={!done} />
      {done && (
        <div className="flex h-[26rem] flex-col gap-2">
          <p className="text-sm font-medium">Logs des conteneurs</p>
          <LogViewer
            className="min-h-0 flex-1"
            projectId={target.projectId}
            envId={target.envId}
            service={null}
            downloadName={`${target.projectSlug}-${target.envName}`}
          />
        </div>
      )}
    </div>
  )
}
