import { writeFileSync } from 'node:fs'
import { currentStamps, STAMPS_FILE } from './docs.ts'

writeFileSync(STAMPS_FILE, `${JSON.stringify(currentStamps(), null, 2)}\n`)
