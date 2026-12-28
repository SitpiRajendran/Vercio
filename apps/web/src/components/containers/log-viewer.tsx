import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, Download, Pause, Play, RotateCw, Search } from 'lucide-react'
import type { ContainerLogEvent, ContainerLogLine, DeploymentSummary } from '@vercio/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { deploymentTitle } from '@/lib/commits'
import { LOCALE } from '@/lib/i18n'
import { readLines, type ReadableLine } from '@/lib/log-lines'
import { cn } from '@/lib/utils'

const ALL = '__all__'
const MAX_LINES = 5000

export type StreamState = 'connecting' | 'live' | 'ended' | 'error'

/** Logs en direct d'un environnement (SSE). À monter à nouveau pour changer de filtre. */
export function useContainerLogs(
  projectId: string,
  envId: string,
  service: string | null,
  tail = 300,
) {
  const [lines, setLines] = useState<(ContainerLogLine & { id: number })[]>([])
  const [state, setState] = useState<StreamState>('connecting')

  useEffect(() => {
    let counter = 0
    const source = new EventSource(api.containers.logsUrl(projectId, envId, service, tail))
    source.onopen = () => setState('live')
    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as ContainerLogEvent
      if (event.type !== 'log') return
      const line = { ...event.log, id: counter++ }
      setLines((current) => {
        const next = current.length >= MAX_LINES ? current.slice(-MAX_LINES + 1) : [...current]
        // L'historique arrive conteneur par conteneur : chaque ligne est rangée à son heure.
        let index = next.length
        while (index > 0 && line.at && next[index - 1]!.at && next[index - 1]!.at! > line.at) {
          index--
        }
        next.splice(index, 0, line)
        return next
      })
    }
    // Le serveur ferme le flux quand tous les conteneurs suivis sont arrêtés ou recréés.
    source.onerror = () => {
      source.close()
      setState((current) => (current === 'connecting' ? 'error' : 'ended'))
    }
    return () => source.close()
  }, [projectId, envId, service, tail])

  return { lines, state }
}

/**
 * Logs en direct d'un environnement, avec filtre par service, recherche, pause et
 * téléchargement. Changer de service remonte le flux (clé du composant parent ou `service`).
 */
export function LogViewer({
  projectId,
  envId,
  service,
  services,
  onServiceChange,
  downloadName,
  className,
}: {
  projectId: string
  envId: string
  service: string | null
  /** Services proposés dans le filtre ; absent : pas de filtre. */
  services?: string[]
  onServiceChange?: (service: string | null) => void
  downloadName: string
  className?: string
}) {
  const [session, setSession] = useState(0)
  return (
    <LogStream
      key={`${envId}-${service}-${session}`}
      projectId={projectId}
      envId={envId}
      service={service}
      services={services}
      onServiceChange={onServiceChange}
      onReconnect={() => setSession((value) => value + 1)}
      downloadName={downloadName}
      className={className}
    />
  )
}

