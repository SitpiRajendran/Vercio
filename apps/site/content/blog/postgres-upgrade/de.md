---
slug: postgresql-upgrade-docker
title: Upgrade auf PostgreSQL 18 in Docker ohne Datenverlust
description: Den Tag postgres:17 durch postgres:18 zu ersetzen reicht nicht. Der ganze Weg mit Docker Compose: Export, neues Volume, Import und Kontrolle.
date: 2027-01-07
---

Du ersetzt `postgres:17` durch `postgres:18`, startest neu, und die Datenbank weigert sich. Das ist normal, und deine Daten sind noch da. PostgreSQL kann die Dateien einer anderen Hauptversion nicht lesen.

## Was sich mit PostgreSQL 18 ändert

Das offizielle Image hat außerdem sein Datenverzeichnis verschoben. Das Volume wird jetzt eine Ebene höher eingehängt:

| Version       | Einzuhängendes Volume      |
| ------------- | -------------------------- |
| 17 und früher | `/var/lib/postgresql/data` |
| 18 und später | `/var/lib/postgresql`      |

Behältst du den alten Pfad, stoppt das Image mit einer langen Meldung, die so beginnt: `Error: in 18+, these Docker images are configured to store database data in a format…`.

## Schritt für Schritt

Plane eine Unterbrechung ein: Stoppe die Anwendung, damit währenddessen niemand schreibt. Der Dienst heißt hier `db`, der Benutzer `app`.

**1. Aus der alten Version exportieren**

```bash
docker compose stop web
docker compose exec -T db pg_dumpall -U app > dump.sql
tail -n 3 dump.sql
```

Am Ende der Datei muss `PostgreSQL database cluster dump complete` stehen. Wenn nicht, ist der Export unvollständig: Hör hier auf.

**2. Image ändern und ein neues Volume nutzen**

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

Lass das alte Volume `pgdata` in der Datei stehen. Es ist deine Rückfahrkarte.

**3. Starten und importieren**

```bash
docker compose up -d --wait db
docker compose exec -T db psql -U app -d postgres < dump.sql
```

Zwei Fehler sind zu erwarten: `role "app" already exists` und `database "app" already exists`. Das Image hat beides gerade angelegt. Jeden anderen Fehler solltest du lesen.

**4. Statistiken neu berechnen**

```bash
docker compose exec -T db vacuumdb -U app --all --analyze-in-stages
```

Ohne sie können die ersten Abfragen sehr langsam sein.

**5. Prüfen und wieder öffnen**

Zähle die Zeilen einer Tabelle, die du kennst, und starte die Anwendung mit `docker compose up -d`.

## Der Weg zurück

Trage `postgres:17` und das alte Volume wieder ein und starte neu. In `pgdata` hat sich nichts geändert. Lösche es erst nach ein paar ruhigen Tagen und einem erfolgreichen Backup mit der neuen Version.

## Und pg_upgrade?

`pg_upgrade` ist bei großen Datenbanken viel schneller, weil es die Dateien weiterverwendet. Dafür braucht es die Programme beider Versionen im selben Container, und die liefert das offizielle Image nicht mit. Unterhalb von einigen Dutzend Gigabyte bleibt der Export der einfachste Weg.

## Mit Vercio

Vercio zeigt an, dass es eine neuere Version gibt, wechselt aber nie von selbst die Hauptversion. Starte vorher ein [Backup des Projekts](page:docs/backups). Danach kannst du deine Daten im Tabellen-Browser prüfen, ohne einen Port zu öffnen.

Einzelheiten zum neuen Verzeichnis stehen auf der [Seite des offiziellen Images](https://hub.docker.com/_/postgres).
