---
slug: docker-log-rotation
title: Limit the size of Docker logs once and for all
description: By default, Docker keeps logs without any limit. The setting to put in daemon.json or in Compose, and the forgotten step that makes it apply.
date: 2027-01-28
---

A chatty container can write several gigabytes of logs a week. By default, Docker keeps all of them in a single file, until the disk is full. Two lines of configuration settle the matter.

## The setting for the whole server

Open `/etc/docker/daemon.json`, or create it:

```json
{
  "log-driver": "local",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

Each container then keeps at most three files of 10 MB. Values must be quoted, even the number 3. Check the file before restarting, because one stray comma prevents Docker from starting:

```bash
sudo dockerd --validate --config-file /etc/docker/daemon.json
```

```bash
sudo systemctl restart docker
```

This restart stops your containers for a moment. Do it at a quiet hour.

## The step everyone forgets

The new setting only applies to containers **created afterwards**. Restarting a container is not enough, you have to recreate it:

```bash
docker compose up -d --force-recreate
```

To check:

```bash
docker inspect --format '{{json .HostConfig.LogConfig}}' my-container
```

## The setting for a single service

If you cannot touch the server, or if one service talks more than the others, put the limit in the Compose file:

```yaml
services:
  web:
    image: ghcr.io/my-org/my-site:latest
    logging:
      driver: local
      options:
        max-size: 10m
        max-file: '3'
```

## local or json-file?

| Driver      | Default? | Built-in rotation | Good to know                        |
| ----------- | -------- | ----------------- | ----------------------------------- |
| `json-file` | Yes      | None              | Readable by many external tools     |
| `local`     | No       | 5 files of 20 MB  | More compact, recommended by Docker |

`docker logs` works with both. Keep `json-file`, with the same limits, if a collector such as Promtail reads the files directly.

## How much should you keep?

30 MB per service is often several days for a small site. If you must keep logs longer, for a legal requirement for instance, do not raise the limit: send them to another server.

Think about the source too. An application in `debug` mode in production fills its 30 MB in an hour, and the error you are looking for is gone.

Is the disk already full? Start by [freeing space safely](page:blog/disk-full).

## With Vercio

Vercio shows the logs of each container live and respects the settings in your Compose file. It does not replace rotation: set the limit first. Its low-disk alert acts as a safety net, and [the everyday guide](page:docs/everyday) shows where to find the rest.

Reference: [configuring logs in the Docker documentation](https://docs.docker.com/engine/logging/configure/).
