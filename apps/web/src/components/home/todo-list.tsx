import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  BellOff,
  CircleArrowUp,
  Container,
  DatabaseBackup,
  Eye,
  Gauge,
  HardDrive,
  LoaderCircle,
  Rocket,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'
import type { Vulnerability } from '@vercio/shared'
import { ImageSnoozeMenu } from '@/components/projects/image-snooze-menu'
import { envTarget } from '@/components/projects/environment-parts'
import { Button } from '@/components/ui/button'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { readCommitMessage } from '@/lib/commits'
import { isOfficialPostgres, type Place, type Todo } from '@/lib/dashboard'
import { formatBytes, formatRelative } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { PostgresUpgradeButton } from './postgres-upgrade'

const ICONS: Record<Todo['kind'], LucideIcon> = {
  critical: ShieldAlert,
  high: ShieldAlert,
  disk: HardDrive,
  backup: DatabaseBackup,
  resource: Gauge,
  version: CircleArrowUp,
  ready: Rocket,
  rebuilt: CircleArrowUp,
  engine: Container,
}

const COMMITS_SHOWN = 2

const isUrgent = (todo: Todo) =>
  todo.kind === 'critical' ||
  (todo.kind === 'disk' && todo.disk.level === 'critical') ||
  (todo.kind === 'backup' && todo.backup.status === 'failed')

export function TodoList({ todos, deploying }: { todos: Todo[]; deploying: Place[] }) {
  if (!todos.length && !deploying.length) return null
  return (
    <ul className="bg-card divide-y overflow-hidden rounded-3xl">
      {deploying.map((place) => (
        <DeployingRow key={place.env.id} place={place} />
      ))}
      {todos.map((todo) => (
        <TodoRow key={todo.id} todo={todo} />
      ))}
    </ul>
  )
}

function Row({
  icon: Icon,
  tone = 'calm',
  spinning = false,
  title,
  children,
  action,
}: {
  icon: LucideIcon
  tone?: 'calm' | 'urgent'
  spinning?: boolean
  title: string
  children: ReactNode
  action: ReactNode
}) {
  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-4 @xl:grid-cols-[2.75rem_minmax(0,1fr)_auto] md:px-5">
      <span
        aria-hidden
        className={cn(
          'flex size-11 items-center justify-center self-start rounded-full @xl:self-center [&_svg]:size-5',
          tone === 'urgent'
            ? 'bg-destructive text-destructive-foreground'
            : 'bg-accent text-accent-foreground',
        )}
      >
        <Icon className={cn(spinning && 'animate-spin')} />
      </span>
      <div className="min-w-0">
        <h3 className="text-lg font-semibold wrap-anywhere">{title}</h3>
        <div className="text-sm [&_code]:font-mono [&_code]:text-[0.92em]">{children}</div>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2 @xl:col-start-3 @xl:justify-end">
        {action}
      </div>
    </li>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground mt-0.5 text-xs">{children}</p>
}

function DeployingRow({ place }: { place: Place }) {
  const workbench = useWorkbench()
  return (
    <Row
      icon={LoaderCircle}
      spinning
      title={`${place.name} : mise en ligne en cours`}
      action={
        workbench.canDeploy && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => workbench.openDeploy(envTarget(place.project, place.env))}
          >
            <Eye />
            Suivre
          </Button>
        )
      }
    >
      <span aria-hidden className="bg-muted mt-2 block h-2 max-w-md overflow-hidden rounded-full">
        <span className="bg-lagoon animate-fill block h-full w-full rounded-full" />
      </span>
    </Row>
  )
}

function TodoRow({ todo }: { todo: Todo }) {
  const { canDeploy } = useWorkbench()
  return (
    <Row
      icon={ICONS[todo.kind]}
      tone={isUrgent(todo) ? 'urgent' : 'calm'}
      title={titleOf(todo)}
      action={
        <>
          {todo.kind === 'version' && canDeploy && todo.images.length === 1 && (
            <ImageSnoozeMenu
              item={todo.images[0]!}
              className="text-muted-foreground min-h-8 gap-1.5 px-2 text-sm"
            >
              <BellOff className="size-3.5" />
              Plus tard
            </ImageSnoozeMenu>
          )}
          <TodoAction todo={todo} />
        </>
      }
    >
      <TodoText todo={todo} />
    </Row>
  )
}

