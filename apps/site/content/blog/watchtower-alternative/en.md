---
slug: watchtower-alternative
title: Watchtower is archived: what should you use instead?
description: The Watchtower repository has been read-only since December 2025. The alternatives for updating your Docker containers, and their limits.
date: 2027-01-14
---

For years, Watchtower updated containers while everyone slept. Its official repository, `containrrr/watchtower`, has been [archived since December 17, 2025](https://github.com/containrrr/watchtower). It will not receive any more fixes, security ones included.

## Should you remove it right away?

Your containers will not stop. But Watchtower has access to the Docker socket, and therefore to the whole server. Keeping such a powerful program without fixes is not a good idea. Plan its replacement.

## What Watchtower did not do

This is a good time to ask whether silent updates suited you at all. Watchtower replaced the image and moved on. If the new version did not start, you heard about it from your visitors. It did not know your Compose files either: it recreated containers one by one.

## The options

| Need                                             | Solution                                               |
| ------------------------------------------------ | ------------------------------------------------------ |
| Keep exactly the same behaviour                  | A maintained fork, such as `nicholas-fedor/watchtower` |
| Be notified and decide for yourself              | A notification tool, such as Diun                      |
| Track versions in Git, with a review             | Renovate or Dependabot                                 |
| Deploy, check, and go back when something breaks | A deployment tool, such as Vercio                      |

**The fork** takes the least effort: you change the image name. Check that it is still active before handing it your server.

**Renovate** is a great fit if your Compose files live in Git. It opens a change request for every new version, and you keep the history.

## Automatic updates, or not?

It depends on the service.

- **Your own application**: yes, if it has a healthcheck and a way back.
- **A fix for the same tag**, such as `postgres:17` rebuilt with one vulnerability fewer: yes, preferably at a time you choose.
- **A major database version**: never. [Upgrading to PostgreSQL 18](page:blog/postgres-upgrade) requires an export and an import.

## A simple version with cron

For a small server, this is often enough:

```bash
cd /srv/my-site && docker compose pull --quiet && docker compose up -d --wait
```

With `--wait`, the command fails if a service is not healthy. Send yourself a message when that happens, or you will have rebuilt Watchtower.

## What Vercio does

Vercio watches the registry or receives a webhook from your CI, deploys the new image, waits until it is healthy and puts the previous one back if it fails. For postgres, redis and other images you do not build, it reports the fixes and lets you pick the moment. It does nothing behind your back.

It works per Compose project, not on every container of the machine. If you want an invisible tool that updates everything, the fork is a better fit. Otherwise, [see how it works day to day](page:docs/everyday).
