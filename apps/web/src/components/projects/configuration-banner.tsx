import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, GitCompare, Info, Loader2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  hasChanges,
  type DeploymentPreview,
  type DeploymentSummary,
  type EnvironmentView,
  type ProjectView,
} from '@vercio/shared'
import { describeChanges } from '@/components/projects/configuration-changes'
import { isFinal } from '@/components/projects/deployment-status'
import { envTarget } from '@/components/projects/environment-parts'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { useDeploymentPreview } from '@/lib/deployment-preview'
import { hasVersion, quotedTitle } from '@/lib/commits'
import { formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

function reason(current: DeploymentSummary, preview: DeploymentPreview): string {
  const online = hasVersion(current) ? quotedTitle(current) : null
  if (preview.failed) {
    const failed = `Leur déploiement a échoué ${formatRelative(preview.failed.at)}.`
    return online
      ? `${failed} Le projet tourne toujours avec ${online}.`
      : `${failed} Le projet tourne toujours avec la version d’avant.`
  }
  if (current.trigger === 'rollback') {
    return online
      ? `Vous êtes revenu à ${online}. Le prochain déploiement remettra ces modifications.`
      : 'Vous êtes revenu à une version antérieure. Le prochain déploiement remettra ces modifications.'
  }
  return 'Elles partiront au prochain déploiement.'
}

/** Signale que « Redéployer » n'installerait pas ce qui tourne aujourd'hui. */
export function ConfigurationBanner({
  project,
  environment,
  belowAlert = false,
}: {
  project: ProjectView
  environment: EnvironmentView
  /** L'échec est déjà expliqué par l'alerte juste au-dessus. */
  belowAlert?: boolean
}) {
  const workbench = useWorkbench()
  const [restoring, setRestoring] = useState(false)
  const { data: preview } = useDeploymentPreview(project, environment)
  const { current, lastDeployment } = environment
  const deploying = lastDeployment && !isFinal(lastDeployment.status)
  if (!preview?.changes || !current || deploying || !hasChanges(preview.changes)) return null

  const risky = !belowAlert && (preview.failed !== null || current.trigger === 'rollback')
  const Icon = risky ? AlertTriangle : Info
  return (
    <section
      aria-label="Configuration non déployée"
      className={cn(
        'space-y-3 rounded-2xl p-4 text-sm md:px-5',
        risky ? 'bg-warning-soft' : 'bg-card',
      )}
    >
      <div className="flex items-start gap-3">
        <Icon
          className={cn('mt-0.5 size-4 shrink-0', risky ? 'text-warning' : 'text-muted-foreground')}
        />
        <div className="min-w-0 space-y-1">
          <p className="font-medium">Vos dernières modifications ne sont pas en ligne</p>
          {!belowAlert && <p className="text-muted-foreground">{reason(current, preview)}</p>}
          <ul className="space-y-0.5 pt-1">
            {describeChanges(preview.changes).map((line) => (
              <li key={line} className="wrap-anywhere">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pl-7 empty:hidden">
        {workbench.canDeploy && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => workbench.openDeploy(envTarget(project, environment))}
          >
            <GitCompare />
            Voir les différences
          </Button>
        )}
        {workbench.isAdmin && preview.restorable && (
          <Button size="sm" variant="ghost" onClick={() => setRestoring(true)}>
            <Undo2 />
            Reprendre la configuration en ligne
          </Button>
        )}
      </div>
      {restoring && (
        <RestoreConfigurationDialog
          project={project}
          environment={environment}
          preview={preview}
          onClose={() => setRestoring(false)}
        />
      )}
    </section>
  )
}

function RestoreConfigurationDialog({
  project,
  environment,
  preview,
  onClose,
}: {
  project: ProjectView
  environment: EnvironmentView
  preview: DeploymentPreview
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { services, sections, variables } = preview.changes!
  const restore = useMutation({
    mutationFn: () => api.deployments.restoreConfiguration(project.id, environment.id),
    onSuccess: async () => {
      toast.success('Configuration en ligne reprise')
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Reprendre la configuration en ligne ?</DialogTitle>
          <DialogDescription>
            Les modifications enregistrées et jamais mises en ligne seront perdues. Les conteneurs
            ne sont pas touchés.
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {services.length + sections.length > 0 && (
            <li>Le fichier Compose et les versions suivies redeviennent ceux en ligne.</li>
          )}
          {Boolean(variables?.length) && (
            <li>
              Variables remises à leur valeur en ligne :{' '}
              {variables!
                .map((item) => (item.kind === 'added' ? `${item.key} (supprimée)` : item.key))
                .join(', ')}
            </li>
          )}
          {project.environments.length > 1 && (
            <li>
              Le fichier Compose et les variables partagées changent aussi pour les autres
              environnements du projet.
            </li>
          )}
        </ul>
        {restore.error && (
          <p role="alert" className="text-destructive text-sm">
            {restore.error.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={() => restore.mutate()} disabled={restore.isPending}>
            {restore.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
            Reprendre la configuration en ligne
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
