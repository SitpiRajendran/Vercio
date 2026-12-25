# Vercio installieren

## Vercio installieren

Du brauchst einen Server mit Docker (und dem Compose-Plugin) sowie einen Reverse Proxy für HTTPS.

**1. Installieren**

```sh
mkdir vercio && cd vercio
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
sh install.sh
```

Das Skript fragt nach der öffentlichen Adresse von Vercio, erzeugt die Geheimnisse in `.env` und startet Vercio auf `127.0.0.1:9000`.

<details>
<summary>Ohne curl</summary>

Mit wget ersetzt du die beiden `curl`-Zeilen durch:

```sh
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

Hast du keines von beiden, lass Docker die Dateien herunterladen:

```sh
docker run --rm -v "$PWD:/w" -w /w alpine:3.20 wget \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

Du kannst auch [`docker-compose.yml`](../../docker-compose.yml) und [`.env.example`](../../.env.example) von Hand kopieren, die zweite Datei als `.env` speichern, sie ausfüllen und dann `docker compose up -d` ausführen.

</details>

**2. Richte deinen Reverse Proxy** auf `127.0.0.1:9000`. Er muss WebSockets durchlassen (Terminal) und darf Antworten nicht puffern (Live-Logs).

<details>
<summary>Beispiel mit nginx</summary>

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    server_name vercio.example.com;
    # listen 443 ssl; Zertifikate…

    location / {
        proxy_pass http://127.0.0.1:9000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}
```

</details>

**3. Öffne die öffentliche Adresse** und erstelle das Administratorkonto mit dem Einrichtungscode, den das Skript ausgegeben hat.

**4. Stelle dein erstes Projekt bereit**: Verbinde GitLab oder GitHub unter **Paramètres → Code et images** (Einstellungen → Code und Images), klicke auf **Nouveau projet** (Neues Projekt), wähle deine Compose-Datei und dann **Déployer** (Bereitstellen).

> **Warnung**: Vercio steuert Docker, was einem Root-Zugriff auf den Server gleichkommt. Mach es nicht ungeschützt zugänglich: Am besten bleibt es hinter einem VPN oder einer Liste erlaubter IP-Adressen. Bewahre außerdem eine Kopie von `VERCIO_SECRET_KEY` (in `.env`) außerhalb des Servers auf.
