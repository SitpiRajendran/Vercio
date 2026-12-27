import { readdirSync, readFileSync } from 'node:fs'
import { LANGS, SITE_DIR, TODAY, type Lang } from './config.ts'
import { frontMatter } from './markdown.ts'

export type Content = {
  slug: string
  title: string
  description: string
  date?: string
  updated: string
  body: string
}
export type ContentKind = 'blog' | 'compare' | 'pages'

const DIR = `${SITE_DIR}content/`

function read(kind: ContentKind, id: string, lang: Lang): Content {
  const file = `${kind}/${id}/${lang}.md`
  const { meta, body } = frontMatter(readFileSync(DIR + file, 'utf8'))
  const { slug, title, description, date } = meta
  const updated = meta.updated ?? date
  if (!slug || !title || !description || !updated) throw new Error(`${file} : en-tête incomplet`)
  return { slug, title, description, date, updated, body }
}

const load = (kind: ContentKind) =>
  Object.fromEntries(
    readdirSync(DIR + kind).map((id) => [
      id,
      Object.fromEntries(LANGS.map((lang) => [lang, read(kind, id, lang)])),
    ]),
  ) as Record<string, Record<Lang, Content>>

export const allPosts = load('blog')
export const blog = Object.fromEntries(
  Object.entries(allPosts).filter(([, post]) => post.fr.date! <= TODAY),
)
export const compare = load('compare')
export const pages = load('pages')
export const blogIds = Object.keys(blog).sort((a, b) =>
  blog[b]!.fr.date!.localeCompare(blog[a]!.fr.date!),
)
