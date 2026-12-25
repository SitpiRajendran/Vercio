# Instalar Vercio

## Instalar Vercio

Necesitas un servidor con Docker (y el plugin Compose) y un proxy inverso para HTTPS.

**1. Instala**

```sh
mkdir vercio && cd vercio
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
sh install.sh
```

El script pide la dirección pública de Vercio, genera los secretos en `.env` e inicia Vercio en `127.0.0.1:9000`.

<details>
<summary>Sin curl</summary>

Con wget, sustituye las dos líneas de `curl` por:

```sh
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

Si no tienes ninguno de los dos, deja que Docker los descargue:

```sh
docker run --rm -v "$PWD:/w" -w /w alpine:3.20 wget \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

También puedes copiar [`docker-compose.yml`](../../docker-compose.yml) y [`.env.example`](../../.env.example) a mano, guardar el segundo como `.env`, rellenarlo y ejecutar `docker compose up -d`.

</details>

**2. Apunta tu proxy inverso** a `127.0.0.1:9000`. Debe dejar pasar los WebSockets (terminal) y no debe almacenar las respuestas en búfer (logs en directo).

<details>
<summary>Ejemplo con nginx</summary>

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    server_name vercio.example.com;
    # listen 443 ssl; certificados…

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

**3. Abre la dirección pública** y crea la cuenta de administrador con el código de instalación que muestra el script.

**4. Despliega tu primer proyecto**: conecta GitLab o GitHub en **Paramètres → Code et images** (Ajustes → Código e imágenes), haz clic en **Nouveau projet** (Nuevo proyecto), elige tu archivo Compose y pulsa **Déployer** (Desplegar).

> **Advertencia**: Vercio controla Docker, lo que equivale a tener acceso root al servidor. No lo expongas sin protección: lo ideal es mantenerlo detrás de una VPN o de una lista de IP autorizadas. Guarda también una copia de `VERCIO_SECRET_KEY` (en `.env`) fuera del servidor.
