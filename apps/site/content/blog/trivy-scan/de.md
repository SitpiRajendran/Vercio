---
slug: docker-image-scannen-trivy
title: Schwachstellen in Docker-Images mit Trivy finden
description: Prüfe ein Docker-Image mit einem Trivy-Befehl, sortiere die Ergebnisse ohne Panik und stoppe kritische Schwachstellen in deiner CI.
date: 2027-02-04
---

Dein Code ist aktuell. Aber das Image, das ihn transportiert, enthält auch ein System, Bibliotheken und Werkzeuge, die du nicht ausgesucht hast. Trivy, ein freies Werkzeug, vergleicht das alles mit bekannten Schwachstellen.

## Ein erster Scan, ganz ohne Installation

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image postgres:17
```

Der erste Lauf lädt die Schwachstellen-Datenbank, danach geht es dank des Volumes `trivy-cache` schneller. Beachte: Der Zugriff auf den Docker-Socket gibt viel Macht. Lege für den regelmäßigen Einsatz die Trivy-Version fest, statt `latest` zu nehmen.

## Zu viele Ergebnisse? Das ist normal

Ein gängiges Image kann Dutzende Zeilen ausgeben. Behalte nur die, bei denen du etwas tun kannst:

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed postgres:17
```

`--ignore-unfixed` blendet Schwachstellen ohne veröffentlichte Korrektur aus. Daran kannst du heute nichts ändern, außer das Image zu wechseln.

## Womit anfangen

1. **Kritisch, behebbar, in einem Dienst mit Internetzugang**: diese Woche, wenn nicht heute.
2. **Kritisch, behebbar, in einem internen Dienst**: beim nächsten Update.
3. **In einem Werkzeug, das nie läuft**, etwa einem Systempaket, das deine Anwendung nicht nutzt: im Auge behalten.

Eine Punktzahl misst, wie schwer die Schwachstelle ist, nicht wie gefährlich sie für dich ist. Ein Fehler in einem Bilddekoder betrifft dich anders, je nachdem, ob deine Besucher Fotos hochladen.

## Beheben, das Einfachste zuerst

- **Baue das Image neu** auf einer aktuellen Basis: `docker build --pull`. Das genügt oft.
- **Aktualisiere deine Abhängigkeiten**, wenn die Schwachstelle aus deiner `package.json` oder Ähnlichem stammt.
- **Nimm eine kleinere Basis**, etwa eine Variante mit `slim` oder `alpine`. Weniger Pakete, weniger Schwachstellen.

## In der CI blockieren

Mit `--exit-code 1` lässt Trivy den Job scheitern:

```bash
trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 ghcr.io/meine-organisation/meine-seite:latest
```

Beginne mit kritischen, behebbaren Schwachstellen. Eine Prüfung, die bei allem blockiert, ist nach einer Woche abgeschaltet. Um einen Einzelfall zu akzeptieren, schreibe seine Kennung mit Begründung in eine Datei `.trivyignore`.

## Die Grenze des Scans beim Build

Ein im Januar sauberes Image kann im März verwundbar sein, ohne dass sich ein Byte geändert hat: Es ist die Liste der bekannten Schwachstellen, die wächst. Prüfe deshalb auch regelmäßig, **was gerade läuft**.

## Mit Vercio

Vercio startet Trivy nach jedem Deployment und danach täglich für die Images im Betrieb. Du bekommst eine Nachricht bei einer neuen kritischen, behebbaren Schwachstelle, kannst ein Risiko befristet akzeptieren und, wenn du die Option einschaltest, das Deployment eines betroffenen Images verweigern. Bei postgres oder redis zeigt es auch, wann [ein neu gebautes Image](page:blog/latest-tag) bereitsteht. [So werden Images aktualisiert](page:docs/updating).

Dokumentation: [trivy.dev](https://trivy.dev/).
