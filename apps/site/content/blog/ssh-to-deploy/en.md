---
slug: deploy-without-ssh
title: Deploying over SSH works fine, until the day it does not
description: git pull and docker compose up go a long way. Five signs that your deployment script has had its time, and what to use instead.
date: 2026-12-26
---

```bash
ssh server 'cd my-site && docker compose pull && docker compose up -d'
```

That line has put countless sites online, and there is nothing shameful about it. If you have a single project and nobody else touches it, keep it. Here is when it starts to cost you.

## Five signs it is time to change

1. **Nobody knows which version is running.** The tag says `latest`, the server is three weeks behind, and it takes a terminal to find out.
2. **Going back means searching your shell history.** In the middle of an outage, of course.
3. **Your SSH key lives in the CI.** Whoever edits the pipeline can do anything on the server.
4. **A colleague wants to restart a service** and you have to give them full access.
5. **Backups are in a cron job** nobody has looked at for a year.

## Why not Kubernetes?

Because you have a server, not a fleet. Kubernetes answers questions you are not asking yet, and brings new ones.

## The middle ground

Keep your Compose file and your CI. Only add what is missing between them: a history, a health check, a way back, permissions per person.

That is where Vercio sits. Your CI builds the image, Vercio deploys it, waits until it is healthy and puts the previous one back if needed. It does not need your SSH key: it runs on the server and your CI sends it a webhook. If the CI cannot reach it, Vercio watches the registry itself.

And if you stop Vercio? Your sites keep running. Your Compose files are still yours.

[Installing Vercio](page:docs/install) takes one script and a few lines of configuration for your proxy.
