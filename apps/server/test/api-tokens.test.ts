import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SessionStore } from '../src/auth/sessions.js'
import { apiTokens, users } from '../src/db/schema.js'
import { ORIGIN, setupTestApp, TEST_DATABASE_URL } from './helpers.js'

describe.skipIf(!TEST_DATABASE_URL)('Jetons d’API', () => {
  let ctx: Awaited<ReturnType<typeof setupTestApp>>
  let cookie: string
  let userId: string

  const asAdmin = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    })
  const withToken = (token: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${token}` },
      ...(payload ? { payload } : {}),
    })
  const create = async (role: string) =>
    (await asAdmin('POST', '/settings/api-tokens', { name: 'CI', role, expiresInDays: 30 })).json()

  beforeAll(async () => {
    ctx = await setupTestApp()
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
    userId = user!.id
    cookie = `__Host-vercio_session=${(await new SessionStore(ctx.db, 3_600_000).create(userId, {})).token}`
  })
  afterAll(() => ctx?.close())

  it('montre le jeton une seule fois et n’enregistre que son empreinte', async () => {
    const created = await create('vercio-viewer')
    expect(created.token).toMatch(/^vrc_[\w-]{43}$/)
    const list = await asAdmin('GET', '/settings/api-tokens')
    expect(list.body).not.toContain(created.token)
    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.id, created.id))
    expect(JSON.stringify(row)).not.toContain(created.token)
  })

  it('limite un jeton à son rôle, même créé par un administrateur', async () => {
    const { token } = await create('vercio-deployer')
    expect((await withToken(token, 'GET', '/api/projects')).statusCode).toBe(200)
    expect((await withToken(token, 'GET', '/api/settings/users')).statusCode).toBe(403)
    expect((await withToken(token, 'GET', '/api/settings/api-tokens')).statusCode).toBe(403)
    const refused = await asAdmin('POST', '/settings/api-tokens', {
      name: 'x',
      role: 'vercio-admin',
      expiresInDays: null,
    })
    expect(refused.statusCode).toBe(400)
  })

  it.each(['/api/auth/me', '/api/%61uth/me', '/api/auth/totp/devices'])(
    'ne donne pas accès au compte : %s',
    async (url) => {
      const { token } = await create('vercio-deployer')
      expect((await withToken(token, 'GET', url)).statusCode).toBe(403)
    },
  )

  it('refuse un jeton révoqué, expiré, ou dont le compte est désactivé', async () => {
    const revoked = await create('vercio-viewer')
    await asAdmin('DELETE', `/settings/api-tokens/${revoked.id}`)
    expect((await withToken(revoked.token, 'GET', '/api/projects')).statusCode).toBe(401)

    const expired = await create('vercio-viewer')
    await ctx.db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiTokens.id, expired.id))
    expect((await withToken(expired.token, 'GET', '/api/projects')).statusCode).toBe(401)

    const orphan = await create('vercio-viewer')
    await ctx.db.update(users).set({ disabled: true }).where(eq(users.id, userId))
    expect((await withToken(orphan.token, 'GET', '/api/projects')).statusCode).toBe(401)
  })
})
