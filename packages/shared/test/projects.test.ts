import { describe, expect, it } from 'vitest'
import { composeCandidates, dataLeftBy, defaultComposeFile } from '../src/projects.js'

describe('Fichiers Compose d’un dépôt', () => {
  const tree = [
    '.github/workflows/ci.yml',
    '.gitlab-ci.yml',
    '.gitguardian.yaml',
    'pnpm-lock.yaml',
    'config/app.yaml',
    'deploy/compose.prod.yml',
    'docker-compose.dev.yml',
    'node_modules/x/compose.yml',
    'README.md',
  ]

  it('garde les YAML possibles, ceux nommés « compose » d’abord', () => {
    expect(composeCandidates(tree)).toEqual([
      'docker-compose.dev.yml',
      'deploy/compose.prod.yml',
      'config/app.yaml',
    ])
  })

  it('détecte le fichier Compose standard à la racine', () => {
    expect(defaultComposeFile(['docker-compose.yml', 'compose.yaml'])).toBe('compose.yaml')
    expect(defaultComposeFile(composeCandidates(tree))).toBeNull()
  })
})

describe('Données laissées par une version', () => {
  const deployment = (id: string, backupId: string | null, status = 'succeeded' as const) => ({
    id,
    backupId,
    status,
    createdAt: `2026-01-0${id}T00:00:00.000Z`,
  })

  it('prend la sauvegarde du déploiement qui suit immédiatement', () => {
    const history = [deployment('3', 'b3'), deployment('2', 'b2'), deployment('1', null)]
    expect(dataLeftBy(history, '1')).toBe('b2')
    expect(dataLeftBy(history, '3')).toBeNull()
  })

  it('ne saute pas un déploiement sans sauvegarde', () => {
    const history = [deployment('3', 'b3'), deployment('2', null), deployment('1', null)]
    expect(dataLeftBy(history, '1')).toBeNull()
  })
})
