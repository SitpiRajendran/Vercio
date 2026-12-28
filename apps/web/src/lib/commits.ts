import { language } from '@/lib/i18n'
import type { CommitInfo, DeploymentSummary, VersionChoices } from '@vercio/shared'

const KIND_LABELS = {
  feat: 'Nouveauté',
  fix: 'Correctif',
  perf: 'Performance',
  refactor: 'Réécriture',
  docs: 'Documentation',
  chore: 'Entretien',
}
type CommitKind = keyof typeof KIND_LABELS

const PREFIX_KINDS: Record<string, CommitKind> = {
  feat: 'feat',
  feature: 'feat',
  fix: 'fix',
  hotfix: 'fix',
  perf: 'perf',
  refactor: 'refactor',
  docs: 'docs',
  chore: 'chore',
  build: 'chore',
  ci: 'chore',
  test: 'chore',
  style: 'chore',
}

const EMOJI_KINDS: Record<string, CommitKind> = {
  '✨': 'feat',
  ':sparkles:': 'feat',
  '🐛': 'fix',
  ':bug:': 'fix',
  '🚑': 'fix',
  ':ambulance:': 'fix',
}

const LEADING_EMOJI =
  /^(:[a-z0-9_+-]+:|(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D})+)\s*/u
const CONVENTIONAL_PREFIX = /^([a-z]+)(?:\([^)]*\))?!?:\s*/i

export interface ReadableCommit {
  title: string
  kind: string | null
}

export function readCommitMessage(message: string): ReadableCommit {
  const original = message.split('\n')[0]!.trim()
  let title = original
  let kind: CommitKind | undefined

  const stripEmoji = () => {
    const emoji = LEADING_EMOJI.exec(title)
    if (!emoji) return
    kind ??= EMOJI_KINDS[emoji[1]!.replace('\u{FE0F}', '')]
    title = title.slice(emoji[0].length)
  }

  stripEmoji()
  const prefix = CONVENTIONAL_PREFIX.exec(title)
  const prefixKind = prefix && PREFIX_KINDS[prefix[1]!.toLowerCase()]
  if (prefix && prefixKind) {
    kind = prefixKind
    title = title.slice(prefix[0].length)
    stripEmoji()
  }

  if (!title) return { title: original, kind: null }
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    kind: kind ? KIND_LABELS[kind] : null,
  }
}

export function deployedCommit(deployment: DeploymentSummary): CommitInfo | null {
  return Object.values(deployment.versions).find((version) => version.commit)?.commit ?? null
}

export function deploymentTitle(deployment: DeploymentSummary): string {
  const commit = deployedCommit(deployment)
  if (commit?.message) return readCommitMessage(commit.message).title
  const versions = Object.values(deployment.versions).map(
    (version) => version.version ?? version.tag,
  )
  return [...new Set(versions)].join(', ') || 'Images fixes'
}

export interface PendingCommits {
  commits: CommitInfo[]
  /** La liste s'arrête avant le commit en ligne : il y en a peut-être d'autres. */
  truncated: boolean
}

export function pendingCommits(choices: VersionChoices, onlineSha?: string): PendingCommits {
  const latest = choices.latest.version
  if (!latest || latest.commit.sha === onlineSha) return { commits: [], truncated: false }
  if (!onlineSha) return { commits: [latest.commit], truncated: true }

  const ready = choices.tags.filter((tag) => tag.complete)
  const newest = ready.findIndex((tag) => tag.name === latest.name)
  const online = ready.findIndex((tag) => tag.commit.sha === onlineSha)
  if (newest === -1 || (online !== -1 && online < newest)) {
    return { commits: [latest.commit], truncated: false }
  }
  return {
    commits: ready.slice(newest, online === -1 ? undefined : online).map((tag) => tag.commit),
    truncated: online === -1,
  }
}

export const hasVersion = (deployment: DeploymentSummary) =>
  Object.keys(deployment.versions).length > 0

export function quotedTitle(deployment: DeploymentSummary): string {
  const [open, close] = language === 'fr' ? ['«\u00a0', '\u00a0»'] : ['“', '”']
  return `${open}${deploymentTitle(deployment)}${close}`
}
