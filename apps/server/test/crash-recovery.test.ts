import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { autoRollbackSchema, type AutoRollbackSettings } from '@vercio/shared'
import { deployments, environments, hosts, projects } from '../src/db/schema.js'
import { CrashRecovery, type CrashRollback } from '../src/deploy/crash-recovery.js'
import type { ContainerState } from '../src/docker/host-driver.js'
import { ContainerWatcher } from '../src/notifications/containers.js'
import { FakeHost, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

const MINUTE = 60_000
const COMPOSE =
  'services: { back: { image: app }, worker: { image: app }, db: { image: postgres } }'
const DEFAULTS = autoRollbackSchema.parse({})

describe('réglages du retour automatique', () => {
  it('valeurs par défaut : 10 minutes, puis 3 redémarrages', () => {
    expect(DEFAULTS).toEqual({
      onStartFailure: true,
      afterDeploy: { enabled: true, minutes: 10 },
      afterRestarts: { enabled: true, restarts: 3, minutes: 60 },
    })
  })
})

describe.skipIf(!TEST_DATABASE_URL)('Retour automatique après un plantage', () => {
  const host = new FakeHost()
  const engine = {
    deploying: false,
    isDeploying: () => engine.deploying,
    rollbackAfterCrash: vi.fn<(rollback: CrashRollback) => void>(),
  }
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let watcher: ContainerWatcher
  let environmentId: string

  const deployed = async (
    minutesAgo: number,
    digests: Record<string, string>,
    values: Partial<typeof deployments.$inferInsert> = {},
  ) => {
    const at = new Date(Date.now() - minutesAgo * MINUTE)
    const [row] = await ctx.db
      .insert(deployments)
      .values({
        environmentId,
        trigger: 'user',
        status: 'succeeded',
        composeRendered: COMPOSE,
        digests,
        createdAt: at,
        finishedAt: at,
        ...values,
      })
      .returning()
    return row!
  }

  const configure = (settings: Partial<AutoRollbackSettings>) =>
    ctx.db
      .update(environments)
      .set({ autoRollback: { ...DEFAULTS, ...settings } })
      .where(eq(environments.id, environmentId))

  async function crash(
    deployment: { id: string },
    { service = 'back', exitCode = 1, containerId = deployment.id, running = true } = {},
  ) {
    const state: ContainerState = {
      id: containerId,
      name: `vercio_site_prod-${service}-1`,
      project: 'vercio_site_prod',
      service,
      number: '1',
      oneoff: false,
      running,
      restarting: false,
      health: null,
      exitCode: running ? null : exitCode,
      oomKilled: false,
      restartCount: 0,
      restartPolicy: 'unless-stopped',
      finishedAt: null,
    }
    host.states.set(containerId, state)
    host.emitEvent({
      action: 'die',
      id: containerId,
      attributes: {
        'com.docker.compose.project': state.project!,
        'com.docker.compose.service': service,
        'com.docker.compose.container-number': '1',
        'vercio.deployment': deployment.id,
        exitCode: String(exitCode),
      },
    })
    await watcher.idle()
  }

  const rollbacks = () => engine.rollbackAfterCrash.mock.calls.map(([rollback]) => rollback)

  beforeAll(async () => {
    ctx = await setupTestApp({}, undefined, host)
    const [project] = await ctx.db
      .insert(projects)
      .values({ name: 'Site', slug: 'site', type: 'compose' })
      .returning()
    const [localHost] = await ctx.db.select().from(hosts).limit(1)
    const [environment] = await ctx.db
      .insert(environments)
      .values({ projectId: project!.id, hostId: localHost!.id, name: 'Production', slug: 'prod' })
      .returning()
    environmentId = environment!.id
    watcher = new ContainerWatcher({
      db: ctx.db,
      host,
      engine,
      recovery: new CrashRecovery(ctx.db, engine),
      notifications: ctx.app.notifications,
      log: ctx.app.log,
      delays: { confirmDown: 10, stableRunning: 10, stableLoop: 50, deployGrace: 0 },
    })
    watcher.start()
    await vi.waitFor(() => expect(host.watching).toBe(1))
  })

  afterAll(async () => {
    await watcher?.stop()
    await ctx?.close()
  })

  beforeEach(async () => {
    host.states.clear()
    engine.deploying = false
    engine.rollbackAfterCrash.mockClear()
    await ctx.db.delete(deployments)
    await configure({})
  })

  it('revient dès le premier plantage dans les 10 minutes', async () => {
    await deployed(60, { back: 'v1' })
    const online = await deployed(5, { back: 'v2' })
    await crash(online)
    expect(rollbacks()).toEqual([
      {
        environmentId,
        deploymentId: online.id,
        service: 'back',
        reason: expect.stringContaining('moins de 10 min après la mise en ligne'),
      },
    ])
  })

  it('plus tard : trois redémarrages, puis retour au plantage suivant', async () => {
    await deployed(600, { back: 'v1' })
    const online = await deployed(30, { back: 'v2' })
    for (let restart = 0; restart < 3; restart++) await crash(online)
    expect(rollbacks()).toEqual([])
    await crash(online)
    expect(rollbacks()).toHaveLength(1)
    expect(rollbacks()[0]!.reason).toContain('après 3 redémarrage(s)')
  })

  it('suit la durée et le nombre choisis', async () => {
    await configure({
      afterDeploy: { enabled: true, minutes: 40 },
      afterRestarts: { enabled: true, restarts: 1, minutes: 60 },
    })
    await deployed(600, { back: 'v1' })
    await crash(await deployed(30, { back: 'v2' }))
    expect(rollbacks()).toHaveLength(1)

    await ctx.db.delete(deployments)
    engine.rollbackAfterCrash.mockClear()
    await deployed(600, { back: 'v1' })
    const online = await deployed(50, { back: 'v2' })
    await crash(online)
    expect(rollbacks()).toEqual([])
    await crash(online)
    expect(rollbacks()).toHaveLength(1)
  })

  it('ne fait rien quand les deux règles sont coupées', async () => {
    await configure({
      afterDeploy: { enabled: false, minutes: 10 },
      afterRestarts: { enabled: false, restarts: 3, minutes: 60 },
    })
    await deployed(60, { back: 'v1' })
    const online = await deployed(1, { back: 'v2' })
    for (let restart = 0; restart < 5; restart++) await crash(online)
    expect(rollbacks()).toEqual([])
  })

  it('ne revient pas pour un service qui n’a pas changé', async () => {
    await deployed(60, { back: 'v1', worker: 'v1' })
    const online = await deployed(1, { back: 'v2', worker: 'v1' })
    await crash(online, { service: 'worker', containerId: 'c-worker' })
    await crash(online, { service: 'db', containerId: 'c-db' })
    expect(rollbacks()).toEqual([])
  })

  it('revient aussi quand seul le fichier Compose change le service', async () => {
    await deployed(60, {}, { composeRendered: COMPOSE.replace('image: app', 'image: app:1') })
    const online = await deployed(1, {})
    await crash(online, { service: 'db', containerId: 'c-db' })
    expect(rollbacks()).toEqual([])
    await crash(online)
    expect(rollbacks()).toHaveLength(1)
  })

  it('ne revient ni sans version d’avant, ni après un retour', async () => {
    await crash(await deployed(1, { back: 'v1' }))
    await deployed(60, { back: 'v0' })
    for (const trigger of ['rollback', 'auto_rollback'] as const) {
      await crash(await deployed(0, { back: 'v2' }, { trigger }))
    }
    expect(rollbacks()).toEqual([])
  })

  it('laisse la main à un déploiement plus récent', async () => {
    await deployed(60, { back: 'v1' })
    const online = await deployed(5, { back: 'v2' })
    await deployed(0, {}, { status: 'queued' })
    await crash(online)
    expect(rollbacks()).toEqual([])
  })

  it('un déploiement refusé avant de démarrer ne masque pas la version en ligne', async () => {
    await deployed(60, { back: 'v1' })
    const online = await deployed(5, { back: 'v2' })
    await deployed(1, {}, { status: 'failed' })
    await crash(online)
    expect(rollbacks()).toHaveLength(1)
  })

  it('ignore un arrêt voulu et une fin normale', async () => {
    await deployed(60, { back: 'v1' })
    const online = await deployed(1, { back: 'v2' })
    await crash(online, { exitCode: 0 })
    host.emitEvent({
      action: 'kill',
      id: online.id,
      attributes: { 'com.docker.compose.project': 'vercio_site_prod', signal: '15' },
    })
    await crash(online, { exitCode: 143 })
    expect(rollbacks()).toEqual([])
  })

  it('attend la fin du déploiement avant de juger', async () => {
    await deployed(60, { back: 'v1' })
    const online = await deployed(0, { back: 'v2' })
    engine.deploying = true
    setTimeout(() => (engine.deploying = false), 40)
    await crash(online, { running: false })
    await vi.waitFor(() => expect(rollbacks()).toHaveLength(1))
  })

  it('le moteur ignore un déploiement inconnu', async () => {
    ctx.app.deployments.rollbackAfterCrash({
      environmentId,
      deploymentId: randomUUID(),
      service: 'back',
      reason: 'x',
    })
    await ctx.app.deployments.idle()
    expect(await ctx.db.select().from(deployments)).toEqual([])
  })
})
