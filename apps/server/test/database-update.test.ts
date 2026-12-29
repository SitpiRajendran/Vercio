import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackupService } from '../src/backups/service.js'
import { users } from '../src/db/schema.js'
import type { RunningImage } from '../src/docker/host-driver.js'
import { DATABASE_HELPER_SCRIPT, DatabaseUpdateService } from '../src/updates/database.js'
import { FakeHost, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

describe('Script de mise à jour de la base de Vercio', () => {
  it('télécharge et vérifie la version majeure avant d’arrêter Vercio', () => {
    const stop = DATABASE_HELPER_SCRIPT.indexOf('stop -t 30 "$SERVICE"')
    expect(DATABASE_HELPER_SCRIPT.indexOf('docker pull "$image"')).toBeLessThan(stop)
    expect(DATABASE_HELPER_SCRIPT.indexOf('version majeure')).toBeLessThan(stop)
    expect(DATABASE_HELPER_SCRIPT).toContain(`trap 'docker start "$vercio"' EXIT`)
    expect(DATABASE_HELPER_SCRIPT).toContain('datallowconn \\\\gexec')
  })
})

describe.skipIf(!TEST_DATABASE_URL)('Mise à jour de la base de Vercio', () => {
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let host: FakeHost
  let dataDir: string
  let user: typeof users.$inferSelect
  const safetyBackup = vi.fn(async () => 'vercio-avant-postgres.sql.gz')
  const isLatest = vi.fn(async (): Promise<boolean | null> => false)

  const service = (databaseUrl = 'postgres://vercio:secret@db:5432/vercio') =>
    new DatabaseUpdateService({
      db: ctx.db,
      host,
      backups: { safetyBackup } as unknown as BackupService,
      dataDir,
      databaseUrl,
      enabled: true,
      isLatest,
      log: ctx.app.log,
    })
  const database = (image: string): RunningImage => ({
    containerId: 'db',
    service: 'db',
    labels: { 'com.docker.compose.project': 'vercio' },
    image,
    imageId: 'sha256:1',
    repoDigests: [],
  })
  const report = (phase: string, message = '') =>
    writeFile(join(dataDir, 'updates', 'database-helper.json'), JSON.stringify({ phase, message }))

  beforeAll(async () => {
    ctx = await setupTestApp()
    ;[user] = (await ctx.db
      .insert(users)
      .values({
        provider: 'oidc',
        subject: 'base',
        username: 'base',
        displayName: 'Base',
        roles: ['vercio-admin'],
      })
      .returning()) as [typeof users.$inferSelect]
  })
  afterAll(() => ctx?.close())

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'vercio-db-update-'))
    host = new FakeHost()
    host.running = [database('postgres:17')]
    host.self = {
      id: 'vercio',
      image: 'vercio',
      labels: {
        'com.docker.compose.project': 'vercio',
        'com.docker.compose.service': 'vercio',
        'com.docker.compose.project.working_dir': '/opt/vercio',
        'com.docker.compose.project.config_files': '/opt/vercio/docker-compose.yml',
      },
      mounts: [
        { source: '/var/run/docker.sock', destination: '/var/run/docker.sock' },
        { source: '/srv/vercio-data', destination: dataDir },
      ],
    }
    safetyBackup.mockClear()
  })

  it('sauvegarde, confie le remplacement à l’auxiliaire, puis rend compte au redémarrage', async () => {
    const updates = service()
    expect(await updates.status()).toMatchObject({
      image: 'postgres:17',
      available: true,
      canUpdate: true,
      run: null,
    })
    await updates.update(user, '127.0.0.1')
    await vi.waitFor(() => expect(host.detached).toHaveLength(1))
    expect(safetyBackup).toHaveBeenCalledOnce()
    expect(host.detached[0]!.env).toMatchObject({
      PROJECT: 'vercio',
      SERVICE: 'vercio',
      DATABASE: 'db',
      VERCIO_DB_USER: 'vercio',
      VERCIO_DB_NAME: 'vercio',
    })
    expect(JSON.stringify(host.detached[0])).not.toContain('secret')
    await expect(updates.update(user, '127.0.0.1')).rejects.toThrow('déjà en cours')

    await report('restarting')
    const restarted = service()
    await restarted.recover()
    expect((await restarted.status()).run).toMatchObject({ phase: 'restarting', to: null })
    await report('done')
    expect((await restarted.status()).run).toMatchObject({
      phase: 'done',
      to: expect.stringMatching(/^\d+/),
      backup: 'vercio-avant-postgres.sql.gz',
    })
    expect(await readFile(join(dataDir, 'updates', 'database-run.json'), 'utf8')).toContain('done')
  })

  it('garde le message d’un retour arrière', async () => {
    const updates = service()
    await updates.update(user, '127.0.0.1')
    await vi.waitFor(() => expect(host.detached).toHaveLength(1))
    await report('rolled_back', 'La nouvelle image n’a pas fonctionné : retour à la précédente')
    expect((await updates.status()).run).toMatchObject({
      phase: 'rolled_back',
      message: 'La nouvelle image n’a pas fonctionné : retour à la précédente',
    })
    expect(await updates.isRunning()).toBe(false)
  })

  it('refuse une base externe ou une autre image, sans rien lancer', async () => {
    expect(await service('postgres://vercio:x@pg.example.com/vercio').status()).toMatchObject({
      canUpdate: false,
      image: null,
      reason: expect.stringContaining('à mettre à jour à part'),
    })
    host.running = [database('timescale/timescaledb:2.17-pg17')]
    await expect(service().update(user, '127.0.0.1')).rejects.toThrow('seule l’image officielle')
    expect(safetyBackup).not.toHaveBeenCalled()
    expect(host.detached).toHaveLength(0)
  })

  it('ne lance pas l’auxiliaire si la sauvegarde échoue', async () => {
    safetyBackup.mockRejectedValueOnce(new Error('disque plein'))
    const updates = service()
    await updates.update(user, '127.0.0.1')
    await vi.waitFor(async () =>
      expect((await updates.status()).run).toMatchObject({
        phase: 'failed',
        message: 'disque plein',
      }),
    )
    expect(host.detached).toHaveLength(0)
  })
})
