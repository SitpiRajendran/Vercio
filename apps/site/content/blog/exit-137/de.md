---
slug: docker-exit-code-137
title: Exit Code 137: Warum Docker deinen Container beendet hat
description: Code 137 heißt: Der Container wurde gewaltsam beendet, oft aus Speichermangel. So bestätigst du es, findest die Ursache und setzt eine Grenze.
date: 2027-02-01
---

`Exited (137)`. Keine Fehlermeldung, keine Spur in den Logs der Anwendung: Sie hatte keine Zeit mehr, etwas zu schreiben. Die Zahl selbst verrät aber schon viel.

## Was 137 bedeutet

137 ist 128 + 9. Der Prozess hat Signal 9 bekommen, `SIGKILL`, das sich nicht ablehnen lässt. Zwei Ursachen decken fast alle Fälle ab:

- **Speichermangel**: Linux hat den Prozess beendet, um den Rest zu schützen;
- **zu langsames Beenden**: Nach `docker stop` war die Anwendung nach 10 Sekunden noch da, und Docker hat nachgeholfen.

## Welche von beiden ist es?

```bash
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' mein-container
```

`true 137`: Es ist der Speicher. `false 137`: Sieh dir eher das Beenden an oder den Speicher des ganzen Servers. Im letzten Fall hinterlässt der Kernel eine Spur:

```bash
sudo journalctl -k | grep -i "killed process"
```

## Ursache Nr. 1: der Speicher

Sieh zuerst nach, was deine Container verbrauchen:

```bash
docker stats --no-stream
```

Ohne Grenze kann ein Container den gesamten Speicher des Servers belegen, und Linux sucht sich dann ein Opfer. Manchmal trifft es die Datenbank, die nichts dafür konnte. Eine Grenze hält das Problem beim Verursacher:

```yaml
services:
  web:
    image: ghcr.io/meine-organisation/meine-seite:latest
    mem_limit: 512m
    restart: unless-stopped
```

Miss den Verbrauch im Normalbetrieb und gib etwa 50 % Reserve dazu. Eine zu knappe Grenze erzeugt genau den Ausfall, den du vermeiden wolltest.

Manche Programme müssen ihre Grenze außerdem kennen:

| Programm | Einstellung                                                         |
| -------- | ------------------------------------------------------------------- |
| Node.js  | `NODE_OPTIONS=--max-old-space-size=384`                             |
| Java     | `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75`                         |
| Redis    | `--maxmemory 256mb --maxmemory-policy allkeys-lru`, für einen Cache |

Steigt der Verbrauch und sinkt nie wieder, hast du ein Speicherleck. Eine höhere Grenze verschiebt dann nur den nächsten Ausfall.

## Ursache Nr. 2: zu langsames Beenden

Bei `docker stop` bekommt die Anwendung `SIGTERM` und soll sich schließen. Oft sieht sie das Signal nie, weil eine Shell dazwischensitzt:

```dockerfile
# Die Shell bekommt das Signal, nicht node
CMD npm start

# node bekommt das Signal
CMD ["node", "server.js"]
```

Braucht deine Anwendung wirklich mehr Zeit, etwa um eine Aufgabe abzuschließen, gib sie ihr mit `stop_grace_period: 60s`.

## Mit Vercio

Vercio behält für jeden Container zehn Minuten Verlauf von Prozessor und Speicher und kann dich warnen, wenn er wiederholt ausgelastet ist. Wird ein Container beendet, nennt die Benachrichtigung den Speichermangel (OOM) als Grund: Du weißt, wo du suchen musst, bevor du ein Terminal öffnest. [Vercio im Alltag](page:docs/everyday).

Referenz: [Ressourcengrenzen in der Docker-Dokumentation](https://docs.docker.com/engine/containers/resource_constraints/).
