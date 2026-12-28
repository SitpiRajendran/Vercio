import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, Download, HardDrive, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { OrphanBackupView } from '@vercio/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { formatBytes, formatDate, formatDateTime } from '@/lib/format'

export const orphanBackupsKey = ['settings', 'orphan-backups'] as const

const origin = (backup: OrphanBackupView) => `${backup.projectName} / ${backup.environmentName}`

/** Sauvegardes d'environnements supprimés : récupérables ici, faute de page de projet. */
export function OrphanBackups() {
  const orphans = useQuery({ queryKey: orphanBackupsKey, queryFn: api.orphanBackups.list })
  const [removing, setRemoving] = useState<OrphanBackupView | null>(null)
  if (orphans.error) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {orphans.error.message}
      </p>
    )
  }
  if (!orphans.data?.length) return null
  const groups = new Map<string, OrphanBackupView[]>()
  for (const backup of orphans.data) {
    groups.set(origin(backup), [...(groups.get(origin(backup)) ?? []), backup])
  }

  return (
    <section className="space-y-3 pt-2">
      <div>
        <h2 className="text-base font-semibold">Sauvegardes sans projet</h2>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Elles viennent de projets ou d’environnements supprimés. Téléchargez les fichiers (déjà
          déchiffrés) pour les remettre à la main ; Vercio ne les efface jamais de lui-même.
        </p>
      </div>
      {[...groups].map(([name, backups]) => (
        <div key={name} className="overflow-hidden rounded-lg border">
          <p className="bg-muted/40 border-b px-3 py-2 text-sm font-medium">
            {name}
            <span className="text-muted-foreground ml-2 text-xs font-normal">
              supprimé le {formatDate(backups[0]!.deletedAt)}
            </span>
          </p>
          <ul className="divide-y">
            {backups.map((backup) => (
              <OrphanRow key={backup.id} backup={backup} onRemove={() => setRemoving(backup)} />
            ))}
          </ul>
        </div>
      ))}
      {removing && <RemoveDialog backup={removing} onClose={() => setRemoving(null)} />}
    </section>
  )
}

function OrphanRow({ backup, onRemove }: { backup: OrphanBackupView; onRemove: () => void }) {
  return (
    <li className="flex items-start gap-3 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">{formatDateTime(backup.startedAt)}</p>
        <p className="text-muted-foreground text-xs">
          {formatBytes(backup.sizeBytes)} ·{' '}
          {backup.destination
            ? backup.destination.name
            : 'destination supprimée, fichiers inaccessibles depuis Vercio'}{' '}
          · <span className="font-mono break-all">{backup.location}</span>
        </p>
        {backup.destination && (
          <div className="flex flex-wrap gap-1">
            {backup.items
              .filter((item) => item.status === 'ok')
              .map((item) => (
                <Button key={item.key} variant="outline" size="sm" className="h-7 text-xs" asChild>
                  <a href={api.orphanBackups.downloadUrl(backup.id, item.key)} download>
                    {item.kind === 'database' ? <Database /> : <HardDrive />}
                    {item.kind === 'database' ? `Base ${item.name}` : item.name}
                    <Download />
                  </a>
                </Button>
              ))}
          </div>
        )}
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="text-muted-foreground hover:text-destructive size-7"
        aria-label="Supprimer la sauvegarde"
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </li>
  )
}

function RemoveDialog({ backup, onClose }: { backup: OrphanBackupView; onClose: () => void }) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api.orphanBackups.remove(backup.id),
    onSuccess: async () => {
      toast.success('Sauvegarde supprimée')
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      onClose()
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Supprimer la sauvegarde du {formatDateTime(backup.startedAt)} ?</DialogTitle>
          <DialogDescription>
            {backup.destination
              ? `Les fichiers de ${origin(backup)} sont effacés de ${backup.destination.name}. Le projet n’existe plus : ces données seront perdues.`
              : 'La destination a été supprimée : Vercio oublie cette sauvegarde, sans toucher à ses fichiers.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="destructive" onClick={() => remove.mutate()} disabled={remove.isPending}>
            {remove.isPending && <Loader2 className="animate-spin" />}
            Supprimer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
