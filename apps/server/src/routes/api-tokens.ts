import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { apiTokenInputSchema } from '@vercio/shared'
import type { ApiTokenStore } from '../auth/api-tokens.js'
import type { Database } from '../db/client.js'
import { auditAction, parseInput } from './helpers.js'

export const apiTokenRoutes: FastifyPluginAsync<{
  db: Database
  apiTokens: ApiTokenStore
}> = async (app, { db, apiTokens }) => {
  const admin = { preHandler: app.requireRole('vercio-admin') }

  app.get('/', admin, () => apiTokens.list())

  app.post('/', admin, async (request, reply) => {
    const input = parseInput(apiTokenInputSchema, request.body, reply)
    if (!input) return
    const created = await apiTokens.create(input, request.user!)
    await auditAction(db, request, 'api_token.create', created.name, { role: created.role })
    return reply.code(201).send(created)
  })

  app.delete('/:id', admin, async (request, reply) => {
    const params = parseInput(z.object({ id: z.uuid() }), request.params, reply)
    if (!params) return
    const name = await apiTokens.revoke(params.id)
    if (!name) return reply.code(404).send({ error: 'Jeton introuvable' })
    await auditAction(db, request, 'api_token.revoke', name)
    return reply.code(204).send()
  })
}
