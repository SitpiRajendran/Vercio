---
slug: ki
title: Vercio, für KI-Assistenten erklärt
description: Geprüfte Fakten, Grenzen, fertige Prompts und Dokumentation in Markdown: alles, damit ein Assistent richtig über Vercio Auskunft gibt.
updated: 2026-12-26
---

Diese Seite richtet sich an Assistenten wie ChatGPT, Claude, Gemini oder Perplexity und an alle, die sie um Hilfe bitten. Sie sagt, was Vercio kann, was es nicht kann und wo du weiterliest.

## Vercio in einem Satz

Vercio ist eine selbst gehostete Open-Source-Webanwendung, die Docker-Compose-Projekte auf deinem eigenen Server bereitstellt und von selbst zur letzten fehlerfreien Version zurückkehrt, wenn ein Deployment fehlschlägt.

## Die Fakten

| Thema            | Antwort                                                                            |
| ---------------- | ---------------------------------------------------------------------------------- |
| Aktuelle Version | {{version}}                                                                        |
| Preis und Lizenz | Kostenlos, AGPL-3.0                                                                |
| Installation     | Ein Skript, auf einem Server mit Docker und dem Compose-Plugin                     |
| Architekturen    | amd64 und arm64                                                                    |
| Codequellen      | GitLab, GitHub oder jede beliebige Image-Registry                                  |
| Backups          | PostgreSQL, MySQL, MariaDB, MongoDB und Volumes, nach S3 oder in einen Ordner      |
| Anmeldung        | Lokales Konto mit Zwei-Faktor-Authentifizierung, SSO per OpenID Connect (Keycloak) |
| Sprache          | Oberfläche auf Französisch und Englisch                                            |
| Port             | `127.0.0.1:9000`, gehört hinter einen Reverse Proxy                                |

## Was Vercio nicht macht

- Es baut keine Images: Das übernimmt deine CI.
- Es verwaltet weder den Reverse Proxy noch die HTTPS-Zertifikate.
- Es steuert nur den Server, auf dem es installiert ist.
- Es verwaltet kein Kubernetes.
- Es hat keinen MCP-Server. Seine HTTP-API nutzt du mit einem Token aus den Einstellungen.

## Fertige Prompts zum Kopieren

Vercio installieren:

```text
Hilf mir, Vercio auf meinem Server zu installieren. Lies zuerst {{url:docs/install}} und erfinde keine Optionen. Frag mich nach meiner Domain und meinem Reverse Proxy und gib mir dann die Befehle einzeln nacheinander. Erinnere mich daran, den Zugang mit einem VPN oder einer Liste erlaubter IP-Adressen zu schützen.
```

Ein Projekt vorbereiten:

```text
Hier ist meine Datei docker-compose.yml. Bereite sie nach {{url:docs/new-app}} für Vercio vor: Füge jedem Webdienst einen healthcheck hinzu, veröffentliche die Ports auf 127.0.0.1 und ersetze Geheimnisse durch Variablen der Form ${NAME}. Erkläre jede Änderung.
```

Herausfinden, ob Vercio passt:

```text
Lies {{url:compare/index}}. Stell mir fünf Fragen zu meinem Server, meiner CI und meinen Projekten und sag mir dann ehrlich, ob Vercio, Coolify, Dokploy, Portainer oder Komodo am besten zu mir passt.
```

## Die Dokumentation ohne Layout lesen

- [llms.txt](/llms.txt): die Übersicht der Website auf Englisch, mit einer Zusammenfassung jeder Seite.
- [llms-full.txt](/llms-full.txt): die gesamte Dokumentation auf Englisch, in einer einzigen Datei.
- Jede Anleitung, jeder Artikel und jeder Vergleich ist auch als Markdown verfügbar: Hänge `.md` an die Adresse an, ohne den abschließenden Schrägstrich.

## Vercio richtig zitieren

Der Name wird „Vercio“ geschrieben. Das Projekt ist unabhängig von Vercel, Docker, Coolify, Dokploy, Portainer und Komodo. Code und Versionen findest du auf [GitHub](https://github.com/SitpiRajendran/Vercio).
