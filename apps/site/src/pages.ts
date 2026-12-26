import { releases, latest, type Release } from './changelog.ts'
import { formatDate, GITHUB, SITE_URL, UMAMI, type Lang } from './config.ts'
import { picker, sources, sourcesMarkdown, table, tableMarkdown, allTools } from './compare-view.ts'
import { blog, blogIds, compare, pages, type Content } from './content.ts'
import { loadDoc, resolveDocLink, type Doc } from './docs.ts'
import { DOC_GROUPS, DOCS, type DocMeta } from './docs-map.ts'
import { esc } from './html.ts'
import { fill, ui } from './i18n.ts'
import { breadcrumbs, event, type Page } from './layout.ts'
import { listHeadings, mapProse, readingMinutes, render, toText, type Heading } from './markdown.ts'
import { markdownPath, pathOf, urlOf } from './routes.ts'
import type { ToolId } from './tools.ts'

export type Rendered = { page: Page; markdown?: string }

const publisher = { '@id': `${SITE_URL}/#organization` }
const TOKEN = /\{\{(version|picker|sources|stats|table:\w+|sources:\w+|url:[\w/-]+)\}\}/g

function replaceTokens(body: string, lang: Lang, block: (name: string, tool?: ToolId) => string) {
  return body.replace(TOKEN, (_, token: string) => {
    const [name = '', target] = token.split(':')
    if (name === 'version') return `${latest.version} (${formatDate(latest.date, lang)})`
    if (name === 'stats') return UMAMI.websiteId ? ui[lang].statsOn : ui[lang].statsOff
    if (name === 'url') return urlOf(target!, lang)
    return block(name, target as ToolId | undefined)
  })
}

const linkTo = (lang: Lang, absolute: boolean) => (href: string) => {
  if (!href.startsWith('page:')) return href
  return (absolute ? urlOf : pathOf)(href.slice('page:'.length), lang)
}

const contentHtml = (body: string, lang: Lang) => {
  const blocks: string[] = []
  const withMarks = replaceTokens(body, lang, (name, tool) => {
    const html =
      name === 'picker'
        ? picker(lang)
        : name === 'sources'
          ? sources(lang, tool)
          : table(['vercio', tool!], lang)
    return `%%${blocks.push(html) - 1}%%`
  })
  return render(withMarks, { link: linkTo(lang, false) }).replace(
    /<p>%%(\d+)%%<\/p>/g,
    (_, index: string) => blocks[Number(index)]!,
  )
}

const absoluteLinks = (markdown: string, link: (href: string) => string) =>
  mapProse(markdown, (line) =>
    line.replace(/\]\(([^)\s]+)\)/g, (_, href: string) => {
      const target = link(href)
      return `](${target.startsWith('/') ? SITE_URL + target : target})`
    }),
  )

const contentMarkdown = (content: Content, lang: Lang) => {
  const body = replaceTokens(content.body, lang, (name, tool) =>
    name === 'picker'
      ? tableMarkdown(allTools, lang)
      : name === 'sources'
        ? sourcesMarkdown(lang, tool)
        : tableMarkdown(['vercio', tool!], lang),
  )
  return `# ${content.title}\n\n> ${content.description}\n\n${absoluteLinks(body, linkTo(lang, true))}\n`
}

const crumbs = (items: [string, string][]) =>
  `<nav class="crumbs" aria-label="Breadcrumb">${items.map(([name, href]) => `<a href="${href}">${name}</a>`).join('')}</nav>`

const pageActions = (key: string, lang: Lang, extra = '') => {
  const t = ui[lang]
  const file = markdownPath(pathOf(key, lang))
  return `<div class="page-actions"><button type="button" data-copy-url="${file}" ${event('copy-markdown', { page: key })}>${t.copyMarkdown}</button><a href="${file}">${t.openMarkdown}</a>${extra}</div>`
}

const toc = (headings: Heading[], lang: Lang) => {
  const top = Math.min(...headings.map(({ level }) => level))
  const main = headings.filter(({ level }) => level === top)
  if (main.length < 3) return ''
  return `<nav class="toc" aria-label="${ui[lang].onThisPage}"><strong>${ui[lang].onThisPage}</strong>${main.map(({ slug, text }) => `<a href="#${esc(slug)}">${esc(text)}</a>`).join('')}</nav>`
}

const docById = new Map(DOCS.map((doc) => [doc.id, doc]))
const docOrder = DOC_GROUPS.flatMap(({ ids }) => ids.map((id) => docById.get(id)!))