function LogStream({
  projectId,
  envId,
  service,
  services,
  onServiceChange,
  onReconnect,
  downloadName,
  className,
}: {
  projectId: string
  envId: string
  service: string | null
  services?: string[]
  onServiceChange?: (service: string | null) => void
  onReconnect: () => void
  downloadName: string
  className?: string
}) {
  const { lines, state } = useContainerLogs(projectId, envId, service)
  const [filters, setFilters] = useState({
    search: '',
    errorsOnly: false,
    healthChecks: false,
    raw: false,
  })
  const [paused, setPaused] = useState<typeof lines | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const deployments = useQuery({
    queryKey: ['deployments', 'list', envId],
    queryFn: () => api.deployments.list(projectId, envId),
  })

  const shown = paused ?? lines
  const readable = useMemo(() => readLines(shown), [shown])
  const errors = readable.filter((line) => line.level === 'error').length
  const healthChecks = readable.filter((line) => line.healthCheck).length
  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase()
    return readable.filter(
      (line) =>
        (filters.healthChecks || !line.healthCheck) &&
        (!filters.errorsOnly || line.level === 'error') &&
        (!needle || searchable(line).includes(needle)),
    )
  }, [readable, filters])
  const rows = useMemo(
    () => withDeployments(filtered, deployments.data ?? []),
    [filtered, deployments.data],
  )

  useEffect(() => {
    if (follow && container.current) container.current.scrollTop = container.current.scrollHeight
  }, [rows, follow])

  const download = () => {
    const text = lines
      .map((line) => `${line.at ?? ''} ${line.service} ${line.stream} ${line.line}`.trim())
      .join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${downloadName}-${service ?? 'tous'}.log`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className={cn('flex min-h-0 flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {services && services.length > 1 && onServiceChange && (
          <ServiceFilter services={services} value={service} onChange={onServiceChange} />
        )}
        <div className="relative min-w-48 flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Rechercher dans les logs"
            placeholder="Adresse, code, message…"
            className="pl-10.5"
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          />
        </div>
        {state === 'ended' || state === 'error' ? (
          <Button variant="outline" onClick={onReconnect}>
            <RotateCw />
            Reconnecter
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => setPaused(paused ? null : lines)}
            disabled={state !== 'live' && !paused}
          >
            {paused ? <Play /> : <Pause />}
            {paused ? 'Reprendre' : 'Pause'}
          </Button>
        )}
        <Button
          variant="outline"
          size="icon"
          aria-label="Télécharger les logs"
          title="Télécharger les logs"
          onClick={download}
          disabled={!lines.length}
        >
          <Download />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Toggle
          id={`errors-${envId}`}
          label={`Erreurs seulement (${errors})`}
          checked={filters.errorsOnly}
          onChange={(errorsOnly) => setFilters({ ...filters, errorsOnly })}
        />
        <Toggle
          id={`health-${envId}`}
          label={`Vérifications de santé (${healthChecks})`}
          checked={filters.healthChecks}
          onChange={(value) => setFilters({ ...filters, healthChecks: value })}
        />
        <Toggle
          id={`raw-${envId}`}
          label="Texte brut"
          checked={filters.raw}
          onChange={(raw) => setFilters({ ...filters, raw })}
        />
        <span className="ml-auto">
          <StreamBadge state={state} paused={Boolean(paused)} />
        </span>
      </div>
      <div className="@container relative flex min-h-48 flex-1 flex-col">
        <div
          ref={container}
          role="log"
          tabIndex={0}
          aria-label="Logs des conteneurs"
          aria-live="off"
          onScroll={(event) => {
            const el = event.currentTarget
            setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40)
          }}
          className="bg-console text-console-foreground min-h-0 flex-1 overflow-auto rounded-xl px-2.5 py-4 font-mono text-xs leading-relaxed"
        >
          {filtered.length === 0 && (
            <p className="text-console-muted px-3 font-sans">
              {emptyMessage(state, readable.length > 0)}
            </p>
          )}
          {rows.map((row) =>
            row.type === 'deployment' ? (
              <DeploymentMark key={row.deployment.id} deployment={row.deployment} />
            ) : (
              <LogRow
                key={row.line.id}
                line={row.line}
                showService={!service}
                forceRaw={filters.raw}
              />
            ),
          )}
        </div>
        {!follow && (
          <Button
            size="sm"
            className="absolute right-5 bottom-4"
            onClick={() => {
              setFollow(true)
              container.current?.scrollTo({ top: container.current.scrollHeight })
            }}
          >
            <ArrowDown />
            Dernières lignes
          </Button>
        )}
      </div>
      {state === 'ended' && (
        <p className="text-muted-foreground text-xs">
          Flux terminé : les conteneurs ont été arrêtés ou recréés. Cliquez sur « Reconnecter ».
        </p>
      )}
    </div>
  )
}

function emptyMessage(state: StreamState, hidden: boolean): string {
  if (hidden) return 'Aucune ligne ne correspond. Retirez un filtre pour en voir plus.'
  if (state === 'connecting') return 'Connexion…'
  return state === 'error' ? 'Logs indisponibles.' : 'Aucune ligne pour le moment.'
}

const searchable = (line: ReadableLine) =>
  `${line.service} ${line.line} ${line.request?.method ?? ''} ${line.request?.path ?? ''} ${line.request?.status ?? ''}`.toLowerCase()

type Row =
  { type: 'line'; line: ReadableLine } | { type: 'deployment'; deployment: DeploymentSummary }

function withDeployments(lines: ReadableLine[], deployments: DeploymentSummary[]): Row[] {
  const first = lines.find((line) => line.at)?.at
  const marks = deployments
    .filter((item) => item.status === 'succeeded' && item.finishedAt && first)
    .filter((item) => item.finishedAt! > first!)
    .sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!))
  const rows: Row[] = []
  for (const line of lines) {
    while (marks.length && line.at && marks[0]!.finishedAt! <= line.at) {
      rows.push({ type: 'deployment', deployment: marks.shift()! })
    }
    rows.push({ type: 'line', line })
  }
  return [...rows, ...marks.map((deployment) => ({ type: 'deployment' as const, deployment }))]
}

const timeOf = (at: string | null) => (at ? new Date(at).toLocaleTimeString(LOCALE) : '--:--:--')

function DeploymentMark({ deployment }: { deployment: DeploymentSummary }) {
  return (
    <div className="mx-3 my-2.5 flex items-center gap-3.5 font-sans text-[#7be3fb]">
      <span className="tabular-nums">{timeOf(deployment.finishedAt)}</span>
      <b className="truncate font-semibold">{deploymentTitle(deployment)}</b>
      <span className="shrink-0">mis en ligne</span>
      <span
        aria-hidden
        className="h-0.5 min-w-4 flex-1 bg-[repeating-linear-gradient(90deg,var(--lagoon)_0_2px,transparent_2px_7px)]"
      />
    </div>
  )
}

const LEVEL_TEXT = {
  error: 'text-[#ffb3ad]',
  warning: 'text-[#ffcf8a]',
  info: '',
}

function duration(ms: number): string {
  return ms < 1000
    ? `${Math.max(1, Math.round(ms))} ms`
    : `${(ms / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} s`
}

function LogRow({
  line,
  showService,
  forceRaw,
}: {
  line: ReadableLine
  showService: boolean
  forceRaw: boolean
}) {
  const [open, setOpen] = useState(false)
  const { request } = line
  const readable = !forceRaw && (request !== null || line.text !== line.line)
  return (
    <div
      onClick={() => {
        if (readable && !window.getSelection()?.toString()) setOpen(!open)
      }}
      className={cn(
        'flex gap-3.5 rounded-md px-3 py-0.5',
        line.level === 'error' && 'bg-[#35191b]',
        readable && 'cursor-pointer hover:bg-white/6',
      )}
    >
      <time className="text-console-muted w-16 shrink-0 tabular-nums select-none">
        {timeOf(line.at)}
      </time>
      {showService && (
        <span className="text-console-muted hidden w-20 shrink-0 truncate select-none @xl:block">
          {line.service}
        </span>
      )}
      <div className={cn('min-w-0 flex-1 wrap-anywhere', LEVEL_TEXT[line.level])}>
        {showService && (
          <span className="text-console-muted mr-2 select-none @xl:hidden">{line.service}</span>
        )}
        {readable && request ? (
          <>
            <span className="text-console-muted">{request.method}</span> {request.path}
          </>
        ) : (
          <span className="whitespace-pre-wrap">{forceRaw ? line.line : line.text}</span>
        )}
        {open && readable && (
          <span className="text-console-muted block pt-1 pb-2 whitespace-pre-wrap">
            {line.line}
          </span>
        )}
      </div>
      {readable && request && (
        <>
          <span
            className={cn(
              'w-8 shrink-0 text-right',
              line.level === 'info' ? 'text-[#7be3fb]' : LEVEL_TEXT[line.level],
            )}
          >
            {request.status}
          </span>
          <span className="text-console-muted hidden w-16 shrink-0 text-right tabular-nums @xl:block">
            {request.durationMs !== null && duration(request.durationMs)}
          </span>
        </>
      )}
    </div>
  )
}

const MAX_PILLS = 5

function ServiceFilter({
  services,
  value,
  onChange,
}: {
  services: string[]
  value: string | null
  onChange: (service: string | null) => void
}) {
  if (services.length > MAX_PILLS) {
    return (
      <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? null : next)}>
        <SelectTrigger className="w-full sm:w-52" aria-label="Service">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Tous les services</SelectItem>
          {services.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  return (
    <div role="group" aria-label="Service" className="bg-card flex flex-wrap rounded-3xl p-1">
      {[null, ...services].map((name) => (
        <button
          key={name ?? ALL}
          type="button"
          aria-pressed={value === name}
          onClick={() => onChange(name)}
          className={cn(
            'min-h-8 rounded-lg px-3 text-sm font-medium pointer-coarse:min-h-10',
            value === name ? 'bg-soft-hover font-semibold' : 'text-muted-foreground',
          )}
        >
          {name ?? 'Tous'}
        </button>
      ))}
    </div>
  )
}

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex min-h-9 items-center gap-2.5">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
    </div>
  )
}

export function StreamBadge({ state, paused }: { state: StreamState; paused: boolean }) {
  if (paused) return <Badge variant="outline">En pause</Badge>
  if (state === 'live') {
    return (
      <Badge variant="outline" className="text-success gap-1.5">
        <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />
        En direct
      </Badge>
    )
  }
  if (state === 'connecting') return <Badge variant="outline">Connexion…</Badge>
  if (state === 'error') {
    return (
      <Badge variant="outline" className="text-destructive">
        Erreur
      </Badge>
    )
  }
  return <Badge variant="outline">Terminé</Badge>
}
