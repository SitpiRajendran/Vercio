---
slug: docker-compose-rollback
title: Docker Compose has no rollback. Here is how to get one
description: A health check, the --wait option and a pinned version: the recipe for automatic rollback with Docker Compose, explained simply.
date: 2026-12-26
---

`docker compose up -d` replaces the old container with the new one. If the new one crashes, the old one is gone. Compose has no undo command. You have to build that safety net yourself, and it takes three pieces.

## 1. Say what “it works” means

A started container is not an application that answers. The `healthcheck` makes the difference:

```yaml
services:
  web:
    image: ghcr.io/my-organisation/my-site:latest
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:3000/health']
      interval: 10s
      retries: 5
```

Test a real route, one that touches what the application needs. Check that `wget` or `curl` exists in the image.

## 2. Wait for the verdict

```bash
docker compose up -d --wait --wait-timeout 120
```

With `--wait`, the command fails if a service is not healthy in time. Your script finally knows whether the deployment worked.

## 3. Know where to go back to

This is where many scripts fall short. If your file says `latest`, “the previous version” no longer exists: the tag already points to the broken image. Record the digest of the running image before you deploy:

```bash
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/my-organisation/my-site:latest
```

If it fails, run Compose again with that digest in place of the tag.

## What a rollback does not fix

Going back to the old image does not undo a database migration. Write migrations so that the previous version can still run afterwards: add the new column first, drop the old one a version later.

## Vercio does all three for you

Vercio pins every image by digest, runs `docker compose up --wait` and returns to the last healthy version by itself if a service does not start. You can also pick an older version from the history, in one click.

It only needs one thing from you: the `healthcheck`. [See how to prepare your application](page:docs/new-app).