const docsSidebar = (lang: Lang, currentId?: string) => {
  const t = ui[lang]
  return `<nav class="side" aria-label="${t.docsTitle}">
<label for="search">${t.search}</label><input class="field" id="search" type="search" autocomplete="off" data-index="${pathOf('docs', lang)}search.json"><ul class="hits" id="hits" aria-live="polite" data-empty="${t.searchEmpty}" hidden></ul>
<details class="side-groups" open><summary>${t.docsTitle}</summary>${DOC_GROUPS.map(
    ({ title, ids }) =>
      `<div><strong>${title[lang]}</strong>${ids
        .map((id) => {
          const current = id === currentId ? ' aria-current="page"' : ''
          return `<a href="${pathOf(`docs/${id}`, lang)}"${current}>${docById.get(id)!.title[lang]}</a>`
        })
        .join('')}</div>`,
  ).join('')}</details></nav>`
}

const composeBuilder = (lang: Lang) => {
  const t = ui[lang]
  const check = (id: string, label: string, on: boolean) =>
    `<label><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span>${label}</span></label>`
  return `<section class="builder" id="builder" hidden><h2>${t.imageHeading}</h2><p>${t.imageIntro}</p>
<div class="builder-grid"><div><label class="field-label" for="image">${t.image}</label><input class="field" id="image" type="text" value="ghcr.io/acme/site:latest" spellcheck="false" autocomplete="off">
<label class="field-label" for="port">${t.port}</label><input class="field" id="port" type="text" inputmode="numeric" value="3000" autocomplete="off">
<div class="needs">${check('health', t.health, true)}${check('redis', t.redis, true)}${check('data-volume', t.data, false)}</div>
<p class="warning" id="no-health" role="status" hidden>${t.noHealth}</p></div>
<div class="code"><pre tabindex="0"><code id="compose"></code></pre><button type="button" class="btn lite" data-copy ${event('copy-compose')}>${t.copy}</button></div></div></section>`
}

const neighbours = (meta: DocMeta, lang: Lang) => {
  const at = docOrder.indexOf(meta)
  const link = (doc: DocMeta | undefined, label: string, rel: string) =>
    doc
      ? `<a rel="${rel}" href="${pathOf(`docs/${doc.id}`, lang)}"><small>${label}</small>${doc.title[lang]}</a>`
      : '<span></span>'
  return `<nav class="neighbours" aria-label="${ui[lang].previous}, ${ui[lang].next}">${link(docOrder[at - 1], ui[lang].previous, 'prev')}${link(docOrder[at + 1], ui[lang].next, 'next')}</nav>`
}

const docMarkdown = (doc: Doc, lang: Lang) =>
  `# ${doc.meta.title[lang]}\n\n${absoluteLinks(doc.markdown, (href) => resolveDocLink(href, doc.meta.guide, lang))}\n`

export function docPage(meta: DocMeta, lang: Lang): Rendered & { html: string } {
  const t = ui[lang]
  const doc = loadDoc(meta, lang)
  const key = `docs/${meta.id}`
  const html = render(doc.markdown, {
    link: (href) => resolveDocLink(href, meta.guide, lang),
    ids: doc.headings.map(({ slug }) => slug),
  })
  const title = meta.title[lang]
  const stale = doc.sourceUrl
    ? `<p class="notice">${t.stale} <a href="${doc.sourceUrl}">${t.staleLink}</a>.</p>`
    : ''
  const isNewApp = meta.id === 'new-app'
  const page: Page = {
    key,
    lang,
    title,
    description: meta.description[lang],
    type: 'article',
    hasMarkdown: true,
    scripts: ['docs'],
    graph: [
      {
        '@type': 'TechArticle',
        headline: title,
        description: meta.description[lang],
        inLanguage: lang,
        url: urlOf(key, lang),
        author: publisher,
        publisher,
      },
      breadcrumbs([
        [t.docsTitle, urlOf('docs', lang)],
        [title, urlOf(key, lang)],
      ]),
    ],
    main: `<div class="wrap docs">${docsSidebar(lang, meta.id)}<article class="prose">
<h1>${title}</h1><p class="lead">${meta.description[lang]}</p>
${pageActions(key, lang, `<a href="${doc.editUrl}">${t.edit}</a>`)}${stale}${isNewApp ? composeBuilder(lang) : ''}${toc(doc.headings, lang)}
${html}${neighbours(meta, lang)}</article></div>`,
  }
  return { page, markdown: docMarkdown(doc, lang), html }
}

