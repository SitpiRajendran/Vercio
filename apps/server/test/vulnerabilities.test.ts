import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CommandRunner, RunOptions } from '../src/deploy/command.js'
import { SessionStore } from '../src/auth/sessions.js'
import { environments, hosts, projects, users } from '../src/db/schema.js'
import {
  describeTrivyError,
  parseTrivyReport,
  TRIVY_IMAGE,
  visibilityOf,
  VulnerabilityScanner,
} from '../src/security/scanner.js'
import {
  addWatchChannel,
  FakeHost,
  ORIGIN,
  queuedNotifications,
  setupTestApp,
  TEST_DATABASE_URL,
} from './helpers.js'

const vuln = (id: string, pkg: string, severity: string, fixed: string | null, path?: string) => ({
  VulnerabilityID: id,
  PkgName: pkg,
  InstalledVersion: '1.0.0',
  ...(fixed ? { FixedVersion: fixed } : {}),
  Severity: severity,
  Title: `${pkg}: faille`,
  PrimaryURL: `https://avd.aquasec.com/nvd/${id.toLowerCase()}`,
  ...(path ? { PkgPath: path } : {}),
})

/** Rapports au format de Trivy 0.76 (champs réels), réduits. */
const REPORTS: Record<string, object> = {
  // Back Node : node_modules de l'application, plus npm livré avec l'image de base.
  'sha256:back': {
    Metadata: { OS: { Family: 'alpine', Name: '3.23.4' } },
    Results: [
      {
        Target: 'back (alpine 3.23.4)',
        Class: 'os-pkgs',
        Type: 'alpine',
        Packages: [{}, {}, {}],
        Vulnerabilities: [vuln('CVE-2026-0001', 'libcrypto3', 'HIGH', '3.5.8-r0')],
      },
      {
        Target: 'Node.js',
        Class: 'lang-pkgs',
        Type: 'node-pkg',
        Packages: [
          { FilePath: 'app/node_modules/next/package.json' },
          { FilePath: 'app/node_modules/react/package.json' },
          { FilePath: 'usr/local/lib/node_modules/npm/node_modules/tar/package.json' },
        ],
        Vulnerabilities: [
          vuln(
            'CVE-2025-29927',
            'next',
            'CRITICAL',
            '15.2.3',
            'app/node_modules/next/package.json',
          ),
          vuln('CVE-2026-0002', 'react', 'MEDIUM', null, 'app/node_modules/react/package.json'),
          vuln(
            'CVE-2026-59873',
            'tar',
            'CRITICAL',
            '7.5.19',
            'usr/local/lib/node_modules/npm/node_modules/tar/package.json',
          ),
        ],
      },
    ],
  },
  // Front servi par nginx : système seul, aucune dépendance de l'application.
  'sha256:front': {
    Metadata: { OS: { Family: 'alpine', Name: '3.21.3', EOSL: true } },
    Results: [
      { Target: 'front (alpine 3.21.3)', Class: 'os-pkgs', Type: 'alpine', Packages: [{}, {}] },
    ],
  },
  // Postgres : aucune faille connue.
  'sha256:pg': {
    Metadata: { OS: { Family: 'debian', Name: '12.12' } },
    Results: [
      {
        Target: 'postgres (debian 12.12)',
        Class: 'os-pkgs',
        Type: 'debian',
        Packages: [{}, {}, {}, {}],
      },
      { Target: 'usr/local/bin/gosu', Class: 'lang-pkgs', Type: 'gobinary', Packages: [{}] },
    ],
  },
}

/** Docker simulé : Trivy répond depuis REPORTS ; les autres commandes réussissent. */
class FakeTrivy implements CommandRunner {
  calls: string[][] = []
  databaseFails = false
  async run(_command: string, args: string[], options: RunOptions) {
    this.calls.push(args)
    if (!args.includes(TRIVY_IMAGE)) return { code: 0 }
    const tool = args.slice(args.indexOf(TRIVY_IMAGE) + 1)
    if (tool.includes('--download-db-only')) {
      if (this.databaseFails) {
        options.onLine('2026-11-20T10:00:00Z	FATAL	failed to download vulnerability DB', 'stderr')
        return { code: 1 }
      }
      return { code: 0 }
    }
    if (tool[0] === 'version') {
      options.onLine(
        JSON.stringify({ VulnerabilityDB: { UpdatedAt: '2026-11-20T06:00:00Z' } }),
        'stdout',
      )
      return { code: 0 }
    }
    const imageId = tool.at(-1)!
    const report = REPORTS[imageId]
    if (!report) {
      options.onLine('2026-11-20T10:00:00Z	FATAL	unable to find the specified image', 'stderr')
      return { code: 1 }
    }
    for (const line of JSON.stringify(report, null, 2).split('\n')) options.onLine(line, 'stdout')
    return { code: 0 }
  }
}

