import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const LANGS = ['fr', 'en', 'es', 'de'] as const
export type Lang = (typeof LANGS)[number]
export type PerLang<T = string> = Record<Lang, T>

export const DEFAULT_LANG: Lang = 'fr'
export const LANG_NAMES: PerLang = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
}
export const OG_LOCALES: PerLang = { fr: 'fr_FR', en: 'en_US', es: 'es_ES', de: 'de_DE' }

export const SITE_DIR = fileURLToPath(new URL('..', import.meta.url))
export const REPO_DIR = fileURLToPath(new URL('../../..', import.meta.url))
export const DIST_DIR = process.env.SITE_DIST ?? `${SITE_DIR}dist`

export const GITHUB = 'https://github.com/SitpiRajendran/Vercio'

type SiteConfig = { url: string; umami: { src: string; websiteId: string } }
export const { url: SITE_URL, umami: UMAMI } = JSON.parse(
  readFileSync(`${SITE_DIR}site.config.json`, 'utf8'),
) as SiteConfig

export const TODAY =
  process.env.SITE_DATE ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

export const homePath = (lang: Lang) => (lang === DEFAULT_LANG ? '/' : `/${lang}/`)
export const formatDate = (iso: string, lang: Lang) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
