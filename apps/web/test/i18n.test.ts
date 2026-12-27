import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import dictionary from '../i18n/en.json'
import { looksFrench, sourceTexts } from '../i18n/texts'

const SOURCES = ['../src/', '../../../packages/shared/src/'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url)),
)
const LANGUAGE_NAMES = new Set(['Français', 'English'])
const translations = dictionary as Record<string, string>

const files = SOURCES.flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => root + file),
)

describe('traduction anglaise', () => {
  it('couvre chaque texte français de l’interface', () => {
    const missing = files.flatMap((file) =>
      sourceTexts(file, readFileSync(file, 'utf8'))
        .filter(({ key }) => looksFrench(key) && !LANGUAGE_NAMES.has(key))
        .filter(({ key }) => translations[key] === undefined)
        .map(({ key, line }) => `${file}:${line} ${key}`),
    )
    expect(missing).toEqual([])
  })

  it('n’invente aucun emplacement de valeur', () => {
    const slots = (text: string): string[] => text.match(/\{\d+\}/g) ?? []
    const wrong = Object.entries(translations).filter(([french, english]) =>
      slots(english).some((slot) => !slots(french).includes(slot)),
    )
    expect(wrong).toEqual([])
  })
})

describe('messages du serveur', () => {
  let i18n: typeof import('../src/lib/i18n')

  beforeAll(async () => {
    vi.stubGlobal('navigator', { language: 'en-US' })
    vi.stubGlobal('localStorage', { getItem: () => null })
    vi.stubGlobal('document', { documentElement: {} })
    i18n = await import('../src/lib/i18n')
    await i18n.loadLanguage()
  })

  it('traduit un message exact, un message avec valeurs, et laisse le reste', () => {
    expect(i18n.translateMessage('Projet introuvable')).toBe('Project not found')
    expect(i18n.translateMessage('Variables : API_KEY (partagée), PORT (environnement)')).toBe(
      'Variables: API_KEY (shared), PORT (environment)',
    )
    expect(
      i18n.translateMessage(
        '▶ Démarrage des conteneurs (attente des healthchecks de db, app, 120 s max)',
      ),
    ).toBe('▶ Starting containers (waiting for healthchecks of db, app, 120 s max)')
    expect(i18n.translateMessage('Container site-db-1 Started')).toBe('Container site-db-1 Started')
  })
})
