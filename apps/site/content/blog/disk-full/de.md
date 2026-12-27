---
slug: docker-festplatte-voll
title: Docker hat deine Festplatte gefüllt: Was du gefahrlos löschst
description: „No space left on device“: Finde heraus, was Docker auf der Platte ablegt, schaffe Platz ohne Datenverlust und verhindere den nächsten Engpass.
date: 2027-01-04
---

`no space left on device`. Websites fallen aus, die Datenbank schreibt nicht mehr, und das Deployment, das alles retten sollte, scheitert ebenfalls. Hier ist die Reihenfolge, von sicher bis gefährlich.

## Den Verursacher finden

```bash
docker system df
```

Die Spalte `RECLAIMABLE` zeigt, was sich freigeben lässt. Vier Verdächtige tauchen immer wieder auf: alte Images, der Build-Cache, Volumes und Logs. Achtung, Logs stehen nicht in dieser Tabelle.

So wiegst du die Logs:

```bash
sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log | sort -h | tail'
```

## Gefahrlos Platz schaffen

**1. Der Build-Cache.** Er baut sich von selbst wieder auf, nur der nächste Build dauert länger.

```bash
docker builder prune
```

**2. Images, die kein Container nutzt.** Bei Bedarf werden sie neu heruntergeladen.

```bash
docker image prune -a
```

Unsicher? Wenn du alte Images für ein Rollback behältst, beschränke den Befehl auf die ältesten:

```bash
docker image prune -a --filter "until=720h"
```

**3. Eine riesige Log-Datei.** Leere sie, statt sie zu löschen: Docker hält die Datei offen, der Platz würde nicht frei.

```bash
sudo truncate -s 0 /var/lib/docker/containers/<id>/<id>-json.log
```

## Was du nicht in Panik starten solltest

```bash
docker system prune -a --volumes
```

Dieser Befehl wird oft empfohlen. Er löscht gestoppte Container und danach die anonymen Volumes, die niemand mehr nutzt. Eine Datenbank, die du „nur kurz zum Aufräumen“ gestoppt hast, kann dabei verschwinden. Meide auch `docker compose down -v`: Es löscht die Volumes des Projekts.

Liste zuerst die verwaisten Volumes auf und sieh nach, was darin liegt:

```bash
docker volume ls --filter dangling=true
```

## Warum es wieder passiert

Jedes Deployment lässt das alte Image auf der Platte. Bei einem Image von 500 MB und zwei Veröffentlichungen am Tag sind in einem Monat bis zu 30 GB voll. Drei Gewohnheiten genügen:

- begrenze die Größe der Logs in der Docker-Konfiguration;
- räume ungenutzte Images einmal pro Woche auf, mit einem Altersfilter;
- überwache die Platte, mit einer Warnung bei 80 %.

## Mit Vercio

Die Seite **Hôte** (Server) zeigt den freien Platz und was Docker belegt: Images, Container, Volumes, Cache. Du wählst aus, was wegkommt, und siehst dabei alle Details. Vercio kann dich auch [warnen](page:docs/everyday), wenn der Platz knapp wird, bevor die Datenbank stehen bleibt.

Und vor jedem großen Aufräumen: [Prüfe deine Backups](page:blog/test-your-backups).
