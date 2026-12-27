---
slug: github-actions-image-docker-ghcr
title: Construire et publier une image Docker avec GitHub Actions
description: Un workflow GitHub Actions complet pour construire votre image Docker, la publier sur ghcr.io avec les bons tags et la déployer sur votre serveur.
date: 2027-01-25
---

Construire l’image sur le serveur de production, c’est lui demander de compiler pendant qu’il sert vos visiteurs. GitHub Actions peut le faire à sa place et ranger l’image dans le registry de GitHub, `ghcr.io`.

## Le workflow complet

Enregistrez ce fichier sous `.github/workflows/image.yml` :

```yaml
name: Image

on:
  push:
    branches: [main]
    tags: ['v*']

jobs:
  image:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v7

      - uses: docker/setup-buildx-action@v4

      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - uses: docker/metadata-action@v6
        id: meta
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=raw,value=latest,enable={{is_default_branch}}
            type=ref,event=tag
            type=sha

      - uses: docker/build-push-action@v7
        with:
          context: .
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

Aucun mot de passe à créer : `GITHUB_TOKEN` est fourni par GitHub, et la ligne `packages: write` lui donne le droit de publier.

## Ce que ça publie

| Vous poussez…        | Tags obtenus              |
| -------------------- | ------------------------- |
| un commit sur `main` | `latest` et `sha-3f2a91c` |
| le tag `v1.4.2`      | `v1.4.2` et `sha-3f2a91c` |

Le tag `sha-…` ne bouge jamais. C’est lui qui vous permet de revenir en arrière, pas `latest`, comme expliqué dans [notre article sur ce tag](page:blog/latest-tag).

## Les trois blocages classiques

**`denied: permission_denied`.** Il manque `packages: write`, ou l’image existe déjà et n’est pas reliée au dépôt. Dans ce second cas, ajoutez le dépôt dans les réglages du paquet, sur GitHub.

**`repository name must be lowercase`.** Votre organisation contient une majuscule. `metadata-action` corrige ce point pour vous ; ce n’est pas le cas si vous écrivez le nom de l’image à la main.

**Le serveur ne peut pas télécharger l’image.** Une image est privée par défaut. Créez un token avec le seul droit `read:packages`, puis connectez le serveur :

```bash
docker login ghcr.io -u votre-compte
```

## Un serveur ARM ?

Ajoutez `platforms: linux/amd64,linux/arm64` à la dernière étape, et `docker/setup-qemu-action@v4` avant buildx. Le build sera plus long : ne le faites que si vous en avez besoin.

## Et le déploiement ?

L’image est prête, mais personne n’a prévenu votre serveur. Vous pouvez ajouter une étape SSH, au prix d’une clé à confier à GitHub. [Cet article](page:blog/ssh-to-deploy) explique quand cela devient gênant.

Avec Vercio, GitHub envoie un webhook à la fin du build. Vercio télécharge l’image, la lance, vérifie qu’elle est saine, et remet l’ancienne si besoin. Il peut créer le webhook pour vous, et si GitHub ne peut pas joindre votre serveur, il surveille le registry lui-même. Tout commence par [l’ajout de votre application](page:docs/new-app).
