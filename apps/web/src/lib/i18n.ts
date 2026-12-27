export type Language = 'fr' | 'en'

export const LANGUAGES: Record<Language, string> = { fr: 'Français', en: 'English' }

const STORAGE_KEY = 'vercio-language'
const PLACEHOLDER = /\{(\d+)\}/g
const MIN_PATTERN_LETTERS = 6
const STEP_MARK = /^[▶✔✖↺] /
const LIST_SEPARATOR = /, (?![^(]*\))/

type Dictionary = Record<string, string>

let dictionary: Dictionary | null = null

function readLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'fr' || stored === 'en') return stored
  } catch {
    return browserLanguage()
  }
  return browserLanguage()
}

function browserLanguage(): Language {
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

export const language: Language = readLanguage()
export const otherLanguage: Language = language === 'fr' ? 'en' : 'fr'
export const LOCALE = language === 'fr' ? 'fr-FR' : 'en-US'

/** À attendre avant de charger l'interface : certains textes sont lus dès l'import des modules. */
export async function loadLanguage(): Promise<void> {
  document.documentElement.lang = language
  if (language === 'en') dictionary = (await import('../../i18n/en.json')).default
}

export function chooseLanguage(next: Language): void {
  localStorage.setItem(STORAGE_KEY, next)
  window.location.reload()
}

function fill(text: string, values: unknown[]): string {
  return text.replace(PLACEHOLDER, (_, index: string) => String(values[Number(index)]))
}

export function translate(text: string, ...values: unknown[]): string {
  const translated = dictionary?.[text] ?? text
  return values.length ? fill(translated, values) : translated
}

let patterns: { expression: RegExp; indexes: number[]; translated: string }[] | null = null

function messagePatterns(source: Dictionary) {
  return Object.entries(source)
    .map(([key, translated]) => ({ parts: key.split(PLACEHOLDER), translated }))
    .filter(
      ({ parts }) =>
        parts.length > 1 &&
        parts.filter((_, index) => index % 2 === 0).join('').length >= MIN_PATTERN_LETTERS,
    )
    .sort((a, b) => b.parts.join('').length - a.parts.join('').length)
    .map(({ parts, translated }) => ({
      translated,
      indexes: parts.filter((_, index) => index % 2 === 1).map(Number),
      expression: new RegExp(
        `^${parts
          .map((part, index) =>
            index % 2 ? '([\\s\\S]*?)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          )
          .join('')}$`,
      ),
    }))
}

/** Message rédigé par le serveur, en français, avec ses valeurs déjà en place. */
export function translateMessage(message: string | null): string {
  if (!message || !dictionary) return message ?? ''
  const exact = dictionary[message]
  if (exact) return exact
  const mark = STEP_MARK.exec(message)?.[0]
  if (mark) return mark + translateMessage(message.slice(mark.length))
  patterns ??= messagePatterns(dictionary)
  for (const { expression, indexes, translated } of patterns) {
    const match = expression.exec(message)
    if (!match) continue
    const values: string[] = []
    indexes.forEach((index, position) => {
      values[index] = translateMessage(match[position + 1]!)
    })
    return fill(translated, values)
  }
  const items = message.split(LIST_SEPARATOR)
  return items.length > 1 ? items.map(translateMessage).join(', ') : message
}
