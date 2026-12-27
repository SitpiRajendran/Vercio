---
slug: docker-compose-healthcheck
title: Docker Compose healthcheck examples, ready to copy
description: Tested Docker Compose healthchecks for PostgreSQL, MySQL, Redis, Node.js and nginx, the right settings, and the mistakes that make them useless.
date: 2026-12-31
---

A container that is “Up” is not an application that answers. Docker only knows the process is running. The `healthcheck` teaches it to ask the real question: does it work?

## Examples by service

**PostgreSQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'pg_isready -U app -d app']
  interval: 10s
  timeout: 5s
  retries: 5
```

**MySQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'mysqladmin ping -h 127.0.0.1 -p"$$MYSQL_ROOT_PASSWORD" --silent']
  interval: 10s
  retries: 5
  start_period: 30s
```

The double `$$` is intentional: without it, Compose replaces the variable before starting the container.

**Redis**

```yaml
healthcheck:
  test: ['CMD', 'redis-cli', 'ping']
  interval: 10s
```

**nginx, or any image that ships wget**

```yaml
healthcheck:
  test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1/']
  interval: 10s
```

**Node.js, without curl or wget**

```yaml
healthcheck:
  test:
    - CMD
    - node
    - -e
    - "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  interval: 10s
```

## What do the settings mean?

| Setting        | Role                                        | Default |
| -------------- | ------------------------------------------- | ------- |
| `interval`     | Time between two checks                     | 30s     |
| `timeout`      | Beyond it, the check counts as a failure    | 30s     |
| `retries`      | Failures in a row before `unhealthy`        | 3       |
| `start_period` | Startup time during which failures are fine | 0s      |

With the defaults, a broken service can take more than a minute to be reported. An `interval` of 10 seconds suits most sites.

## Four common mistakes

1. **Using `curl` in an image that does not have it.** The service is marked `unhealthy` although it is fine. Try the command with `docker compose exec`.
2. **Writing `localhost`.** Depending on the image, that name can mean the IPv6 address while the application only listens on IPv4. `127.0.0.1` avoids the surprise.
3. **Checking a page that always answers.** A static home page stays green when the database is down. Add a `/health` route that checks what matters.
4. **Believing Docker restarts an `unhealthy` service.** It does not: `restart: always` only reacts when the process stops.

## Reading the result

```bash
docker inspect --format '{{json .State.Health}}' my-container
```

It shows the latest checks, with the error message of each one.

## What it is good for next

A healthcheck becomes useful once something reads it. `docker compose up --wait` fails if a service is not healthy, which makes [an automatic rollback](page:blog/automatic-rollback) possible. Vercio relies on it at every deployment: if the new version does not become healthy, it puts the previous one back. It can also notify you when a service turns `unhealthy`.

The [Compose documentation](https://docs.docker.com/reference/compose-file/services/#healthcheck) describes every option.
