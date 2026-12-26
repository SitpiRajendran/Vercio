---
slug: docker-compose-rollback
title: Docker Compose hat kein Rollback. So bekommst du eines
description: Ein Healthcheck, die Option --wait und eine fixierte Version: das Rezept für automatisches Rollback mit Docker Compose, einfach erklärt.
date: 2026-12-26
---

`docker compose up -d` ersetzt den alten Container durch den neuen. Stürzt der neue ab, ist der alte nicht mehr da. Compose hat keinen Befehl zum Rückgängigmachen. Dieses Sicherheitsnetz musst du selbst bauen, und es besteht aus drei Teilen.

## 1. Festlegen, was „es funktioniert“ heißt

Ein gestarteter Container ist noch keine Anwendung, die antwortet. Der `healthcheck` macht den Unterschied:

```yaml
services:
  web:
    image: ghcr.io/meine-organisation/meine-seite:latest
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:3000/health']
      interval: 10s
      retries: 5
```

Teste eine echte Route, die das anspricht, was die Anwendung braucht. Prüfe, ob `wget` oder `curl` im Image vorhanden ist.

## 2. Auf das Ergebnis warten

```bash
docker compose up -d --wait --wait-timeout 120
```

Mit `--wait` schlägt der Befehl fehl, wenn ein Dienst nicht rechtzeitig „healthy“ ist. Dein Skript weiß endlich, ob das Deployment geklappt hat.

## 3. Wissen, wohin es zurückgeht

Hier scheitern viele Skripte. Steht in deiner Datei `latest`, gibt es „die vorherige Version“ nicht mehr: Der Tag zeigt schon auf das kaputte Image. Notiere dir vor dem Deployment den Digest des laufenden Images:

```bash
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/meine-organisation/meine-seite:latest
```

Geht etwas schief, starte Compose erneut mit diesem Digest anstelle des Tags.

## Was ein Rollback nicht repariert

Die Rückkehr zum alten Image macht keine Datenbankmigration rückgängig. Schreibe deine Migrationen so, dass die vorherige Version danach noch laufen kann: Füge zuerst die neue Spalte hinzu und lösche die alte eine Version später.

## Vercio nimmt dir alle drei Schritte ab

Vercio fixiert jedes Image über seinen Digest, führt `docker compose up --wait` aus und kehrt von selbst zur letzten fehlerfreien Version zurück, wenn ein Dienst nicht startet. Du kannst auch mit einem Klick eine ältere Version aus dem Verlauf wählen.

Es braucht nur eines von dir: den `healthcheck`. [So bereitest du deine Anwendung vor](page:docs/new-app).
