---
slug: watchtower-alternative
title: Watchtower ist archiviert: Was kommt danach?
description: Das Repository von Watchtower ist seit Dezember 2025 schreibgeschützt. Die Alternativen, um deine Docker-Container zu aktualisieren, samt Grenzen.
date: 2027-01-14
---

Jahrelang hat Watchtower Container aktualisiert, während alle schliefen. Das offizielle Repository `containrrr/watchtower` ist [seit dem 17. Dezember 2025 archiviert](https://github.com/containrrr/watchtower). Es bekommt keine Korrekturen mehr, auch keine für die Sicherheit.

## Muss es sofort weg?

Deine Container bleiben nicht stehen. Aber Watchtower hat Zugriff auf den Docker-Socket und damit auf den ganzen Server. Ein so mächtiges Programm ohne Korrekturen zu behalten, ist keine gute Idee. Plane den Ersatz.

## Was Watchtower nicht konnte

Ein guter Moment für die Frage, ob stille Updates überhaupt zu dir passten. Watchtower tauschte das Image aus und machte weiter. Startete die neue Version nicht, hast du es von deinen Besuchern erfahren. Auch deine Compose-Dateien kannte es nicht: Es erstellte die Container einzeln neu.

## Die Möglichkeiten

| Bedarf                                          | Lösung                                              |
| ----------------------------------------------- | --------------------------------------------------- |
| Genau dasselbe Verhalten behalten               | Ein gepflegter Fork wie `nicholas-fedor/watchtower` |
| Benachrichtigt werden und selbst entscheiden    | Ein Benachrichtigungswerkzeug wie Diun              |
| Versionen in Git verfolgen, mit Prüfung         | Renovate oder Dependabot                            |
| Deployen, prüfen und bei Problemen zurückkehren | Ein Deployment-Werkzeug wie Vercio                  |

**Der Fork** macht am wenigsten Arbeit: Du änderst den Namen des Images. Prüfe, ob er noch aktiv ist, bevor du ihm deinen Server anvertraust.

**Renovate** passt sehr gut, wenn deine Compose-Dateien in Git liegen. Es eröffnet für jede neue Version einen Änderungsvorschlag, und du behältst den Verlauf.

## Automatisch aktualisieren oder nicht?

Das hängt vom Dienst ab.

- **Deine eigene Anwendung**: ja, wenn sie einen Healthcheck und einen Weg zurück hat.
- **Eine Korrektur im selben Tag**, etwa `postgres:17`, neu gebaut mit einer Schwachstelle weniger: ja, am besten zu einer selbst gewählten Uhrzeit.
- **Eine Hauptversion der Datenbank**: niemals. [Der Wechsel zu PostgreSQL 18](page:blog/postgres-upgrade) braucht einen Export und einen Import.

## Eine einfache Variante mit cron

Für einen kleinen Server reicht oft das hier:

```bash
cd /srv/meine-seite && docker compose pull --quiet && docker compose up -d --wait
```

Mit `--wait` schlägt der Befehl fehl, wenn ein Dienst nicht gesund ist. Lass dir dann eine Nachricht schicken, sonst hast du Watchtower nachgebaut.

## Was Vercio macht

Vercio überwacht die Registry oder bekommt einen Webhook von deiner CI, stellt das neue Image bereit, wartet, bis es gesund ist, und holt bei einem Fehler das vorherige zurück. Bei postgres, redis und anderen Images, die du nicht selbst baust, meldet es Korrekturen und überlässt dir den Zeitpunkt. Hinter deinem Rücken passiert nichts.

Es arbeitet pro Compose-Projekt, nicht mit allen Containern der Maschine. Suchst du ein unsichtbares Werkzeug, das alles aktualisiert, passt der Fork besser. Andernfalls [sieh dir an, wie es im Alltag funktioniert](page:docs/everyday).
