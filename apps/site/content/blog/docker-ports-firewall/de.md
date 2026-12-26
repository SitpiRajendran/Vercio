---
slug: docker-umgeht-ufw
title: Deine Firewall schützt deine Docker-Ports nicht
description: Docker veröffentlicht Ports an ufw vorbei. So prüfst du es mit einem Befehl und schließt eine Datenbank, die unbemerkt offen im Netz steht.
date: 2026-12-26
---

Du hast `ufw` aktiviert und alles außer 22, 80 und 443 blockiert. Trotzdem ist deine PostgreSQL-Datenbank vielleicht von überall erreichbar. Das ist kein Bug, sondern das normale Verhalten von Docker.

## Was passiert

Wenn ein Container einen Port veröffentlicht, schreibt Docker eigene Netzwerkregeln. Der Verkehr zum Container wird umgeleitet, bevor er die Regeln von `ufw` erreicht. [Die Dokumentation von Docker sagt es deutlich](https://docs.docker.com/engine/network/packet-filtering-firewalls/): Docker und ufw sind in diesem Punkt nicht kompatibel.

Diese eine Zeile in einer Compose-Datei reicht aus, um eine Datenbank offenzulegen:

```yaml
ports: ['5432:5432']
```

Ohne Adresse davor lauscht Docker auf allen Schnittstellen des Servers, auch auf der öffentlichen.

## Mit einem Befehl prüfen

```bash
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Suche nach `0.0.0.0:` oder `[::]:`. Alles, was danach steht, ist zum Internet offen, sofern es keine Firewall außerhalb des Servers blockiert. `127.0.0.1:` heißt: nur vom Server aus erreichbar.

## Schließen, was geschlossen gehört

**Nur andere Container nutzen den Dienst.** Entferne den Abschnitt `ports`. Dienste im selben Compose-Projekt erreichen sich bereits über ihren Namen.

**Der Dienst läuft über deinen Reverse Proxy.** Lausche nur lokal:

```yaml
ports: ['127.0.0.1:8080:3000']
```

**Du wolltest die Datenbank nur von deinem Rechner aus öffnen.** Nimm einen SSH-Tunnel statt eines öffentlichen Ports.

## Und mit Vercio

Vercio zeigt auf einer Karte die Ports all deiner Projekte und welche davon zum Internet offen sind. Du musst deine Dateien nicht mehr einzeln durchgehen. Für den Blick in eine PostgreSQL-Datenbank bietet es einen Tabellenbrowser und eine SQL-Konsole, ohne einen Port zu öffnen.

Ein Rat gilt auch für Vercio: Seine Oberfläche steuert Docker. Lass sie hinter einem VPN oder einer Liste erlaubter IP-Adressen, wie es [die Installationsanleitung](page:docs/install) erklärt.