function titleOf(todo: Todo): string {
  switch (todo.kind) {
    case 'critical':
      return todo.count > 1
        ? `${todo.place.name} a ${todo.count} failles critiques`
        : `${todo.place.name} a une faille critique`
    case 'high':
      return todo.count > 1
        ? `${todo.count} failles hautes ont un correctif`
        : 'Une faille haute a un correctif'
    case 'disk':
      return todo.disk.level === 'critical' ? 'Le disque est presque plein' : 'Le disque se remplit'
    case 'backup':
      return todo.backup.status === 'failed'
        ? `La sauvegarde de ${todo.place.name} a échoué`
        : `La sauvegarde de ${todo.place.name} est incomplète`
    case 'resource':
      return todo.alert.metric === 'cpu'
        ? `${todo.alert.service} occupe beaucoup le processeur`
        : `${todo.alert.service} manque de mémoire`
    case 'version':
      return todo.version.major
        ? `${todo.version.label} est sorti`
        : `${todo.version.label} est disponible`
    case 'ready': {
      const count = todo.pending.commits.length
      return count > 1
        ? `${todo.place.name} a ${count} commits prêts`
        : count === 1
          ? `${todo.place.name} a un commit prêt`
          : `${todo.place.name} a une nouvelle version prête`
    }
    case 'rebuilt':
      return `${todo.place.name} peut recevoir des correctifs`
    case 'engine':
      return `Docker ${todo.latest} est disponible`
  }
}

function TodoText({ todo }: { todo: Todo }) {
  switch (todo.kind) {
    case 'critical':
      return <CriticalText place={todo.place} count={todo.count} />
    case 'high':
      return <p>{todo.places.map((place) => place.name).join(', ')}</p>
    case 'disk':
      return (
        <p>
          {`${formatBytes(todo.disk.freeBytes)} libres sur ${formatBytes(todo.disk.totalBytes)}`} (
          {translateMessage(todo.disk.label)})
        </p>
      )
    case 'backup':
      return (
        <p>{`Dernier essai ${formatRelative(todo.backup.finishedAt ?? todo.backup.startedAt)}`}</p>
      )
    case 'resource':
      return (
        <p>
          {todo.place.name}, pic à {todo.alert.peak} %
          {todo.alert.episodes > 1 && `, ${todo.alert.episodes} fois en 24 h`}
        </p>
      )
    case 'version':
      return (
        <>
          <p>
            {[...new Set(todo.images.map((item) => item.projectName))].join(', ')} :{' '}
            <code>{todo.images[0]!.image}</code>
          </p>
          {todo.version.major && isOfficialPostgres(todo.images[0]!.image) && (
            <Note>
              Version majeure : les données sont à recharger, changer le tag ne suffit pas.
            </Note>
          )}
        </>
      )
    case 'ready': {
      const { commits } = todo.pending
      const titles = commits
        .slice(0, COMMITS_SHOWN)
        .map((commit) =>
          commit.message ? readCommitMessage(commit.message).title : commit.shortSha,
        )
      const others = commits.length - titles.length
      return (
        <>
          {titles.map((title, index) => (
            <p key={commits[index]!.sha}>{title}</p>
          ))}
          {!titles.length && <p className="font-mono">{todo.pending.check.tags.join(', ')}</p>}
          {others > 0 && <Note>{others > 1 ? `Et ${others} autres` : 'Et un autre'}</Note>}
        </>
      )
    }
    case 'rebuilt':
      return (
        <>
          <p className="font-mono">{todo.images.join(', ')}</p>
          <Note>Même version, image reconstruite : un déploiement suffit.</Note>
        </>
      )
    case 'engine':
      return (
        <>
          {todo.current && (
            <p>
              Le serveur est en <code>{todo.current}</code>
            </p>
          )}
          <Note>L’ancienne version est remise si Docker ne redémarre pas.</Note>
        </>
      )
  }
}

