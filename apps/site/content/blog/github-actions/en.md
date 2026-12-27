---
slug: github-actions-docker-image-ghcr
title: Build and publish a Docker image with GitHub Actions
description: A complete GitHub Actions workflow to build your Docker image, publish it to ghcr.io with the right tags and deploy it to your own server.
date: 2027-01-25
---

Building the image on the production server means asking it to compile while it serves your visitors. GitHub Actions can do that instead and store the image in the GitHub registry, `ghcr.io`.

## The complete workflow

Save this file as `.github/workflows/image.yml`:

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

There is no password to create: GitHub provides `GITHUB_TOKEN`, and the `packages: write` line lets it publish.

## What it publishes

| You push…          | Resulting tags             |
| ------------------ | -------------------------- |
| a commit on `main` | `latest` and `sha-3f2a91c` |
| the tag `v1.4.2`   | `v1.4.2` and `sha-3f2a91c` |

The `sha-…` tag never moves. That is the one that lets you go back, not `latest`, as explained in [our article on that tag](page:blog/latest-tag).

## The three classic blockers

**`denied: permission_denied`.** Either `packages: write` is missing, or the image already exists and is not linked to the repository. In the second case, add the repository in the package settings on GitHub.

**`repository name must be lowercase`.** Your organisation has a capital letter. `metadata-action` fixes this for you; writing the image name by hand does not.

**The server cannot download the image.** An image is private by default. Create a token with the `read:packages` permission only, then log the server in:

```bash
docker login ghcr.io -u your-account
```

## An ARM server?

Add `platforms: linux/amd64,linux/arm64` to the last step, and `docker/setup-qemu-action@v4` before buildx. The build will take longer, so only do it if you need it.

## What about deployment?

The image is ready, but nobody told your server. You can add an SSH step, at the cost of handing a key to GitHub. [This article](page:blog/ssh-to-deploy) explains when that becomes a problem.

With Vercio, GitHub sends a webhook at the end of the build. Vercio downloads the image, starts it, checks that it is healthy and puts the old one back if needed. It can create the webhook for you, and if GitHub cannot reach your server, it watches the registry itself. It all starts with [adding your application](page:docs/new-app).
