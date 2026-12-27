---
slug: docker-compose-depends-on
title: depends_on does not wait for your database to be ready
description: “Connection refused” at startup? depends_on only handles order. Here is how to wait for the database and run migrations with Docker Compose.
date: 2027-01-11
---

Your application starts, looks for the database, gets `connection refused` and stops. You start it again and it works. Yet `depends_on` is right there in the file.

## What depends_on really does

In its short form, `depends_on` guarantees one thing only: the database container is **started** before the application. PostgreSQL then needs a few seconds before it accepts connections, and Compose does not wait for them.

```yaml
depends_on:
  - db
```

## Wait until the database answers

You need a healthcheck on the database and the long form of `depends_on`:

```yaml
services:
  web:
    image: ghcr.io/my-org/my-site:latest
    depends_on:
      db:
        condition: service_healthy

  db:
    image: postgres:17
    environment:
      POSTGRES_USER: app
      POSTGRES_DB: app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U app -d app']
      interval: 5s
      retries: 10
```

Compose now waits for the database to be healthy before starting `web`. You will find other commands in our [healthcheck examples](page:blog/healthcheck).

## Run migrations at the right time

Migrations must run after the database and before the application. A service that runs once is enough:

```yaml
services:
  migrate:
    image: ghcr.io/my-org/my-site:latest
    command: npm run migrate
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    image: ghcr.io/my-org/my-site:latest
    depends_on:
      migrate:
        condition: service_completed_successfully
```

If the migration fails, `web` does not start. That is what you want.

## The three conditions

| Condition                        | Compose waits until the service…    |
| -------------------------------- | ----------------------------------- |
| `service_started`                | is started (this is the short form) |
| `service_healthy`                | passes its healthcheck              |
| `service_completed_successfully` | ends without an error               |

## The limit to know about

These conditions only apply during a `docker compose up`. If the database restarts at 3 a.m., or the whole server reboots, Docker starts the containers again without following that order.

So your application must know how to retry its connection. Most libraries have an option for it. Failing that, let it stop and add `restart: unless-stopped`: Docker will start it again until the database answers.

Forget about `sleep 10` in the start command, though. It is too long nine times out of ten, and too short on the day it matters.

## With Vercio

Vercio deploys your Compose file as it is, conditions included. A failing migration service makes the deployment fail, and the previous version is put back. Its container map also shows what starts after what. To prepare your file, follow the guide [Add an application](page:docs/new-app).

Reference: [startup order in the Docker documentation](https://docs.docker.com/compose/how-tos/startup-order/).
