import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import type { CommitInfo, DeploymentSummary, OverviewEnvironment } from '@vercio/shared'
import { deployedCommit, deploymentTitle, hasVersion, readCommitMessage } from '@/lib/commits'
import { formatDateTime, formatRelative } from '@/lib/format'
import { containerStatus } from '@/lib/overview'
import type { PendingUpdate } from '@/lib/pending'
import { cn } from '@/lib/utils'

type Role = 'waiting' | 'arriving' | 'refused' | 'online' | 'broken' | 'past'

const MARKS: Record<Role, string> = {
  waiting: 'border-chart bg-card',
  arriving: 'border-chart bg-chart animate-arrive',
  refused: 'border-warning bg-card',
  online: 'border-success-mark bg-success-mark',
  broken: 'border-destructive bg-destructive',
  past: 'border-input bg-card',
}

const TAGS: Partial<Record<Role, { label: string; className: string }>> = {
  online: { label: 'En ligne', className: 'bg-success-soft text-success' },
  broken: { label: 'En panne', className: 'bg-destructive-soft text-destructive' },
  refused: { label: 'Refusé', className: 'bg-warning-soft text-warning' },
}

export function CommitLink({ commit }: { commit: CommitInfo }) {
  return (
    <a
      href={commit.url}
      target="_blank"
      rel="noreferrer"
      title={commit.sha}
      aria-label={`Commit ${commit.shortSha}`}
      className="hover:text-foreground font-mono text-xs underline decoration-dotted underline-offset-4"
    >
      {commit.shortSha.slice(0, 7)}
    </a>
  )
}

export function CommitMeta({
  commit,
  at,
  children,
}: {
  commit: CommitInfo | null
  at: string | null
  children?: ReactNode
}) {
  const kind = commit?.message ? readCommitMessage(commit.message).kind : null
  return (
    <span className="text-muted-foreground flex min-h-6 flex-wrap items-center gap-x-3.5 text-xs">
      {commit && <CommitLink commit={commit} />}
      {kind && <span>{kind}</span>}
      {commit?.author && <span>{commit.author}</span>}
      {at && <time title={formatDateTime(at)}>{formatRelative(at)}</time>}
      {children}
    </span>
  )
}

export function LockedMark() {
  return (
    <span className="flex items-center gap-1" title="Les nouveaux commits ne sont pas proposés">
      <Lock className="size-3" />
      Figé
    </span>
  )
}

function Step({
  role,
  title,
  meta,
  last,
}: {
  role: Role
  title: string
  meta: ReactNode
  last: boolean
}) {
  const tag = TAGS[role]
  return (
    <li className={cn('relative flex gap-3.5', !last && 'pb-4')}>
      {!last && (
        <span
          aria-hidden
          className={cn(
            'absolute top-5 -bottom-1 left-1.5 w-0.5',
            role === 'waiting' || role === 'arriving'
              ? 'bg-[repeating-linear-gradient(var(--chart)_0_2px,transparent_2px_7px)]'
              : 'bg-border',
          )}
        />
      )}
      <span
        aria-hidden
        className={cn('z-1 mt-1 size-3.5 shrink-0 rounded-full border-[2.5px]', MARKS[role])}
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'leading-snug font-medium text-pretty wrap-anywhere',
            (role === 'waiting' || role === 'arriving') && 'font-semibold',
            role === 'past' && 'text-muted-foreground',
          )}
        >
          {title}
        </p>
        {meta}
      </div>
      {tag && (
        <span
          className={cn(
            'h-fit shrink-0 rounded-full px-3 py-0.5 text-xs font-semibold',
            tag.className,
          )}
        >
          {tag.label}
        </span>
      )}
    </li>
  )
}

export function CommitThread({
  env,
  pending,
  past = [],
}: {
  env: OverviewEnvironment
  pending?: PendingUpdate
  past?: DeploymentSummary[]
}) {
  const { current, lastDeployment, refused } = env
  const deploying = lastDeployment?.status === 'queued' || lastDeployment?.status === 'running'
  const arriving = deploying ? lastDeployment : null
  const refusedSha = refused && deployedCommit(refused)?.sha
  const waiting = arriving || pending?.check.status !== 'available' ? [] : (pending?.commits ?? [])
  const unknownUpdate = !arriving && pending?.check.status === 'available' && !waiting.length
  const broken = env.containers.some(
    (container) => containerStatus(container, env.incidents).tone === 'error',
  )
  const showRefused = refused && !arriving && !waiting.some((commit) => commit.sha === refusedSha)

  const steps: { key: string; role: Role; title: string; meta: ReactNode }[] = [
    ...(arriving
      ? [
          {
            key: arriving.id,
            role: 'arriving' as const,
            title: hasVersion(arriving) ? deploymentTitle(arriving) : 'Mise en ligne en cours',
            meta: <CommitMeta commit={deployedCommit(arriving)} at={arriving.createdAt} />,
          },
        ]
      : []),
    ...(unknownUpdate
      ? [
          {
            key: 'unknown',
            role: 'waiting' as const,
            title: 'Nouvelle version prête',
            meta: (
              <CommitMeta commit={null} at={null}>
                <span className="font-mono">{pending!.check.tags.join(', ')}</span>
                <span>commit inconnu</span>
              </CommitMeta>
            ),
          },
        ]
      : []),
    ...waiting.map((commit) => ({
      key: commit.sha,
      role: commit.sha === refusedSha ? ('refused' as const) : ('waiting' as const),
      title: commit.message ? readCommitMessage(commit.message).title : commit.shortSha,
      meta: <CommitMeta commit={commit} at={commit.date} />,
    })),
    ...(showRefused
      ? [
          {
            key: refused.id,
            role: 'refused' as const,
            title: deploymentTitle(refused),
            meta: <CommitMeta commit={deployedCommit(refused)} at={refused.createdAt} />,
          },
        ]
      : []),
    ...(current
      ? [
          {
            key: current.id,
            role: broken ? ('broken' as const) : ('online' as const),
            title: deploymentTitle(current),
            meta: (
              <CommitMeta
                commit={deployedCommit(current)}
                at={current.finishedAt ?? current.createdAt}
              >
                {env.locked && <LockedMark />}
              </CommitMeta>
            ),
          },
        ]
      : []),
    ...past.map((deployment) => ({
      key: deployment.id,
      role: 'past' as const,
      title: deploymentTitle(deployment),
      meta: <CommitMeta commit={deployedCommit(deployment)} at={deployment.createdAt} />,
    })),
  ]
  return (
    <>
      <ol>
        {steps.map(({ key, ...step }, index) => (
          <Step key={key} {...step} last={index === steps.length - 1} />
        ))}
      </ol>
      {pending?.truncated && waiting.length > 0 && (
        <p className="text-muted-foreground mt-3 text-xs">
          D’autres commits plus anciens partent peut-être avec.
        </p>
      )}
    </>
  )
}

export function deployLabel(pending: PendingUpdate | undefined): string {
  const count = pending?.commits.length ?? 0
  if (count < 2) return 'Déployer'
  return pending!.truncated ? 'Déployer les nouveaux commits' : `Déployer les ${count} commits`
}
