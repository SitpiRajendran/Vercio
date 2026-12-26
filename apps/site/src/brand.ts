import { readFileSync } from 'node:fs'
import { REPO_DIR } from './config.ts'

const read = (name: string) => readFileSync(`${REPO_DIR}.github/brand/${name}`, 'utf8').trim()

export const wordmark = read('vercio-logo-horizontal.svg')
export const rails = read('vercio-background.svg')
  .replace(/<svg [^>]*>/, '<svg viewBox="0 0 1100 800" aria-hidden="true" class="rails">')
  .replace(/(<rect [^>]*>)(<circle [^>]*>)/g, '<g class="rail">$1$2</g>')
