---
slug: docker-bypasses-ufw
title: Your firewall does not protect your Docker ports
description: Docker publishes ports around ufw. How to check in one command, and how to close a database that is exposed without you knowing.
date: 2026-12-26
---

You turned on `ufw` and blocked everything except 22, 80 and 443. Your PostgreSQL database may still be reachable from anywhere. That is not a bug, it is how Docker normally works.

## What happens

When a container publishes a port, Docker writes its own network rules. Traffic to the container is redirected before it reaches the `ufw` rules. [Docker’s documentation says it plainly](https://docs.docker.com/engine/network/packet-filtering-firewalls/): Docker and ufw are incompatible on this point.

This one line in a Compose file is enough to expose a database:

```yaml
ports: ['5432:5432']
```

With no address in front, Docker listens on every interface of the server, the public one included.

## Check in one command

```bash
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Look for `0.0.0.0:` or `[::]:`. Whatever follows is open to the Internet, unless a firewall outside the server blocks it. `127.0.0.1:` means reachable from the server only.

## Close what should be closed

**Only other containers use the service.** Remove the `ports` section. Services in the same Compose project already reach each other by name.

**The service sits behind your reverse proxy.** Listen locally:

```yaml
ports: ['127.0.0.1:8080:3000']
```

**You only wanted to open the database from your laptop.** Use an SSH tunnel rather than a public port.

## With Vercio

Vercio draws a map of the ports of all your projects, and shows which ones are open to the Internet. No more reading files one by one. To look into a PostgreSQL database, it offers a table browser and an SQL console without opening a port.

The advice applies to Vercio too: its interface controls Docker. Keep it behind a VPN or an IP allowlist, as [the installation guide](page:docs/install) explains.
