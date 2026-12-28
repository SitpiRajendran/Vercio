import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ici = fileURLToPath(new URL('.', import.meta.url))
const depot = `${ici}../../../`
const lire = (chemin) => readFileSync(chemin, 'utf8')
const police = (paquet, famille, graisses) => {
  const donnees = readFileSync(
    `${depot}apps/web/node_modules/@fontsource-variable/${paquet}/files/${paquet}-latin-wght-normal.woff2`,
  ).toString('base64')
  return `@font-face{font-family:'${famille}';src:url(data:font/woff2;base64,${donnees}) format('woff2');font-weight:${graisses};font-display:block}`
}
const POLICES = [
  police('funnel-display', 'Funnel Display', '300 800'),
  police('funnel-sans', 'Funnel Sans', '300 800'),
  police('geist-mono', 'Geist Mono', '100 900'),
].join('\n')

async function icones(source) {
  const dossier = `${depot}apps/web/node_modules/lucide-react/dist/esm/icons/`
  const noms = new Set(
    [...source.matchAll(/['"`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)['"`]/g)].map(([, nom]) => nom),
  )
  const dessins = {}
  for (const nom of noms) {
    const fichier = [`${dossier}${nom}.mjs`, `${dossier}${nom}.js`].find(existsSync)
    if (!fichier) continue
    const alias = /export \{ default \} from '\.\/([^']+)'/.exec(lire(fichier))?.[1]
    const texte = lire(alias ? `${dossier}${alias}` : fichier)
    const noeuds =
      /node: (\[[\s\S]*?\]),?\n(?:  \w+:|\};)/.exec(texte)?.[1] ??
      /__iconNode = (\[[\s\S]*?\n\]);/.exec(texte)?.[1]
    if (!noeuds) continue
    dessins[nom] = new Function(`return ${noeuds}`)()
      .map(
        ([balise, { key, ...attributs }]) =>
          `<${balise} ${Object.entries(attributs)
            .map(([cle, valeur]) => `${cle}="${valeur}"`)
            .join(' ')}/>`,
      )
      .join('')
  }
  return dessins
}

const LOGOS = {
  clair: lire(`${depot}.github/brand/vercio-logo-horizontal.svg`),
  sombre: lire(`${depot}.github/brand/vercio-logo-horizontal-dark.svg`),
}

for (const nom of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['evolution', 'direction-1', 'direction-2', 'direction-3']) {
  if (!existsSync(`${ici}${nom}.js`)) continue
  const code = [
    lire(
      existsSync(`${ici}${nom}.donnees.js`) ? `${ici}${nom}.donnees.js` : `${ici}commun/donnees.js`,
    ),
    lire(`${ici}commun/coque.js`),
    lire(`${ici}${nom}.js`),
  ].join('\n')
  const dessins = await icones(code)
  const page = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Maquette Vercio</title>
<style>
${POLICES}
${lire(`${ici}commun/base.css`)}
${lire(`${ici}${nom}.css`)}
</style>
</head>
<body>
<div id="app"></div>
<script>
const ICONES_LUCIDE = ${JSON.stringify(dessins)}
const LOGOS = ${JSON.stringify(LOGOS)}
${code.replaceAll('</script', '<\\/script')}
</script>
</body>
</html>
`
  writeFileSync(`${ici}../${nom}.html`, page)
  console.log(
    `${nom}.html, ${Math.round(page.length / 1024)} Ko, ${Object.keys(dessins).length} icônes`,
  )
}
