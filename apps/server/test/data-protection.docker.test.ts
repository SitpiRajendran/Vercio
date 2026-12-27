import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  BackupEnvironmentPage,
  BackupVerificationView,
  DeploymentDetail,
  ProjectView,
} from '@vercio/shared'
import { SessionStore } from '../src/auth/sessions.js'
import { users } from '../src/db/schema.js'
import { spawnRunner } from '../src/deploy/command.js'
import { LocalSocketDriver } from '../src/docker/local-socket-driver.js'
import { ORIGIN, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

const exec = promisify(execFile)
const enabled = Boolean(TEST_DATABASE_URL && process.env.TEST_DOCKER)
const TIMEOUT = 180_000
const BASES = 'vercio-test-bases'
const SHOP = 'vercio-test-boutique'
const BROKEN_RETURN = 'vercio-test-retour-casse'

const SEED = {
  postgres:
    'psql -U app -d app -c "create table \\"Commandes\\"(id int, total int); insert into \\"Commandes\\" select g, g from generate_series(1, 500) g; create table vide(id int)"',
  mysql:
    'mysql -uroot -psecret app -e "create table commandes(id int); insert into commandes values (1),(2),(3)"',
  mariadb:
    'mariadb -uroot -psecret app -e "create table commandes(id int); insert into commandes values (1),(2)"',
  mongo:
    'mongosh --quiet -u root -p secret --authenticationDatabase admin app --eval "db.commandes.insertMany([{a:1},{a:2},{a:3},{a:4}])"',
}

const DATABASES = `services:
  postgres:
    image: postgres:17-alpine
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: secret, POSTGRES_DB: app }
    healthcheck: { test: 'pg_isready -h 127.0.0.1 -U app', interval: 1s, retries: 60 }
  mysql:
    image: mysql:8
    environment: { MYSQL_ROOT_PASSWORD: secret, MYSQL_DATABASE: app }
    healthcheck: { test: 'mysqladmin ping -h 127.0.0.1 --protocol=tcp', interval: 1s, retries: 90 }
  mariadb:
    image: mariadb:11
    environment: { MARIADB_ROOT_PASSWORD: secret, MARIADB_DATABASE: app }
    healthcheck: { test: 'mariadb-admin ping -h 127.0.0.1 --protocol=tcp', interval: 1s, retries: 60 }
  mongo:
    image: mongo:7
    environment: { MONGO_INITDB_ROOT_USERNAME: root, MONGO_INITDB_ROOT_PASSWORD: secret }
    healthcheck: { test: 'mongosh --quiet -u root -p secret --eval 1', interval: 2s, retries: 60 }
  files:
    image: alpine:3.20
    command: sh -c 'echo bonjour > /data/a.txt; exec sleep 1000000'
    stop_grace_period: 0s
    volumes: ['uploads:/data']
volumes: { uploads: {} }
`

const shop = (migration: string, guard = '') => `services:
  db:
    image: postgres:17-alpine
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: secret, POSTGRES_DB: app }
    healthcheck: { test: 'pg_isready -h 127.0.0.1 -U app', interval: 1s, retries: 60 }
  app:
    image: postgres:17-alpine
    depends_on: { db: { condition: service_healthy } }
    environment: { PGPASSWORD: secret, GREETING: '\${GREETING}' }
    stop_grace_period: 0s
    entrypoint: ['sh', '-c']
    command: ["${guard}psql -v ON_ERROR_STOP=1 -h db -U app app -c \\"${migration}\\" && touch /tmp/ok && exec sleep 1000000"]
    volumes: ['flags:/flags']
    healthcheck: { test: 'test -f /tmp/ok', interval: 1s, retries: 8 }
volumes: { flags: {} }
`
const V1 = shop('create table if not exists clients(nom text); select nom from clients')
const V2 = shop('alter table clients rename column nom to fullname')
const V1_REFUSABLE = shop(
  'create table if not exists clients(nom text)',
  'test ! -f /flags/refuse && ',
)
const V2_REPLAYABLE = shop(
  'alter table clients add column if not exists fullname text; update clients set fullname = nom where fullname is null',
)

describe.skipIf(!enabled)('Protection des données, avec un vrai Docker', () => {
  const dataDir = join(tmpdir(), `vercio-docker-${process.pid}`)
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let cookie: string
  let destinationId: string
  const slugs = [BASES, SHOP, BROKEN_RETURN]

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    })

  const inContainer = async (slug: string, service: string, script: string) => {
    const { stdout } = await exec('docker', [
      'exec',
      `vercio_${slug}_prod-${service}-1`,
      'sh',
      '-c',
      script,
    ])
    return stdout.trim()
  }

  async function createProject(slug: string, content: string) {
    const project = (
      await call('POST', '/projects', {
        name: slug,
        slug,
        type: 'compose',
        compose: { source: 'inline', content },
        sources: [],
        trackedServices: [],
        environments: [{ name: 'Production', slug: 'prod', sources: [] }],
      })
    ).json() as ProjectView
    return { project, env: `/projects/${project.id}/environments/${project.environments[0]!.id}` }
  }

  async function finish(response: Awaited<ReturnType<typeof call>>): Promise<DeploymentDetail> {
    expect(response.statusCode, response.body).toBe(202)
    await ctx.app.deployments.idle()
    return (await call('GET', `/deployments/${response.json().id}`)).json()
  }

  const plan = (extra: object) => ({
    enabled: false,
    destinationId,
    schedule: { kind: 'daily', time: '03:00' },
    keep: 1,
    ...extra,
  })

  async function verify(env: string, backupId: string): Promise<BackupVerificationView> {
    const response = await call('POST', `${env}/backups/${backupId}/verify`)
    expect(response.statusCode, response.body).toBe(202)
    await ctx.app.backups.idle()
    const page = (await call('GET', `${env}/backups`)).json() as BackupEnvironmentPage
    return page.verifications.find((item) => item.id === response.json().id)!
  }

  beforeAll(async () => {
    ctx = await setupTestApp(
      { VERCIO_DATA_DIR: dataDir },
      spawnRunner,
      new LocalSocketDriver('/var/run/docker.sock'),
    )
    const [user] = await ctx.db
      .insert(users)
      .values({
        provider: 'oidc',
        subject: 'a',
        username: 'alice',
        displayName: 'Alice',
        roles: ['vercio-admin'],
      })
      .returning()
    cookie = `__Host-vercio_session=${(await new SessionStore(ctx.db, 3_600_000).create(user!.id, {})).token}`
    const destination = await call('POST', '/settings/backup-destinations', {
      type: 'local',
      name: 'Disque',
      config: { path: join(dataDir, 'sauvegardes') },
      passphrase: 'phrase-de-test-1',
    })
    destinationId = destination.json().id
  }, TIMEOUT)

  afterAll(async () => {
    await ctx?.close()
    for (const slug of slugs) {
      await exec('docker', ['compose', '-p', `vercio_${slug}_prod`, 'down', '-v', '-t', '0'])
    }
    await rm(dataDir, { recursive: true, force: true })
  }, TIMEOUT)

  it(
    'restaure chaque base dans un conteneur jetable et compte les lignes',
    async () => {
      const { env } = await createProject(BASES, DATABASES)
      const deployed = await finish(await call('POST', `${env}/deployments`))
      expect(deployed.status, deployed.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      await Promise.all(
        Object.entries(SEED).map(([service, script]) => inContainer(BASES, service, script)),
      )
      await call('PUT', `${env}/backups/plan`, plan({}))
      const backup = (await call('POST', `${env}/backups`)).json()
      await ctx.app.backups.idle()

      const verification = await verify(env, backup.id)
      expect(verification.error, verification.logs.join('\n')).toBeNull()
      expect(verification.status).toBe('succeeded')
      const byName = Object.fromEntries(verification.results.map((item) => [item.name, item]))
      expect(byName.postgres).toMatchObject({ tables: 2, rows: 500 })
      expect(byName.mysql).toMatchObject({ tables: 1, rows: 3 })
      expect(byName.mariadb).toMatchObject({ tables: 1, rows: 2 })
      expect(byName.mongo).toMatchObject({ tables: 1, rows: 4 })
      expect(byName[`vercio_${BASES}_prod_uploads`]!.files).toBe(2)

      const { stdout } = await exec('docker', [
        'ps',
        '-aq',
        '--filter',
        'label=vercio.verification',
      ])
      expect(stdout.trim()).toBe('')
    },
    TIMEOUT,
  )

  it(
    'revient à la version précédente avec ses variables et ses données',
    async () => {
      const { project, env } = await createProject(SHOP, V1)
      const setGreeting = (value: string) =>
        call('PUT', `/projects/${project.id}/variables`, {
          variables: [{ key: 'GREETING', value, secret: false }],
        })
      await call(
        'PUT',
        `${env}/backups/plan`,
        plan({ beforeDeploy: true, selection: { 'database:app': false } }),
      )
      await setGreeting('bonjour')
      const v1 = await finish(await call('POST', `${env}/deployments`))
      expect(v1.status, v1.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      expect(v1.backupId).toBeNull()
      const query = (sql: string) => inContainer(SHOP, 'db', `psql -U app -d app -Atc "${sql}"`)
      await query("insert into clients values ('Ada')")

      await setGreeting('salut')
      await call('PUT', `/projects/${project.id}/compose`, { content: V2 })
      const v2 = await finish(await call('POST', `${env}/deployments`))
      expect(v2.status, v2.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      expect(v2.backupId).not.toBeNull()
      expect(await query('select fullname from clients')).toBe('Ada')
      await query("insert into clients values ('Grace')")

      const rollback = `${env}/deployments/${v1.id}/rollback`
      expect((await call('POST', rollback, { restoreData: true, confirm: 'non' })).statusCode).toBe(
        400,
      )
      const codeOnly = await finish(await call('POST', rollback))
      expect(codeOnly.status).toBe('failed')

      const back = await finish(
        await call('POST', `${env}/deployments/${codeOnly.id}/rollback`).then(async (refused) => {
          expect(refused.statusCode).toBe(400)
          return call('POST', rollback, { restoreData: true, confirm: SHOP })
        }),
      )
      expect(back.status, back.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      expect(await query('select nom from clients')).toBe('Ada')
      expect(await inContainer(SHOP, 'app', 'echo $GREETING')).toBe('bonjour')
      expect(back.backupId).not.toBeNull()
      expect(back.variables).toEqual([
        { key: 'GREETING', secret: false, value: 'bonjour', scope: 'shared', since: 'changed' },
      ])
    },
    TIMEOUT,
  )

  it(
    'remet les données actuelles si l’ancienne version ne démarre plus',
    async () => {
      const { project, env } = await createProject(BROKEN_RETURN, V1_REFUSABLE)
      await call(
        'PUT',
        `${env}/backups/plan`,
        plan({
          beforeDeploy: true,
          selection: {
            'database:app': false,
            [`volume:vercio_${BROKEN_RETURN}_prod_flags`]: false,
          },
        }),
      )
      const query = (sql: string) =>
        inContainer(BROKEN_RETURN, 'db', `psql -U app -d app -Atc "${sql}"`)
      const v1 = await finish(await call('POST', `${env}/deployments`))
      expect(v1.status, v1.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      await query("insert into clients values ('Ada')")

      await call('PUT', `/projects/${project.id}/compose`, {
        content: V2_REPLAYABLE,
      })
      const v2 = await finish(await call('POST', `${env}/deployments`))
      expect(v2.status, v2.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      await query("insert into clients(nom, fullname) values ('Grace', 'Grace')")
      await inContainer(BROKEN_RETURN, 'app', 'touch /flags/refuse')

      const failed = await finish(
        await call('POST', `${env}/deployments/${v1.id}/rollback`, {
          restoreData: true,
          confirm: BROKEN_RETURN,
        }),
      )
      expect(failed.status, failed.logs.map((log) => log.line).join('\n')).toBe('rolled_back')
      const back: DeploymentDetail = (
        await call('GET', `/deployments/${failed.autoRollbackId}`)
      ).json()
      expect(back.status, back.logs.map((log) => log.line).join('\n')).toBe('succeeded')
      expect(back.restoreBackupId).toBe(failed.backupId)
      expect(await query('select fullname from clients order by 1')).toBe('Ada\nGrace')
    },
    TIMEOUT,
  )
})
