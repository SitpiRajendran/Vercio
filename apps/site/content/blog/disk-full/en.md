---
slug: docker-disk-full
title: Docker filled your disk: what you can safely delete
description: “No space left on device”: find what Docker keeps on disk, free space without losing data, and stop it from happening again.
date: 2027-01-04
---

`no space left on device`. Sites go down, the database refuses to write, and the deployment meant to fix it fails too. Here is the order to follow, from safest to most dangerous.

## Find the culprit

```bash
docker system df
```

The `RECLAIMABLE` column tells you what can be freed. Four suspects keep coming back: old images, build cache, volumes and logs. Note that logs do not appear in this table.

To weigh the logs:

```bash
sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log | sort -h | tail'
```

## Free space safely

**1. The build cache.** It rebuilds itself; the next build will only be slower.

```bash
docker builder prune
```

**2. Images no container uses.** They will be downloaded again if needed.

```bash
docker image prune -a
```

Not sure? If you keep old images to roll back, limit the command to the oldest ones:

```bash
docker image prune -a --filter "until=720h"
```

**3. One huge log file.** Empty it, do not delete it: Docker keeps the file open and the space would not be returned.

```bash
sudo truncate -s 0 /var/lib/docker/containers/<id>/<id>-json.log
```

## What not to run in a panic

```bash
docker system prune -a --volumes
```

This command is passed around a lot. It deletes stopped containers, then the anonymous volumes that are no longer in use. A database stopped “just to free some space” can go with them. Avoid `docker compose down -v` too, which erases the volumes of the project.

List orphan volumes first, and look at what they contain:

```bash
docker volume ls --filter dangling=true
```

## Why it comes back

Every deployment leaves the old image on disk. With a 500 MB image and two releases a day, you can fill up to 30 GB in a month. Three habits are enough:

- limit the size of logs in the Docker configuration;
- clean up unused images once a week, with an age filter;
- watch the disk, with an alert at 80%.

## With Vercio

The **Hôte** (host) page shows the space left and what Docker uses: images, containers, volumes, cache. You choose what goes, with the details in front of you. Vercio can also [warn you](page:docs/everyday) when the disk runs low, before the database stops.

And before any big clean-up, [check your backups](page:blog/test-your-backups).
