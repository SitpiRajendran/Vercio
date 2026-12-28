import { describe, expect, it } from 'vitest'
import type { CommitInfo, VersionChoices } from '@vercio/shared'
import { pendingCommits, readCommitMessage } from '../src/lib/commits'

const commit = (sha: string): CommitInfo => ({
  sha,
  shortSha: sha,
  message: sha,
  author: null,
  date: null,
  url: `https://git.exemple.fr/${sha}`,
})

const choices = (shas: string[], latest: string | null, incomplete: string[] = []) =>
  ({
    latest: { version: latest ? { name: latest, commit: commit(latest) } : null },
    tags: shas.map((sha) => ({
      name: sha,
      commit: commit(sha),
      complete: !incomplete.includes(sha),
    })),
  }) as VersionChoices

const shas = (pending: { commits: CommitInfo[] }) => pending.commits.map((item) => item.sha)

describe('message de commit', () => {
  it.each([
    ['feat: exporter en CSV', 'Exporter en CSV', 'Nouveauté'],
    ['fix(planning)!: arrondi des heures', 'Arrondi des heures', 'Correctif'],
    ['✨ feat(api): filtre par équipe', 'Filtre par équipe', 'Nouveauté'],
    ['🐛 Corrige le total', 'Corrige le total', 'Correctif'],
    [':bug: corrige le total', 'Corrige le total', 'Correctif'],
    ['fix: 🚑️ connexion impossible', 'Connexion impossible', 'Correctif'],
    ['🔖 Release v1.4', 'Release v1.4', null],
    ['Mise à jour du logo', 'Mise à jour du logo', null],
    ['Note: relire le contrat', 'Note: relire le contrat', null],
    ['ajoute le menu\n\nDétail du commit', 'Ajoute le menu', null],
    ['✨', '✨', null],
    ['12 nouvelles icônes', '12 nouvelles icônes', null],
  ])('%s', (message, title, kind) => {
    expect(readCommitMessage(message)).toEqual({ title, kind })
  })
})

describe('commits à déployer', () => {
  it('va du dernier build au commit en ligne, exclu', () => {
    const pending = pendingCommits(choices(['d', 'c', 'b', 'a'], 'd'), 'b')
    expect(shas(pending)).toEqual(['d', 'c'])
    expect(pending.truncated).toBe(false)
  })

  it('ignore les commits sans image complète et ceux après le dernier build', () => {
    expect(shas(pendingCommits(choices(['e', 'd', 'c', 'b'], 'd', ['e', 'c']), 'b'))).toEqual(['d'])
  })

  it('signale une liste coupée avant le commit en ligne', () => {
    expect(pendingCommits(choices(['e', 'd'], 'e'), 'a')).toMatchObject({ truncated: true })
    expect(shas(pendingCommits(choices(['e', 'd'], 'e')))).toEqual(['e'])
  })

  it('ne propose rien quand le dernier build est en ligne ou inconnu', () => {
    expect(shas(pendingCommits(choices(['b', 'a'], 'b'), 'b'))).toEqual([])
    expect(shas(pendingCommits(choices(['b', 'a'], null), 'a'))).toEqual([])
  })

  it('ne propose que le dernier build quand il est plus ancien que le commit en ligne', () => {
    expect(shas(pendingCommits(choices(['c', 'b', 'a'], 'a'), 'c'))).toEqual(['a'])
  })
})
