import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compareDockerVersions,
  latestDockerVersion,
  newerTags,
  resolveImageReference,
} from '@vercio/shared'
import { SessionStore } from '../src/auth/sessions.js'
import { deployments, environments, hosts, projects, users } from '../src/db/schema.js'
import type { ImageRegistry } from '../src/updates/images.js'
import {
  addWatchChannel,
  FakeHost,
  ORIGIN,
  queuedNotifications,
  setupTestApp,
  TEST_DATABASE_URL,
} from './helpers.js'

describe('resolveImageReference', () => {
  it('décompose comme Docker', () => {
    expect(resolveImageReference('postgres:16')).toEqual({
      registry: 'docker.io',
      repository: 'library/postgres',
      tag: '16',
    })
    expect(resolveImageReference('adminer')).toMatchObject({
      repository: 'library/adminer',
      tag: 'latest',
    })
    expect(resolveImageReference('bitnami/redis:7.4')).toMatchObject({
      registry: 'docker.io',
      repository: 'bitnami/redis',
    })
    expect(resolveImageReference('ghcr.io/drizzle-team/gateway:latest')).toEqual({
      registry: 'ghcr.io',
      repository: 'drizzle-team/gateway',
      tag: 'latest',
    })
    expect(resolveImageReference('localhost:5000/app')).toMatchObject({
      registry: 'localhost:5000',
      tag: 'latest',
    })
    expect(resolveImageReference('registry.example.com/app@sha256:abc')).toBeNull()
  })
})

describe('newerTags', () => {
  const tags = [
    '15',
    '16',
    '16-alpine',
    '16.4',
    '16.6',
    '16.6-alpine',
    '16.10',
    '17',
    '17-alpine',
    '17.2',
    '18',
    '18beta1',
    '18-bookworm',
    '19rc1',
    'latest',
    'alpine',
  ]
  it('même forme seulement : chiffres et suffixe', () => {
    expect(newerTags('16', tags)).toEqual({ minor: null, major: '18' })
    expect(newerTags('16-alpine', tags)).toEqual({ minor: null, major: '17-alpine' })
    expect(newerTags('16.4', tags)).toEqual({ minor: '16.10', major: '17.2' })
    expect(newerTags('17.2', tags)).toEqual({ minor: null, major: null })
    expect(newerTags('latest', tags)).toEqual({ minor: null, major: null })
  })
})

describe('Versions de Docker', () => {
  it('trouve la plus récente et compare', () => {
    expect(latestDockerVersion(['28.5.1', '29.9.0', '29.10.0', '29.1.0-rc.1'])).toBe('29.10.0')
    expect(compareDockerVersions('28.3.2', '29.10.0')).toBeLessThan(0)
    expect(compareDockerVersions('29.10.0', '29.10.0')).toBe(0)
    expect(compareDockerVersions('29.10.0-ce', '29.10.0')).toBe(0)
    expect(compareDockerVersions('dev', '29.10.0')).toBeNull()
  })
})

/** Registry simulé : digest courant par tag, et liste des tags. */
class FakeRegistry implements ImageRegistry {
  digests = new Map<string, string>()
  tags = new Map<string, string[]>()
  heads = 0
  async tagDigest(path: string, tag: string) {
    this.heads++
    return this.digests.get(`${path}:${tag}`) ?? null
  }
  async allTags(path: string) {
    return this.tags.get(path) ?? null
  }
}

