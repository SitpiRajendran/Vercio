---
slug: back-up-postgres-docker
title: A backup you never restored is not a backup
description: Back up PostgreSQL in Docker, get the file off the server and, above all, restore it for real: the method in four commands.
date: 2026-12-26
---

A `backup.sql.gz` file created every night feels safe. It may also have been empty for three months. The only proof is a restore.

## Do not copy a live volume

Copying the data folder of a running database often gives you an inconsistent copy. Use the database’s own tool:

```bash
docker compose exec -T db pg_dump -U app app | gzip > app-$(date +%F).sql.gz
```

Mind the trap: if `pg_dump` fails, `gzip` still creates a file. In a bash script, put `set -o pipefail` at the top so the error comes through.

## Get it off the server

A backup on the same disk dies with that disk. Send it to S3 storage or another machine. If you encrypt it, keep the passphrase somewhere other than this server.

## Restore it, for real

Start a throwaway database and replay the file into it:

```bash
docker run --rm -d --name restore-test -e POSTGRES_PASSWORD=test postgres:17
```

```bash
gunzip -c app-2026-12-26.sql.gz | docker exec -i restore-test psql -v ON_ERROR_STOP=1 -U postgres
```

Errors about an unknown role? Create it in the test database, or add `--no-owner --no-acl` to `pg_dump`. Then count the rows of a table you know well, and remove the database:

```bash
docker stop restore-test
```

Set a reminder every three months. Write down how long it takes: that is how long your next real outage will last.

## With Vercio

Vercio schedules backups of PostgreSQL, MySQL, MariaDB, MongoDB and your volumes, to S3 or a folder, encrypted if you ask. Restoring starts from the interface.

It also runs the test for you: every week, it restores your databases into a throwaway container with no network, counts tables and rows, and records how long it took. If a database does not come back, you are told.

Remember to back up Vercio itself, and to keep `VERCIO_SECRET_KEY` off the server. It is all in [the backup guide](page:docs/backups).