export function docsIndex(lang: Lang): Rendered {
  const t = ui[lang]
  return {
    page: {
      key: 'docs',
      lang,
      title: `${t.docsTitle} Vercio`,
      description: t.docsDescription,
      scripts: ['docs'],
      graph: [breadcrumbs([[t.docsTitle, urlOf('docs', lang)]])],
      main: `<div class="wrap docs">${docsSidebar(lang)}<div class="prose">
<h1>${t.docsTitle}</h1><p class="lead">${t.docsIntro}</p>
${DOC_GROUPS.map(({ title, ids }) => `<h2>${title[lang]}</h2><ul class="guides">${ids.map((id) => `<li><a href="${pathOf(`docs/${id}`, lang)}">${docById.get(id)!.title[lang]}</a><span>${docById.get(id)!.description[lang]}</span></li>`).join('')}</ul>`).join('')}
</div></div>`,
    },
  }
}

export type SearchEntry = { title: string; heading: string; url: string; text: string }

export function searchEntries(meta: DocMeta, lang: Lang, html: string): SearchEntry[] {
  const url = pathOf(`docs/${meta.id}`, lang)
  const title = meta.title[lang]
  const [intro = '', ...sections] = html.split(/(?=<h[2-6] id=")/)
  return [
    { title, heading: '', url, text: `${meta.description[lang]} ${toText(intro)}` },
    ...sections.map((section) => {
      const [, id = '', heading = ''] = /^<h\d id="([^"]+)">([\s\S]*?)<\/h\d>/.exec(section) ?? []
      return {
        title,
        heading: toText(heading),
        url: `${url}#${id}`,
        text: toText(section.replace(/^<h\d[\s\S]*?<\/h\d>/, '')),
      }
    }),
  ]
}

const contentHeader = (content: Content, lang: Lang, meta: string) =>
  `<h1>${esc(content.title)}</h1><p class="lead">${esc(content.description)}</p><p class="meta">${meta}</p>`

const time = (iso: string, lang: Lang) => `<time datetime="${iso}">${formatDate(iso, lang)}</time>`

export function blogPost(id: string, lang: Lang): Rendered {
  const t = ui[lang]
  const post = blog[id]![lang]
  const key = `blog/${id}`
  const next = blogIds[(blogIds.indexOf(id) + 1) % blogIds.length]!
  const meta = `${t.published} ${time(post.date!, lang)}, ${fill(t.readingTime, { n: readingMinutes(post.body) })}`
  return {
    markdown: contentMarkdown(post, lang),
    page: {
      key,
      lang,
      title: post.title,
      description: post.description,
      type: 'article',
      published: post.date,
      hasMarkdown: true,
      feed: `${pathOf('blog', lang)}feed.xml`,
      graph: [
        {
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.description,
          datePublished: post.date,
          dateModified: post.updated,
          inLanguage: lang,
          image: `${SITE_URL}/og-${lang}.png`,
          mainEntityOfPage: urlOf(key, lang),
          author: publisher,
          publisher,
        },
        breadcrumbs([
          [t.blogTitle, urlOf('blog', lang)],
          [post.title, urlOf(key, lang)],
        ]),
      ],
      main: `<article class="wrap prose solo">${crumbs([[t.blogTitle, pathOf('blog', lang)]])}
${contentHeader(post, lang, meta)}${pageActions(key, lang)}
${contentHtml(post.body, lang)}
<a class="read-next" href="${pathOf(`blog/${next}`, lang)}"><small>${t.readNext}</small>${esc(blog[next]![lang].title)}</a></article>`,
    },
  }
}

export function blogIndex(lang: Lang): Rendered {
  const t = ui[lang]
  return {
    page: {
      key: 'blog',
      lang,
      title: `${t.blogTitle} Vercio`,
      description: t.blogDescription,
      feed: `${pathOf('blog', lang)}feed.xml`,
      graph: [breadcrumbs([[t.blogTitle, urlOf('blog', lang)]])],
      main: `<div class="wrap listing"><h1>${t.blogTitle}</h1><p class="lead">${t.blogIntro}</p>
<ul class="posts">${blogIds
        .map((id) => {
          const post = blog[id]![lang]
          return `<li><a href="${pathOf(`blog/${id}`, lang)}"><h2>${esc(post.title)}</h2><p>${esc(post.description)}</p></a><p class="meta">${time(post.date!, lang)}, ${fill(t.readingTime, { n: readingMinutes(post.body) })}</p></li>`
        })
        .join('')}</ul></div>`,
    },
  }
}

