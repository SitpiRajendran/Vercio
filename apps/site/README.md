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

Pour mettre à jour le site sans sortir de version de Vercio, une fois les changements commités :

```bash
scripts/publish-site.sh "Fix typos in the blog" --dry-run
```

Sans `--dry-run`, le site est publié. Seuls `apps/site` et `wrangler.jsonc` partent (avec le workflow Publish) : les guides de `docs/` et le changelog suivent les versions de Vercio. Si les dépendances du site ont changé, il faut sortir une version.

## Programmer un article

Mettez une date future dans l’en-tête de l’article (`date`), la même dans toutes les langues, hors week-end et jour férié. Il apparaît tout seul ce jour-là, à minuit, heure de Paris : le site contient déjà la version du blog de chaque date à venir (`src/editions.ts`), et un petit Worker choisit la bonne (`src/worker.ts`).

## Statistiques

Créez le site dans Umami, puis collez son identifiant dans `websiteId` (`site.config.json`). Tant qu’il est vide, aucun script de mesure n’est chargé et la page Confidentialité le dit.
