import { execFile } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { DIST_DIR, SITE_DIR, TODAY } from './config.ts'
import { allPosts } from './content.ts'
import { EDITIONS_PATH } from './worker.ts'

const BUILD = fileURLToPath(new URL('build.ts', import.meta.url))
const WORKER_DIR = `${SITE_DIR}.worker`

export const upcomingDates = () =>
  [...new Set(Object.values(allPosts).map(({ fr }) => fr.date!))]
    .filter((date) => date > TODAY)
    .sort()

export const changedFiles = (dir: string, base = DIST_DIR) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((file) => {
      const current = join(base, file)
      return !existsSync(current) || !readFileSync(current).equals(readFileSync(join(dir, file)))
    })

export async function buildEditions() {
  const dates = upcomingDates()
  const temporary = mkdtempSync(join(tmpdir(), 'vercio-site-'))
  await Promise.all(
    dates.map((date) =>
      promisify(execFile)(process.execPath, [BUILD], {
        env: { ...process.env, SITE_DATE: date, SITE_DIST: join(temporary, date) },
      }),
    ),
  )
  const files = dates.map((date) => ({ date, changed: changedFiles(join(temporary, date)) }))
  for (const { date, changed } of files) {
    for (const file of changed) {
      cpSync(join(temporary, date, file), join(DIST_DIR, EDITIONS_PATH, date, file))
    }
  }
  rmSync(temporary, { recursive: true })
  mkdirSync(WORKER_DIR, { recursive: true })
  writeFileSync(
    `${WORKER_DIR}/index.js`,
    `import { createWorker } from '../src/worker.ts'\n\nexport default createWorker(${JSON.stringify(dates)})\n`,
  )
  return files
}
