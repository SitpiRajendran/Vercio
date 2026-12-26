# Site de Vercio

Site statique de [vercio.sitpi.pro](https://vercio.sitpi.pro), en français, anglais, espagnol et allemand.

```bash
pnpm --filter @vercio/site serve
```

| Contenu           | Source                                                        |
| ----------------- | ------------------------------------------------------------- |
| Guides            | `README.md` (« Get started »), `docs/*.md` et `docs/<langue>` |
| Nouveautés        | `CHANGELOG.md`, version actuelle comprise                     |
| Blog, comparatifs | `content/`                                                    |
| Textes communs    | `src/i18n.ts` et `content/home/`                              |

## Traduire un guide modifié

Quand la source d’un guide change, le site affiche un avertissement sur ses traductions. Mettez-les à jour dans `docs/<langue>`, puis :

```bash
pnpm --filter @vercio/site docs:stamp
```

Gardez les titres dans le même ordre d’une langue à l’autre : le site découpe les guides à partir d’eux.

## Mettre en ligne

Cloudflare Workers lit `wrangler.jsonc`, à la racine. Reliez le dépôt dans Cloudflare (Workers & Pages, Create, Import a repository) : chaque push sur `main` met le site à jour, changelog et numéro de version compris.

## Statistiques

Créez le site dans Umami, puis collez son identifiant dans `websiteId` (`site.config.json`). Tant qu’il est vide, aucun script de mesure n’est chargé et la page Confidentialité le dit.
