import { describe, expect, it } from 'vitest'
import {
  emptyCounts,
  type BackupRun,
  type ContainerView,
  type DiskUsageView,
  type ImageUpdate,
  type OverviewEnvironment,
  type OverviewProject,
} from '@vercio/shared'
import {
  backupDays,
  byUrgency,
  headline,
  metersOf,
  needsRepair,
  newerVersion,
  placesOf,
  situation,
  todosOf,
  type Checks,
} from '../src/lib/dashboard'
import type { PendingUpdate } from '../src/lib/pending'

const container = (over: Partial<ContainerView> = {}) =>
  ({ service: 'web', state: 'running', health: null, status: 'Up', ...over }) as ContainerView

const environment = (id: string, over: Partial<OverviewEnvironment> = {}) =>
  ({
    id,
    name: 'Production',
    slug: 'prod',
    locked: false,
    lastDeployment: null,
    current: null,
    refused: null,
    previous: null,
    incidents: [],
    containers: [container()],
    alerts: [],
    lastBackup: null,
    ...over,
  }) as OverviewEnvironment

const project = (name: string, ...environments: OverviewEnvironment[]) =>
  ({ id: `p-${name}`, name, slug: name.toLowerCase(), environments }) as OverviewProject

const image = (name: string, over: Partial<ImageUpdate> = {}): ImageUpdate => ({
  projectId: 'p-Base',
  projectSlug: 'base',
  projectName: 'Base',
  environmentId: 'base',
  environmentSlug: 'prod',
  environmentName: 'Production',
  services: ['db'],
  image: name,
  status: 'up_to_date',
  newer: { minor: null, major: null },
  newerSnoozedUntil: null,
  currentDigest: null,
  latestDigest: null,
  message: null,
  ...over,
})

const disk = (freeBytes: number, level: DiskUsageView['level']) =>
  ({ path: '/', label: 'Docker', totalBytes: 100, freeBytes, level }) as DiskUsageView

const ready = { check: { status: 'available', tags: ['prod'] }, commits: [{ sha: 'a' }] }

function checks({
  flaws = {},
  images = [],
  pending = {},
  disks = [disk(60, 'ok')],
  runs = [],
}: {
  flaws?: Record<string, { critical?: number; high?: number; scanned?: number }>
  images?: ImageUpdate[]
  pending?: Record<string, object>
  disks?: DiskUsageView[]
  runs?: BackupRun[]
} = {}): Checks {
  return {
    pending: new Map(Object.entries(pending)) as Map<string, PendingUpdate>,
    vulnerabilities: {
      scanner: {
        enabled: true,
        trivyVersion: '1',
        databaseUpdatedAt: null,
        error: null,
        queued: 0,
      },
      environments: Object.entries(flaws).map(([id, { scanned = 1, ...counts }]) => ({
        projectId: `p-${id}`,
        projectSlug: id,
        projectName: id,
        environmentId: id,
        environmentSlug: 'prod',
        environmentName: 'Production',
        images: 1,
        scanned,
        failed: 0,
        hidden: 0,
        counts: { ...emptyCounts(), ...counts },
        fixable: { ...emptyCounts(), ...counts },
      })),
    },
    updates: { checkedAt: null, checking: false, enabled: true, images, docker: null },
    backups: { runs, lastVerification: null },
    disks,
  }
}

const kinds = (projects: OverviewProject[], data: Checks, isAdmin = true) =>
  todosOf(placesOf(projects), data, isAdmin).map((todo) => todo.kind)

describe('à faire', () => {
  it('trie du plus urgent au moins urgent', () => {
    const projects = [
      project('Planny', environment('planny')),
      project('Base', environment('base')),
      project('Estimi', environment('estimi')),
      project('Budgie', environment('budgie')),
    ]
    const data = checks({
      flaws: { estimi: { critical: 1, high: 4 }, budgie: { high: 3 } },
      images: [image('postgres:18', { newer: { minor: null, major: '19' } })],
      pending: { planny: ready },
      disks: [disk(5, 'low')],
    })
    expect(kinds(projects, data)).toEqual(['critical', 'disk', 'high', 'version', 'ready'])
  })

  it('regroupe une même version sur plusieurs environnements et respecte la sourdine', () => {
    const newer = { minor: null, major: '19' }
    const data = checks({
      images: [
        image('postgres:18', { newer }),
        image('postgres:18', { newer, environmentId: 'recette' }),
        image('redis:7', {
          newer: { minor: null, major: '8' },
          newerSnoozedUntil: '2030-01-01T00:00:00Z',
        }),
      ],
    })
    const todos = todosOf(placesOf([project('Base', environment('base'))]), data, true)
    expect(todos).toHaveLength(1)
    expect(todos[0]).toMatchObject({ version: { label: 'PostgreSQL 19', major: true } })
  })

  it('ne propose la mise à jour de Docker qu’aux administrateurs', () => {
    const data = checks()
    data.updates!.docker = {
      current: '29.1.3',
      latest: '29.4.0',
      status: 'available',
      message: null,
    }
    expect(kinds([], data)).toEqual(['engine'])
    expect(kinds([], data, false)).toEqual([])
  })

  it('ne propose pas une version déjà en cours de déploiement ou refusée', () => {
    const deploying = environment('planny', {
      lastDeployment: { status: 'running' } as OverviewEnvironment['lastDeployment'],
    })
    expect(kinds([project('Planny', deploying)], checks({ pending: { planny: ready } }))).toEqual(
      [],
    )
    expect(
      kinds(
        [project('Planny', environment('planny'))],
        checks({ pending: { planny: { ...ready, refused: true } } }),
      ),
    ).toEqual([])
  })
})

