import { readFileSync } from 'node:fs'
import { GITHUB, REPO_DIR } from './config.ts'

export type Release = {
  version: string
  tag: string
  date: string
  url: string
  groups: { kind: string; markdown: string }[]
}

export function parseChangelog(source: string): Release[] {
  return source
    .split(/^## /m)
    .slice(1)
    .flatMap((block) => {
      const heading = /^\[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\n/.exec(block)
      if (!heading) return []
      const [, version, date] = heading as unknown as [string, string, string]
      const groups = block
        .slice(heading[0].length)
        .split(/^### /m)
        .slice(1)
        .map((group) => {
          const end = group.indexOf('\n')
          return { kind: group.slice(0, end).trim(), markdown: group.slice(end + 1).trim() }
        })
      return [
        { version, tag: `v${version}`, date, url: `${GITHUB}/releases/tag/v${version}`, groups },
      ]
    })
}

export const releases = parseChangelog(readFileSync(`${REPO_DIR}CHANGELOG.md`, 'utf8'))
const [first] = releases
if (!first) throw new Error('CHANGELOG.md : aucune version trouvée')
export const latest = first
