import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { GITHUB, LANGS, REPO_DIR, type Lang } from './config.ts'
import { DOCS, type DocMeta, type Guide } from './docs-map.ts'
import { listHeadings, mapProse, type Heading } from './markdown.ts'
import { pathOf } from './routes.ts'

const DOCS_DIR = `${REPO_DIR}docs/`
export const STAMPS_FILE = `${DOCS_DIR}translations.json`
const SOURCE_LANG: Record<Guide, Lang> = {
  installation: 'en',
  administration: 'en',
  exploitation: 'fr',
}
const GUIDES = Object.keys(SOURCE_LANG) as Guide[]

type Section = { markdown: string; headings: Heading[] }
type GuideFile = { file: string; raw: string; sections: Section[]; headings: Heading[] }

function readInstallSection() {
  const readme = readFileSync(`${REPO_DIR}README.md`, 'utf8')
  const start = readme.indexOf('## Get started\n')
  const end = readme.indexOf('\n## ', start + 1)
  if (start < 0 || end < 0) throw new Error('README.md : section « Get started » introuvable')
  return readme.slice(start, end)
}

function readGuide(guide: Guide, lang: Lang): GuideFile {
  const isSource = lang === SOURCE_LANG[guide]
  const readme = isSource && guide === 'installation'
  const file = readme ? 'README.md' : `docs/${isSource ? '' : `${lang}/`}${guide}.md`
  const raw = readme ? readInstallSection() : readFileSync(REPO_DIR + file, 'utf8')
  const marked = mapProse(raw, (line) => line.replace(/^## /, '\u0000## '))
  const headings = listHeadings(raw)
  const starts = headings.flatMap((heading, index) => (heading.level === 2 ? [index] : []))
  const sections = marked
    .split('\u0000## ')
    .slice(1)
    .map((text, index) => ({
      markdown: text.slice(text.indexOf('\n') + 1).trim(),
      headings: headings.slice(starts[index]! + 1, starts[index + 1]),
    }))
  return { file, raw, sections, headings }
}

const guides = Object.fromEntries(
  GUIDES.map((guide) => [
    guide,
    Object.fromEntries(LANGS.map((lang) => [lang, readGuide(guide, lang)])),
  ]),
) as Record<Guide, Record<Lang, GuideFile>>

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12)

export const currentStamps = () =>
  Object.fromEntries(
    GUIDES.flatMap((guide) => {
      const source = SOURCE_LANG[guide]
      return LANGS.filter((lang) => lang !== source).map((lang) => [
        `${lang}/${guide}.md`,
        hash(guides[guide][source].raw),
      ])
    }),
  ) as Record<string, string>

const savedStamps = (
  existsSync(STAMPS_FILE) ? JSON.parse(readFileSync(STAMPS_FILE, 'utf8')) : {}
) as Record<string, string>
const stamps = currentStamps()

for (const guide of GUIDES) {
  const shape = (lang: Lang) =>
    guides[guide][lang].headings
      .map((heading) => heading.level)
      .filter((level) => level > 1)
      .join()
  for (const lang of LANGS) {
    if (shape(lang) !== shape(SOURCE_LANG[guide])) {
      console.warn(`docs/${lang}/${guide}.md n’a plus les mêmes titres que sa source`)
    }
  }
}

function resolveAnchor(guide: Guide, lang: Lang, anchor: string) {
  const inOrder = (file: GuideFile) => file.headings.filter((heading) => heading.level > 1)
  const translated = inOrder(guides[guide][lang])
  const source = inOrder(guides[guide][SOURCE_LANG[guide]])
  const bySlug = (heading: Heading) => heading.slug === anchor
  const index = Math.max(translated.findIndex(bySlug), source.findIndex(bySlug))
  const heading = translated[index]
  if (!heading) return undefined
  const section = translated.slice(0, index + 1).filter(({ level }) => level === 2).length - 1
  const doc = DOCS.find((item) => item.guide === guide && item.section === section)
  if (!doc) return undefined
  return pathOf(`docs/${doc.id}`, lang) + (heading.level === 2 ? '' : `#${heading.slug}`)
}

export function resolveDocLink(href: string, guide: Guide, lang: Lang) {
  if (/^(https?|mailto):/.test(href)) return href
  const [path = '', rawAnchor = ''] = href.split('#')
  const anchor = decodeURIComponent(rawAnchor)
  const file = basename(path)
  if (file === 'README.md') return pathOf('docs/install', lang)
  if (file === 'CHANGELOG.md') return pathOf('changelog', lang)
  const target = path ? GUIDES.find((name) => file === `${name}.md`) : guide
  if (!target) return `${GITHUB}/blob/main/${file}`
  if (!anchor) return pathOf('docs', lang)
  const resolved = resolveAnchor(target, lang, anchor)
  if (!resolved) throw new Error(`Lien cassé dans ${guide} (${lang}) : ${href}`)
  return resolved
}

export type Doc = {
  meta: DocMeta
  markdown: string
  headings: Heading[]
  editUrl: string
  sourceUrl?: string
}

export function loadDoc(meta: DocMeta, lang: Lang): Doc {
  const { file, sections } = guides[meta.guide][lang]
  const section = sections[meta.section]
  if (!section) throw new Error(`${file} : section ${meta.section + 1} absente`)
  const key = `${lang}/${meta.guide}.md`
  const isStale = key in stamps && savedStamps[key] !== stamps[key]
  return {
    meta,
    markdown: mapProse(section.markdown, (line) => line.replace(/^#(#{2,}) /, '$1 ')),
    headings: section.headings,
    editUrl: `${GITHUB}/edit/main/${file}`,
    sourceUrl: isStale
      ? `${GITHUB}/blob/main/${guides[meta.guide][SOURCE_LANG[meta.guide]].file}`
      : undefined,
  }
}