describe('nom des versions', () => {
  it.each([
    ['postgres:18-alpine', '19-alpine', 'PostgreSQL 19'],
    ['ghcr.io/acme/outil:v1.2', 'v2.0', 'ghcr.io/acme/outil 2.0'],
  ])('%s', (name, major, label) => {
    expect(newerVersion(image(name, { newer: { minor: null, major } }))?.label).toBe(label)
  })
})

describe('titre et phrase', () => {
  const healthy = project('Site', environment('site'))
  const crashed = project(
    'API',
    environment('api', { containers: [container({ state: 'exited', status: 'Exited (1)' })] }),
  )
  const paused = project(
    'Archive',
    environment('archive', { containers: [container({ state: 'exited', status: 'Exited (0)' })] }),
  )

  it.each([
    [[healthy], null, 'Tout tourne.'],
    [[healthy, paused], null, 'Presque tout tourne.'],
    [[paused], null, 'Tout est arrêté.'],
    [[healthy, crashed], null, 'API a un problème.'],
    [[healthy], 'socket absent', 'Docker ne répond plus.'],
    [[project('Neuf', environment('neuf', { containers: [] }))], null, 'Tout est prêt.'],
  ])('titre %#', (projects, dockerError, expected) => {
    expect(headline(placesOf(projects), dockerError)).toBe(expected)
  })

  it('n’annonce que rien n’attend qu’une fois tous les relevés arrivés', () => {
    const places = placesOf([healthy])
    expect(situation(places, 0, [], true)).toBe(
      '1 projet, 1 conteneur en marche. Rien ne vous attend.',
    )
    expect(situation(places, 0, [], false)).toBe('1 projet, 1 conteneur en marche.')
  })

  it('nomme le projet touché par une faille critique', () => {
    const places = placesOf([project('Estimi', environment('estimi'))])
    const todos = todosOf(places, checks({ flaws: { estimi: { critical: 1 } } }), true)
    expect(situation(places, 0, todos, true)).toBe('Une faille critique est à corriger sur Estimi.')
    expect(situation(places, 1, todos, true)).toBe(
      '2 points vous attendent, dont une faille critique sur Estimi.',
    )
  })

  it('compte un déploiement échoué comme une réparation', () => {
    const failed = environment('site', {
      lastDeployment: { status: 'failed' } as OverviewEnvironment['lastDeployment'],
    })
    expect(placesOf([project('Site', failed)]).filter(needsRepair)).toHaveLength(1)
    expect(placesOf([healthy]).filter(needsRepair)).toHaveLength(0)
  })
})

describe('relevés du bandeau', () => {
  const projects = [project('a', environment('a')), project('b', environment('b'))]
  const read = (data: Checks) =>
    Object.fromEntries(metersOf(placesOf(projects), data).map((meter) => [meter.id, meter]))

  it('ne compte pas comme sûr un projet qui n’est pas encore analysé', () => {
    const { security } = read(checks({ flaws: { a: {}, b: { scanned: 0 } } }))
    expect(security).toMatchObject({
      value: '1/2',
      alert: false,
      detail: 'Une image à analyser',
    })
  })

  it('compte les projets sans rien à mettre à jour', () => {
    const { updates } = read(checks({ pending: { a: ready } }))
    expect(updates).toMatchObject({ value: '1/2', detail: 'Une version à déployer' })
  })

  it('signale un disque presque plein et un relevé illisible', () => {
    const { disk: full } = read(checks({ disks: [disk(60, 'ok'), disk(5, 'critical')] }))
    expect(full).toMatchObject({ value: '95 %', alert: true })
    const { security } = read({ ...checks(), vulnerabilities: null })
    expect(security).toMatchObject({ value: '–', alert: true, detail: 'Lecture impossible' })
  })

  it('dit « désactivée » plutôt que « sans faille » quand l’analyse est coupée', () => {
    const data = checks({ flaws: { a: {} } })
    data.vulnerabilities!.scanner.enabled = false
    expect(read(data).security).toMatchObject({ value: '–', detail: 'Analyse désactivée' })
  })
})

it('place les projets à problème en premier', () => {
  const projects = ['a', 'b', 'c'].map((id) => project(id, environment(id)))
  const data = checks({ flaws: { b: { high: 1 }, c: { critical: 1 } } })
  expect(byUrgency(projects, data).map((item) => item.name)).toEqual(['c', 'b', 'a'])
})

it('regroupe les sauvegardes par jour, sur 14 jours', () => {
  const now = new Date(2026, 11, 28, 12)
  const run = (day: number, status: BackupRun['status'], sizeBytes: number): BackupRun => ({
    environmentId: 'a',
    status,
    sizeBytes,
    startedAt: new Date(2026, 11, day, 3).toISOString(),
  })
  const days = backupDays(
    [run(28, 'succeeded', 10), run(28, 'failed', 0), run(28, 'running', 0), run(15, 'partial', 5)],
    now,
  )
  expect(days).toHaveLength(14)
  expect(days.at(-1)).toMatchObject({ succeeded: 1, failed: 1, sizeBytes: 10 })
  expect(days[0]).toMatchObject({ succeeded: 0, failed: 1, sizeBytes: 5 })
  expect(days[1]).toMatchObject({ succeeded: 0, failed: 0 })
})
