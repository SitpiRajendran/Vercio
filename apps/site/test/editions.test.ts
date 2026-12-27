import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, matchesGlob } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REPO_DIR, SITE_DIR } from '../src/config.ts'
import { changedFiles } from '../src/editions.ts'
import { createWorker } from '../src/worker.ts'

const assets = (files: Record<string, string>) => ({
  ASSETS: {
    fetch: async (request: Request) => {
      const { pathname } = new URL(request.url)
      if (pathname in files) return new Response(files[pathname])
      if (`${pathname}/` in files) {
        return new Response(null, { status: 307, headers: { Location: `${pathname}/` } })
      }
      return new Response('introuvable', { status: 404 })
    },
  },
})

const env = assets({
  '/blog/': 'liste de départ',
  '/blog/ancien/': 'ancien',
  '/_editions/2026-12-31/blog/': 'liste du 31',
  '/_editions/2026-12-31/blog/nouveau/': 'nouveau',
  '/_editions/2027-01-04/blog/': 'liste du 4',
  '/_editions/2027-01-04/blog/nouveau/': 'nouveau',
})
const worker = createWorker(['2026-12-31', '2027-01-04'])
const visit = (path: string) => worker.fetch(new Request(`https://vercio.test${path}`), env)
const text = async (path: string) => (await visit(path)).text()

describe('publication à la date prévue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('change à minuit, heure de Paris', async () => {
    vi.setSystemTime('2026-12-30T22:59:59Z')
    expect(await text('/blog/')).toBe('liste de départ')
    expect((await visit('/blog/nouveau/')).status).toBe(404)
    vi.setSystemTime('2026-12-30T23:00:00Z')
    expect(await text('/blog/')).toBe('liste du 31')
    expect(await text('/blog/nouveau/')).toBe('nouveau')
    vi.setSystemTime('2027-06-01T12:00:00Z')
    expect(await text('/blog/')).toBe('liste du 4')
  })

  it('garde les pages qui n’ont pas changé et cache le dossier des éditions', async () => {
    vi.setSystemTime('2027-01-02T12:00:00Z')
    expect(await text('/blog/ancien/')).toBe('ancien')
    expect((await visit('/_editions/2027-01-04/blog/')).status).toBe(404)
    expect((await visit('/blog/nouveau')).headers.get('Location')).toBe('/blog/nouveau/')
  })
})

it('le Worker passe avant toutes les pages qui changent avec les articles', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'vercio-site-test-'))
  const buildAt = (date: string) => {
    const dir = join(temporary, date)
    execFileSync(process.execPath, [`${SITE_DIR}src/build.ts`], {
      env: { ...process.env, SITE_DATE: date, SITE_DIST: dir },
    })
    return dir
  }
  const changed = changedFiles(buildAt('9999-12-31'), buildAt('2026-12-26'))
  rmSync(temporary, { recursive: true })
  const config = readFileSync(`${REPO_DIR}wrangler.jsonc`, 'utf8')
  const [, list = ''] = config.match(/"run_worker_first": \[([^\]]*)\]/) ?? []
  const routes = [...list.matchAll(/"([^"]+)"/g)].map(([, route]) => route!.replace(/\*$/, '**'))
  expect(changed.length).toBeGreaterThan(0)
  expect(changed.filter((file) => !routes.some((route) => matchesGlob(`/${file}`, route)))).toEqual(
    [],
  )
}, 20_000)
