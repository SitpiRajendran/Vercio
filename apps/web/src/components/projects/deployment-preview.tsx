import { AlertTriangle } from 'lucide-react'
import {
  hasChanges,
  type DeploymentPreview,
  type EnvironmentView,
  type ServiceChange,
} from '@vercio/shared'
import { describeVariables } from '@/components/projects/configuration-changes'
import { ScrollRegion } from '@/components/common/scroll-region'
import { formatDateTime } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'

export function MissingVariablesWarning({
  missing,
}: {
  missing: DeploymentPreview['missingVariables']
}) {
  if (!missing.length) return null
  return (
    <Warning
      title={
        missing.length === 1
          ? '1 variable citée dans le fichier Compose n’a pas de valeur'
          : `${missing.length} variables citées dans le fichier Compose n’ont pas de valeur`
      }
    >
      {missing.map((item) => (
        <p key={item.key}>
          <span className="font-mono">{item.key}</span> est utilisée par {item.services.join(', ')}.
        </p>
      ))}
      <p>Sans valeur, Docker transmet une chaîne vide.</p>
    </Warning>
  )
}

function Warning({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="border-warning/40 bg-warning/10 flex items-start gap-2 rounded-lg border p-3 text-sm"
    >
      <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground text-xs">{children}</div>
      </div>
    </div>
  )
}

/** Ce que le déploiement va changer, service par service. */
export function DeploymentPreviewDetails({
  preview,
  environment,
}: {
  preview: DeploymentPreview
  environment: EnvironmentView
}) {
  const { changes, failed, error } = preview
  return (
    <div className="space-y-4">
      {error && (
        <Warning title="Comparaison impossible avec la version en service">
          {translateMessage(error)}
        </Warning>
      )}
      {failed && (
        <Warning
          title={
            failed.variablesChanged
              ? `Ce fichier Compose a déjà échoué le ${formatDateTime(failed.at)}, avec d’autres variables`
              : `La configuration enregistrée a déjà échoué le ${formatDateTime(failed.at)}`
          }
        >
          {translateMessage(failed.error)}
        </Warning>
      )}
      <MissingVariablesWarning missing={preview.missingVariables} />
      {changes && environment.current && (
        <>
          <ScrollRegion label="Ce que le déploiement va changer" className="rounded-lg border">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">Service</th>
                  <th className="px-3 py-2 font-medium">En service</th>
                  <th className="px-3 py-2 font-medium">Après le déploiement</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {changes.services.map((change) => (
                  <ChangedService key={change.service} change={change} />
                ))}
                {preview.unchanged.map((item) => (
                  <tr key={item.service} className="align-top">
                    <td className="px-3 py-2 font-medium">{item.service}</td>
                    <td className="px-3 py-2 font-mono text-xs break-all">{item.image ?? '—'}</td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      {item.latestBuild
                        ? 'Dernier build, conteneur recréé'
                        : item.database
                          ? 'Identique, conteneur recréé (courte coupure)'
                          : 'Identique, conteneur recréé'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Variables</dt>
            <dd>
              {changes.variables === null
                ? 'Non comparables : la version en service ne les a pas enregistrées'
                : changes.variables.length
                  ? describeVariables(changes.variables)
                  : 'Identiques'}
            </dd>
            {changes.sections.length > 0 && (
              <>
                <dt className="text-muted-foreground">Fichier Compose</dt>
                <dd>
                  Sections modifiées : <code>{changes.sections.join(', ')}</code>
                </dd>
              </>
            )}
          </dl>
          {!hasChanges(changes) && (
            <p className="text-muted-foreground text-sm">
              La configuration enregistrée est celle en service. Les images sont téléchargées à
              nouveau.
            </p>
          )}
        </>
      )}
    </div>
  )
}

function ChangedService({ change }: { change: ServiceChange }) {
  return (
    <tr className="bg-brand/5 align-top">
      <td className="px-3 py-2 font-medium">{change.service}</td>
      <td className="px-3 py-2">
        {change.kind === 'added' ? (
          <span className="text-muted-foreground text-xs">Absent</span>
        ) : (
          <Side change={change} side="before" />
        )}
      </td>
      <td className="px-3 py-2">
        {change.kind === 'removed' ? (
          <span className="text-destructive text-xs">Supprimé</span>
        ) : (
          <Side change={change} side="after" />
        )}
      </td>
    </tr>
  )
}

function Side({ change, side }: { change: ServiceChange; side: 'before' | 'after' }) {
  return (
    <div className="space-y-1 font-mono text-xs">
      {change.image && <p className="break-all">{change.image[side] ?? '—'}</p>}
      {change.settings.map((setting) => (
        <p key={setting.name} className="break-words whitespace-pre-wrap">
          <span className="text-muted-foreground">{setting.name} : </span>
          {setting[side] ?? '—'}
        </p>
      ))}
    </div>
  )
}
