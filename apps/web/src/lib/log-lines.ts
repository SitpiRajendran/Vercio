import type { ContainerLogLine } from '@vercio/shared'

export type LogLevel = 'error' | 'warning' | 'info'

export interface HttpRequest {
  method: string
  path: string
  status: number | null
  durationMs: number | null
}

export interface ReadableLine extends ContainerLogLine {
  id: number
  level: LogLevel
  text: string
  request: HttpRequest | null
  healthCheck: boolean
}

const ERROR_PATTERN = /\b(error|erreur|fatal|exception|panic|failed|traceback|critical)\b/i
const NOT_AN_ERROR = /\b(info|notice|log|debug|trace|warn|warning|hint|detail)\b/i
const WARNING_PATTERN = /\b(warn|warning)\b/i
const HEALTH_PATH =
  /\/(health|healthz|healthcheck|health-check|livez|readyz|liveness|readiness|ping|up)\/?$/i
const ACCESS_LOG = /"([A-Z]+) (\S+) HTTP\/[\d.]+" (\d{3})\b/

type Json = Record<string, unknown>

function asObject(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function parseJson(line: string): Json | null {
  if (!line.startsWith('{')) return null
  try {
    return asObject(JSON.parse(line))
  } catch {
    return null
  }
}

function jsonLevel(level: unknown): LogLevel {
  if (typeof level === 'number') return level >= 50 ? 'error' : level >= 40 ? 'warning' : 'info'
  if (typeof level !== 'string') return 'info'
  if (/^(error|fatal|critical|panic|alert|emerg)/i.test(level)) return 'error'
  return /^warn/i.test(level) ? 'warning' : 'info'
}

function jsonRequest(json: Json): HttpRequest | null {
  const request = asObject(json.req) ?? asObject(json.request) ?? json
  const response = asObject(json.res) ?? asObject(json.response) ?? json
  const path = request.url ?? request.path ?? request.uri
  const { method } = request
  if (typeof method !== 'string' || typeof path !== 'string') return null
  return {
    method,
    path,
    status: asNumber(response.statusCode) ?? asNumber(response.status),
    durationMs: asNumber(json.responseTime) ?? asNumber(json.duration),
  }
}

function jsonText(json: Json, raw: string): string {
  const error = asObject(json.err) ?? asObject(json.error)
  const message = json.msg ?? json.message
  const parts = [message, error?.message].filter(
    (part, index, all): part is string => typeof part === 'string' && all.indexOf(part) === index,
  )
  return parts.join(' : ') || raw
}

function textRequest(line: string): HttpRequest | null {
  const match = ACCESS_LOG.exec(line)
  if (!match) return null
  return { method: match[1]!, path: match[2]!, status: Number(match[3]), durationMs: null }
}

function textLevel(line: ContainerLogLine): LogLevel {
  if (ERROR_PATTERN.test(line.line)) return 'error'
  if (line.stream === 'stderr' && !NOT_AN_ERROR.test(line.line)) return 'error'
  return WARNING_PATTERN.test(line.line) ? 'warning' : 'info'
}

function requestLevel(request: HttpRequest): LogLevel {
  if (request.status === null || request.status < 400) return 'info'
  return request.status >= 500 ? 'error' : 'warning'
}

const SEVERITY: LogLevel[] = ['error', 'warning', 'info']
const worst = (...levels: LogLevel[]) => SEVERITY.find((level) => levels.includes(level))!

type NumberedLine = ContainerLogLine & { id: number }

const parsed = new WeakMap<NumberedLine, { json: Json | null; line: ReadableLine }>()

function parseOnce(line: NumberedLine) {
  let entry = parsed.get(line)
  if (!entry) {
    const json = parseJson(line.line)
    entry = { json, line: readLine(line, json) }
    parsed.set(line, entry)
  }
  return entry
}

function readLine(line: NumberedLine, json: Json | null): ReadableLine {
  const request = json ? jsonRequest(json) : textRequest(line.line)
  const level = json ? jsonLevel(json.level ?? json.severity) : request ? 'info' : textLevel(line)
  return finish({
    ...line,
    level,
    text: json ? jsonText(json, line.line) : line.line,
    request,
    healthCheck: false,
  })
}

function finish(line: ReadableLine): ReadableLine {
  if (!line.request) return line
  const level = worst(line.level, requestLevel(line.request))
  const path = line.request.path.split('?')[0]!
  return { ...line, level, healthCheck: level === 'info' && HEALTH_PATH.test(path) }
}

/** Fastify écrit deux lignes par requête (arrivée, puis réponse) reliées par `reqId`. */
export function readLines(lines: NumberedLine[]): ReadableLine[] {
  const result: (ReadableLine | null)[] = []
  const waiting = new Map<string, number>()
  for (const line of lines) {
    const { json, line: current } = parseOnce(line)
    const requestId = json?.reqId
    if (!json || (typeof requestId !== 'string' && typeof requestId !== 'number')) {
      result.push(current)
      continue
    }
    const key = `${line.container}|${requestId}`
    const response = asObject(json.res)
    const arrival = waiting.get(key)
    if (response && arrival !== undefined) {
      const { request } = result[arrival]!
      result[arrival] = null
      waiting.delete(key)
      result.push(
        finish({
          ...current,
          request: {
            ...request!,
            status: asNumber(response.statusCode),
            durationMs: asNumber(json.responseTime),
          },
        }),
      )
      continue
    }
    if (current.request && current.request.status === null && !json.err) {
      waiting.set(key, result.length)
    }
    result.push(current)
  }
  return result.filter((line) => line !== null)
}
