---
slug: github-actions-docker-image-ghcr
title: Docker-Image mit GitHub Actions bauen und veröffentlichen
description: Ein vollständiger GitHub-Actions-Workflow: Docker-Image bauen, mit den richtigen Tags auf ghcr.io veröffentlichen und auf deinen Server bringen.
date: 2027-01-25
---

Wer das Image auf dem Produktionsserver baut, lässt ihn kompilieren, während er deine Besucher bedient. GitHub Actions kann das übernehmen und das Image in der Registry von GitHub ablegen, `ghcr.io`.

## Der vollständige Workflow

Speichere diese Datei als `.github/workflows/image.yml`:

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

Ein Passwort musst du nicht anlegen: `GITHUB_TOKEN` kommt von GitHub, und die Zeile `packages: write` erlaubt ihm das Veröffentlichen.

## Was dabei herauskommt

| Du pushst…              | Entstehende Tags           |
| ----------------------- | -------------------------- |
| einen Commit auf `main` | `latest` und `sha-3f2a91c` |
| den Tag `v1.4.2`        | `v1.4.2` und `sha-3f2a91c` |

Der Tag `sha-…` bewegt sich nie. Mit ihm kommst du zurück, nicht mit `latest`. Warum, steht in [unserem Artikel zu diesem Tag](page:blog/latest-tag).

## Die drei klassischen Stolpersteine

**`denied: permission_denied`.** Entweder fehlt `packages: write`, oder das Image existiert schon und ist nicht mit dem Repository verknüpft. Dann füge das Repository in den Einstellungen des Pakets auf GitHub hinzu.

**`repository name must be lowercase`.** Deine Organisation enthält einen Großbuchstaben. `metadata-action` behebt das für dich; schreibst du den Image-Namen von Hand, passiert das nicht.

**Der Server kann das Image nicht herunterladen.** Ein Image ist standardmäßig privat. Erstelle ein Token nur mit dem Recht `read:packages` und melde den Server an:

```bash
docker login ghcr.io -u dein-konto
```

## Ein ARM-Server?

Ergänze im letzten Schritt `platforms: linux/amd64,linux/arm64` und vor buildx `docker/setup-qemu-action@v4`. Der Build dauert dann länger, also nur, wenn du es brauchst.

## Und das Deployment?

Das Image ist fertig, aber niemand hat deinem Server Bescheid gesagt. Du kannst einen SSH-Schritt ergänzen, musst GitHub dafür aber einen Schlüssel anvertrauen. [Dieser Artikel](page:blog/ssh-to-deploy) erklärt, wann das zum Problem wird.

Mit Vercio schickt GitHub am Ende des Builds einen Webhook. Vercio lädt das Image, startet es, prüft, ob es gesund ist, und holt bei Bedarf das alte zurück. Den Webhook kann es für dich anlegen, und wenn GitHub deinen Server nicht erreicht, überwacht es die Registry selbst. Los geht es mit [deiner ersten Anwendung](page:docs/new-app).