describe.skipIf(!TEST_DATABASE_URL)('Mises à jour des images tierces', () => {
  const host = new FakeHost()
  const registry = new FakeRegistry()
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let cookie: string
  let projectId: string
  let envId: string

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    })

  beforeAll(async () => {
    ctx = await setupTestApp({}, undefined, host, {
      images: {
        registryFor: async () => registry,
        fetchDockerVersions: async () => ['29.0.0', '29.10.0', '28.5.2'],
      },
    })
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
      .values({ name: 'Base de données', slug: 'base', type: 'single' })
      .returning()
    projectId = project!.id
    const [localHost] = await ctx.db.select().from(hosts)
    const [env] = await ctx.db
      .insert(environments)
      .values({ projectId, hostId: localHost!.id, name: 'Production', slug: 'production' })
      .returning()
    envId = env!.id
    await ctx.db
      .insert(deployments)
      .values({ environmentId: envId, status: 'succeeded', trigger: 'user' })
    const labels = {
      'vercio.managed': 'true',
      'vercio.project': 'base',
      'vercio.environment': 'production',
    }
    host.running = [
      {
        containerId: 'pg',
        service: 'postgres',
        labels,
        image: 'postgres:16-alpine',
        imageId: 'sha256:img1',
        repoDigests: ['postgres@sha256:old'],
      },
      {
        containerId: 'gw',
        service: 'gateway',
        labels,
        image: 'ghcr.io/drizzle-team/gateway:latest',
        imageId: 'sha256:img2',
        repoDigests: ['ghcr.io/drizzle-team/gateway@sha256:gw'],
      },
      {
        containerId: 'app',
        service: 'app',
        labels,
        image: 'registry.example.com/app@sha256:pinned',
        imageId: 'sha256:img3',
        repoDigests: [],
      },
      {
        containerId: 'relay',
        service: 'app-relay',
        labels: { ...labels, 'vercio.relay-for': 'app' },
        image: 'nginx:1.27-alpine',
        imageId: 'sha256:img4',
        repoDigests: ['nginx@sha256:n'],
      },
      {
        containerId: 'built',
        service: 'worker',
        labels,
        image: 'base-worker',
        imageId: 'sha256:img5',
        repoDigests: [],
      },
    ]
    registry.digests.set('library/postgres:16-alpine', 'sha256:new')
    registry.digests.set('drizzle-team/gateway:latest', 'sha256:gw')
    registry.tags.set('library/postgres', [
      '15-alpine',
      '16-alpine',
      '17-alpine',
      '18-alpine',
      '18beta1-alpine',
    ])
    await addWatchChannel(ctx.db, ['updates.available'])
  })

  afterAll(async () => {
    await ctx?.close()
  })

  it('compare au registry, signale nouvelle image, versions et Docker', async () => {
    const response = await call('POST', '/system/image-updates/check')
    expect(response.statusCode).toBe(200)
    const view = response.json()
    expect(view.docker).toEqual({
      current: '29.0.0',
      latest: '29.10.0',
      status: 'available',
      message: null,
    })
    // Image épinglée (suivie par Vercio) et relais ignorés.
    expect(view.images.map((item: { image: string }) => item.image)).toEqual([
      'postgres:16-alpine',
      'ghcr.io/drizzle-team/gateway:latest',
      'base-worker',
    ])
    expect(view.images[0]).toMatchObject({
      status: 'rebuilt',
      services: ['postgres'],
      newer: { minor: null, major: '18-alpine' },
      currentDigest: 'sha256:old',
      latestDigest: 'sha256:new',
      projectName: 'Base de données',
    })
    expect(view.images[1]).toMatchObject({ status: 'up_to_date' })
    expect(view.images[2]).toMatchObject({ status: 'local' })

    // Bouton du projet : l'image reconstruite rend « Mettre à jour » disponible.
    const check = (await call('GET', `/projects/${projectId}/environments/${envId}/update`)).json()
    expect(check.images).toHaveLength(3)

    const messages = await queuedNotifications(ctx.db)
    expect(messages.map((item) => item.event).sort()).toEqual([
      'docker.update_available',
      'image.update_available',
    ])
    // Pas de seconde notification pour les mêmes nouveautés.
    await call('POST', '/system/image-updates/check')
    expect(await queuedNotifications(ctx.db)).toHaveLength(2)
  })

  it('met en sourdine les versions plus récentes, pas les nouvelles images', async () => {
    const snoozed = await call('PUT', '/system/image-updates/snooze', {
      environmentId: envId,
      image: 'postgres:16-alpine',
      duration: '3m',
    })
    expect(snoozed.statusCode).toBe(200)
    const until = Date.parse(snoozed.json().newerSnoozedUntil)
    expect(Math.round((until - Date.now()) / 86_400_000)).toBe(91)
    const check = (await call('GET', `/projects/${projectId}/environments/${envId}/update`)).json()
    const postgres = check.images.find(
      (item: { image: string }) => item.image === 'postgres:16-alpine',
    )
    expect(postgres).toMatchObject({ status: 'rebuilt', newer: { major: '18-alpine' } })
    expect(postgres.newerSnoozedUntil).not.toBeNull()
    // Une version encore plus récente, en sourdine : pas de notification.
    registry.tags.set('library/postgres', ['16-alpine', '18-alpine', '19-alpine'])
    const before = (await queuedNotifications(ctx.db)).length
    await call('POST', '/system/image-updates/check')
    expect(await queuedNotifications(ctx.db)).toHaveLength(before)
    // Levée : de nouveau signalée.
    const lifted = await call('PUT', '/system/image-updates/snooze', {
      environmentId: envId,
      image: 'postgres:16-alpine',
      duration: null,
    })
    expect(lifted.json().newerSnoozedUntil).toBeNull()
    expect(
      (
        await call('PUT', '/system/image-updates/snooze', {
          environmentId: envId,
          image: 'postgres:16-alpine',
          duration: '2w',
        })
      ).statusCode,
    ).toBe(400)
    expect(
      (
        await call('PUT', '/system/image-updates/snooze', {
          environmentId: envId,
          image: 'inconnue:1',
          duration: '1w',
        })
      ).statusCode,
    ).toBe(404)
  })

  it('après un déploiement, revérifie l’environnement', async () => {
    host.running[0]!.repoDigests = ['postgres@sha256:new']
    await ctx.db
      .insert(deployments)
      .values({ environmentId: envId, status: 'succeeded', trigger: 'user' })
    const check = (await call('GET', `/projects/${projectId}/environments/${envId}/update`)).json()
    expect(
      check.images.find((item: { image: string }) => item.image === 'postgres:16-alpine'),
    ).toMatchObject({
      status: 'up_to_date',
    })
    // Gardé en base : relu au redémarrage.
    expect((await call('GET', '/system/image-updates')).json().images[0].status).not.toBe('rebuilt')
  })
})

