import type { FastifyPluginAsync } from 'fastify'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import {
  VULN_IGNORE_DURATIONS,
  vulnerabilityIgnoreSchema,
  vulnerabilityPolicySchema,
} from '@vercio/shared'
import type { Database } from '../db/client.js'
import { environments, vulnerabilityIgnores } from '../db/schema.js'
import { ScanError, type VulnerabilityScanner } from '../security/scanner.js'
import { auditAction, parseInput } from './helpers.js'

/** Failles des images en service : lecture, analyse à la demande, risques acceptés, blocage. */
export const vulnerabilityRoutes: FastifyPluginAsync<{
  db: Database
  scanner: VulnerabilityScanner
}> = async (app, { db, scanner }) => {
  const viewer = { preHandler: app.requireRole('vercio-viewer') }
  const deployer = { preHandler: app.requireRole('vercio-deployer') }
  const admin = { preHandler: app.requireRole('vercio-admin') }
  const envParams = z.object({ id: z.uuid(), envId: z.uuid() })

  const findEnvironment = async (projectId: string, environmentId: string) => {
    const [row] = await db
      .select()
      .from(environments)
      .where(and(eq(environments.id, environmentId), eq(environments.projectId, projectId)))
      .limit(1)
    return row ?? null
  }

  app.get('/projects/:id/environments/:envId/vulnerabilities', viewer, async (request, reply) => {
    const params = parseInput(envParams, request.params, reply)
    if (!params) return
    const environment = await findEnvironment(params.id, params.envId)
    if (!environment) return reply.code(404).send({ error: 'Environnement introuvable' })
    if ((request.query as { summary?: string }).summary === '1') {
      return { scanner: scanner.status(), summary: await scanner.summary(params.envId) }
    }
    return scanner.environment(params.envId, environment.blockCriticalVulnerabilities)
  })

  app.post(
    '/projects/:id/environments/:envId/vulnerabilities/scan',
    deployer,
    async (request, reply) => {
      const params = parseInput(envParams, request.params, reply)
      if (!params) return
      if (!(await findEnvironment(params.id, params.envId))) {
        return reply.code(404).send({ error: 'Environnement introuvable' })
      }
      try {
        return reply.code(202).send({ queued: await scanner.scanNow(params.envId) })
      } catch (error) {
        if (error instanceof ScanError) return reply.code(400).send({ error: error.message })
        throw error
      }
    },
  )

  app.put(
    '/projects/:id/environments/:envId/vulnerabilities/policy',
    admin,
    async (request, reply) => {
      const params = parseInput(envParams, request.params, reply)
      if (!params) return
      const input = parseInput(vulnerabilityPolicySchema, request.body, reply)
      if (!input) return
      const environment = await findEnvironment(params.id, params.envId)
      if (!environment) return reply.code(404).send({ error: 'Environnement introuvable' })
      await db
        .update(environments)
        .set({ blockCriticalVulnerabilities: input.blockCritical })
        .where(eq(environments.id, params.envId))
      await auditAction(db, request, 'vulnerability.policy', environment.slug, {
        blockCritical: input.blockCritical,
      })
      return { blockCritical: input.blockCritical }
    },
  )

  /** Risque accepté : la faille n'est plus comptée, notifiée ni bloquante, jusqu'à la date. */
  app.post('/vulnerabilities/ignores', deployer, async (request, reply) => {
    const input = parseInput(vulnerabilityIgnoreSchema, request.body, reply)
    if (!input) return
    const expiresAt = new Date(Date.now() + VULN_IGNORE_DURATIONS[input.duration].days * 86_400_000)
    const values = {
      repository: input.repository.toLowerCase(),
      vulnerabilityId: input.vulnerabilityId,
      reason: input.reason,
      expiresAt,
      userId: request.user!.id,
      username: request.user!.username,
    }
    const [row] = await db
      .insert(vulnerabilityIgnores)
      .values(values)
      .onConflictDoUpdate({
        target: [vulnerabilityIgnores.repository, vulnerabilityIgnores.vulnerabilityId],
        set: { ...values, createdAt: new Date() },
      })
      .returning()
    await auditAction(
      db,
      request,
      'vulnerability.ignore',
      `${values.repository} · ${values.vulnerabilityId}`,
      {
        reason: input.reason,
        until: expiresAt.toISOString(),
      },
    )
    return reply.code(201).send({ id: row!.id, expiresAt: expiresAt.toISOString() })
  })

  app.delete('/vulnerabilities/ignores/:ignoreId', deployer, async (request, reply) => {
    const params = parseInput(z.object({ ignoreId: z.uuid() }), request.params, reply)
    if (!params) return
    const [row] = await db
      .delete(vulnerabilityIgnores)
      .where(eq(vulnerabilityIgnores.id, params.ignoreId))
      .returning()
    if (!row) return reply.code(404).send({ error: 'Risque accepté introuvable' })
    await auditAction(
      db,
      request,
      'vulnerability.unignore',
      `${row.repository} · ${row.vulnerabilityId}`,
    )
    return reply.code(204).send()
  })

  app.get('/system/vulnerabilities', viewer, async () => scanner.overview())

  app.post('/system/vulnerabilities/scan', deployer, async (_request, reply) => {
    try {
      return reply.code(202).send({ queued: await scanner.scanNow(null) })
    } catch (error) {
      if (error instanceof ScanError) return reply.code(400).send({ error: error.message })
      throw error
    }
  })
}
