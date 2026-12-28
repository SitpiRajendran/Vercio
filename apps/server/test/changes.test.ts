import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  DeletionPreview,
  DeploymentHistoryItem,
  DeploymentPreview,
  OrphanBackupView,
  ProjectView,
  RollbackPreview,
} from '@vercio/shared'
import { SessionStore } from '../src/auth/sessions.js'
import { analyzeCompose } from '../src/compose/analyze.js'
import { backupDestinations, backups, users } from '../src/db/schema.js'
import { compareConfigurations } from '../src/deploy/changes.js'
import type { CommandRunner } from '../src/deploy/command.js'
import type { ContainerDetails } from '../src/docker/host-driver.js'
import { FakeHost, ORIGIN, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

const configuration = (compose: string, variables: Record<string, string> = {}) => ({
  compose,
  images: {},
  variables: new Map(Object.entries(variables)),
})

describe('Comparaison de configurations', () => {
  it('ignore l’ordre, les commentaires et la mise en forme', () => {
    const changes = compareConfigurations(
      configuration('services:\n  web:\n    image: nginx\n    restart: always\n'),
      configuration('# note\nservices: { web: { restart: always, image: nginx } }\n'),
    )
    expect(changes).toEqual({ services: [], sections: [], variables: [] })
  })

  it('décrit les services, les sections et les variables', () => {
    const changes = compareConfigurations(
      configuration('services:\n  web:\n    image: nginx:1.27\n  old:\n    image: redis\n', {
        A: '1',
        B: '1',
      }),
      configuration(
        'services:\n  web:\n    image: nginx:1.28\n    command: ["false"]\n  api:\n    image: node\nvolumes:\n  data: {}\n',
        { A: '2', C: '1' },
      ),
    )
    expect(changes).toEqual({
      services: [
        {
          service: 'web',
          kind: 'changed',
          image: { before: 'nginx:1.27', after: 'nginx:1.28' },
          settings: [{ name: 'command' }],
        },
        { service: 'api', kind: 'added', image: { before: null, after: 'node' }, settings: [] },
        { service: 'old', kind: 'removed', image: { before: 'redis', after: null }, settings: [] },
      ],
      sections: ['volumes'],
      variables: [
        { key: 'A', kind: 'changed' },
        { key: 'B', kind: 'removed' },
        { key: 'C', kind: 'added' },
      ],
    })
  })

  it('montre seulement ce qui change, sans jamais révéler un secret', () => {
    const compose = (level: string, password: string) =>
      `services:\n  web:\n    image: nginx\n    environment:\n      MODE: prod\n      LOG_LEVEL: ${level}\n      DB_PASSWORD: ${password}\n`
    const changes = compareConfigurations(
      configuration(compose('info', 'ancien-secret')),
      configuration(compose('debug', 'nouveau-secret')),
      { valuesExcept: [] },
    )
    const text = JSON.stringify(changes)
    expect(text).toContain('LOG_LEVEL: debug')
    expect(text).toContain('DB_PASSWORD')
    expect(text).not.toContain('MODE')
    expect(text).not.toContain('ancien-secret')
    expect(text).not.toContain('nouveau-secret')
  })

  it('ne réclame que les variables sans valeur de repli', () => {
    const { services } = analyzeCompose(
      'services:\n  web:\n    image: "nginx:${TAG:-latest}"\n    command: "$$SHELL ${A} ${B:?requis} ${C:+x} ${D-${E}} $F"\n    environment: [G]\n',
    )
    expect(services[0]!.requiredVariables).toEqual(['A', 'B', 'F', 'G'])
  })
})

const HEALTHY =
  'services:\n  web:\n    image: nginx:1.27\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${DB_PASSWORD}\n'
const BROKEN = HEALTHY.replace('nginx:1.27', 'nginx:1.28')

describe.skipIf(!TEST_DATABASE_URL)('Configuration enregistrée et version en service', () => {
  const host = new FakeHost()
  const upEnvironments: NodeJS.ProcessEnv[] = []
  let failNextUp = false
  const runner: CommandRunner = {
    async run(_command, args, options) {
      if (!args.includes('up')) return { code: 0 }
      upEnvironments.push(options.env)
      const code = failNextUp ? 1 : 0
      failNextUp = false
      return { code }
    },
  }
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  const cookies: Record<string, string> = {}
  let project: ProjectView
  let base: string

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
    role = 'admin',
  ) =>
    ctx.app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie: cookies[role]!, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    })
  const deploy = async (payload?: object) => {
    const response = await call('POST', `${base}/deployments`, payload)
    expect(response.statusCode).toBe(202)
    await ctx.app.deployments.idle()
    return response.json().id as string
  }
  const history = async (): Promise<DeploymentHistoryItem[]> =>
    (await call('GET', `${base}/deployments`)).json()
  const preview = async (): Promise<DeploymentPreview> =>
    (await call('GET', `${base}/preview`)).json()
  const saveCompose = async (content: string) =>
    expect((await call('PUT', `/projects/${project.id}/compose`, { content })).statusCode).toBe(200)
  const savePassword = async (value: string) =>
    expect(
      (
        await call('PUT', `/projects/${project.id}/variables`, {
          variables: [{ key: 'DB_PASSWORD', value, secret: true }],
        })
      ).statusCode,
    ).toBe(204)

  beforeAll(async () => {
    ctx = await setupTestApp({}, runner, host)
    for (const role of ['admin', 'viewer']) {
      const [user] = await ctx.db
        .insert(users)
        .values({
          provider: 'oidc',
          subject: role,
          username: role,
          displayName: role,
          roles: [role === 'admin' ? 'vercio-admin' : 'vercio-viewer'],
        })
        .returning()
      cookies[role] =
        `__Host-vercio_session=${(await new SessionStore(ctx.db, 3_600_000).create(user!.id, {})).token}`
    }
    project = (
      await call('POST', '/projects', {
        name: 'Boutique',
        slug: 'boutique',
        type: 'compose',
        compose: { source: 'inline', content: HEALTHY },
        sources: [],
        trackedServices: [],
        environments: [{ name: 'Production', slug: 'prod', sources: [] }],
      })
    ).json()
    base = `/projects/${project.id}/environments/${project.environments[0]!.id}`
  })
  afterAll(() => ctx?.close())

  it('signale les variables manquantes avant le premier déploiement', async () => {
    expect(await preview()).toMatchObject({
      changes: null,
      missingVariables: [{ key: 'DB_PASSWORD', services: ['db'] }],
      restorable: false,
    })
    await savePassword('premier')
    expect((await preview()).missingVariables).toEqual([])
  })

  it('annonce qu’une configuration déjà en échec serait redéployée', async () => {
    const healthy = await deploy()
    expect(await preview()).toMatchObject({
      changes: { services: [], sections: [], variables: [] },
      failed: null,
      restorable: false,
    })
    await saveCompose(BROKEN)
    failNextUp = true
    const failed = await deploy()

    const view = await preview()
    expect(view.changes!.services).toEqual([
      {
        service: 'web',
        kind: 'changed',
        image: { before: 'nginx:1.27', after: 'nginx:1.28' },
        settings: [],
      },
    ])
    expect(view.unchanged).toEqual([
      { service: 'db', image: 'postgres:16', database: true, latestBuild: false },
    ])
    expect(view.failed).toMatchObject({ deploymentId: failed, variablesChanged: false })
    expect(view.restorable).toBe(true)

    const [automatic, broken, first] = await history()
    expect(automatic).toMatchObject({ trigger: 'auto_rollback', status: 'succeeded' })
    expect(automatic!.changes!.services).toEqual([])
    expect(broken!.changes!.services[0]).toMatchObject({ service: 'web' })
    expect(first).toMatchObject({ id: healthy, changes: null })
  })

  it('redéploie la version en service sans toucher à la configuration enregistrée', async () => {
    const [current] = await history()
    await deploy({ version: 'current' })
    const [redeployed] = await history()
    expect(redeployed).toMatchObject({
      trigger: 'rollback',
      status: 'succeeded',
      rollbackOfId: current!.id,
      changes: { services: [], sections: [], variables: [] },
    })
    expect((await preview()).changes!.services).toHaveLength(1)
  })

  it('reprend la configuration en service (administrateurs)', async () => {
    await savePassword('modifié')
    expect((await preview()).failed).toMatchObject({ variablesChanged: true })
    expect(
      (await call('POST', `${base}/restore-configuration`, undefined, 'viewer')).statusCode,
    ).toBe(403)
    expect((await call('POST', `${base}/restore-configuration`)).statusCode).toBe(204)
    expect(await preview()).toMatchObject({
      changes: { services: [], sections: [], variables: [] },
      failed: null,
    })
    await deploy()
    expect(upEnvironments.at(-1)!.DB_PASSWORD).toBe('premier')
  })

  it('garde les variables actuelles lors d’un retour, sauf demande contraire', async () => {
    await savePassword('second')
    await deploy()
    const list = await history()
    expect(list[0]!.changes!.variables).toEqual([{ key: 'DB_PASSWORD', kind: 'changed' }])
    const url = `${base}/deployments/${list.at(-1)!.id}/rollback`
    const announced: RollbackPreview = (await call('GET', url)).json()
    expect(announced.variablesSince).toEqual([{ key: 'DB_PASSWORD', kind: 'changed' }])
    expect(JSON.stringify(announced)).not.toContain('second')

    expect((await call('POST', url)).statusCode).toBe(202)
    await ctx.app.deployments.idle()
    expect(upEnvironments.at(-1)!.DB_PASSWORD).toBe('second')

    expect((await call('POST', url, { variables: 'deployed' })).statusCode).toBe(202)
    await ctx.app.deployments.idle()
    expect(upEnvironments.at(-1)!.DB_PASSWORD).toBe('premier')
  })

  it('annonce ce que la suppression efface et garde les sauvegardes accessibles', async () => {
    host.containers.set('vercio_boutique_prod', [
      {
        id: 'c-db',
        name: 'vercio_boutique_prod-db-1',
        service: 'db',
        image: 'postgres:16',
        state: 'running',
        status: 'Up',
        health: null,
        createdAt: new Date().toISOString(),
        ports: [],
      },
    ])
    host.details.set('c-db', {
      id: 'c-db',
      mounts: [
        { type: 'volume', source: 'vercio_boutique_prod_db-data', destination: '/data' },
        { type: 'volume', source: 'a'.repeat(64), destination: '/cache' },
      ],
    } as unknown as ContainerDetails)
    const [destination] = await ctx.db
      .insert(backupDestinations)
      .values({ name: 'Disque', type: 'local', config: { path: '/srv/sauvegardes' } })
      .returning()
    const environmentId = project.environments[0]!.id
    const values = {
      environmentId,
      trigger: 'manual' as const,
      destinationId: destination!.id,
      encrypted: false,
    }
    await ctx.db.insert(backups).values([
      { ...values, status: 'succeeded', location: 'boutique/prod/1' },
      { ...values, status: 'failed', location: 'boutique/prod/2' },
    ])

    const announced: DeletionPreview = (
      await call('GET', `/projects/${project.id}/deletion`)
    ).json()
    expect(announced).toMatchObject({
      containers: ['vercio_boutique_prod-db-1'],
      variables: 1,
      volumes: ['vercio_boutique_prod_db-data'],
      anonymousVolumes: 1,
      backups: { count: 1, destinations: ['Disque'] },
      dockerError: null,
    })

    expect((await call('DELETE', `/projects/${project.id}`)).statusCode).toBe(204)
    const orphans: OrphanBackupView[] = (await call('GET', '/settings/backups/orphans')).json()
    expect(orphans).toMatchObject([
      {
        projectName: 'Boutique',
        environmentName: 'Production',
        destination: { name: 'Disque' },
        location: 'boutique/prod/1',
      },
    ])
    const destinations = (await call('GET', '/settings/backup-destinations')).json()
    expect(destinations[0]).toMatchObject({ orphans: 1 })
    expect((await call('GET', '/settings/backups/orphans', undefined, 'viewer')).statusCode).toBe(
      403,
    )
  })
})
