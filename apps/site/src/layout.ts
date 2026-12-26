import { rails, wordmark } from './brand.ts'
import { latest } from './changelog.ts'
import {
  GITHUB,
  homePath,
  LANG_NAMES,
  LANGS,
  OG_LOCALES,
  SITE_URL,
  UMAMI,
  type Lang,
  type PerLang,
} from './config.ts'
import { compare } from './content.ts'
import { esc, json } from './html.ts'
import { ui } from './i18n.ts'
import { markdownPath, pathOf, urlOf } from './routes.ts'
import { TOOLS, type ToolId } from './tools.ts'

export type Page = {
  key: string
  lang: Lang
  title: string
  description: string
  main: string
  scripts?: string[]
  data?: unknown
  graph?: object[]
  hasMarkdown?: boolean
  type?: 'website' | 'article'
  published?: string
  feed?: string
  noindex?: boolean
  bodyClass?: string
}

const TITLE_WITH_BRAND_MAX = 60
const X_DEFAULT: Lang = 'en'
const HOST = new URL(SITE_URL).host
const organization = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Vercio',
  url: SITE_URL,
  logo: `${SITE_URL}/icon-512.png`,
  sameAs: [GITHUB],
}

export const breadcrumbs = (items: [name: string, url: string][]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name,
    item,
  })),
})

export const event = (name: string, data: Record<string, string> = {}) =>
  [
    `data-umami-event="${esc(name)}"`,
    ...Object.entries(data).map(([key, value]) => `data-umami-event-${key}="${esc(value)}"`),
  ].join(' ')

export const alternates = (key: string) =>
  [...LANGS.map((lang) => [lang, urlOf(key, lang)]), ['x-default', urlOf(key, X_DEFAULT)]] as [
    string,
    string,
  ][]

const umamiTag = UMAMI.websiteId
  ? `<script defer src="${esc(UMAMI.src)}" data-website-id="${esc(UMAMI.websiteId)}" data-domains="${HOST}" data-do-not-track="true"></script>`
  : ''

const head = (page: Page, assets: string) => {
  const { key, lang, description } = page
  const branded = `${page.title} · Vercio`
  const keepsTitle = page.title.includes('Vercio') || branded.length > TITLE_WITH_BRAND_MAX
  const title = keepsTitle ? page.title : branded
  const url = urlOf(key, lang)
  const image = `${SITE_URL}/og-${lang}.png`
  const graph = [
    organization,
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'Vercio',
      url: SITE_URL,
      publisher: { '@id': organization['@id'] },
      inLanguage: [...LANGS],
    },
    ...(page.graph ?? []),
  ]
  const indexing = page.noindex
    ? '<meta name="robots" content="noindex">'
    : `<link rel="canonical" href="${url}">
${alternates(key)
  .map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${href}">`)
  .join('\n')}`
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${indexing}
${page.hasMarkdown ? `<link rel="alternate" type="text/markdown" href="${markdownPath(pathOf(key, lang))}">` : ''}
${page.feed ? `<link rel="alternate" type="application/atom+xml" href="${page.feed}">` : ''}
<meta property="og:type" content="${page.type ?? 'website'}">
<meta property="og:site_name" content="Vercio">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${OG_LOCALES[lang]}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${page.published ? `<meta property="article:published_time" content="${page.published}">` : ''}
<meta name="theme-color" content="#19c5f0">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="${assets}/funnel-display-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${assets}/funnel-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${assets}/style.css">
${['common', ...(page.scripts ?? [])].map((name) => `<script type="module" src="${assets}/${name}.js"></script>`).join('\n')}
${umamiTag}
<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@graph': graph })}</script>`
}

const NAV = ['docs', 'compare', 'blog', 'changelog'] as const
const isCurrent = (page: Page, key: string) => page.key === key || page.key.startsWith(`${key}/`)

const navLinks = (page: Page) =>
  NAV.map((name) => {
    const key = name === 'compare' ? 'compare/index' : name
    const current = isCurrent(page, name) ? ' aria-current="true"' : ''
    return `<a href="${pathOf(key, page.lang)}"${current}>${ui[page.lang][name]}</a>`
  }).join('')

