---
slug: docker-compose-healthcheck
title: Docker Compose Healthcheck: Beispiele zum Kopieren
description: Getestete Docker-Compose-Healthchecks für PostgreSQL, MySQL, Redis, Node.js und nginx, die richtigen Werte und Fehler, die sie nutzlos machen.
date: 2026-12-31
---

Ein Container mit dem Status „Up“ ist noch keine Anwendung, die antwortet. Docker weiß nur, dass der Prozess läuft. Der `healthcheck` bringt ihm die eigentliche Frage bei: Funktioniert es?

## Beispiele nach Dienst

**PostgreSQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'pg_isready -U app -d app']
  interval: 10s
  timeout: 5s
  retries: 5
```

**MySQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'mysqladmin ping -h 127.0.0.1 -p"$$MYSQL_ROOT_PASSWORD" --silent']
  interval: 10s
  retries: 5
  start_period: 30s
```

Das doppelte `$$` ist Absicht: Sonst ersetzt Compose die Variable, bevor der Container startet.

**Redis**

```yaml
healthcheck:
  test: ['CMD', 'redis-cli', 'ping']
  interval: 10s
```

**nginx oder jedes Image, das wget enthält**

```yaml
healthcheck:
  test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1/']
  interval: 10s
```

**Node.js, ohne curl oder wget**

```yaml
healthcheck:
  test:
    - CMD
    - node
    - -e
    - "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  interval: 10s
```

## Was bedeuten die Einstellungen?

| Einstellung    | Aufgabe                               | Standard |
| -------------- | ------------------------------------- | -------- |
| `interval`     | Zeit zwischen zwei Prüfungen          | 30 s     |
| `timeout`      | Danach zählt die Prüfung als Fehler   | 30 s     |
| `retries`      | Fehler in Folge bis `unhealthy`       | 3        |
| `start_period` | Startzeit, in der Fehler nicht zählen | 0 s      |

Mit den Standardwerten kann es über eine Minute dauern, bis ein defekter Dienst gemeldet wird. Ein `interval` von 10 Sekunden passt für die meisten Websites.

## Vier häufige Fehler

1. **`curl` in einem Image nutzen, das es nicht enthält.** Der Dienst gilt als `unhealthy`, obwohl es ihm gut geht. Teste den Befehl mit `docker compose exec`.
2. **`localhost` schreiben.** Je nach Image steht der Name für die IPv6-Adresse, während die Anwendung nur auf IPv4 lauscht. `127.0.0.1` erspart die Überraschung.
3. **Eine Seite prüfen, die immer antwortet.** Eine statische Startseite bleibt grün, wenn die Datenbank ausgefallen ist. Baue eine Route `/health`, die das Wesentliche prüft.
4. **Glauben, dass Docker einen `unhealthy` Dienst neu startet.** Das tut es nicht: `restart: always` reagiert nur, wenn der Prozess endet.

## Das Ergebnis lesen

```bash
docker inspect --format '{{json .State.Health}}' mein-container
```

Dort stehen die letzten Prüfungen, jeweils mit Fehlermeldung.

## Wofür du ihn danach brauchst

Ein Healthcheck nützt erst etwas, wenn ihn jemand liest. `docker compose up --wait` schlägt fehl, wenn ein Dienst nicht gesund ist. Das ermöglicht [ein automatisches Rollback](page:blog/automatic-rollback). Vercio verlässt sich bei jedem Deployment darauf: Wird die neue Version nicht gesund, holt es die vorherige zurück. Auf Wunsch meldet es dir auch, wenn ein Dienst `unhealthy` wird.

Die [Compose-Dokumentation](https://docs.docker.com/reference/compose-file/services/#healthcheck) beschreibt alle Optionen.
