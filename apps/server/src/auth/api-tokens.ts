import { and, eq, gt, isNull, or } from 'drizzle-orm'
import {
  API_TOKEN_PREFIX,
  hasRole,
  type ApiTokenCreated,
  type ApiTokenInput,
  type ApiTokenView,
  type SessionUser,
} from '@vercio/shared'
import type { Database } from '../db/client.js'
import { apiTokens, users } from '../db/schema.js'
import { hashToken, randomToken } from '../lib/crypto.js'
import { toSessionUser } from './sessions.js'

const DAY_MS = 24 * 3_600_000
const LAST_USED_PRECISION_MS = 60_000
const PREVIEW_LENGTH = API_TOKEN_PREFIX.length + 4

type TokenRow = typeof apiTokens.$inferSelect

export class ApiTokenStore {
  constructor(private readonly db: Database) {}

  async create(input: ApiTokenInput, owner: SessionUser): Promise<ApiTokenCreated> {
    const token = `${API_TOKEN_PREFIX}${randomToken()}`
    const [row] = await this.db
      .insert(apiTokens)
      .values({
        name: input.name,
        role: input.role,
        tokenHash: hashToken(token),
        preview: token.slice(0, PREVIEW_LENGTH),
        userId: owner.id,
        expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * DAY_MS) : null,
      })
      .returning()
    return { ...toView(row!, owner.username), token }
  }

  async list(): Promise<ApiTokenView[]> {
    const rows = await this.db
      .select({ token: apiTokens, username: users.username })
      .from(apiTokens)
      .innerJoin(users, eq(users.id, apiTokens.userId))
      .orderBy(apiTokens.createdAt)
    return rows.map((row) => toView(row.token, row.username))
  }

  async revoke(id: string): Promise<string | null> {
    const [row] = await this.db.delete(apiTokens).where(eq(apiTokens.id, id)).returning()
    return row?.name ?? null
  }

  async resolve(token: string): Promise<SessionUser | null> {
    const now = new Date()
    const [row] = await this.db
      .select({ token: apiTokens, user: users })
      .from(apiTokens)
      .innerJoin(users, eq(users.id, apiTokens.userId))
      .where(
        and(
          eq(apiTokens.tokenHash, hashToken(token)),
          or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now)),
        ),
      )
      .limit(1)
    if (!row || row.user.disabled) return null
    const owner = toSessionUser(row.user)
    if (!hasRole(owner.roles, row.token.role)) return null
    const lastUsed = row.token.lastUsedAt?.getTime() ?? 0
    if (now.getTime() - lastUsed > LAST_USED_PRECISION_MS) {
      await this.db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.token.id))
    }
    return { ...owner, username: `${owner.username} (${row.token.name})`, roles: [row.token.role] }
  }
}

function toView(row: TokenRow, username: string): ApiTokenView {
  return {
    id: row.id,
    name: row.name,
    preview: row.preview,
    role: row.role,
    username,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}
