---
slug: docker-exit-code-137
title: Exit code 137: why Docker killed your container
description: Code 137 means the container was stopped by force, often because it ran out of memory. How to confirm it, find the cause and set a limit.
date: 2027-02-01
---

`Exited (137)`. No error message, no trace in the application logs: it had no time to write any. The number itself already says a lot.

## What 137 means

137 is 128 + 9. The process received signal 9, `SIGKILL`, the one that cannot be refused. Two causes cover almost every case:

- **out of memory**: Linux killed the process to protect the rest;
- **a stop that took too long**: after `docker stop`, the application did not quit within 10 seconds, and Docker forced it.

## Finding out which one

```bash
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' my-container
```

`true 137`: it is memory. `false 137`: look at how it was stopped, or at the memory of the whole server. In that last case, the kernel keeps a trace:

```bash
sudo journalctl -k | grep -i "killed process"
```

## Cause no. 1: memory

First look at what your containers use:

```bash
docker stats --no-stream
```

Without a limit, a container can take all the memory of the server, and Linux then picks its victim. Sometimes it is the database, which had nothing to do with it. A limit keeps the problem with the culprit:

```yaml
services:
  web:
    image: ghcr.io/my-org/my-site:latest
    mem_limit: 512m
    restart: unless-stopped
```

Measure normal usage, then add some margin, around 50%. A limit that is too tight creates exactly the outage you wanted to avoid.

Some programs also need to know their limit:

| Program | Setting                                                         |
| ------- | --------------------------------------------------------------- |
| Node.js | `NODE_OPTIONS=--max-old-space-size=384`                         |
| Java    | `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75`                     |
| Redis   | `--maxmemory 256mb --maxmemory-policy allkeys-lru`, for a cache |

If usage climbs and never comes back down, you have a memory leak. Raising the limit only delays the next stop.

## Cause no. 2: a slow stop

On `docker stop`, the application receives `SIGTERM` and must shut down. Often it never sees it, because a shell sits in between:

```dockerfile
# The shell receives the signal, not node
CMD npm start

# node receives the signal
CMD ["node", "server.js"]
```

If your application really needs more time, to finish a task for instance, give it some with `stop_grace_period: 60s`.

## With Vercio

Vercio keeps ten minutes of CPU and memory history for each container, and can alert you when saturation repeats. When a container is killed, the notification says it ran out of memory (OOM): you know where to look before opening a terminal. [See everyday use](page:docs/everyday).

Reference: [resource limits in the Docker documentation](https://docs.docker.com/engine/containers/resource_constraints/).
