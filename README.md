<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/brand/vercio-logo-horizontal-dark.svg">
    <img src=".github/brand/vercio-logo-horizontal.svg" alt="Vercio" width="260">
  </picture>
</h1>

<p align="center">
  <strong>Push your code. Vercio puts it online, on your own server.</strong><br>
  Deployments, rollbacks, logs, backups and security for your Docker Compose projects, in one clear interface.
</p>

<p align="center">
  <a href="https://github.com/SitpiRajendran/Vercio/releases"><img src="https://img.shields.io/github/v/release/SitpiRajendran/Vercio?label=version" alt="Latest version"></a>
  <a href="https://github.com/SitpiRajendran/Vercio/actions/workflows/ci.yml"><img src="https://github.com/SitpiRajendran/Vercio/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
</p>

<p align="center">
  <a href="https://vercio.sitpi.pro/en/"><strong>Website</strong></a> ·
  <a href="#get-started"><strong>Get started</strong></a> ·
  <a href="#what-you-get">Features</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="CHANGELOG.md">What's new</a>
</p>

![Vercio home page: state of the server, and what needs you, from the most to the least urgent](.github/screenshots/accueil.png)

## Why Vercio?

You host a few websites or APIs on a server. SSH and scripts are getting old, and Kubernetes is far too much. Vercio sits right in between:

- **Ship without fear.** Every deployment is one click or one push. If it fails, Vercio goes back to the last healthy version by itself.
- **See everything.** What is running, what is failing, what is exposed to the Internet: all on one screen.
- **Keep what you have.** Your server, your Compose files, your GitLab or GitHub CI, your reverse proxy. Vercio plugs into them.
- **Stay in control.** Free, open source and self-hosted. If Vercio stops, your sites keep running.

## How it works

1. **You push code**, and your CI builds the image as it does today.
2. **Vercio deploys it**, automatically or when you click, and waits for the containers to be healthy.
3. **You follow it live**, and go back to a previous version in one click if you change your mind.

## What you get

| Feature                   | What it does for you                                                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🚀&nbsp;**Deployments**   | From GitLab, GitHub or any registry, by branch, by tag or after each build. Searchable history with the commit of each version, zero-downtime updates for services that allow it.                                                    |
| ⏪&nbsp;**Rollbacks**     | Automatic when a deployment fails, from the history the rest of the time. Images and Compose file come back together, with the old variables and your data too if you ask.                                                           |
| 📊&nbsp;**Monitoring**    | Health, CPU, memory, live logs and a terminal in the browser. A map shows the traffic between containers and every port Docker publishes on the server.                                                                              |
| 🛡️&nbsp;**Security**      | Running images scanned every day for known vulnerabilities, encrypted secrets, mandatory two-factor authentication, three roles, audit log, optional Keycloak SSO.                                                                   |
| 💾&nbsp;**Backups**       | PostgreSQL, MySQL, MariaDB, MongoDB and volumes, to S3 or a folder. Scheduled, before each deployment, encrypted on request, restored from the interface. Every week, Vercio test-restores your databases to prove the backup works. |
| 🗄️&nbsp;**Databases**     | Browse PostgreSQL tables and run SQL without opening a port. Connect an app to another project's database in one window, on a private network.                                                                                       |
| 🔄&nbsp;**Updates**       | Told when postgres, redis or Docker itself has a new version. Vercio itself updates in one click, with a backup first and an automatic way back.                                                                                     |
| 🔌&nbsp;**API**           | Deploy and read the state of your projects from a script, with tokens limited to a role.                                                                                                                                             |
| 🔔&nbsp;**Notifications** | Email, Microsoft Teams or webhook when something needs you.                                                                                                                                                                          |

<table>
  <tr>
    <td><img src=".github/screenshots/mise-a-jour.png" alt="Update followed live, then container logs"></td>
    <td><img src=".github/screenshots/projet.png" alt="Project page: containers and resources"></td>
  </tr>
  <tr>
    <td align="center">Follow each update live</td>
    <td align="center">Containers and resources of a project</td>
  </tr>
  <tr>
    <td><img src=".github/screenshots/carte.png" alt="Map of traffic between containers and open ports"></td>
    <td><img src=".github/screenshots/sauvegardes.png" alt="Backups of a project"></td>
  </tr>
  <tr>
    <td align="center">Who talks to whom, and what is exposed</td>
    <td align="center">Backups, ready to restore</td>
  </tr>
</table>

> **Good to know**: the interface is in English and French. Vercio does not build images and does not manage the reverse proxy or certificates.

## Get started

You need a server with Docker (and the Compose plugin), and a reverse proxy for HTTPS.

**1. Install**

```sh
mkdir vercio && cd vercio
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
sh install.sh
```

The script asks for the public address of Vercio, generates the secrets in `.env` and starts Vercio on `127.0.0.1:9000`.

<details>
<summary>Without curl</summary>

With wget, replace the two `curl` lines with:

```sh
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml
wget https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

With neither, let Docker download them:

```sh
docker run --rm -v "$PWD:/w" -w /w alpine:3.20 wget \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/docker-compose.yml \
  https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/install.sh
```

You can also copy [`docker-compose.yml`](docker-compose.yml) and [`.env.example`](.env.example) by hand, save the second one as `.env`, fill it in, then run `docker compose up -d`.

</details>

**2. Point your reverse proxy** to `127.0.0.1:9000`. It must let WebSockets through (terminal) and must not buffer responses (live logs).

<details>
<summary>Example with nginx</summary>

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    server_name vercio.example.com;
    # listen 443 ssl; certificates…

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

**3. Open the public address** and create the administrator account with the setup code printed by the script.

**4. Deploy your first project**: connect GitLab or GitHub in **Settings → Code and images**, click **New project**, pick your Compose file, then **Deploy**.

> **Warning**: Vercio controls Docker, which amounts to root access on the server. Do not expose it unprotected: ideally keep it behind a VPN or an IP allowlist. Also keep a copy of `VERCIO_SECRET_KEY` (in `.env`) outside the server.

## Documentation

| Guide                                                       | What you will find                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 📘 [**Operations guide**](docs/exploitation.md) (in French) | How Vercio works, where data is stored, what to do when it no longer responds, adding an application step by step   |
| ⚙️ [**Administration guide**](docs/administration.md)       | All settings, webhooks, accounts and roles, SSO with Keycloak, backups, restoring Vercio, emergency access, updates |
| 🆕 [**Changelog**](CHANGELOG.md)                            | What changed in each version                                                                                        |

The same guides are easier to read on [the website](https://vercio.sitpi.pro/en/docs/), in [English](docs/en), [French](docs/fr), [Spanish](docs/es) and [German](docs/de).

## Contributing

Bug reports, ideas and fixes are welcome: [open an issue](https://github.com/SitpiRajendran/Vercio/issues) or read [how to contribute](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE)