function CriticalText({ place: { project, env }, count }: { place: Place; count: number }) {
  const details = useQuery({
    queryKey: ['vulnerabilities', env.id],
    queryFn: () => api.vulnerabilities.environment(project.id, env.id),
    staleTime: 60_000,
    retry: false,
  })
  const flaws: Vulnerability[] = (details.data?.images ?? [])
    .flatMap((image) => image.vulnerabilities)
    .filter(
      (item) => item.severity === 'CRITICAL' && item.fixed && !item.ignore && item.kind !== 'tool',
    )
  const [first] = flaws
  if (!first) return <p>Un correctif existe</p>
  return (
    <>
      <p>
        <code>
          {first.pkg} {first.installed}
        </code>
        , corrigée en <code>{first.fixed}</code>
      </p>
      <Note>
        {first.id}
        {count > 1 && (count > 2 ? ` et ${count - 1} autres` : ' et une autre')}
        {env.locked && '. Version figée : à déverrouiller avant de déployer.'}
      </Note>
    </>
  )
}

/** Bouton d'un point à traiter. Dans le bandeau, il est isolé de la liste : il nomme son sujet. */
export function TodoAction({ todo, hero }: { todo: Todo; hero?: 'first' | 'second' }) {
  const workbench = useWorkbench()
  const style = {
    size: hero ? ('lg' as const) : ('sm' as const),
    variant: hero ? ('default' as const) : ('outline' as const),
    className: cn(
      hero === 'first' && 'bg-ink hover:bg-ink/85 text-white',
      hero === 'second' && 'text-ink bg-white hover:bg-white/85',
    ),
  }
  switch (todo.kind) {
    case 'critical':
      return (
        <Button {...style} variant="default" asChild>
          <Link
            to="/projets/$slug"
            params={{ slug: todo.place.project.slug }}
            search={{ onglet: 'securite', env: todo.place.env.slug }}
          >
            {todo.count > 1 ? 'Voir les failles' : 'Voir la faille'}
          </Link>
        </Button>
      )
    case 'high':
      return (
        <Button {...style} asChild>
          <Link to="/securite">Voir les failles</Link>
        </Button>
      )
    case 'disk':
      return (
        <Button {...style} asChild>
          <Link to="/conteneurs">Libérer de l’espace</Link>
        </Button>
      )
    case 'backup':
      return (
        <Button {...style} asChild>
          <Link
            to="/projets/$slug"
            params={{ slug: todo.place.project.slug }}
            search={{ onglet: 'sauvegardes', env: todo.place.env.slug }}
          >
            Voir la sauvegarde
          </Link>
        </Button>
      )
    case 'resource':
      return (
        <Button
          {...style}
          onClick={() =>
            workbench.openLogs(envTarget(todo.place.project, todo.place.env), todo.alert.service)
          }
        >
          {hero ? `Logs de ${todo.alert.service}` : 'Logs'}
        </Button>
      )
    case 'version':
      return workbench.canDeploy &&
        todo.version.major &&
        isOfficialPostgres(todo.images[0]!.image) ? (
        <PostgresUpgradeButton todo={todo} {...style}>
          {hero ? `Préparer ${todo.version.label}` : 'Préparer le passage'}
        </PostgresUpgradeButton>
      ) : (
        <Button {...style} asChild>
          <Link to="/mises-a-jour">
            {hero ? `Voir ${todo.version.label}` : 'Voir la mise à jour'}
          </Link>
        </Button>
      )
    case 'ready':
    case 'rebuilt':
      return (
        workbench.canDeploy && (
          <Button
            {...style}
            variant={hero ? 'default' : 'deploy'}
            onClick={() => workbench.openDeploy(envTarget(todo.place.project, todo.place.env))}
          >
            <Rocket />
            {hero ? `Déployer ${todo.place.name}` : 'Déployer'}
          </Button>
        )
      )
    case 'engine':
      return (
        <Button {...style} asChild>
          <Link to="/mises-a-jour">Mettre à jour Docker</Link>
        </Button>
      )
  }
}
