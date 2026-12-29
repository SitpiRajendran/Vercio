import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, Loader2, Plus, Rocket, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type {
  ComposeAnalysis,
  EnvironmentView,
  ProjectView,
  VariableChange,
  VariableView,
} from '@vercio/shared'
import { describeVariables } from '@/components/projects/configuration-changes'
import { MissingVariablesWarning } from '@/components/projects/deployment-preview'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

type Scope = 'shared' | 'environment'

interface Row {
  id: number
  key: string
  value: string
  secret: boolean
  scope: Scope
  /** Variable enregistrée ; null : ajoutée ici. */
  saved: (VariableView & { scope: Scope }) | null
  /** Case « Secret » choisie à la main : le nom ne la coche plus. */
  secretChosen: boolean
  /** Ligne proposée car le fichier Compose cite la variable. */
  suggested: boolean
}

let nextId = 0

const savedRow = (variable: VariableView, scope: Scope): Row => ({
  id: nextId++,
  key: variable.key,
  value: variable.value ?? '',
  secret: variable.secret,
  scope,
  saved: { ...variable, scope },
  secretChosen: true,
  suggested: false,
})

const newRow = (scope: Scope, patch: Partial<Row> = {}): Row => ({
  id: nextId++,
  key: '',
  value: '',
  secret: looksSecret(patch.key ?? '', patch.value ?? ''),
  scope,
  saved: null,
  secretChosen: false,
  suggested: false,
  ...patch,
})

/** Secret enregistré et non ressaisi : Vercio garde sa valeur sans la montrer. */
const keepsSecret = (row: Row) =>
  row.saved !== null &&
  row.saved.secret &&
  row.value === '' &&
  row.saved.scope === row.scope &&
  row.saved.key === row.key.trim()

const isLeftOut = (row: Row) => !row.key.trim() || (row.suggested && row.value === '')

/** Nom évocateur (mot de passe, token…) ou URL contenant des identifiants. */
function looksSecret(key: string, value: string): boolean {
  return (
    /SECRET|PASSW|PWD|TOKEN|KEY|CREDENTIAL|PRIVATE/i.test(key) ||
    /:\/\/[^/\s:@]+:[^@\s]+@/.test(value)
  )
}

/** Analyse un bloc `.env` collé : CLE=valeur par ligne, commentaires ignorés. */
function parseDotEnv(text: string): { key: string; value: string }[] {
  return text.split('\n').flatMap((line) => {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) return []
    let value = match[2]!
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    return [{ key: match[1]!, value }]
  })
}

const toInput = (rows: Row[], scope: Scope) =>
  rows
    .filter((row) => row.scope === scope && !isLeftOut(row))
    .map((row) => ({
      key: row.key.trim(),
      value: keepsSecret(row) ? null : row.value,
      secret: row.secret,
    }))

const COLUMNS =
  'md:grid md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,9rem)_minmax(0,12.5rem)_4.5rem_2.25rem] md:items-center md:gap-3'