export function comparePage(id: string, lang: Lang): Rendered {
  const t = ui[lang]
  const content = compare[id]![lang]
  const key = `compare/${id}`
  const isIndex = id === 'index'
  const trail: [string, string][] = [[t.compare, urlOf('compare/index', lang)]]
  if (!isIndex) trail.push([content.title, urlOf(key, lang)])
  return {
    markdown: contentMarkdown(content, lang),
    page: {
      key,
      lang,
      title: content.title,
      description: content.description,
      type: isIndex ? 'website' : 'article',
      hasMarkdown: true,
      scripts: isIndex ? ['compare'] : [],
      graph: [breadcrumbs(trail)],
      main: `<article class="wrap prose ${isIndex ? 'full' : 'solo'}">${isIndex ? '' : crumbs([[t.compare, pathOf('compare/index', lang)]])}
<h1>${esc(content.title)}</h1><p class="meta">${t.updated} ${time(content.updated, lang)}</p>${pageActions(key, lang)}
${contentHtml(content.body, lang)}</article>`,
    },
  }
}

export function contentPage(id: string, lang: Lang): Rendered {
  const content = pages[id]![lang]
  const body = contentHtml(content.body, lang)
  return {
    markdown: contentMarkdown(content, lang),
    page: {
      key: id,
      lang,
      title: content.title,
      description: content.description,
      hasMarkdown: true,
      graph: [breadcrumbs([[content.title, urlOf(id, lang)]])],
      main: `<article class="wrap prose solo">${contentHeader(content, lang, `${ui[lang].updated} ${time(content.updated, lang)}`)}${pageActions(id, lang)}
${toc(listHeadings(content.body), lang)}${body}</article>`,
    },
  }
}

const CHANGE_KINDS = ['Added', 'Changed', 'Fixed', 'Security', 'Removed', 'Deprecated'] as const
type ChangeKind = (typeof CHANGE_KINDS)[number]
const isKind = (kind: string): kind is ChangeKind => CHANGE_KINDS.includes(kind as ChangeKind)

const releaseHtml = (release: Release, lang: Lang) => {
  const t = ui[lang]
  return `<section class="release" id="${release.tag}"><div class="release-head"><h2><a href="#${release.tag}">${release.version}</a></h2><p>${time(release.date, lang)}</p>${release === latest ? `<p class="badge">${t.latest}</p>` : ''}<p><a href="${release.url}" rel="noopener">${t.onGithub}</a></p></div>
<div class="release-body">${release.groups
    .map(
      ({ kind, markdown }) =>
        `<div data-kind="${kind}"><h3>${isKind(kind) ? t[kind] : esc(kind)}</h3><div lang="en">${render(markdown, { link: (href) => (href.startsWith('docs/') ? `${GITHUB}/blob/main/${href}` : href) })}</div></div>`,
    )
    .join('')}</div></section>`
}

export function changelogPage(lang: Lang): Rendered {
  const t = ui[lang]
  const kinds = CHANGE_KINDS.filter((kind) =>
    releases.some(({ groups }) => groups.some((group) => group.kind === kind)),
  )
  const filter = (kind: string, label: string) =>
    `<button type="button" data-filter="${kind}" aria-pressed="${kind === ''}">${label}</button>`
  return {
    markdown: `# Vercio changelog\n\n${releases.map((release) => `## ${release.version} (${release.date})\n\n${release.groups.map(({ kind, markdown }) => `### ${kind}\n\n${markdown}`).join('\n\n')}`).join('\n\n')}\n`,
    page: {
      key: 'changelog',
      lang,
      title: `${t.changelogTitle} Vercio ${latest.version}`,
      description: t.changelogDescription,
      hasMarkdown: true,
      scripts: ['changelog'],
      feed: `${pathOf('changelog', lang)}feed.xml`,
      graph: [breadcrumbs([[t.changelogTitle, urlOf('changelog', lang)]])],
      main: `<div class="wrap listing changelog"><h1>${t.changelogTitle}</h1>
<p class="lead">${fill(t.changelogIntro, { v: `<strong>${latest.version}</strong>`, d: formatDate(latest.date, lang) })} ${t.changelogLanguage}</p>
<div class="chips" id="filters" hidden>${filter('', t.all)}${kinds.map((kind) => filter(kind, t[kind])).join('')}</div>
${releases.map((release) => releaseHtml(release, lang)).join('\n')}</div>`,
    },
  }
}

export function notFoundPage(lang: Lang): Page {
  const t = ui[lang]
  return {
    key: 'home',
    lang,
    title: t.notFoundTitle,
    description: t.notFoundText,
    noindex: true,
    main: `<div class="wrap listing not-found"><h1>${t.notFoundTitle}</h1><p class="lead">${t.notFoundText}</p><p><a class="btn" href="${pathOf('home', lang)}">${t.backHome}</a></p></div>`,
  }
}
