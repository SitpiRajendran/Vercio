---
slug: docker-latest-tag
title: Der Docker-Tag latest heißt nicht „neueste Version“
description: latest ist ein Tag wie jeder andere und kann sich ohne Vorwarnung ändern. Wann er passt und wie du ein Image über seinen Digest festlegst.
date: 2027-01-21
---

Du startest `docker compose up -d`, nichts passiert, und deine Website bleibt auf dem Stand vom letzten Monat. Dabei steht `latest` in der Datei. Docker hat nicht gelogen, der Name des Tags führt in die Irre.

## Was latest wirklich ist

`latest` ist der Tag, den Docker nimmt, wenn du keinen angibst. Mehr nicht. Er zeigt auf das Image, das jemand unter diesem Namen veröffentlicht hat. Das kann alt sein, ein Test oder für einen anderen Branch gedacht.

Und auf deinem Server meint er das zuletzt **heruntergeladene** Image. `docker compose up` prüft nicht, ob es ein neueres gibt. Danach musst du fragen:

```bash
docker compose pull && docker compose up -d
```

## Warum das im Betrieb stört

- **Du weißt nicht, was läuft.** Zwei Server mit `latest` können zwei verschiedene Versionen haben.
- **Du kannst nicht zurück.** Der Tag ist schon weitergewandert, und das alte Image hat keinen Namen mehr.
- **Ein Update kann ungefragt kommen.** Ein `pull` aus Routine, und du wechselst die Hauptversion der Datenbank.

## Vier Schreibweisen im Vergleich

| Schreibweise              | Was sich ändern kann           | Wofür                          |
| ------------------------- | ------------------------------ | ------------------------------ |
| `postgres:latest`         | Alles, sogar die Hauptversion  | Ein Versuch am eigenen Rechner |
| `postgres:17`             | Die Korrekturen von Version 17 | Die meisten Dienste            |
| `postgres:17.6`           | Nur ein neuer Build des Images | Wenn jede Version zählt        |
| `postgres@sha256:84962f…` | Nichts                         | Genau wissen, was läuft        |

Ein Tag ist ein Etikett, das man abziehen kann. Der Digest wird aus dem Inhalt berechnet: Ändert sich das Image, ändert sich auch der Digest.

## Den Digest eines Images finden

Für ein Image, das du schon hast:

```bash
docker inspect --format '{{index .RepoDigests 0}}' postgres:17
```

Für das aktuell veröffentlichte, ohne etwas herunterzuladen:

```bash
docker buildx imagetools inspect postgres:17
```

Sind die beiden verschieden, wartet ein neueres Image auf dich.

## Eine einfache Regel für eigene Images

Veröffentliche in deiner CI bei jedem Build zwei Tags: `latest` aus Bequemlichkeit und einen, der sich nie bewegt, etwa die Commit-Nummer oder `v1.4.2`. Mit dem ersten deployst du, mit dem zweiten kehrst du zurück.

Das Festlegen hat eine Kehrseite: Ein eingefrorenes Image bekommt keine Sicherheitskorrekturen mehr. Du brauchst also etwas, das dir sagt, wann es weitergehen soll, etwa Renovate oder ein Deployment-Werkzeug.

## Mit Vercio

Du lässt `latest` in deiner Datei stehen. Beim Deployment notiert Vercio den genauen Digest jedes Images und startet genau dieses. Der Verlauf sagt also immer, was lief, und [das Rollback](page:blog/automatic-rollback) findet das richtige Image, auch wenn der Tag weitergewandert ist. [Ein Deployment im Detail](page:docs/how-it-works).
