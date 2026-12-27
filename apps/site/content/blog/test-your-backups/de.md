---
slug: postgres-docker-backup
title: Ein nie wiederhergestelltes Backup ist kein Backup
description: PostgreSQL in Docker sichern, das Backup vom Server holen und vor allem wirklich wiederherstellen: die Methode in vier Befehlen.
date: 2026-12-26
---

Eine Datei `backup.sql.gz`, die jede Nacht entsteht, beruhigt. Sie kann aber auch seit drei Monaten leer sein. Der einzige Beweis ist eine Wiederherstellung.

## Kopiere kein Volume im laufenden Betrieb

Wer den Datenordner einer laufenden Datenbank kopiert, erhält oft eine inkonsistente Kopie. Nimm das Werkzeug der Datenbank:

```bash
docker compose exec -T db pg_dump -U app app | gzip > app-$(date +%F).sql.gz
```

Achtung, Falle: Schlägt `pg_dump` fehl, legt `gzip` trotzdem eine Datei an. Setze in einem Bash-Skript `set -o pipefail` an den Anfang, damit der Fehler ankommt.

## Hol es vom Server herunter

Ein Backup auf derselben Festplatte verschwindet mit ihr. Schick es in einen S3-Speicher oder auf eine andere Maschine. Wenn du es verschlüsselst, bewahre die Passphrase nicht auf diesem Server auf.

## Stell es wieder her, und zwar wirklich

Starte eine Wegwerf-Datenbank und spiele die Datei dort ein:

```bash
docker run --rm -d --name restore-test -e POSTGRES_PASSWORD=test postgres:17
```

```bash
gunzip -c app-2026-12-26.sql.gz | docker exec -i restore-test psql -v ON_ERROR_STOP=1 -U postgres
```

Fehler wegen einer unbekannten Rolle? Lege sie in der Testdatenbank an oder ergänze `--no-owner --no-acl` bei `pg_dump`. Zähle dann die Zeilen einer Tabelle, die du kennst, und entferne die Datenbank:

```bash
docker stop restore-test
```

Stell dir alle drei Monate eine Erinnerung. Notiere, wie lange es dauert: So lange dauert auch dein nächster echter Ausfall.

## Mit Vercio

Vercio plant Backups von PostgreSQL, MySQL, MariaDB, MongoDB und deinen Volumes, nach S3 oder in einen Ordner, auf Wunsch verschlüsselt. Die Wiederherstellung startest du in der Oberfläche.

Den Test übernimmt es auch: Jede Woche stellt es deine Datenbanken in einem Wegwerf-Container ohne Netzwerk wieder her, zählt Tabellen und Zeilen und hält die Dauer fest. Kommt eine Datenbank nicht zurück, wirst du benachrichtigt.

Denk auch daran, Vercio selbst zu sichern und `VERCIO_SECRET_KEY` außerhalb des Servers aufzubewahren. Alles dazu steht in [der Backup-Anleitung](page:docs/backups).
