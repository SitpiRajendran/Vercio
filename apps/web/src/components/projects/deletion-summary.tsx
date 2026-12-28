import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { DeletionPreview } from '@vercio/shared'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { translateMessage } from '@/lib/i18n'

const plural = (count: number) => (count > 1 ? 's' : '')

/** Avant une suppression : ce qui disparaît, et ce qui reste sur le serveur. */
export function DeletionSummary({
  projectId,
  environmentId,
}: {
  projectId: string
  environmentId?: string
}) {
  const preview = useQuery({
    queryKey: ['deletion', projectId, environmentId ?? 'project'],
    queryFn: () => api.projects.deletionPreview(projectId, environmentId),
    gcTime: 0,
  })
  if (preview.isPending) return <Skeleton className="h-40 w-full" />
  if (preview.error) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {preview.error.message}
      </p>
    )
  }
  return <Lists preview={preview.data} />
}

function Lists({ preview }: { preview: DeletionPreview }) {
  const { containers, folders, volumes, anonymousVolumes, backups, dockerError } = preview
  return (
    <div className="space-y-3 text-sm">
      {dockerError && (
        <p role="alert" className="text-warning text-xs">
          {translateMessage(dockerError)}. Les conteneurs et volumes n’ont pas pu être vérifiés.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <List title="Supprimé" className="border-destructive/40">
          <li>
            {containers.length > 0
              ? `${containers.length} conteneur${plural(containers.length)} et le réseau du projet`
              : 'Aucun conteneur'}
          </li>
          <li>
            {preview.variables} variable{plural(preview.variables)}
          </li>
          <li>
            Historique : {preview.deployments} déploiement{plural(preview.deployments)}
          </li>
          {folders.length > 0 && (
            <li className="text-destructive font-medium">
              Dossiers de données : <Names names={folders} />
            </li>
          )}
        </List>
        <List title="Conservé sur le serveur">
          {volumes.length > 0 ? (
            <li>
              Volumes Docker : <Names names={volumes} />
            </li>
          ) : (
            <li>Aucun volume nommé</li>
          )}
          {anonymousVolumes > 0 && (
            <li>
              {anonymousVolumes} volume{plural(anonymousVolumes)} sans nom
            </li>
          )}
          <li>
            {backups.count > 0
              ? `${backups.count} sauvegarde${plural(backups.count)} dans ${backups.destinations.join(', ')}`
              : 'Aucune sauvegarde'}
          </li>
        </List>
      </div>
      {backups.count > 0 && (
        <p className="text-muted-foreground text-xs">
          Ces sauvegardes resteront téléchargeables dans{' '}
          <Link to="/parametres" hash="sauvegardes" className="underline underline-offset-4">
            Paramètres › Sauvegardes
          </Link>
          .
        </p>
      )}
    </div>
  )
}

function List({
  title,
  className = '',
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`min-w-0 space-y-1.5 rounded-lg border p-3 ${className}`}>
      <p className="font-medium">{title}</p>
      <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">{children}</ul>
    </div>
  )
}

const Names = ({ names }: { names: string[] }) => (
  <span className="text-foreground font-mono break-all">{names.join(', ')}</span>
)
