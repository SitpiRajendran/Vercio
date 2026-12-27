import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { build } from '../src/build.ts'
import { latest, parseChangelog } from '../src/changelog.ts'
import { DIST_DIR, LANGS, SITE_URL } from '../src/config.ts'
import { allPosts } from '../src/content.ts'
import { currentStamps } from '../src/docs.ts'
import { DOC_GROUPS, DOCS } from '../src/docs-map.ts'
import { homeText } from '../src/i18n.ts'

const read = (path: string) => readFileSync(join(DIST_DIR, path), 'utf8')
const files = () =>
  readdirSync(DIST_DIR, { recursive: true, encoding: 'utf8' }).filter((file) =>
    existsSync(join(DIST_DIR, file)),
  )
const html = () => files().filter((file) => file.endsWith('.html'))

beforeAll(() => {
  build()
})

describe('pages', () => {
  it('ont un seul titre, une description et aucun style bloqué par la CSP', () => {
    for (const file of html()) {
      const page = read(file)
      expect(page.match(/<h1[ >]/g), file).toHaveLength(1)
      expect(page, file).toMatch(/<meta name="description" content="[^"]{30,165}">/)
      expect(page, file).not.toMatch(/ style="|<style| onclick=/)
      expect(page, file).not.toMatch(/undefined|\[object Object\]|%%\d+%%|href="page:/)
    }
  })

  it('ne contiennent aucun lien interne cassé', () => {
    const broken = html().flatMap((file) => {
      const page = read(file)
      return [...page.matchAll(/(?:href|src)="(\/[^"]*|#[^"]*)"/g)].flatMap(([, link = '']) => {
        const [path = '', anchor] = link.split('#')
        const target = path === '' ? file : path.endsWith('/') ? `${path}index.html` : path
        if (!existsSync(join(DIST_DIR, target))) return [`${file} → ${link}`]
        if (anchor && !read(target).includes(`id="${anchor}"`)) return [`${file} → ${link}`]
        return []
      })
    })
    expect(broken).toEqual([])
  })

  it('ont des données structurées lisibles', () => {
    for (const file of html()) {
      const [, data = ''] =
        /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(read(file)) ?? []
      expect(JSON.parse(data)['@graph'].length, file).toBeGreaterThan(1)
    }
  })
})

describe('traductions', () => {
  it('couvrent les mêmes textes d’accueil', () => {
    for (const lang of LANGS) {
      expect(Object.keys(homeText[lang]).sort()).toEqual(Object.keys(homeText.fr).sort())
    }
  })

  it('déclarent les quatre langues et la langue par défaut', () => {
    const sitemap = read('sitemap.xml')
    const urls = sitemap.match(/<loc>/g)!.length
    expect(sitemap.match(/hreflang=/g)).toHaveLength(urls * (LANGS.length + 1))
  })

  it('ont une empreinte pour chaque guide traduit', () => {
    const saved = JSON.parse(
      readFileSync(new URL('../../../docs/translations.json', import.meta.url), 'utf8'),
    )
    expect(Object.keys(saved).sort()).toEqual(Object.keys(currentStamps()).sort())
  })
})

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const easterSunday = (year: number) => {
  const century = Math.floor(year / 100)
  const golden = year % 19
  const epact =
    (century - Math.floor(century / 4) - Math.floor((8 * century + 13) / 25) + 19 * golden + 15) %
    30
  const moon =
    epact -
    Math.floor(epact / 28) * (1 - Math.floor(29 / (epact + 1)) * Math.floor((21 - golden) / 11))
  const weekday = (year + Math.floor(year / 4) + moon + 2 - century + Math.floor(century / 4)) % 7
  const offset = moon - weekday
  const month = 3 + Math.floor((offset + 40) / 44)
  const day = offset + 28 - 31 * Math.floor(month / 4)
  return new Date(Date.UTC(year, month - 1, day, 12)).toISOString().slice(0, 10)
}

const isFrenchHoliday = (iso: string) => {
  const fixed = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25']
  const easter = easterSunday(Number(iso.slice(0, 4)))
  return fixed.includes(iso.slice(5)) || [1, 39, 50].some((days) => addDays(easter, days) === iso)
}

const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay())

describe('calendrier du blog', () => {
  const LAUNCH_DATE = '2026-12-26'
  const scheduled = Object.entries(allPosts).filter(([, { fr }]) => fr.date! > LAUNCH_DATE)

  it('connaît les jours fériés mobiles', () => {
    expect(['2027-03-29', '2027-05-06', '2027-05-17'].every(isFrenchHoliday)).toBe(true)
    expect(isFrenchHoliday('2027-03-30')).toBe(false)
  })

  it('évite les week-ends et les jours fériés', () => {
    const wrong = scheduled.filter(([, { fr }]) => isWeekend(fr.date!) || isFrenchHoliday(fr.date!))
    expect(wrong.map(([id]) => id)).toEqual([])
  })

  it('donne la même date à toutes les langues', () => {
    for (const [id, post] of Object.entries(allPosts)) {
      expect(new Set(LANGS.map((lang) => post[lang].date)).size, id).toBe(1)
    }
  })

  it('ne renvoie jamais vers un article qui n’est pas encore publié', () => {
    const early = Object.entries(allPosts).flatMap(([id, post]) =>
      LANGS.flatMap((lang) =>
        [...post[lang].body.matchAll(/page:blog\/([\w-]+)/g)]
          .filter(([, target]) => allPosts[target!]!.fr.date! > post.fr.date!)
          .map(([, target]) => `${id}/${lang} → ${target}`),
      ),
    )
    expect(early).toEqual([])
  })
})

describe('documentation', () => {
  it('range chaque guide une seule fois', () => {
    const grouped = DOC_GROUPS.flatMap(({ ids }) => ids)
    expect([...grouped].sort()).toEqual(DOCS.map(({ id }) => id).sort())
  })
})

describe('versions', () => {
  it('ignore la section Unreleased', () => {
    const source =
      '# C\n\n## [Unreleased]\n\n### Added\n\n- soon\n\n## [1.2.3] - 2026-01-02\n\n### Fixed\n\n- bug\n'
    expect(parseChangelog(source)).toMatchObject([
      { version: '1.2.3', date: '2026-01-02', groups: [{ kind: 'Fixed', markdown: '- bug' }] },
    ])
  })

  it('affiche la version actuelle partout où elle compte', () => {
    for (const file of ['index.html', 'changelog/index.html', 'ia.md', 'llms.txt']) {
      expect(read(file), file).toContain(latest.version)
    }
  })
})

describe('robots et IA', () => {
  it('publie llms.txt avec des liens Markdown qui existent', () => {
    const links = [...read('llms.txt').matchAll(/\]\((https:[^)]+\.md)\)/g)].map(([, url]) => url!)
    expect(links.length).toBeGreaterThan(20)
    for (const link of links)
      expect(existsSync(DIST_DIR + link.slice(SITE_URL.length)), link).toBe(true)
  })
})
