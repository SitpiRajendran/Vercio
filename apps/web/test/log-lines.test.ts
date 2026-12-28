import { describe, expect, it } from 'vitest'
import { readLines } from '../src/lib/log-lines'

const lines = (...texts: (string | { stderr: string })[]) =>
  readLines(
    texts.map((text, id) => ({
      id,
      service: 'api',
      container: 'site-api-1',
      at: null,
      stream: typeof text === 'string' ? 'stdout' : 'stderr',
      line: typeof text === 'string' ? text : text.stderr,
    })),
  )

describe('lecture des logs', () => {
  it('réunit l’arrivée et la réponse d’une requête Fastify', () => {
    const read = lines(
      '{"level":30,"reqId":"req-1","req":{"method":"GET","url":"/projets"},"msg":"incoming request"}',
      '{"level":30,"reqId":"req-2","req":{"method":"GET","url":"/clients"},"msg":"incoming request"}',
      '{"level":30,"reqId":"req-1","res":{"statusCode":200},"responseTime":12.4,"msg":"request completed"}',
    )
    expect(read.map((line) => line.request)).toEqual([
      { method: 'GET', path: '/clients', status: null, durationMs: null },
      { method: 'GET', path: '/projets', status: 200, durationMs: 12.4 },
    ])
  })

  it('reconnaît une vérification de santé réussie, pas une qui échoue', () => {
    const [ok, failed] = lines(
      '127.0.0.1 - - [28/Dec/2026:10:00:00 +0000] "GET /api/health HTTP/1.1" 200 2 "-" "Wget"',
      '127.0.0.1 - - [28/Dec/2026:10:00:30 +0000] "GET /api/health HTTP/1.1" 503 2 "-" "Wget"',
    )
    expect(ok).toMatchObject({ healthCheck: true, level: 'info' })
    expect(failed).toMatchObject({ healthCheck: false, level: 'error' })
  })

  it('garde le message et l’erreur d’une ligne JSON', () => {
    const [line] = lines('{"level":50,"msg":"Envoi impossible","err":{"message":"délai dépassé"}}')
    expect(line).toMatchObject({ level: 'error', text: 'Envoi impossible : délai dépassé' })
  })

  it('ne prend pas toute la sortie d’erreur pour des erreurs', () => {
    const levels = lines(
      { stderr: '2026-12-28 10:00:00 UTC [1] LOG:  database system is ready' },
      { stderr: '2026/12/28 10:00:00 [notice] 1#1: start worker process' },
      { stderr: '  File "app.py", line 3, in main' },
      { stderr: '2026-12-28 10:00:00 UTC [9] FATAL:  password authentication failed' },
      'WARN cache is cold',
      'Serveur prêt',
    ).map((line) => line.level)
    expect(levels).toEqual(['info', 'info', 'error', 'error', 'warning', 'info'])
  })

  it('laisse intacte une ligne qui n’est pas du JSON valide', () => {
    expect(lines('{pas du json')[0]).toMatchObject({ text: '{pas du json', request: null })
  })
})