const languageLinks = (page: Page) =>
  LANGS.map((lang) => {
    const href = page.noindex ? homePath(lang) : pathOf(page.key, lang)
    const current = lang === page.lang ? ' aria-current="true"' : ''
    return `<a href="${href}" hreflang="${lang}" lang="${lang}"${current}>${LANG_NAMES[lang]}</a>`
  }).join('')

const header = (page: Page) => {
  const t = ui[page.lang]
  return `<header class="top"><div class="bar">
<a class="logo" href="${homePath(page.lang)}">${wordmark}</a>
<nav class="nav" aria-label="${t.menu}">${navLinks(page)}</nav>
<details class="drop langs"><summary aria-label="${t.language}">${page.lang.toUpperCase()}</summary><div class="panel">${languageLinks(page)}</div></details>
<a class="btn small" href="${homePath(page.lang)}#install" ${event('install', { from: 'header' })}>${t.install}</a>
<details class="drop burger"><summary aria-label="${t.menu}"><svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><path d="M3 7h16M3 15h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></summary><nav class="panel" aria-label="${t.menu}">${navLinks(page)}</nav></details>
</div></header>`
}

const COMPARED = Object.keys(TOOLS).filter((id) => id !== 'vercio') as ToolId[]

const footer = ({ lang }: Page) => {
  const t = ui[lang]
  const link = (key: string, label: string) =>
    `<li><a href="${pathOf(key, lang)}">${label}</a></li>`
  return `<footer class="foot">${rails}<div class="foot-in">
<p class="display">${t.closing}</p>
<div class="actions"><a class="btn" href="${homePath(lang)}#install" ${event('install', { from: 'footer' })}>${t.installVercio}</a><a class="btn lite" href="${GITHUB}" ${event('github', { from: 'footer' })}>${t.viewCode}</a></div>
<div class="foot-links">
<ul>${link('docs', t.docs)}${link('blog', t.blog)}${link('changelog', `${t.changelog} <span class="mono">${latest.tag}</span>`)}</ul>
<ul>${COMPARED.map((id) => link(`compare/${id}`, esc(compare[id]![lang].title))).join('')}</ul>
<ul>${link('ai', t.ai)}<li><a href="/llms.txt">llms.txt</a></li>${link('privacy', t.privacy)}${link('legal', t.legal)}<li><a href="${GITHUB}">GitHub</a></li></ul>
</div>
<p class="foot-note">${t.footerNote}</p>
</div></footer>`
}

export const layout = (page: Page, assets: string) => {
  const t = ui[page.lang]
  const strings = { copied: t.copied, copyFailed: t.copyFailed, copy: t.copy }
  return `<!doctype html>
<html lang="${page.lang}">
<head>
${head(page, assets).replace(/\n{2,}/g, '\n')}
</head>
<body${page.bodyClass ? ` class="${page.bodyClass}"` : ''}>
<a class="skip" href="#main">${t.skip}</a>
${header(page)}
<main id="main" tabindex="-1">
${page.main}
</main>
${footer(page)}
<script type="application/json" id="strings">${json(strings)}</script>
${page.data ? `<script type="application/json" id="data">${json(page.data)}</script>` : ''}
</body>
</html>
`
}

export const HOME_TITLE: PerLang = {
  fr: 'Vercio : déployez Docker Compose sur votre serveur',
  en: 'Vercio: deploy Docker Compose to your own server',
  es: 'Vercio: despliega Docker Compose en tu servidor',
  de: 'Vercio: Docker Compose auf deinem Server deployen',
}
export const HOME_DESCRIPTION: PerLang = {
  fr: 'Déployez vos projets Docker Compose depuis GitLab ou GitHub, avec retour arrière automatique, sauvegardes et analyse des failles. Libre et auto-hébergé.',
  en: 'Deploy Docker Compose projects from GitLab or GitHub, with automatic rollback, backups and vulnerability scanning. Open source and self-hosted.',
  es: 'Despliega proyectos Docker Compose desde GitLab o GitHub, con vuelta atrás automática, copias y análisis de fallos. Libre y autoalojado.',
  de: 'Docker-Compose-Projekte aus GitLab oder GitHub deployen, mit automatischem Rollback, Backups und Schwachstellenscan. Open Source, selbst gehostet.',
}