describe('Rapport de Trivy', () => {
  it('sépare système, application et outils de l’image', () => {
    const back = parseTrivyReport(REPORTS['sha256:back'])
    expect(back.coverage).toEqual({
      os: { family: 'alpine', name: '3.23.4', eosl: false },
      osPackages: 3,
      app: [{ type: 'node-pkg', packages: 2 }],
      toolPackages: 1,
    })
    expect(visibilityOf(back.coverage)).toBe('full')
    expect(back.vulnerabilities.map((item) => [item.id, item.kind])).toEqual([
      ['CVE-2025-29927', 'app'],
      ['CVE-2026-59873', 'tool'],
      ['CVE-2026-0001', 'os'],
      ['CVE-2026-0002', 'app'],
    ])
    expect(visibilityOf(parseTrivyReport(REPORTS['sha256:front']).coverage)).toBe('system_only')
    expect(visibilityOf(parseTrivyReport({}).coverage)).toBe('nothing')
  })

  it('traduit les erreurs', () => {
    expect(describeTrivyError(['x FATAL failed to download vulnerability DB'], 1)).toContain(
      'base des failles injoignable',
    )
    expect(describeTrivyError(['FATAL unable to find the specified image'], 1)).toContain(
      'image introuvable',
    )
  })
})

describe.skipIf(!TEST_DATABASE_URL)('Analyse des failles', () => {
  const host = new FakeHost()
  const trivy = new FakeTrivy()
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let scanner: VulnerabilityScanner
  let cookie: string
  let projectId: string
  let envId: string

  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    })

  beforeAll(async () => {
    ctx = await setupTestApp({}, trivy, host)
    const [user] = await ctx.db
      .insert(users)
      .values({
        provider: 'oidc',
        subject: 'admin',
        username: 'admin',
        displayName: 'admin',
        roles: ['vercio-admin'],
      })
      .returning()
    cookie = `__Host-vercio_session=${(await new SessionStore(ctx.db, 3_600_000).create(user!.id, {})).token}`
    const [project] = await ctx.db
      .insert(projects)
      .values({ name: 'Estimi', slug: 'estimi', type: 'compose' })
      .returning()
    projectId = project!.id
    const [localHost] = await ctx.db.select().from(hosts).limit(1)
    const [env] = await ctx.db
      .insert(environments)
      .values({ projectId, hostId: localHost!.id, name: 'Production', slug: 'production' })
      .returning()
    envId = env!.id
    const labels = {
      'vercio.managed': 'true',
      'vercio.project': 'estimi',
      'vercio.environment': 'production',
    }
    const row = (service: string, image: string, imageId: string) => ({
      containerId: service,
      service,
      labels,
      image,
      imageId,
      repoDigests: [],
    })
    host.running = [
      row('back', 'registry.example.com/estimi/back@sha256:aaa', 'sha256:back'),
      row('front', 'registry.example.com/estimi/front@sha256:bbb', 'sha256:front'),
      row('db', 'postgres:18-alpine', 'sha256:pg'),
      row('worker', 'registry.example.com/estimi/worker@sha256:ccc', 'sha256:gone'),
    ]
    await addWatchChannel(ctx.db, ['security.vulnerabilities'])
    scanner = new VulnerabilityScanner({
      db: ctx.db,
      host,
      runner: trivy,
      dockerSocket: '/var/run/docker.sock',
      notifications: ctx.app.notifications,
      log: ctx.app.log,
      enabled: true,
    })
  })

  afterAll(async () => {
    await ctx?.close()
  })

  it('distingue aucune faille, code invisible et analyse impossible', async () => {
    const before = (
      await call('GET', `/projects/${projectId}/environments/${envId}/vulnerabilities`)
    ).json()
    expect(before.images.every((item: { state: string }) => item.state === 'pending')).toBe(true)

    await scanner.tick()
    const scans = trivy.calls.filter((args) => args.includes(TRIVY_IMAGE))
    // Base téléchargée une fois, puis une analyse par image, sans relire la base.
    expect(scans.filter((args) => args.includes('--download-db-only'))).toHaveLength(1)
    const imageScans = scans.filter((args) => args.includes('--image-src'))
    expect(imageScans).toHaveLength(4)
    expect(imageScans[0]).toEqual(
      expect.arrayContaining(['-v', 'vercio-trivy-cache:/root/.cache/trivy', '--skip-db-update']),
    )

    const view = (
      await call('GET', `/projects/${projectId}/environments/${envId}/vulnerabilities`)
    ).json()
    const by = (service: string) =>
      view.images.find((item: { services: string[] }) => item.services.includes(service))
    // Back : tout est visible ; la faille de npm (outil de l'image) n'est pas comptée.
    expect(by('back')).toMatchObject({
      state: 'done',
      tracked: true,
      visibility: 'full',
      counts: { critical: 1, high: 1, medium: 1 },
      fixable: { critical: 1, high: 1, medium: 0 },
    })
    // Front compilé : système seul, ce n'est pas « aucune faille ».
    expect(by('front')).toMatchObject({
      state: 'done',
      visibility: 'system_only',
      counts: { critical: 0, high: 0 },
      coverage: { os: { eosl: true } },
    })
    // Postgres : réellement aucune faille connue.
    expect(by('db')).toMatchObject({ state: 'done', visibility: 'full', tracked: false })
    expect(by('db').vulnerabilities).toEqual([])
    // Image disparue : analyse impossible, avec la raison.
    expect(by('worker')).toMatchObject({ state: 'failed' })
    expect(by('worker').error).toContain('image introuvable')

    const summary = (
      await call('GET', `/projects/${projectId}/environments/${envId}/vulnerabilities?summary=1`)
    ).json().summary
    expect(summary).toMatchObject({ images: 4, scanned: 3, failed: 1, hidden: 1 })
    expect(summary.fixable.critical).toBe(1)

    // Notification : la faille critique de l'application, pas celle de npm.
    const messages = (await queuedNotifications(ctx.db)).filter(
      (item) => item.event === 'vulnerability.critical',
    )
    expect(messages).toHaveLength(1)
    expect(JSON.stringify(messages[0]!.data)).toContain('CVE-2025-29927')
    expect(JSON.stringify(messages[0]!.data)).not.toContain('CVE-2026-59873')

    // Passage suivant : rien à refaire (sauf l'échec, retenté plus tard).
    const count = trivy.calls.length
    await scanner.tick()
    expect(trivy.calls.length).toBe(count)
  })

  it('accepte un risque, puis le retire', async () => {
    const created = await call('POST', '/vulnerabilities/ignores', {
      repository: 'registry.example.com/estimi/back',
      vulnerabilityId: 'CVE-2025-29927',
      reason: 'Middleware non utilisé',
      duration: '3m',
    })
    expect(created.statusCode).toBe(201)
    const view = (
      await call('GET', `/projects/${projectId}/environments/${envId}/vulnerabilities`)
    ).json()
    const back = view.images.find((item: { services: string[] }) => item.services.includes('back'))
    expect(back.fixable.critical).toBe(0)
    expect(back.vulnerabilities[0].ignore).toMatchObject({
      reason: 'Middleware non utilisé',
      createdBy: 'admin',
    })
    expect(
      (
        await call('POST', '/vulnerabilities/ignores', {
          repository: 'x',
          vulnerabilityId: 'CVE-1',
          reason: '',
          duration: '3m',
        })
      ).statusCode,
    ).toBe(400)
    expect((await call('DELETE', `/vulnerabilities/ignores/${created.json().id}`)).statusCode).toBe(
      204,
    )
  })

  it('bloque un déploiement sur faille critique corrigeable, si demandé', async () => {
    const policy = await call(
      'PUT',
      `/projects/${projectId}/environments/${envId}/vulnerabilities/policy`,
      {
        blockCritical: true,
      },
    )
    expect(policy.json()).toEqual({ blockCritical: true })
    const lines: string[] = []
    const findings = await scanner.blockingFindings(
      [
        {
          service: 'back',
          image: 'registry.example.com/estimi/back@sha256:aaa',
          imageId: 'sha256:back',
        },
        { service: 'db', image: 'postgres:18-alpine', imageId: 'sha256:pg' },
        {
          service: 'worker',
          image: 'registry.example.com/estimi/worker@sha256:ccc',
          imageId: 'sha256:gone',
        },
      ],
      async (line) => {
        lines.push(line)
      },
    )
    expect(findings).toEqual(['back : CVE-2025-29927 dans next 1.0.0 (corrigé en 15.2.3)'])
    expect(lines.join('\n')).toContain('worker : analyse impossible')
  })

  it('base des failles injoignable : erreur visible, aucune analyse', async () => {
    const offline = new VulnerabilityScanner({
      db: ctx.db,
      host,
      runner: Object.assign(new FakeTrivy(), { databaseFails: true }),
      dockerSocket: '/var/run/docker.sock',
      log: ctx.app.log,
      enabled: true,
    })
    await offline.scanNow(envId)
    await offline.idle()
    expect(offline.status().error).toContain('base des failles injoignable')
  })
})
