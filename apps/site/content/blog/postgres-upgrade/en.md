---
slug: upgrade-postgresql-docker
title: Upgrade to PostgreSQL 18 in Docker without losing data
description: Changing the tag from postgres:17 to postgres:18 is not enough. The full method with Docker Compose: export, new volume, import and check.
date: 2027-01-07
---

You replace `postgres:17` with `postgres:18`, restart, and the database refuses to start. That is expected, and your data is still there. PostgreSQL cannot read the files of another major version.

## What changes with PostgreSQL 18

The official image also moved its data directory. The volume is now mounted one level higher:

| Version       | Volume to mount            |
| ------------- | -------------------------- |
| 17 and before | `/var/lib/postgresql/data` |
| 18 and after  | `/var/lib/postgresql`      |

If you keep the old path, the image stops with a long message starting with `Error: in 18+, these Docker images are configured to store database data in a format…`.

## The method, step by step

Plan some downtime: stop the application so nobody writes during the operation. Here the service is called `db` and the user `app`.

**1. Export from the old version**

```bash
docker compose stop web
docker compose exec -T db pg_dumpall -U app > dump.sql
tail -n 3 dump.sql
```

The end of the file must contain `PostgreSQL database cluster dump complete`. If not, the export is incomplete: stop there.

**2. Change the image and use a new volume**

```yaml
services:
  db:
    image: postgres:18
    volumes:
      - pgdata18:/var/lib/postgresql

volumes:
  pgdata:
  pgdata18:
```

Keep the old `pgdata` volume in the file. It is your way back.

**3. Start and import**

```bash
docker compose up -d --wait db
docker compose exec -T db psql -U app -d postgres < dump.sql
```

Two errors are expected: `role "app" already exists` and `database "app" already exists`. The image has just created them. Any other error deserves a read.

**4. Rebuild the statistics**

```bash
docker compose exec -T db vacuumdb -U app --all --analyze-in-stages
```

Without them, the first queries can be very slow.

**5. Check, then reopen**

Count the rows of a table you know, then bring the application back with `docker compose up -d`.

## Going back

Put `postgres:17` and the old volume back in the file, then restart. Nothing was changed in `pgdata`. Only delete it after a few quiet days, and one successful backup on the new version.

## What about pg_upgrade?

`pg_upgrade` is much faster on a large database because it reuses the files. It does need the programs of both versions in the same container, which the official image does not provide. Below a few tens of gigabytes, the export remains the simplest path.

## With Vercio

Vercio tells you that a newer version exists, but never changes the major version for you. Before the operation, run a [project backup](page:docs/backups). Afterwards, the table browser lets you check your data without opening a port.

For details on the new directory, see the [official image page](https://hub.docker.com/_/postgres).
