---
slug: coolify-alternative
title: Vercio oder Coolify?
description: Coolify baut deine Images und regelt HTTPS. Vercio behält deine CI und deinen Proxy und bringt Compose-Projekte zur letzten fehlerfreien Version zurück.
updated: 2026-12-26
---

**Kurz gesagt.** Nimm Coolify, wenn du bei null anfängst und eine Plattform willst, die alles macht. Nimm Vercio, wenn du schon eine CI, einen Reverse Proxy und Compose-Dateien hast und sie ohne Risiko bereitstellen willst.

{{table:coolify}}

## Wähle Coolify, wenn…

- das Tool deine Images aus Git bauen soll;
- du keinen Reverse Proxy hast und automatische Zertifikate willst;
- du mehrere Server auf einem Bildschirm verwaltest;
- du einen Katalog startfertiger Anwendungen suchst.

## Wähle Vercio, wenn…

- deine CI auf GitLab oder GitHub deine Images schon baut;
- deine Projekte Compose-Dateien sind und du ein automatisches Rollback willst, wenn ein Deployment fehlschlägt. Laut der Dokumentation von Coolify gelten seine Rolling Updates nicht für Docker-Compose-Anwendungen;
- dein nginx, Traefik oder Caddy genau so bleiben soll, wie er ist;
- dir eine französische Oberfläche recht ist. Es ist vorerst die einzige Sprache.

## Kannst du vom einen zum anderen wechseln?

Ja, wenn deine Projekte Compose nutzen. Behalte die Datei, pushe deine Images aus deiner CI in eine Registry und lege dann das Projekt in Vercio an. Die Anleitung [Eine Anwendung hinzufügen](page:docs/new-app) erklärt jeden Schritt. Sichere vorher deine Volumes.

{{sources:coolify}}
