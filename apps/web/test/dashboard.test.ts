import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HOME_STATS,
  emptyCounts,
  type BackupRun,
  type ContainerView,
  type ContainerUsage,
  type DiskUsageView,
  type DockerInfo,
  type HomeStat,
  type ImageUpdate,
  type OverviewEnvironment,
  type OverviewProject,
} from '@vercio/shared'
import {
  backupDays,
  byUrgency,
  headline,
  needsRepair,
  newerVersion,
  placesOf,
  situation,
  todosOf,
  type Checks,
} from '../src/lib/dashboard'
import { metersOf } from '../src/lib/meters'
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
    usage: new Map(),
    docker: { cpus: 4, memoryBytes: 8 * 1024 ** 3 } as DockerInfo,
    dockerError: false,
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
  const healthy2 = project('Blog', environment('blog'))
  const paused = project(
    'Archive',
    environment('archive', { containers: [container({ state: 'exited', status: 'Exited (0)' })] }),
  )

  const broken = (name: string) =>
    project(
      name,
      environment(name, { containers: [container({ state: 'exited', status: 'Exited (1)' })] }),
    )

  it.each([
    [[healthy], null, 'Tout tourne.', 'ok'],
    [[healthy, paused], null, 'Presque tout tourne.', 'partial'],
    [[paused], null, 'Tout est arrêté.', 'stopped'],
    [[healthy, broken('API')], null, 'API a un problème.', 'broken'],
    [[broken('A'), broken('B')], null, 'Tous vos projets ont un problème.', 'down'],
    [[healthy, broken('A'), broken('B')], null, '2 projets ont un problème.', 'down'],
    [[healthy], 'socket absent', 'Docker ne répond plus.', 'down'],
    [[project('Neuf', environment('neuf', { containers: [] }))], null, 'Tout est prêt.', 'neutral'],
  ])('titre et couleur %#', (projects, dockerError, title, tone) => {
    expect(headline(placesOf(projects), checks(), dockerError)).toEqual({ title, tone })
  })

  it('garde le bleu si une mise à jour attend ou n’est pas encore vérifiée', () => {
    const tone = (data: Checks) => headline(placesOf([healthy]), data, null).tone
    expect(tone(checks({ pending: { site: ready } }))).toBe('neutral')
    expect(tone(checks({ images: [image('postgres:18', { status: 'rebuilt' })] }))).toBe('neutral')
    expect(tone({ ...checks(), updates: undefined })).toBe('neutral')
    const major = { newer: { minor: null, major: '19' } }
    expect(tone(checks({ images: [image('postgres:18', major)] }))).toBe('neutral')
    expect(
      tone(
        checks({
          images: [
            image('postgres:18', { ...major, newerSnoozedUntil: '2027-06-01T00:00:00.000Z' }),
          ],
        }),
      ),
    ).toBe('ok')
  })

  it('n’annonce que rien n’attend qu’une fois tous les relevés arrivés', () => {
    const places = placesOf([healthy])
    expect(situation(places, 0, [], true)).toBe(
      'Votre projet tourne, avec un conteneur. Rien ne vous attend, profitez-en.',
    )
    expect(situation(places, 0, [], false)).toBe('Votre projet tourne, avec un conteneur.')
  })

  it.each([
    [[healthy, healthy2], 'Vos 2 projets tournent, avec 2 conteneurs.'],
    [[healthy, paused], 'Un projet sur 2 tourne, avec un conteneur sur 2.'],
    [[healthy, healthy2, paused], '2 projets sur 3 tournent, avec 2 conteneurs sur 3.'],
    [[paused], 'Aucun conteneur en marche.'],
  ])('dit combien de projets tournent %#', (projects, sentence) => {
    expect(situation(placesOf(projects), 0, [], false)).toBe(sentence)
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
    Object.fromEntries(
      metersOf(DEFAULT_HOME_STATS, placesOf(projects), data).map((meter) => [meter.id, meter]),
    )

  it('compte les projets avec une faille grave', () => {
    const { security } = read(checks({ flaws: { a: {}, b: { critical: 1, high: 2 } } }))
    expect(security).toMatchObject({
      value: '1',
      label: 'Projet avec des failles graves',
      ratio: 0.5,
      alert: true,
    })
  })

  it('dit qu’une image reste à analyser plutôt que de compter son projet', () => {
    const { security } = read(checks({ flaws: { a: {}, b: { scanned: 0 } } }))
    expect(security).toMatchObject({
      value: '0',
      alert: false,
      detail: 'Une image à analyser',
    })
  })

  it('compte les projets à mettre à jour', () => {
    const { updates } = read(checks({ pending: { a: ready } }))
    expect(updates).toMatchObject({
      value: '1',
      label: 'Projet à mettre à jour',
      ratio: 0.5,
      detail: 'Une version à déployer',
    })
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

describe('statistiques au choix', () => {
  const deployment = (status: string, finishedAt: string) =>
    ({ status, finishedAt }) as OverviewEnvironment['lastDeployment']
  const places = placesOf([
    project(
      'Site',
      environment('site', {
        containers: [container(), container({ state: 'exited', status: 'Exited (0)' })],
        lastBackup: { status: 'succeeded', startedAt: '', finishedAt: null },
        lastDeployment: deployment('succeeded', '2026-12-20T10:00:00.000Z'),
      }),
    ),
    project(
      'API',
      environment('api', {
        containers: [container({ state: 'exited', status: 'Exited (1)' })],
        incidents: [{ service: 'web', type: 'down', detail: null, openedAt: '' }],
        lastDeployment: deployment('failed', '2026-12-21T10:00:00.000Z'),
      }),
    ),
  ])
  const read = (stat: HomeStat, data = checks()) => metersOf([stat], places, data)[0]

  it('respecte l’ordre choisi et saute les emplacements vides', () => {
    const meters = metersOf(['memory', null, 'disk', 'security'], places, checks())
    expect(meters.map((meter) => meter.id)).toEqual(['memory', 'disk', 'security'])
  })

  it.each([
    ['projects', { value: '1/2', alert: true, detail: 'Tous sauf API' }],
    ['containers', { value: '1/3', detail: '2 arrêtés' }],
    ['incidents', { value: '1', label: 'Panne en cours', alert: true, detail: 'API' }],
    ['saturation', { done: true, label: 'Aucune saturation signalée' }],
    ['deployments', { value: '1/2', alert: true, detail: 'Tous sauf API' }],
    ['last-deployment', { alert: true, detail: 'API, échoué' }],
    ['unprotected', { value: '1', label: 'Projet jamais sauvegardé', detail: 'API' }],
    ['ready', { value: '–', detail: 'Non vérifié' }],
  ] as const)('%s', (stat, expected) => {
    expect(read(stat)).toMatchObject(expected)
  })

  it('compte les versions qui attendent parmi les projets vérifiés', () => {
    const upToDate = { check: { status: 'up_to_date' }, commits: [] }
    expect(read('ready', checks({ pending: { site: upToDate } }))).toMatchObject({
      value: '0',
      done: false,
      detail: 'Vérification incomplète',
    })
    expect(read('ready', checks({ pending: { site: upToDate, api: upToDate } }))).toMatchObject({
      done: true,
      label: 'Tout est déployé',
    })
    expect(read('ready', checks({ pending: { site: ready, api: upToDate } }))).toMatchObject({
      value: '1',
      ratio: 0.5,
      detail: 'Site',
    })
  })

  it('ne dit pas « rien à corriger » tant que des images restent à analyser', () => {
    expect(read('critical', checks({ flaws: { site: {} } }))).toMatchObject({
      done: true,
      label: 'Aucune faille critique à corriger',
    })
    expect(read('critical', checks({ flaws: { site: { scanned: 0 } } }))).toMatchObject({
      done: false,
      detail: 'Analyse incomplète',
    })
  })

  it('compte les failles critiques et la taille des sauvegardes', () => {
    const run = { environmentId: 'site', status: 'succeeded', startedAt: '', sizeBytes: 1024 ** 3 }
    const data = checks({
      flaws: { site: { critical: 3 }, api: {} },
      runs: [run, run] as BackupRun[],
    })
    expect(read('critical', data)).toMatchObject({ value: '3', ratio: 0.5, detail: 'site' })
    expect(read('backup-size', data)?.value).toMatch(/^2 G/)
  })

  it('rapporte la consommation des conteneurs à la taille du serveur', () => {
    const usage = (cpuPercent: number, memoryBytes: number) =>
      ({ cpuPercent, memoryBytes }) as ContainerUsage
    const data = {
      ...checks(),
      usage: new Map([
        ['a', usage(150, 1024 ** 3)],
        ['b', usage(50, 1024 ** 3)],
      ]),
    }
    expect(read('cpu', data)).toMatchObject({ value: '50 %', alert: false })
    expect(read('memory', data)).toMatchObject({ value: '25 %', ratio: 0.25 })
    expect(read('cpu', { ...data, docker: null })).toMatchObject({
      value: '–',
      detail: 'Lecture impossible',
    })
  })

  describe('quand tout est concerné', () => {
    const deployed = (name: string, over: Partial<OverviewEnvironment> = {}) =>
      project(
        name,
        environment(name, {
          containers: [container()],
          lastBackup: { status: 'succeeded', startedAt: '', finishedAt: null },
          lastDeployment: deployment('succeeded', '2026-12-20T10:00:00.000Z'),
          ...over,
        }),
      )
    const all = placesOf([deployed('a'), deployed('b')])
    const upToDate = { check: { status: 'up_to_date' }, commits: [] }
    const verified = (data: Checks): Checks => ({
      ...data,
      updates: { ...data.updates!, checkedAt: '2026-12-20T10:00:00.000Z' },
    })
    const of = (stat: HomeStat, data = checks(), list = all) => metersOf([stat], list, data)[0]

    it.each([
      ['projects', 'Tous vos projets sont en ligne'],
      ['containers', 'Tous vos conteneurs tournent'],
      ['incidents', 'Aucune panne en cours'],
      ['deployments', 'Vos derniers déploiements ont réussi'],
      ['unprotected', 'Tous vos projets sont sauvegardés'],
    ] as const)('%s', (stat, label) => {
      expect(of(stat)).toMatchObject({ done: true, alert: false, label })
    })

    it('parle au singulier d’un projet seul', () => {
      const alone = placesOf([deployed('a')])
      expect(of('projects', checks(), alone)).toMatchObject({
        label: 'Votre projet est en ligne',
        detail: '1 projet, 1 conteneur',
      })
    })

    it('le dit aussi quand tous ont le même souci', () => {
      const flaws = { a: { critical: 1 }, b: { high: 2 } }
      expect(of('security', checks({ flaws }))).toMatchObject({
        done: false,
        value: '2',
        label: 'Tous vos projets ont des failles graves',
      })
      expect(of('updates', checks({ pending: { a: ready, b: ready } }))).toMatchObject({
        done: false,
        value: '2',
        label: 'Tous vos projets sont à mettre à jour',
      })
    })

    it('n’annonce « à jour » que si chaque projet a pu être vérifié', () => {
      const both = verified(checks({ pending: { a: upToDate, b: upToDate } }))
      expect(of('updates', both)).toMatchObject({
        done: true,
        label: 'Tous vos projets sont à jour',
      })
      expect(of('updates', verified(checks({ pending: { a: upToDate } })))?.done).toBe(false)
      const failed = { check: { status: 'error' }, commits: [] }
      expect(of('updates', verified(checks({ pending: { a: upToDate, b: failed } })))?.done).toBe(
        false,
      )
    })

    it('ne compte pas un déploiement refusé comme réussi', () => {
      const refused = deployed('b', {
        lastDeployment: deployment('rolled_back', '2026-12-21T10:00:00.000Z'),
      })
      expect(of('deployments', checks(), placesOf([deployed('a'), refused]))).toMatchObject({
        value: '1/2',
        alert: true,
        detail: 'Tous sauf b',
      })
    })

    it('ne se réjouit pas de sauvegardes réussies si la restauration a échoué', () => {
      const run = { environmentId: 'a', status: 'succeeded', startedAt: '', sizeBytes: 1 }
      const data = checks({ runs: [run, run] as BackupRun[] })
      expect(of('backups', data)).toMatchObject({
        done: true,
        label: 'Toutes vos sauvegardes ont réussi',
      })
      data.backups!.lastVerification = { status: 'failed', startedAt: '' }
      expect(of('backups', data)).toMatchObject({ done: false, detail: 'Restauration en échec' })
    })
  })

  it('ne fait pas passer un Docker injoignable pour un serveur vide', () => {
    for (const stat of ['projects', 'containers', 'incidents', 'unprotected', 'ready'] as const) {
      expect(read(stat, { ...checks(), dockerError: true })).toMatchObject({
        value: '–',
        detail: 'Lecture impossible',
      })
    }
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
