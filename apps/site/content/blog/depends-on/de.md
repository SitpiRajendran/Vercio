---
slug: docker-compose-depends-on
title: depends_on wartet nicht, bis deine Datenbank bereit ist
description: „Connection refused“ beim Start? depends_on regelt nur die Reihenfolge. So wartest du mit Docker Compose auf die Datenbank und startest Migrationen.
date: 2027-01-11
---

Deine Anwendung startet, sucht die Datenbank, bekommt `connection refused` und beendet sich. Beim zweiten Versuch klappt es. Dabei steht `depends_on` doch in der Datei.

## Was depends_on wirklich tut

In der Kurzform garantiert `depends_on` nur eines: Der Container der Datenbank wird vor dem der Anwendung **gestartet**. PostgreSQL braucht danach ein paar Sekunden, bis es Verbindungen annimmt, und darauf wartet Compose nicht.

```yaml
depends_on:
  - db
```

## Warten, bis die Datenbank antwortet

Du brauchst einen Healthcheck für die Datenbank und die Langform von `depends_on`:

```yaml
services:
  web:
    image: ghcr.io/meine-organisation/meine-seite:latest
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

Jetzt wartet Compose, bis die Datenbank gesund ist, und startet erst dann `web`. Weitere Befehle findest du in unseren [Healthcheck-Beispielen](page:blog/healthcheck).

## Migrationen im richtigen Moment

Migrationen müssen nach der Datenbank und vor der Anwendung laufen. Ein Dienst, der einmal ausgeführt wird, genügt:

```yaml
services:
  migrate:
    image: ghcr.io/meine-organisation/meine-seite:latest
    command: npm run migrate
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    image: ghcr.io/meine-organisation/meine-seite:latest
    depends_on:
      migrate:
        condition: service_completed_successfully
```

Scheitert die Migration, startet `web` nicht. Genau das willst du.

## Die drei Bedingungen

| Bedingung                        | Compose wartet, bis der Dienst…      |
| -------------------------------- | ------------------------------------ |
| `service_started`                | gestartet ist (das ist die Kurzform) |
| `service_healthy`                | seinen Healthcheck besteht           |
| `service_completed_successfully` | ohne Fehler beendet ist              |

## Die Grenze, die du kennen solltest

Diese Bedingungen gelten nur während eines `docker compose up`. Startet die Datenbank um 3 Uhr nachts neu oder gleich der ganze Server, bringt Docker die Container ohne diese Reihenfolge wieder hoch.

Deine Anwendung muss den Verbindungsaufbau also wiederholen können. Die meisten Bibliotheken haben dafür eine Option. Falls nicht, lass sie sich beenden und ergänze `restart: unless-stopped`: Docker startet sie neu, bis die Datenbank antwortet.

Vergiss dagegen `sleep 10` im Startbefehl. In neun von zehn Fällen ist das zu lang, und am entscheidenden Tag zu kurz.

## Mit Vercio

Vercio stellt deine Compose-Datei unverändert bereit, samt Bedingungen. Scheitert ein Migrationsdienst, scheitert das Deployment, und die vorherige Version kommt zurück. Die Container-Karte zeigt außerdem, was nach wem startet. Zur Vorbereitung deiner Datei hilft die Anleitung [Eine Anwendung hinzufügen](page:docs/new-app).

Referenz: [die Startreihenfolge in der Docker-Dokumentation](https://docs.docker.com/compose/how-tos/startup-order/).
