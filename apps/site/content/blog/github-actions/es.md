---
slug: github-actions-imagen-docker-ghcr
title: Construir y publicar una imagen Docker con GitHub Actions
description: Un workflow completo de GitHub Actions para construir tu imagen Docker, publicarla en ghcr.io con los tags correctos y desplegarla en tu servidor.
date: 2027-01-25
---

Construir la imagen en el servidor de producción es pedirle que compile mientras atiende a tus visitantes. GitHub Actions puede hacerlo en su lugar y guardar la imagen en el registry de GitHub, `ghcr.io`.

## El workflow completo

Guarda este archivo como `.github/workflows/image.yml`:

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

No hay que crear ninguna contraseña: GitHub proporciona `GITHUB_TOKEN`, y la línea `packages: write` le permite publicar.

## Qué publica

| Si subes…           | Tags que obtienes        |
| ------------------- | ------------------------ |
| un commit en `main` | `latest` y `sha-3f2a91c` |
| el tag `v1.4.2`     | `v1.4.2` y `sha-3f2a91c` |

El tag `sha-…` no se mueve nunca. Es el que te permite volver atrás, y no `latest`, como explica [nuestro artículo sobre ese tag](page:blog/latest-tag).

## Los tres bloqueos clásicos

**`denied: permission_denied`.** Falta `packages: write`, o la imagen ya existe y no está vinculada al repositorio. En el segundo caso, añade el repositorio en los ajustes del paquete, en GitHub.

**`repository name must be lowercase`.** Tu organización contiene una mayúscula. `metadata-action` lo corrige por ti; si escribes a mano el nombre de la imagen, no.

**El servidor no puede descargar la imagen.** Una imagen es privada por defecto. Crea un token solo con el permiso `read:packages` y conecta el servidor:

```bash
docker login ghcr.io -u tu-cuenta
```

## ¿Un servidor ARM?

Añade `platforms: linux/amd64,linux/arm64` al último paso y `docker/setup-qemu-action@v4` antes de buildx. El build tardará más: hazlo solo si lo necesitas.

## ¿Y el despliegue?

La imagen está lista, pero nadie ha avisado a tu servidor. Puedes añadir un paso SSH, a cambio de confiar una clave a GitHub. [Este artículo](page:blog/ssh-to-deploy) explica cuándo eso se vuelve un problema.

Con Vercio, GitHub envía un webhook al terminar el build. Vercio descarga la imagen, la inicia, comprueba que está sana y recupera la anterior si hace falta. Puede crear el webhook por ti y, si GitHub no puede llegar a tu servidor, vigila él mismo el registry. Todo empieza por [añadir tu aplicación](page:docs/new-app).
