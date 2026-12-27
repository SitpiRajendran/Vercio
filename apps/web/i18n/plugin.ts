import { readFileSync } from 'node:fs'
import MagicString from 'magic-string'
import type { Plugin } from 'vite'
import { sourceTexts } from './texts.ts'

const DICTIONARY = new URL('./en.json', import.meta.url)
const TRANSLATED_SOURCES = /\/(apps\/web|packages\/shared)\/src\/.*\.tsx?$/
const TRANSLATE = '__translate'

/**
 * Le code garde ses textes en français, sans appel de traduction : ce plugin remplace, à la
 * compilation, chaque texte présent dans `en.json` par une recherche dans le dictionnaire.
 */
export function translateTexts(): Plugin {
  const known = new Set(Object.keys(JSON.parse(readFileSync(DICTIONARY, 'utf8')) as object))
  return {
    name: 'vercio-translate-texts',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0]!
      if (!TRANSLATED_SOURCES.test(file) || file.endsWith('/lib/i18n.ts')) return null
      const texts = sourceTexts(file, code).filter((text) => known.has(text.key))
      if (!texts.length) return null
      const output = new MagicString(code)
      for (const { start, end, text } of texts.flatMap((item) => item.edits(TRANSLATE))) {
        output.update(start, end, text)
      }
      output.prepend(`import { translate as ${TRANSLATE} } from '@/lib/i18n';`)
      return { code: output.toString(), map: output.generateMap({ hires: true }) }
    },
  }
}
