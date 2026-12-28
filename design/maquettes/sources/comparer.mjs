import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ici = fileURLToPath(new URL('.', import.meta.url))
const lire = (chemin) => readFileSync(`${ici}${chemin}`, 'utf8')
const polices = [
  ['funnel-display', 'Funnel Display', '300 800'],
  ['funnel-sans', 'Funnel Sans', '300 800'],
  ['geist-mono', 'Geist Mono', '100 900'],
]
  .map(([paquet, famille, graisses]) => {
    const donnees = readFileSync(
      `${ici}../../../apps/web/node_modules/@fontsource-variable/${paquet}/files/${paquet}-latin-wght-normal.woff2`,
    ).toString('base64')
    return `@font-face{font-family:'${famille}';src:url(data:font/woff2;base64,${donnees}) format('woff2');font-weight:${graisses}}`
  })
  .join('\n')

writeFileSync(
  `${ici}../index.html`,
  `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vercio, maquettes</title>
<style>
${polices}
${lire('commun/base.css')}
${lire('comparer.css')}
</style>
</head>
<body>
${lire('comparer.html').replace('LOGO', () => lire('../../../.github/brand/vercio-logo-horizontal.svg'))}
<script>
${lire('comparer.js')}
</script>
</body>
</html>
`,
)