describe('Client registry : tags paginés et digest par HEAD', () => {
  it('suit l’en-tête Link et lit le digest sans GET', async () => {
    const { createServer } = await import('node:http')
    const methods: string[] = []
    const server = createServer((request, response) => {
      const url = new URL(request.url!, 'http://registry')
      if (url.pathname === '/v2/') return response.end('{}')
      if (url.pathname.endsWith('/tags/list')) {
        const last = url.searchParams.get('last')
        if (!last) {
          response.setHeader('Link', '</v2/library/postgres/tags/list?last=16&n=1000>; rel="next"')
          return response.end(JSON.stringify({ tags: ['15', '16'] }))
        }
        return response.end(JSON.stringify({ tags: ['17'] }))
      }
      methods.push(request.method!)
      response.setHeader('Docker-Content-Digest', 'sha256:abc')
      response.end(request.method === 'HEAD' ? undefined : '{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    try {
      const { OciRegistryClient } = await import('../src/providers/registry.js')
      const client = new OciRegistryClient({ url: `http://127.0.0.1:${port}` })
      expect(await client.allTags('library/postgres')).toEqual(['15', '16', '17'])
      expect(await client.tagDigest('library/postgres', '16')).toBe('sha256:abc')
      expect(methods).toEqual(['HEAD'])
    } finally {
      server.close()
    }
  })
})
