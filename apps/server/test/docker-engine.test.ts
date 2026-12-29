import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SessionStore } from '../src/auth/sessions.js'
import { auditLogs, users } from '../src/db/schema.js'
import { FakeHost, ORIGIN, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

describe.skipIf(!TEST_DATABASE_URL)('Mise à jour du moteur Docker', () => {
  const host = new FakeHost()
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let cookie: string
  const dataDir = join(tmpdir(), `vercio-test-${process.pid}`)
  const dir = join(dataDir, 'docker-engine')
  let daemonJson: string | null = '{ "log-driver": "local" }'

  const call = (method: 'GET' | 'POST', url: string) =>
    ctx.app.inject({ method, url: `/api${url}`, headers: { cookie, origin: ORIGIN } })

  beforeAll(async () => {
    // « Hôte » : répond à la sonde et au rechargement de live-restore.
    host.onDetached = async (options) => {
      const script = options.command.find((item) => item.endsWith('.sh')) ?? ''
      if (script.endsWith('probe.sh')) {
        await writeFile(
          join(dir, 'probe.out'),
          [
            'pm=apt',
            'pkg docker-ce 5:28.5.1-1~ubuntu.24.04~noble',
            'pkg docker-ce-cli 5:28.5.1-1~ubuntu.24.04~noble',
            'pkg containerd.io 1.7.28-1',
            'systemd=yes',
            ...(daemonJson === null ? [] : ['daemon-begin', daemonJson, 'daemon-end']),
          ].join('\n'),
        )
        await writeFile(join(dir, 'probe.done'), '')
      }
      if (script.endsWith('live-restore.sh')) {
        await writeFile(join(dir, 'live-restore.out'), 'result=ok\n')
        await writeFile(join(dir, 'live-restore.done'), '')
      }
    }
    ctx = await setupTestApp({}, undefined, host, { dockerEngine: { pollMs: 10 } })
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
  })

  afterAll(async () => {
    await ctx?.close()
  })

  it('hors conteneur : pas de mise à jour depuis Vercio', async () => {
    const status = (await call('GET', '/system/docker-engine')).json()
    expect(status).toMatchObject({ supported: false })
    expect(status.reason).toContain('ne tourne pas dans un conteneur')
    expect((await call('POST', '/system/docker-engine/upgrade')).statusCode).toBe(400)
  })

  it('met à jour par systemd, puis permet le retour arrière', async () => {
    host.self = {
      id: 'vercio-id',
      image: 'ghcr.io/sitpirajendran/vercio:v0.2.5',
      labels: {},
      mounts: [{ source: '/srv/vercio/data', destination: dataDir }],
    }
    const status = (await call('GET', '/system/docker-engine?refresh=1')).json()
    expect(status).toMatchObject({
      supported: true,
      packageManager: 'apt',
      packages: { 'docker-ce': '5:28.5.1-1~ubuntu.24.04~noble' },
      previous: null,
    })
    const probe = host.detached.at(-1)!
    expect(probe).toMatchObject({ hostAccess: true, binds: ['/:/host'] })
    expect(probe.command.slice(0, 3)).toEqual(['chroot', '/host', '/bin/sh'])
    expect(probe.command.at(-1)).toBe('/srv/vercio/data/docker-engine')

    const started = await call('POST', '/system/docker-engine/upgrade')
    expect(started.statusCode).toBe(202)
    expect(started.json().run).toMatchObject({
      action: 'upgrade',
      phase: 'starting',
      from: '29.0.0',
    })
    const helper = host.detached.at(-1)!
    expect(helper.command).toContain('systemd-run')
    expect(helper.command.at(-1)).toBe('/srv/vercio/data/docker-engine/task.sh')
    const script = await readFile(join(dir, 'task.sh'), 'utf8')
    expect(script).toContain("'docker-ce=5:28.5.1-1~ubuntu.24.04~noble'")
    expect(script).toContain("VERCIO='vercio-id'")
    // Une seule à la fois.
    expect((await call('POST', '/system/docker-engine/upgrade')).json().error).toContain(
      'déjà en cours',
    )

    // L'hôte avance, puis termine.
    await writeFile(join(dir, 'status'), 'phase=checking\nmessage=\n')
    expect((await call('GET', '/system/docker-engine')).json().run.phase).toBe('checking')
    await writeFile(join(dir, 'status'), 'phase=done\nmessage=\n')
    const done = (await call('GET', '/system/docker-engine')).json()
    expect(done.run).toMatchObject({ phase: 'done' })
    expect(done.previous).toMatchObject({ version: '29.0.0' })
    const actions = (await ctx.db.select().from(auditLogs)).map((row) => row.action)
    expect(actions).toEqual(expect.arrayContaining(['docker.upgrade.start', 'docker.upgrade']))

    // Retour arrière manuel vers les versions notées avant.
    const back = await call('POST', '/system/docker-engine/rollback')
    expect(back.statusCode).toBe(202)
    expect(await readFile(join(dir, 'task.sh'), 'utf8')).toContain("ACTION='rollback'")
    await writeFile(join(dir, 'status'), 'phase=done\nmessage=Retour demandé depuis Vercio\n')
    const after = (await call('GET', '/system/docker-engine')).json()
    expect(after.run).toMatchObject({ action: 'rollback', phase: 'done' })
    expect(after.previous).toBeNull()
    expect((await call('POST', '/system/docker-engine/rollback')).statusCode).toBe(400)
  })

  it('live-restore : fichier du démon complété, pas remplacé', async () => {
    const response = await call('POST', '/system/docker-engine/live-restore')
    expect(response.statusCode).toBe(200)
    expect(JSON.parse(await readFile(join(dir, 'daemon.new.json'), 'utf8'))).toEqual({
      'log-driver': 'local',
      'live-restore': true,
    })
    expect(host.detached.at(-1)!.env).toEqual({ DOCKER_HOST: 'unix:///var/run/docker.sock' })
    daemonJson = '{ invalide'
    const refused = await call('POST', '/system/docker-engine/live-restore')
    expect(refused.json().error).toContain('n’est pas un JSON valide')
  })
})
