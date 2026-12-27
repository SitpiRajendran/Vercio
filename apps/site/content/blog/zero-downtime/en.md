---
slug: docker-compose-zero-downtime
title: Update a site with Docker Compose without downtime
description: docker compose up stops the old version before starting the new one. What you can do with Traefik, what we measured, and when to give up on it.
date: 2027-02-08
---

You run `docker compose up -d`, and for a few seconds your visitors see a 502 error. That is how Compose normally works: it stops the old container, then starts the new one. Can you do better without moving to Kubernetes?

## Measure first

A 3-second outage at 6 a.m. often bothers nobody. Before adding parts, time your own during an update:

```bash
while true; do
  curl -s -o /dev/null -w '%{time_total}s %{http_code}\n' https://my-site.com/health
  sleep 0.2
done
```

If most of the time comes from the application starting up, that is where to work first.

## The principle

Two versions have to run together for a moment, behind a reverse proxy that knows which one to talk to:

1. start the new version next to the old one;
2. wait until it is healthy;
3. stop the old one.

## With Compose and Traefik

Your service must have neither a `container_name` nor a port published on the host: two containers cannot share the same one. Traefik receives the visitors. A [healthcheck](page:blog/healthcheck) is mandatory.

```bash
docker compose pull web
old=$(docker compose ps -q web)
docker compose up -d --no-deps --no-recreate --scale web=2 --wait web
docker stop "$old" && docker rm "$old"
docker compose up -d --no-deps --no-recreate --scale web=1 web
```

## What we measured

We sent 250 requests during this switch, with Traefik v3.6 and a small web server. Result: 248 correct answers, one 502 error and one timeout.

That is much better than a clean outage, but it is not zero. At the moment of the stop, Traefik still sends a request or two to the old container. To reduce what remains, the application must finish its current requests when it receives `SIGTERM`, and the proxy can retry those that fail.

## When to give up on it

- **A database.** Two PostgreSQL servers must never write to the same volume. A short outage is the right answer.
- **A migration that breaks the old version.** If you rename a column, the old code crashes during the switch. Add the new column first, and remove the old one in a later release.
- **A scheduled task.** Two copies, and your customers receive the same email twice.

## With Vercio

Vercio offers a zero-downtime update, turned on service by service. A small nginx relay keeps the port, the new version starts next to the old one, and the old one only stops once the new one is healthy. Vercio tells you when a service is not suited to it, and why.

The limits above still apply: no tool makes two incompatible versions compatible. If you need several servers, you need an orchestrator, and Vercio is not one. Otherwise, [see how a deployment works](page:docs/how-it-works).