export function VariablesEditor({
  project,
  environment,
  shared,
  own,
  analysis,
  pending,
  canEdit,
  onDeploy,
}: {
  project: ProjectView
  environment: EnvironmentView
  shared: VariableView[]
  own: VariableView[]
  /** Absente : fichier Compose illisible, services inconnus. */
  analysis: ComposeAnalysis | undefined
  /** Modifications enregistrées, pas encore en ligne. */
  pending: VariableChange[]
  canEdit: boolean
  onDeploy: () => void
}) {
  const queryClient = useQueryClient()
  const several = project.environments.length > 1
  const defaultScope: Scope = several ? 'environment' : 'shared'
  const required = new Map<string, string[]>()
  for (const service of analysis?.services ?? []) {
    for (const key of service.requiredVariables) {
      required.set(key, [...(required.get(key) ?? []), service.name])
    }
  }

  const [initial] = useState<Row[]>(() => {
    const saved = [
      ...shared.map((variable) => savedRow(variable, 'shared')),
      ...own.map((variable) => savedRow(variable, 'environment')),
    ].sort((a, b) => a.key.localeCompare(b.key))
    const known = new Set(saved.map((row) => row.key))
    const suggested = [...required.keys()]
      .filter((key) => !known.has(key))
      .sort()
      .map((key) => newRow(defaultScope, { key, suggested: true }))
    return [...suggested, ...saved]
  })
  const [rows, setRows] = useState(initial)
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const [importing, setImporting] = useState(false)
  const [dotenv, setDotenv] = useState('')

  const changed = (scope: Scope) =>
    JSON.stringify(toInput(rows, scope)) !== JSON.stringify(toInput(initial, scope))
  const dirty = changed('shared') || changed('environment')
  const defined = new Set(rows.filter((row) => !isLeftOut(row)).map((row) => row.key.trim()))
  const missing = [...required]
    .filter(([key]) => !defined.has(key))
    .map(([key, services]) => ({ key, services }))
  const names = rows.filter((row) => row.key.trim()).map((row) => `${row.scope}:${row.key.trim()}`)
  const duplicate = names.find((name, index) => names.indexOf(name) !== index)?.split(':')[1]
  const unreadable = rows.find((row) => row.saved?.secret && !row.value && !keepsSecret(row))

  const save = useMutation({
    mutationFn: async () => {
      if (changed('shared')) {
        await api.projects.saveVariables(project.id, undefined, {
          variables: toInput(rows, 'shared'),
        })
      }
      if (changed('environment')) {
        await api.projects.saveVariables(project.id, environment.id, {
          variables: toInput(rows, 'environment'),
        })
      }
    },
    onSuccess: () => toast.success('Variables enregistrées'),
    onError: (error) => toast.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', project.id] }),
  })

  const update = (id: number, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => {
        if (row.id !== id) return row
        const next = { ...row, ...patch }
        return next.secretChosen ? next : { ...next, secret: looksSecret(next.key, next.value) }
      }),
    )

  const toggleRevealed = (id: number) =>
    setRevealed((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })

  function importDotEnv() {
    const parsed = parseDotEnv(dotenv)
    setRows((current) => {
      const next = [...current]
      for (const { key, value } of parsed) {
        const index = next.findLastIndex((row) => row.key === key)
        if (index >= 0) next[index] = { ...next[index]!, value }
        else next.push(newRow(defaultScope, { key, value }))
      }
      return next
    })
    toast.success(parsed.length > 1 ? `${parsed.length} variables importées` : 'Variable importée')
    setDotenv('')
    setImporting(false)
  }

  /** Services qui reçoivent la variable ; null : fichier Compose non lu. */
  const usedBy = (key: string): string[] | null =>
    analysis
      ? analysis.services
          .filter(
            (service) =>
              project.type === 'single' || service.envFile || service.variables.includes(key),
          )
          .map((service) => service.name)
      : null

  const unused = rows.find((row) => row.key.trim() && usedBy(row.key.trim())?.length === 0)

  return (
    <div className="space-y-3">
      <MissingVariablesWarning missing={missing} />
      {rows.length === 0 && (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
          Aucune variable.
        </p>
      )}
      {rows.length > 0 && (
        <div className="overflow-hidden rounded-lg border">
          <div
            aria-hidden
            className={cn('text-muted-foreground hidden border-b px-3 py-2 text-xs', COLUMNS)}
          >
            <span>Nom</span>
            <span>Valeur</span>
            <span>Utilisée par</span>
            <span>Origine</span>
            <span>Secret</span>
          </div>
          <ul className="divide-y">
            {rows.map((row) => {
              const locked = keepsSecret(row)
              const overridden =
                row.scope === 'shared' &&
                rows.some((other) => other.scope === 'environment' && other.key === row.key)
              const name = row.key || 'la variable'
              return (
                <li key={row.id} className={cn('space-y-2 p-3 md:space-y-0 md:py-2', COLUMNS)}>
                  <Input
                    aria-label="Nom de la variable"
                    className="font-mono text-xs"
                    placeholder="NOM"
                    value={row.key}
                    disabled={!canEdit}
                    onChange={(event) =>
                      update(row.id, { key: event.target.value.toUpperCase(), suggested: false })
                    }
                  />
                  <div className="relative">
                    <Input
                      aria-label={`Valeur de ${name}`}
                      className={cn(
                        'font-mono text-xs',
                        row.secret && !locked && 'pr-10',
                        row.suggested && !row.value && 'border-warning',
                      )}
                      type={row.secret && !revealed.has(row.id) ? 'password' : 'text'}
                      placeholder={
                        locked
                          ? '•••••• (inchangé)'
                          : row.suggested || row.saved?.secret
                            ? 'Valeur à renseigner'
                            : 'valeur'
                      }
                      value={row.value}
                      disabled={!canEdit}
                      autoComplete="off"
                      onChange={(event) => update(row.id, { value: event.target.value })}
                    />
                    {row.secret && !locked && canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute top-1/2 right-1 size-7 -translate-y-1/2"
                        aria-label={
                          revealed.has(row.id) ? 'Masquer la valeur' : 'Afficher la valeur'
                        }
                        onClick={() => toggleRevealed(row.id)}
                      >
                        {revealed.has(row.id) ? <EyeOff /> : <Eye />}
                      </Button>
                    )}
                  </div>
                  <UsedBy services={usedBy(row.key.trim())} named={Boolean(row.key.trim())} />
                  <div className="min-w-0 space-y-1 text-xs">
                    <p className="text-muted-foreground">
                      {row.saved?.linkedTo
                        ? `Lien avec ${row.saved.linkedTo}`
                        : !analysis
                          ? '—'
                          : analysis.variables?.includes(row.key.trim())
                            ? 'Fichier Compose'
                            : 'Ajoutée dans Vercio'}
                    </p>
                    {several && (
                      <Select
                        value={row.scope}
                        disabled={!canEdit || locked}
                        onValueChange={(scope) => update(row.id, { scope: scope as Scope })}
                      >
                        <SelectTrigger
                          size="sm"
                          className="w-full text-xs"
                          aria-label={`Environnements qui reçoivent ${name}`}
                          title={
                            locked
                              ? 'Saisissez une nouvelle valeur pour changer ce choix'
                              : undefined
                          }
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="environment">{environment.name}</SelectItem>
                          <SelectItem value="shared">Tous les environnements</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                    {overridden && (
                      <p className="text-warning">
                        Remplacée pour {environment.name} par la valeur propre à cet environnement
                      </p>
                    )}
                  </div>
                  <label
                    className="inline-flex items-center gap-2 text-sm"
                    title={
                      locked ? 'Saisissez une nouvelle valeur pour changer ce choix' : undefined
                    }
                  >
                    <Checkbox
                      aria-label={`${name} est un secret`}
                      checked={row.secret}
                      disabled={!canEdit || locked}
                      onCheckedChange={(value) =>
                        update(row.id, { secret: value === true, secretChosen: true })
                      }
                    />
                    <span className="md:sr-only">Secret</span>
                  </label>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="float-right -mt-1 md:float-none md:mt-0"
                      aria-label={`Supprimer ${row.key}`}
                      onClick={() =>
                        setRows((current) => current.filter((item) => item.id !== row.id))
                      }
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {unused && (
        <p className="text-muted-foreground text-xs">
          Une variable utilisée par aucun service n’atteint aucun conteneur. Pour la transmettre,
          ajoutez-la à l’<code>environment</code> du service dans le fichier Compose :{' '}
          <code>- {unused.key}</code> (la valeur vient de Vercio).
        </p>
      )}

      {importing && (
        <div className="space-y-2">
          <Textarea
            aria-label="Contenu .env"
            rows={5}
            className="font-mono text-xs"
            placeholder={'NODE_ENV=production\nDB_PASSWORD=…'}
            value={dotenv}
            onChange={(event) => setDotenv(event.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={importDotEnv} disabled={!dotenv.trim()}>
              Importer
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setImporting(false)}>
              Annuler
            </Button>
          </div>
        </div>
      )}

      {duplicate && (
        <p role="alert" className="text-destructive text-sm">
          {duplicate} est définie deux fois.
        </p>
      )}
      {unreadable && (
        <p role="alert" className="text-destructive text-sm">
          Ressaisissez la valeur de {unreadable.saved!.key} : Vercio ne peut pas relire un secret
          pour le renommer ou le déplacer.
        </p>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRows((current) => [...current, newRow(defaultScope)])}
          >
            <Plus />
            Ajouter
          </Button>
          {!importing && (
            <Button variant="ghost" size="sm" onClick={() => setImporting(true)}>
              Coller un .env
            </Button>
          )}
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => save.mutate()}
            disabled={!dirty || save.isPending || Boolean(duplicate) || Boolean(unreadable)}
          >
            {save.isPending && <Loader2 className="animate-spin" />}
            Enregistrer les variables
          </Button>
        </div>
      )}

      {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3 text-sm">
          <p className="min-w-0 flex-1 basis-60">
            <span aria-hidden className="bg-warning mr-2 inline-block size-2 rounded-full" />
            {pending.length === 1
              ? '1 modification enregistrée, pas encore en ligne'
              : `${pending.length} modifications enregistrées, pas encore en ligne`}
            <span className="text-muted-foreground block pl-4 text-xs">
              {describeVariables(pending)}
            </span>
          </p>
          {canEdit && (
            <Button size="sm" variant="outline" onClick={onDeploy}>
              <Rocket />
              Déployer…
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function UsedBy({ services, named }: { services: string[] | null; named: boolean }) {
  if (!named || !services) return <span className="text-muted-foreground text-xs">—</span>
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      <span className="text-muted-foreground md:hidden">Utilisée par</span>
      {services.length === 0 ? (
        <span className="text-warning">aucun service</span>
      ) : (
        services.map((service) => (
          <Badge key={service} variant="secondary" className="font-mono">
            {service}
          </Badge>
        ))
      )}
    </div>
  )
}
