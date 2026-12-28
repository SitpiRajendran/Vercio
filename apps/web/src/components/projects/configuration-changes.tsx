import { Fragment } from 'react'
import type { ConfigurationChanges, ServiceChange, VariableChange } from '@vercio/shared'

const VARIABLE_KINDS: Record<VariableChange['kind'], string> = {
  added: 'ajoutée',
  removed: 'supprimée',
  changed: 'modifiée',
}

const VARIABLE_GROUPS: Record<VariableChange['kind'], string> = {
  added: 'Variables ajoutées',
  removed: 'Variables supprimées',
  changed: 'Variables modifiées',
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

function describeServiceChange(change: ServiceChange): string {
  if (change.kind === 'added') return 'ajouté'
  if (change.kind === 'removed') return 'supprimé'
  return [
    ...(change.image ? [describeImage(change.image)] : []),
    ...change.settings.map((item) => item.name),
  ].join(', ')
}

/** Les services qui changent de la même façon tiennent sur une ligne : `front, back : v1.3 → v1.4`. */
function describeServices(services: ServiceChange[]): string[] {
  const names = new Map<string, string[]>()
  for (const service of services) {
    const change = describeServiceChange(service)
    names.set(change, [...(names.get(change) ?? []), service.service])
  }
  return [...names].map(([change, group]) => `${group.join(', ')} : ${change}`)
}

function describeVariableGroups(variables: VariableChange[]): string[] {
  return (['changed', 'added', 'removed'] as const).flatMap((kind) => {
    const keys = variables.filter((item) => item.kind === kind).map((item) => item.key)
    return keys.length ? [`${VARIABLE_GROUPS[kind]} : ${keys.join(', ')}`] : []
  })
}

export function describeChanges(changes: ConfigurationChanges): string[] {
  return [
    ...describeServices(changes.services),
    ...(changes.sections.length ? [`Fichier Compose : ${changes.sections.join(', ')}`] : []),
    ...describeVariableGroups(changes.variables ?? []),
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
