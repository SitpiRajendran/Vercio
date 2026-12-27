import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DIST_DIR, LANGS, REPO_DIR, SITE_DIR, UMAMI } from './config.ts'
import { blog, blogIds, compare, pages } from './content.ts'
import { DOCS } from './docs-map.ts'
import { blogFeed, changelogFeed, llms, llmsFull, sitemap } from './feeds.ts'
import { homePage } from './home.ts'
import { layout } from './layout.ts'
import {
  blogIndex,
  blogPost,
  changelogPage,
  comparePage,
  contentPage,
  docPage,
  docsIndex,
  notFoundPage,
  searchEntries,
  type Rendered,
} from './pages.ts'
import { addRoute, markdownPath, pathOf } from './routes.ts'

const FONTS = ['funnel-display', 'funnel-sans', 'geist-mono'].flatMap((name) =>
  ['latin', 'latin-ext'].map(
    (subset) =>
      `${SITE_DIR}node_modules/@fontsource-variable/${name}/files/${name}-${subset}-wght-normal.woff2`,
  ),
)

const compareSlug = (id: string, lang: (typeof LANGS)[number]) =>
  `${compare.index![lang].slug}/${id === 'index' ? '' : `${compare[id]![lang].slug}/`}`

function declareRoutes() {
  addRoute('home', () => '')
  addRoute('docs', () => 'docs/')
  for (const { id, slug } of DOCS) addRoute(`docs/${id}`, (lang) => `docs/${slug[lang]}/`)
  addRoute('blog', () => 'blog/')
  for (const id of blogIds) addRoute(`blog/${id}`, (lang) => `blog/${blog[id]![lang].slug}/`)
  for (const id of Object.keys(compare)) addRoute(`compare/${id}`, (lang) => compareSlug(id, lang))
  addRoute('changelog', () => 'changelog/')
  for (const id of Object.keys(pages)) addRoute(id, (lang) => `${pages[id]![lang].slug}/`)
}

function write(path: string, content: string) {
  const file = join(DIST_DIR, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

function copyAssets() {
  const files = readdirSync(`${SITE_DIR}assets`, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .concat(FONTS)
    .sort()
  const hash = createHash('sha256')
  for (const file of files) hash.update(readFileSync(file))
  const base = `/assets/${hash.digest('hex').slice(0, 10)}`
  for (const file of files) cpSync(file, join(DIST_DIR, base, file.split('/').at(-1)!))
  return base
}

export function build() {
  rmSync(DIST_DIR, { recursive: true, force: true })
  cpSync(`${SITE_DIR}public`, DIST_DIR, { recursive: true })
  cpSync(`${REPO_DIR}apps/web/public/favicon.svg`, `${DIST_DIR}/favicon.svg`)
  cpSync(`${REPO_DIR}.github/brand/vercio-app-icon-512.png`, `${DIST_DIR}/icon-512.png`)
  declareRoutes()
  const assets = copyAssets()
  const keys = new Set<string>()

  const publish = ({ page, markdown }: Rendered) => {
    const path = pathOf(page.key, page.lang)
    keys.add(page.key)
    write(`${path}index.html`, layout(page, assets))
    if (markdown) write(markdownPath(path), markdown)
  }

  for (const lang of LANGS) {
    publish({ page: homePage(lang) })
    publish(docsIndex(lang))
    const docs = DOCS.map((meta) => ({ meta, rendered: docPage(meta, lang) }))
    docs.forEach(({ rendered }) => publish(rendered))
    const index = docs.flatMap(({ meta, rendered }) => searchEntries(meta, lang, rendered.html))
    write(`${pathOf('docs', lang)}search.json`, JSON.stringify(index))
    if (lang === 'en') {
      write('llms-full.txt', llmsFull(docs.map(({ rendered }) => rendered.markdown!)))
    }
    publish(blogIndex(lang))
    blogIds.forEach((id) => publish(blogPost(id, lang)))
    Object.keys(compare).forEach((id) => publish(comparePage(id, lang)))
    publish(changelogPage(lang))
    Object.keys(pages).forEach((id) => publish(contentPage(id, lang)))
    write(`${pathOf('blog', lang)}feed.xml`, blogFeed(lang))
    write(`${pathOf('changelog', lang)}feed.xml`, changelogFeed(lang))
    write(`${pathOf('home', lang)}404.html`, layout(notFoundPage(lang), assets))
  }

  write('sitemap.xml', sitemap([...keys]))
  write('llms.txt', llms())
  if (!UMAMI.websiteId)
    console.warn('Umami est désactivé : websiteId est vide dans site.config.json')
  return { pages: keys.size * LANGS.length }
}

if (import.meta.main) {
  console.log(`${build().pages} pages dans ${DIST_DIR}`)
  if (!process.env.SITE_DIST) {
    const { buildEditions } = await import('./editions.ts')
    const editions = await buildEditions()
    console.log(`Prochains articles : ${editions.map(({ date }) => date).join(', ') || 'aucun'}`)
  }
}
