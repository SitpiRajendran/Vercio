import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Loader2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { dataLeftBy, hasRole, type DeploymentSummary, type RollbackInput } from '@vercio/shared'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { useCurrentUser } from '@/lib/auth'
import { hasVersion, quotedTitle } from '@/lib/commits'
import { formatDateTime } from '@/lib/format'

export function RollbackButton({
  project,
  deployment,
  history,
  label,
  ...button
}: {
  project: { id: string; slug: string; name: string }
  deployment: DeploymentSummary
  history: DeploymentSummary[]
  label: string
} & Pick<React.ComponentProps<typeof Button>, 'variant' | 'size' | 'className'>) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: user } = useCurrentUser()
  const [open, setOpen] = useState(false)
  const [restoreData, setRestoreData] = useState(false)
  const [confirm, setConfirm] = useState('')
  const hasData = dataLeftBy(history, deployment.id) !== null
  const canRestoreData = hasData && !!user && hasRole(user.roles, 'vercio-admin')

  const rollback = useMutation({
    mutationFn: (input: RollbackInput) =>
      api.deployments.rollback(project.id, deployment.environmentId, deployment.id, input),
    onSuccess: async (created) => {
      toast.success('Retour à cette version lancé')
      await queryClient.invalidateQueries({ queryKey: ['projects', project.slug] })
      await navigate({
        to: '/projets/$slug/deploiements/$deploymentId',
        params: { slug: project.slug, deploymentId: created.id },
      })
    },
  })

  return (
    <>
      <Button {...button} onClick={() => setOpen(true)}>
        <Undo2 />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {hasVersion(deployment)
                ? `Revenir à ${quotedTitle(deployment)} ?`
                : 'Revenir à cette version ?'}
            </DialogTitle>
            <DialogDescription>
              Déployé le {formatDateTime(deployment.createdAt)}. Les images, le fichier Compose et
              les variables de ce déploiement sont repris.
              {hasVersion(deployment) &&
                ' Le projet reste ensuite figé sur cette version : les nouveaux commits ne partent plus tout seuls.'}
            </DialogDescription>
          </DialogHeader>
          {canRestoreData && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="rb-data"
                  checked={restoreData}
                  onCheckedChange={(value) => setRestoreData(value === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="rb-data">Remettre aussi les données de cette version</Label>
                  <p className="text-muted-foreground text-xs">
                    Utile si la version suivante a modifié la structure de la base. Tout ce qui a
                    été écrit depuis est remplacé ; une sauvegarde de l’état actuel est prise avant.
                  </p>
                </div>
              </div>
              {restoreData && (
                <div className="space-y-1.5">
                  <Label htmlFor="rb-confirm">
                    Tapez <span className="font-mono">{project.name}</span> pour confirmer
                  </Label>
                  <Input
                    id="rb-confirm"
                    autoComplete="off"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </div>
              )}
            </div>
          )}
          {!hasData && (
            <p className="text-muted-foreground text-sm">
              Les données ne changent pas : aucune sauvegarde n’a été prise juste après cette
              version.
            </p>
          )}
          {rollback.error && (
            <p role="alert" className="text-destructive text-sm">
              {rollback.error.message}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button
              variant="deploy"
              onClick={() => rollback.mutate({ restoreData, confirm })}
              disabled={rollback.isPending || (restoreData && confirm.trim() !== project.name)}
            >
              {rollback.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
              Revenir à cette version
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
