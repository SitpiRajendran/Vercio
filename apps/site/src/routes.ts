import { homePath, LANGS, SITE_URL, type Lang, type PerLang } from './config.ts'

const routes = new Map<string, PerLang>()

export function addRoute(key: string, path: (lang: Lang) => string) {
  const paths = Object.fromEntries(
    LANGS.map((lang) => [lang, `${homePath(lang)}${path(lang)}`]),
  ) as PerLang
  routes.set(key, paths)
}

export function pathOf(key: string, lang: Lang) {
  const paths = routes.get(key)
  if (!paths) throw new Error(`Page inconnue : ${key}`)
  return paths[lang]
}

export const urlOf = (key: string, lang: Lang) => SITE_URL + pathOf(key, lang)

export const markdownPath = (path: string) => `${path.replace(/\/$/, '')}.md`
