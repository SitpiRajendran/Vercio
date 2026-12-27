import { latest, releases } from './changelog.ts'
import { LANGS, SITE_URL, type Lang } from './config.ts'
import { blog, blogIds, compare, pages } from './content.ts'
import { DOC_GROUPS, DOCS } from './docs-map.ts'
import { esc } from './html.ts'
import { ui } from './i18n.ts'
import { alternates } from './layout.ts'
import { render } from './markdown.ts'
import { markdownPath, pathOf, urlOf } from './routes.ts'

type Entry = { title: string; url: string; date: string; summary?: string; html?: string }

const atom = (title: string, page: string, lang: Lang, entries: Entry[]) => {
  const updated = entries
    .map(({ date }) => date)
    .sort()
    .at(-1)!
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${lang}">
<title>${esc(title)}</title><id>${page}</id><link href="${page}"/><link rel="self" href="${page}feed.xml"/>
<updated>${updated}T12:00:00Z</updated><author><name>Vercio</name></author>
${entries
  .map(
    ({ title, url, date, summary, html }) =>
      `<entry><title>${esc(title)}</title><id>${url}</id><link href="${url}"/><updated>${date}T12:00:00Z</updated>${summary ? `<summary>${esc(summary)}</summary>` : ''}${html ? `<content type="html">${esc(html)}</content>` : ''}</entry>`,
  )
  .join('\n')}
</feed>
`
}

export const blogFeed = (lang: Lang) =>
  atom(
    `${ui[lang].blogTitle} Vercio`,
    urlOf('blog', lang),
    lang,
    blogIds.map((id) => {
      const post = blog[id]![lang]
      return {
        title: post.title,
        url: urlOf(`blog/${id}`, lang),
        date: post.updated,
        summary: post.description,
      }
    }),
  )

export const changelogFeed = (lang: Lang) =>
  atom(
    `${ui[lang].changelogTitle} Vercio`,
    urlOf('changelog', lang),
    lang,
    releases.map(({ version, tag, date, groups }) => ({
      title: `Vercio ${version}`,
      url: `${urlOf('changelog', lang)}#${tag}`,
      date,
      html: render(groups.map(({ kind, markdown }) => `### ${kind}\n\n${markdown}`).join('\n\n')),
    })),
  )

const lastChanged = (key: string) => {
  const [group = '', id = ''] = key.split('/')
  if (key === 'changelog') return latest.date
  if (group === 'blog' && id) return blog[id]!.fr.updated
  if (group === 'compare') return compare[id]!.fr.updated
  return pages[key]?.fr.updated
}

export const sitemap = (keys: string[]) => `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${keys
  .flatMap((key) => {
    const links = alternates(key)
      .map(([code, href]) => `<xhtml:link rel="alternate" hreflang="${code}" href="${href}"/>`)
      .join('')
    const date = lastChanged(key)
    return LANGS.map(
      (lang) =>
        `<url><loc>${urlOf(key, lang)}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}${links}</url>`,
    )
  })
  .join('\n')}
</urlset>
`

const INTRO = `# Vercio

> Vercio is a free, open source (AGPL-3.0), self-hosted web application that deploys Docker Compose projects to your own server and returns to the last healthy version by itself when a deployment fails. Current version: ${latest.version} (${latest.date}).

Vercio does not build images, does not manage a reverse proxy or HTTPS certificates, and controls a single server. Its interface is in French and English. It controls Docker, which amounts to root access: it must sit behind a VPN or an IP allowlist.
`
const COMMUNITY = `## Project

- [Source code](https://github.com/SitpiRajendran/Vercio): code, releases and issues
- [Changelog](${SITE_URL}${markdownPath('/en/changelog/')}): every version`

export function llms() {
  const lang: Lang = 'en'
  const line = (key: string, title: string, description: string) =>
    `- [${title}](${SITE_URL}${markdownPath(pathOf(key, lang))}): ${description}`
  const docs = new Map(DOCS.map((doc) => [doc.id, doc]))
  const guides = DOC_GROUPS.map(
    ({ title, ids }) =>
      `## Docs: ${title.en}\n\n${ids.map((id) => line(`docs/${id}`, docs.get(id)!.title.en, docs.get(id)!.description.en)).join('\n')}`,
  )
  const section = (title: string, prefix: string, contents: typeof blog) =>
    `## ${title}\n\n${Object.entries(contents)
      .map(([id, content]) => line(`${prefix}${id}`, content.en.title, content.en.description))
      .join('\n')}`
  return (
    [
      INTRO.trim(),
      `Other languages: ${LANGS.map((code) => urlOf('home', code)).join(', ')}`,
      ...guides,
      section('Comparisons', 'compare/', compare),
      section('Blog', 'blog/', blog),
      section('About', '', pages),
      COMMUNITY,
    ].join('\n\n') + '\n'
  )
}

export const llmsFull = (documents: string[]) => [INTRO.trim(), ...documents].join('\n\n---\n\n')
