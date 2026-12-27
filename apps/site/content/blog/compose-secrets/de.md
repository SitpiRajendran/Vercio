---
slug: docker-compose-secrets
title: Wohin mit Passwörtern bei Docker Compose?
description: .env-Datei, Variablen oder Compose-Secrets: Was jede Methode wirklich schützt und wie kein Passwort in Git oder in einem Image landet.
date: 2027-01-18
---

`POSTGRES_PASSWORD: passwort123`, im Klartext in einer Compose-Datei, die dann auch noch in Git landet. Fast jeder hat das einmal gemacht. So geht es besser, ganz ohne Tresorsoftware für Konzerne.

## Wer kann was lesen?

| Methode                   | In Git?                             | Mit `docker inspect` sichtbar? |
| ------------------------- | ----------------------------------- | ------------------------------ |
| Klartext in `compose.yml` | Ja                                  | Ja                             |
| `.env` und `${VARIABLE}`  | Nein, wenn ignoriert                | Ja                             |
| `secrets` von Compose     | Nein, wenn die Datei ignoriert wird | Nein                           |

Wer auf dem Server Zugriff auf Docker hat, kann `docker inspect` ausführen. Er könnte aber auch gleich root werden. Die echte Gefahr liegt woanders: Git, Logs, Screenshots und Images.

## Das Minimum: eine .env-Datei

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD:?Passwort fehlt}
```

```bash
echo "DB_PASSWORD=$(openssl rand -hex 24)" >> .env
chmod 600 .env
echo ".env" >> .gitignore
```

Das `:?` macht den Unterschied. Ohne es wird eine vergessene Variable zum leeren Text, und der Container startet mit einer wackligen Konfiguration. Mit ihm bricht Compose ab und sagt dir, welche fehlt.

## Besser: Secrets in Compose

Compose kann ein Secret als Datei unter `/run/secrets` einhängen. In der Umgebung des Containers taucht es dann nicht mehr auf.

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_password

secrets:
  db_password:
    file: ./db_password.txt
```

Die offiziellen Images von PostgreSQL, MySQL und MariaDB akzeptieren solche Variablen mit der Endung `_FILE`. Deine eigene Anwendung muss die Datei selbst lesen können.

Täusch dich nicht: Auf dem Server liegt die Datei weiter im Klartext. Compose-Secrets verhindern versehentliche Lecks, sie verschlüsseln nichts.

## Die Falle bei Images

Ein Secret, das per `ARG` übergeben oder beim Build kopiert wird, bleibt im Image, auch wenn ein späterer Schritt es löscht. Mit `docker history` kann es jeder wieder auslesen. Für ein Token, das der Build braucht, nimm eine temporäre Einbindung:

```dockerfile
RUN --mount=type=secret,id=npm_token \
    NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

## Ein Passwort ist in Git gelandet

Ändere es sofort. Es in einem neuen Commit zu löschen reicht nicht, der Verlauf behält es. Den Verlauf umzuschreiben kommt danach, wenn dir daran liegt.

## Mit Vercio

Du schreibst `${DB_PASSWORD}` in die Compose-Datei und gibst den Wert in der Oberfläche ein. Vercio verschlüsselt ihn in seiner Datenbank und übergibt ihn beim Deployment. Alles hängt an einem Schlüssel, `VERCIO_SECRET_KEY`: [Bewahre eine Kopie außerhalb des Servers auf](page:docs/data).

Mehr dazu: [Secrets in der Compose-Dokumentation](https://docs.docker.com/compose/how-tos/use-secrets/).
