import GithubSlugger from 'github-slugger'
import { Marked } from 'marked'
import { esc } from './html.ts'

export type Heading = { level: number; text: string; slug: string }

const plain = (markdown: string) =>
  markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*`]/g, '')
    .replace(/(^|\s)_([^_]+)_/g, '$1$2')
    .trim()

export function mapProse(markdown: string, change: (line: string) => string) {
  let fence = ''
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s*(`{3,})/.exec(line)?.[1]
      if (marker && !fence) fence = marker
      else if (marker && marker.length >= fence.length) fence = ''
      return marker || fence ? line : change(line)
    })
    .join('\n')
}

export function listHeadings(markdown: string): Heading[] {
  const slugger = new GithubSlugger()
  const headings: Heading[] = []
  mapProse(markdown, (line) => {
    const match = /^(#{1,6}) (.+)$/.exec(line)
    if (match) {
      const text = plain(match[2]!)
      headings.push({ level: match[1]!.length, text, slug: slugger.slug(text) })
    }
    return line
  })
  return headings
}

export type RenderOptions = { link?: (href: string) => string; ids?: string[] }

export function render(markdown: string, { link = (href) => href, ids }: RenderOptions = {}) {
  const slugger = new GithubSlugger()
  const nextIds = ids && [...ids]
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = nextIds?.shift() ?? slugger.slug(plain(text))
        return `<h${depth} id="${esc(id)}">${this.parser.parseInline(tokens)}</h${depth}>\n`
      },
      link({ href, tokens }) {
        const target = link(href)
        const external = /^https?:/.test(target) ? ' rel="noopener"' : ''
        return `<a href="${esc(target)}"${external}>${this.parser.parseInline(tokens)}</a>`
      },
      code({ text, lang }) {
        return `<div class="code"><pre tabindex="0"><code data-lang="${esc(lang ?? '')}">${esc(text)}</code></pre></div>\n`
      },
      checkbox({ checked }) {
        return `<input type="checkbox"${checked ? ' checked' : ''}> `
      },
    },
  })
  return (marked.parse(markdown) as string)
    .replaceAll('<table>', '<div class="scroll" tabindex="0"><table>')
    .replaceAll('</table>', '</table></div>')
    .replace(
      /<li>(<input type="checkbox"[^>]*> )([\s\S]*?)<\/li>/g,
      '<li class="check"><label>$1<span>$2</span></label></li>',
    )
}

export const toText = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim()

export const readingMinutes = (markdown: string) =>
  Math.max(1, Math.round(markdown.split(/\s+/).length / 210))

export function frontMatter(source: string) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source)
  if (!match) throw new Error('Front matter manquant')
  const meta = Object.fromEntries(
    match[1]!.split('\n').map((line) => {
      const at = line.indexOf(': ')
      return [line.slice(0, at), line.slice(at + 2).replace(/^(['"])(.*)\1$/, '$2')]
    }),
  ) as Record<string, string>
  return { meta, body: match[2]!.trim() }
}
