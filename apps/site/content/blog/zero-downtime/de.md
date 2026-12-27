---
slug: docker-compose-ohne-ausfall
title: Eine Website mit Docker Compose ohne Ausfall aktualisieren
description: docker compose up stoppt die alte Version, bevor die neue startet. Was mit Traefik möglich ist, was wir gemessen haben und wann du es lassen solltest.
date: 2027-02-08
---

Du startest `docker compose up -d`, und ein paar Sekunden lang sehen deine Besucher einen Fehler 502. So arbeitet Compose normalerweise: Es stoppt den alten Container und startet dann den neuen. Geht das besser, ohne gleich zu Kubernetes zu wechseln?

## Erst messen

Ein Ausfall von 3 Sekunden um 6 Uhr morgens stört oft niemanden. Miss deinen eigenen während eines Updates, bevor du weitere Teile einbaust:

```bash
while true; do
  curl -s -o /dev/null -w '%{time_total}s %{http_code}\n' https://meine-seite.de/health
  sleep 0.2
done
```

Geht die meiste Zeit für den Start der Anwendung drauf, solltest du zuerst dort ansetzen.

## Das Prinzip

Zwei Versionen müssen kurz nebeneinander laufen, hinter einem Reverse Proxy, der weiß, mit welcher er sprechen soll:

1. die neue Version neben der alten starten;
2. warten, bis sie gesund ist;
3. die alte stoppen.

## Mit Compose und Traefik

Dein Dienst darf weder einen `container_name` noch einen auf dem Server veröffentlichten Port haben: Zwei Container können sich so etwas nicht teilen. Die Besucher empfängt Traefik. Ein [Healthcheck](page:blog/healthcheck) ist Pflicht.

```bash
docker compose pull web
alt=$(docker compose ps -q web)
docker compose up -d --no-deps --no-recreate --scale web=2 --wait web
docker stop "$alt" && docker rm "$alt"
docker compose up -d --no-deps --no-recreate --scale web=1 web
```

## Was wir gemessen haben

Wir haben während dieser Umschaltung 250 Anfragen geschickt, mit Traefik v3.6 und einem kleinen Webserver. Ergebnis: 248 richtige Antworten, ein Fehler 502 und eine Zeitüberschreitung.

Das ist viel besser als ein harter Ausfall, aber nicht null. Im Moment des Stopps schickt Traefik noch ein oder zwei Anfragen an den alten Container. Um diesen Rest zu verkleinern, muss die Anwendung bei `SIGTERM` laufende Anfragen zu Ende bringen, und der Proxy kann fehlgeschlagene wiederholen.

## Wann du es lassen solltest

- **Bei einer Datenbank.** Zwei PostgreSQL dürfen nie in dasselbe Volume schreiben. Ein kurzer Ausfall ist hier die richtige Antwort.
- **Bei einer Migration, die die alte Version bricht.** Benennst du eine Spalte um, stürzt der alte Code während der Umschaltung ab. Füge zuerst die neue Spalte hinzu und entferne die alte erst mit einer späteren Veröffentlichung.
- **Bei einer geplanten Aufgabe.** Laufen zwei davon, bekommen deine Kunden dieselbe E-Mail doppelt.

## Mit Vercio

Vercio bietet ein Update ohne Ausfall, das du pro Dienst einschaltest. Ein kleines nginx-Relais behält den Port, die neue Version startet daneben, und die alte stoppt erst, wenn die neue gesund ist. Vercio sagt dir auch, wenn sich ein Dienst nicht dafür eignet, und warum.

Die Grenzen von oben gelten weiter: Kein Werkzeug macht zwei unverträgliche Versionen verträglich. Brauchst du mehrere Server, brauchst du einen Orchestrator, und das ist Vercio nicht. Andernfalls [sieh dir an, wie ein Deployment abläuft](page:docs/how-it-works).
