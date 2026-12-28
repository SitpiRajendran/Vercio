import { isDeepStrictEqual } from 'node:util'
import { parse, stringify } from 'yaml'
import type { ConfigurationChanges, ServiceChange, VariableChange } from '@vercio/shared'
import { maskComposeSecrets } from '../compose/mask.js'
import { COMPOSE_YAML } from '../compose/yaml.js'

type Mapping = Record<string, unknown>

/** Image d'un service suivi : `id` pour comparer, `label` pour afficher. */
export interface TrackedImage {
  id: string
  label: string
}

export interface Configuration {
  compose: string
  /** Services dont l'image est choisie par Vercio, pas par le fichier Compose. */
  images: Record<string, TrackedImage>
  /** Valeurs déchiffrées ; null : inconnues. */
  variables: Map<string, string> | null
}

export interface CompareOptions {
  /** Joindre les valeurs avant et après de chaque réglage, sauf celles de ces variables. */
  valuesExcept?: string[]
}

const MAX_VALUE_LENGTH = 600

const isMapping = (value: unknown): value is Mapping =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readCompose(content: string): { services: Record<string, Mapping>; sections: Mapping } {
  let document: unknown
  try {
    document = parse(content, COMPOSE_YAML)
  } catch {
    return { services: {}, sections: {} }
  }
  if (!isMapping(document)) return { services: {}, sections: {} }
  const { services, ...rest } = document
  return {
    services: Object.fromEntries(
      Object.entries(isMapping(services) ? services : {}).map(([name, value]) => [
        name,
        isMapping(value) ? value : {},
      ]),
    ),
    // Les extensions `x-…` ne comptent que là où un service les reprend.
    sections: Object.fromEntries(Object.entries(rest).filter(([key]) => !key.startsWith('x-'))),
  }
}

const changedKeys = (before: Mapping, after: Mapping): string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !isDeepStrictEqual(before[key], after[key]))
    .sort()

function printable(value: unknown): string | null {
  if (value === undefined) return null
  const text = stringify(value, { lineWidth: 0 }).trimEnd()
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text
}

/** Partie de `shown` (même forme que `value`, secrets masqués) absente de `other`. */
function onlyIn(value: unknown, other: unknown, shown: unknown): unknown {
  if (isMapping(value) && isMapping(other) && isMapping(shown)) {
    const keys = Object.keys(value).filter((key) => !isDeepStrictEqual(value[key], other[key]))
    return keys.length ? Object.fromEntries(keys.map((key) => [key, shown[key]])) : undefined
  }
  if (Array.isArray(value) && Array.isArray(other) && Array.isArray(shown)) {
    const items = shown.filter(
      (_, index) => !other.some((item) => isDeepStrictEqual(item, value[index])),
    )
    return items.length ? items : undefined
  }
  return shown
}

export function serviceImages(
  configuration: Pick<Configuration, 'compose' | 'images'>,
): Map<string, string | null> {
  const { services } = readCompose(configuration.compose)
  return new Map(
    Object.entries(services).map(([name, service]) => [
      name,
      configuration.images[name]?.label ??
        (typeof service.image === 'string' ? service.image : null),
    ]),
  )
}

export function compareVariableValues(
  before: Map<string, string>,
  after: Map<string, string>,
): VariableChange[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .flatMap((key): VariableChange[] => {
      if (!before.has(key)) return [{ key, kind: 'added' }]
      if (!after.has(key)) return [{ key, kind: 'removed' }]
      return before.get(key) === after.get(key) ? [] : [{ key, kind: 'changed' }]
    })
}

export function compareConfigurations(
  before: Configuration,
  after: Configuration,
  { valuesExcept }: CompareOptions = {},
): ConfigurationChanges {
  const old = readCompose(before.compose)
  const next = readCompose(after.compose)
  const mask = (compose: string) => readCompose(maskComposeSecrets(compose, valuesExcept!).content)
  const shown = valuesExcept && { old: mask(before.compose), next: mask(after.compose) }
  const oldImages = serviceImages(before)
  const nextImages = serviceImages(after)

  const services = [
    ...new Set([...Object.keys(next.services), ...Object.keys(old.services)]),
  ].flatMap((name): ServiceChange[] => {
    const image = { before: oldImages.get(name) ?? null, after: nextImages.get(name) ?? null }
    if (!old.services[name]) return [{ service: name, kind: 'added', image, settings: [] }]
    if (!next.services[name]) return [{ service: name, kind: 'removed', image, settings: [] }]
    const oldId = before.images[name]?.id ?? image.before
    const nextId = after.images[name]?.id ?? image.after
    const settings = changedKeys(old.services[name], next.services[name])
      .filter((key) => key !== 'image')
      .map((key) => {
        const [oldValue, nextValue] = [old.services[name]![key], next.services[name]![key]]
        return {
          name: key,
          ...(shown && {
            before: printable(onlyIn(oldValue, nextValue, shown.old.services[name]?.[key])),
            after: printable(onlyIn(nextValue, oldValue, shown.next.services[name]?.[key])),
          }),
        }
      })
    if (oldId === nextId && !settings.length) return []
    return [{ service: name, kind: 'changed', image: oldId === nextId ? null : image, settings }]
  })
  return {
    services,
    sections: changedKeys(old.sections, next.sections),
    variables:
      before.variables && after.variables
        ? compareVariableValues(before.variables, after.variables)
        : null,
  }
}
