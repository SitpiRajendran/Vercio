---
slug: docker-log-rotation
title: Docker-Logs ein für alle Mal begrenzen
description: Standardmäßig bewahrt Docker Logs ohne Grenze auf. Die Einstellung für daemon.json oder Compose und der Schritt, den fast alle vergessen.
date: 2027-01-28
---

Ein gesprächiger Container kann pro Woche mehrere Gigabyte Logs schreiben. Standardmäßig hebt Docker alles in einer einzigen Datei auf, bis die Platte voll ist. Zwei Zeilen Konfiguration lösen das Problem.

## Die Einstellung für den ganzen Server

Öffne `/etc/docker/daemon.json` oder lege die Datei an:

```json
{
  "log-driver": "local",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

Jeder Container behält dann höchstens drei Dateien zu 10 MB. Die Werte gehören in Anführungszeichen, auch die Zahl 3. Prüfe die Datei vor dem Neustart, denn schon ein Komma zu viel verhindert, dass Docker startet:

```bash
sudo dockerd --validate --config-file /etc/docker/daemon.json
```

```bash
sudo systemctl restart docker
```

Dieser Neustart hält deine Container kurz an. Wähle eine ruhige Stunde.

## Der Schritt, den alle vergessen

Die neue Einstellung gilt nur für Container, die **danach erstellt** werden. Ein Neustart reicht nicht, du musst sie neu erstellen:

```bash
docker compose up -d --force-recreate
```

Zur Kontrolle:

```bash
docker inspect --format '{{json .HostConfig.LogConfig}}' mein-container
```

## Die Einstellung für einen einzelnen Dienst

Wenn du am Server nichts ändern darfst oder ein Dienst mehr redet als die anderen, setze die Grenze in der Compose-Datei:

```yaml
services:
  web:
    image: ghcr.io/meine-organisation/meine-seite:latest
    logging:
      driver: local
      options:
        max-size: 10m
        max-file: '3'
```

## local oder json-file?

| Treiber     | Standard? | Rotation ab Werk   | Gut zu wissen                      |
| ----------- | --------- | ------------------ | ---------------------------------- |
| `json-file` | Ja        | Keine              | Für viele externe Werkzeuge lesbar |
| `local`     | Nein      | 5 Dateien zu 20 MB | Kompakter, von Docker empfohlen    |

`docker logs` funktioniert mit beiden. Bleib bei `json-file` mit denselben Grenzen, wenn ein Sammler wie Promtail die Dateien direkt liest.

## Wie viel aufbewahren?

30 MB pro Dienst reichen bei einer kleinen Website oft für mehrere Tage. Musst du Logs länger behalten, etwa wegen einer gesetzlichen Pflicht, dann erhöhe nicht die Grenze: Schick sie auf einen anderen Server.

Denk auch an die Quelle. Eine Anwendung, die im Betrieb im `debug`-Modus läuft, füllt ihre 30 MB in einer Stunde, und der gesuchte Fehler ist weg.

Ist die Platte schon voll? Dann [schaffe zuerst gefahrlos Platz](page:blog/disk-full).

## Mit Vercio

Vercio zeigt die Logs jedes Containers live und respektiert die Einstellungen deiner Compose-Datei. Die Rotation ersetzt es nicht: Setze zuerst die Grenze. Die Warnung bei wenig Speicherplatz dient als Sicherheitsnetz, und [die Anleitung für den Alltag](page:docs/everyday) zeigt den Rest.

Referenz: [Logs konfigurieren in der Docker-Dokumentation](https://docs.docker.com/engine/logging/configure/).
