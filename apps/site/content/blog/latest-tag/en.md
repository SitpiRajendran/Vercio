---
slug: docker-latest-tag
title: The Docker latest tag does not mean “the latest version”
description: latest is a tag like any other, and it can change without warning. When to use it, and how to pin an image by its digest.
date: 2027-01-21
---

You run `docker compose up -d`, nothing happens, and your site stays on last month’s version. Yet the file says `latest`. Docker did not lie, the name of the tag is what misleads you.

## What latest really is

`latest` is the tag Docker uses when you do not give one. Nothing more. It points to whatever image someone published under that name, which may be old, a test, or meant for another branch.

And on your server, it means the last image you **downloaded**. `docker compose up` does not check whether a newer one exists. You have to ask:

```bash
docker compose pull && docker compose up -d
```

## Why it hurts in production

- **You do not know what is running.** Two servers on `latest` can have two different versions.
- **You cannot go back.** The tag has already moved, and the old image no longer has a name.
- **An update can arrive uninvited.** One routine `pull`, and you change major database version.

## Four ways to write it

| Written as                | What can change                    | What for                        |
| ------------------------- | ---------------------------------- | ------------------------------- |
| `postgres:latest`         | Everything, even the major version | A try on your own machine       |
| `postgres:17`             | The fixes of version 17            | Most services                   |
| `postgres:17.6`           | Only a rebuild of the image        | When every version matters      |
| `postgres@sha256:84962f…` | Nothing                            | Knowing exactly what is running |

A tag is a label that can be peeled off. The digest is computed from the content: if the image changes, so does the digest.

## Finding the digest of an image

For an image you already have:

```bash
docker inspect --format '{{index .RepoDigests 0}}' postgres:17
```

For the one currently published, without downloading anything:

```bash
docker buildx imagetools inspect postgres:17
```

If the two differ, a newer image is waiting for you.

## A simple rule for your own images

In your CI, publish two tags with every build: `latest` for convenience, and one that never moves, such as the commit number or `v1.4.2`. You deploy with the first and go back with the second.

Pinning has a downside: a frozen image no longer receives security fixes. You need a way to know when to move it, such as Renovate or a deployment tool.

## With Vercio

You keep `latest` in your file. When deploying, Vercio records the exact digest of each image, and that is what it runs. The history therefore always says what was running, and [the rollback](page:blog/automatic-rollback) finds the right image even if the tag has moved. [See a deployment in detail](page:docs/how-it-works).
