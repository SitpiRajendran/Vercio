---
slug: docker-compose-secrets
title: Where to keep passwords with Docker Compose
description: .env file, variables or Compose secrets: what each method really protects, and how to keep a password out of Git and out of your images.
date: 2027-01-18
---

`POSTGRES_PASSWORD: password123`, in plain text in a Compose file, itself pushed to Git. Almost everyone has done it once. Here is how to do better without installing an enterprise vault.

## Who can read what?

| Method                      | In Git?                    | Visible with `docker inspect`? |
| --------------------------- | -------------------------- | ------------------------------ |
| Plain text in `compose.yml` | Yes                        | Yes                            |
| `.env` and `${VARIABLE}`    | No, if ignored             | Yes                            |
| Compose `secrets`           | No, if the file is ignored | No                             |

Anyone with access to Docker on the server can run `docker inspect`. But they could also become root on the machine. The real danger is elsewhere: Git, logs, screenshots and images.

## The minimum: a .env file

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD:?missing password}
```

```bash
echo "DB_PASSWORD=$(openssl rand -hex 24)" >> .env
chmod 600 .env
echo ".env" >> .gitignore
```

The `:?` makes all the difference. Without it, a forgotten variable becomes an empty string and the container starts with a shaky configuration. With it, Compose stops and tells you which one is missing.

## Better: Compose secrets

Compose can mount a secret as a file, in `/run/secrets`. It no longer appears in the environment of the container.

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_password

secrets:
  db_password:
    file: ./db_password.txt
```

The official PostgreSQL, MySQL and MariaDB images accept these variables ending in `_FILE`. Your own application has to know how to read the file.

Make no mistake: the file is still in plain text on the server. Compose secrets prevent accidental leaks, they do not encrypt anything.

## The trap of images

A secret passed with `ARG` or copied during the build stays in the image, even if a later step deletes it. Anyone can read it back with `docker history`. For a token needed at build time, use a temporary mount:

```dockerfile
RUN --mount=type=secret,id=npm_token \
    NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

## A password ended up in Git

Change it right away. Deleting it in a new commit is not enough, the history keeps it. Rewriting the history comes later, if you care to.

## With Vercio

You write `${DB_PASSWORD}` in the Compose file and type the value in the interface. Vercio encrypts it in its database and passes it on at deployment time. Everything rests on one key, `VERCIO_SECRET_KEY`: [keep a copy of it outside the server](page:docs/data).

To go further: [secrets in the Compose documentation](https://docs.docker.com/compose/how-tos/use-secrets/).
