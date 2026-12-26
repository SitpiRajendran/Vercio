# Installer Vercio

## Installer Vercio

Il vous faut un serveur avec Docker (et le plugin Compose), ainsi qu'un reverse proxy pour le HTTPS.

**1. Installez Vercio**

```sh
mkdir vercio && cd vercio
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
sh install.sh
```

Le script demande l'adresse publique de Vercio, génère les secrets dans `.env` et démarre Vercio sur `127.0.0.1:9000`.

<details>
<summary>Sans curl</summary>

Avec wget, remplacez les deux lignes `curl` par :

```sh
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

Sans curl ni wget, laissez Docker les télécharger :

```sh
docker run --rm -v "$PWD:/w" -w /w alpine:3.20 wget \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

Vous pouvez aussi copier [`docker-compose.yml`](../../docker-compose.yml) et [`.env.example`](../../.env.example) à la main, enregistrer le second sous le nom `.env`, le remplir, puis lancer `docker compose up -d`.

</details>

**2. Faites pointer votre reverse proxy** vers `127.0.0.1:9000`. Il doit laisser passer les WebSockets (terminal) et ne pas mettre les réponses en mémoire tampon (logs en direct).

<details>
<summary>Exemple avec nginx</summary>

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    server_name vercio.example.com;
    # listen 443 ssl; certificats…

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

**3. Ouvrez l'adresse publique** et créez le compte administrateur avec le code d'installation affiché par le script.

**4. Déployez votre premier projet** : connectez GitLab ou GitHub dans **Paramètres → Code et images**, cliquez sur **Nouveau projet**, choisissez votre fichier Compose, puis **Déployer**.

> **Attention** : Vercio contrôle Docker, ce qui équivaut à un accès root au serveur. Ne l'exposez pas sans protection : placez-le de préférence derrière un VPN ou une liste d'IP autorisées. Conservez aussi une copie de `VERCIO_SECRET_KEY` (dans `.env`) hors du serveur.
