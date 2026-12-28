import { Fragment } from 'react'
import type { ConfigurationChanges, ServiceChange, VariableChange } from '@vercio/shared'

const VARIABLE_KINDS: Record<VariableChange['kind'], string> = {
  added: 'ajoutée',
  removed: 'supprimée',
  changed: 'modifiée',
}

export const describeVariables = (variables: VariableChange[]): string =>
  variables.map((item) => `${item.key} ${VARIABLE_KINDS[item.kind]}`).join(', ')

/** `nginx:1.27 → 1.28` : le dépôt n'est répété que s'il change. */
function describeImage({ before, after }: NonNullable<ServiceChange['image']>): string {
  if (!before || !after) return after ?? before ?? ''
  if (before === after) return `${after}, nouvelle image`
  const repository = before.slice(0, before.lastIndexOf(':') + 1)
  const sameRepository = repository !== '' && after.startsWith(repository)
  return `${before} → ${sameRepository ? after.slice(repository.length) : after}`
}

function describeService(change: ServiceChange): string {
  if (change.kind === 'added') return `${change.service} ajouté`
  if (change.kind === 'removed') return `${change.service} supprimé`
  const settings = change.settings.map((item) => item.name).join(', ')
  if (!change.image) return `${change.service} : ${settings}`
  const image = `${change.service} ${describeImage(change.image)}`
  return settings ? `${image}, ${settings}` : image
}

export function describeChanges(changes: ConfigurationChanges): string[] {
  return [
    ...changes.services.map(describeService),
    ...(changes.sections.length ? [`Fichier Compose : ${changes.sections.join(', ')}`] : []),
    ...(changes.variables?.length ? [describeVariables(changes.variables)] : []),
  ]
}

export function ChangeSummary({ changes }: { changes: ConfigurationChanges }) {
  return describeChanges(changes).map((line, index) => (
    <Fragment key={line}>
      {index > 0 && ' · '}
      <span className="break-words">{line}</span>
    </Fragment>
  ))
}
