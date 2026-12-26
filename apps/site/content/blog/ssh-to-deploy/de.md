---
slug: deployment-ohne-ssh
title: Deployment per SSH klappt prima, bis es eines Tages nicht mehr klappt
description: git pull und docker compose up reichen lange aus. Fünf Anzeichen, dass dein Deployment-Skript ausgedient hat, und was an seine Stelle tritt.
date: 2026-12-26
---

```bash
ssh server 'cd meine-seite && docker compose pull && docker compose up -d'
```

Diese Zeile hat unzählige Websites online gebracht, und dafür muss sich niemand schämen. Wenn du ein einziges Projekt hast und nur du daran arbeitest, behalte sie. Hier erfährst du, ab wann sie dich teuer zu stehen kommt.

## Fünf Anzeichen, dass es Zeit für etwas Neues ist

1. **Niemand weiß, welche Version läuft.** Der Tag sagt `latest`, der Server ist drei Wochen im Rückstand, und um das herauszufinden, brauchst du ein Terminal.
2. **Für den Weg zurück durchsuchst du den Shell-Verlauf.** Natürlich mitten im Ausfall.
3. **Dein SSH-Schlüssel liegt in der CI.** Wer die Pipeline ändert, kann auf dem Server alles machen.
4. **Jemand aus dem Team will einen Dienst neu starten**, und du musst vollen Zugriff geben.
5. **Die Backups stecken in einem Cronjob**, den seit einem Jahr niemand angesehen hat.

## Warum nicht Kubernetes?

Weil du einen Server hast und keine Flotte. Kubernetes beantwortet Fragen, die du dir noch nicht stellst, und bringt neue mit.

## Der Mittelweg

Behalte deine Compose-Datei und deine CI. Ergänze nur, was dazwischen fehlt: einen Verlauf, eine Zustandsprüfung, einen Weg zurück, Rechte pro Person.

Genau dort sitzt Vercio. Deine CI baut das Image, Vercio stellt es bereit, wartet, bis es „healthy“ ist, und holt bei Bedarf das vorherige zurück. Deinen SSH-Schlüssel braucht es nicht: Es läuft auf dem Server, und die CI schickt ihm einen Webhook. Kann sie es nicht erreichen, überwacht Vercio die Registry selbst.

Und wenn du Vercio stoppst? Deine Websites laufen weiter. Deine Compose-Dateien gehören weiterhin dir.

[Vercio zu installieren](page:docs/install) braucht ein Skript und ein paar Zeilen Konfiguration für deinen Proxy.
