# Administration guide

Settings, accounts, SSO, backups and recovery. For a first installation, start with the [README](../README.md#get-started). For how Vercio works inside, troubleshooting and adding an application step by step, see the [operations guide](exploitation.md) (in French).

> The interface is available in English and French: each person chooses in their account menu. Menu names below are given in French, with their meaning.

- [Configuration](#configuration)
- [Everyday use](#everyday-use)
- [Accounts and roles](#accounts-and-roles), [SSO with Keycloak](#setting-up-sso-with-keycloak)
- [Backups](#backups), [restoring Vercio by hand](#restoring-vercio-by-hand-if-it-no-longer-starts)
- [Emergency access](#emergency-access)
- [Updating Vercio](#updating-vercio)

## Configuration

Installation settings are in the `.env` file next to `docker-compose.yml`. After a change: `docker compose up -d`. Everything else (Git providers, registries, SSO, notifications, backups) is set from the **Paramètres** (Settings) page.

| Variable                                              | Purpose                                                                 |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| `PUBLIC_URL`                                          | Public address of Vercio, for example `https://vercio.example.com`      |
| `VERCIO_SECRET_KEY`                                   | Key that encrypts stored secrets. **Keep a copy outside the server.**   |
| `DB_PASSWORD`                                         | Password of Vercio's own database                                       |
| `VERCIO_SETUP_CODE`                                   | Code asked when creating the first administrator account                |
| `TZ`                                                  | Time zone of scheduled backups (`Europe/Paris` by default)              |
| `TRUST_PROXY`                                         | Number of reverse proxies in front of Vercio (`1` by default)           |
| `VERCIO_ADMIN_USERNAME`, `VERCIO_ADMIN_PASSWORD`      | Create the first administrator at startup, without the setup page       |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | SSO login (optional; can also be set from the settings page, see below) |
| `OIDC_PROVIDER_NAME`                                  | Name shown on the SSO login button (`Keycloak` by default)              |
| `OIDC_ROLES_CLAIMS`                                   | Where roles are read in the SSO token (see below)                       |
| `VERCIO_LOCAL_AUTH`                                   | `false` to allow SSO only                                               |
| `VERCIO_TAG`                                          | Image version to run (`latest` by default)                              |
| `VERCIO_UPDATE_CHECK`                                 | `false` to stop checking GitHub for new versions                        |
| `VERCIO_VULN_SCAN`                                    | `false` to turn off vulnerability scanning of running images (Trivy)    |
| `VERCIO_TRIVY_DB_REPOSITORY`                          | Internal mirror of Trivy's vulnerability database, without internet     |
| `VERCIO_PORT`                                         | Local port Vercio listens on (`9000` by default)                        |

## Everyday use

1. **Paramètres → Code et images** (Settings → Code and images): connect GitLab or GitHub with a token. The matching image registry is added automatically.
2. **Nouveau projet** (New project): pick the repository and the Compose file, or paste it. Vercio finds the images built by your CI.
3. **Déployer** (Deploy) first shows what will change, then deploys the chosen version. The deployment log is shown live, then the container logs.
4. For automatic updates, add the webhook shown in the project's **Webhooks** tab (Vercio can create it for you on GitLab or GitHub). If GitLab or GitHub cannot reach Vercio (behind a VPN, on an internal network), turn on **Surveillance du registry** (registry watch) in the same tab instead: Vercio checks the followed images itself every 2 to 60 minutes and deploys new ones, with the same rules as a webhook.
5. Images Vercio does not build (postgres, redis, adminer…) are checked against their registry every 6 hours: when the same tag gets a new image (security fixes), the project shows **Nouvelle image** and **Déployer** downloads it. Newer versions (postgres 16 → 18) are listed on the **Mises à jour** page, along with the Docker engine version of the host. When Docker comes from Docker's official packages (apt or dnf, with systemd), **Mettre à jour Docker** upgrades it from there: the previous versions are reinstalled automatically if Docker or Vercio does not restart, and **Revenir à Docker X** rolls back later on demand.
6. **Sécurité** (project tab): Trivy scans every running image after each deployment and every day with the day's vulnerability database (system packages and application dependencies: npm, pip, Go, Java…). Each image says plainly what is known: no known vulnerability, the list with the fixed versions, _code not visible_ (a compiled front served by nginx: only its system is scanned), or _scan impossible_ with the reason. Vulnerabilities are grouped by package, and **Tout corriger** gives the update command and a prompt for an AI assistant, to use in the project's repository. Risks can be accepted per vulnerability for 1 to 12 months, critical fixable vulnerabilities are notified, and an environment can refuse to deploy an image that has one. Trivy runs in its own short-lived container (`aquasec/trivy`, pinned by digest) and downloads its database from mirror.gcr.io or ghcr.io.
7. **Paramètres → Accueil** (Settings → Home): choose what the home page banner shows and where. Four places, 16 statistics (critical vulnerabilities, projects online, outages, last deployment, projects never backed up, CPU, memory…), with a preview. The choice applies to every user.

## Accounts and roles

Administrators create accounts in **Paramètres → Utilisateurs** (Settings → Users). Everyone sets up two-factor authentication at their first login and receives 10 single-use recovery codes. Further authenticator apps and new recovery codes are managed from the account menu (« Double authentification »).

| Role              | Can…                                           |
| ----------------- | ---------------------------------------------- |
| `vercio-admin`    | do everything, including settings and accounts |
| `vercio-deployer` | deploy, restart, edit variables, read logs     |
| `vercio-viewer`   | read                                           |

### Setting up SSO with Keycloak

Local accounts and SSO work together: the login page offers both.

1. In your realm, create a confidential OpenID Connect client `vercio` with only the _Standard flow_:
   - _Valid redirect URIs_: `https://vercio.example.com/api/auth/oidc/callback`
   - _Valid post logout redirect URIs_: `https://vercio.example.com/connexion`
   - _Backchannel logout URL_: `https://vercio.example.com/api/auth/oidc/backchannel-logout` (with _Backchannel logout session required_)
   - _Advanced → Proof Key for Code Exchange_: `S256`
2. In the client's _Roles_ tab, create `vercio-admin`, `vercio-deployer` and `vercio-viewer`, and assign them to your users or groups. Without one of these roles, login is refused.
3. In Vercio, open Settings → « Connexion SSO », enter the realm address (for example `https://keycloak.example.com/realms/my-realm`), the client ID and secret, click « Tester », then « Enregistrer ». It applies at once, without a restart; the page also lists the addresses to copy into Keycloak.

   Alternatively, set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` in `.env` and run `docker compose up -d`. Variables in `.env` take precedence: the settings page then shows them read-only. Turning local accounts off (`VERCIO_LOCAL_AUTH=false`) is only possible from `.env`, so a mistake on the settings page never locks you out.

Roles are read again at each login. Vercio looks for them in the client roles, the realm roles and top-level groups (a `/vercio-admin` group grants the `vercio-admin` role; a subgroup such as `/team/vercio-admin` does not). `OIDC_ROLES_CLAIMS` changes where they are read from. If Keycloak uses a certificate from an internal authority, add it with a `docker-compose.override.yml` next to `docker-compose.yml`:

```yaml
services:
  vercio:
    environment:
      NODE_EXTRA_CA_CERTS: /etc/vercio/ca.pem
    volumes:
      - ./ca.pem:/etc/vercio/ca.pem:ro
```

### API tokens

An administrator creates a token in **Paramètres → API** (Settings → API), with a role (`vercio-deployer` or `vercio-viewer`) and an expiry. It is shown only once. A token reaches neither the administrator settings nor the accounts, and stops working if the account that created it is disabled.

```sh
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/projects
```

This list gives the identifier of each project and of its environments. To deploy, then follow the result (`status`):

```sh
curl -X POST -H "Authorization: Bearer $VERCIO_TOKEN" \
  https://vercio.example.com/api/projects/PROJECT/environments/ENVIRONMENT/deployments
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/deployments/DEPLOYMENT
```

This deploys the saved configuration. To redeploy the running version exactly as it is, add `-H 'Content-Type: application/json' -d '{"version":"current"}'` to the first command.

## Backups

Add a destination in **Paramètres → Sauvegardes** (Settings → Backups), an S3 bucket or a folder, then configure each project in its **Sauvegardes** tab. On the same settings page, also turn on the backup of Vercio itself.

When a project or an environment is deleted, its backups stay at the destination. They are listed at the bottom of that page, under « Sauvegardes sans projet » (Backups without a project): an administrator can download them, already decrypted, or delete them.

If you encrypt backups, write the passphrase down somewhere else: without it they cannot be read. To decrypt a file without Vercio:

```sh
docker run --rm -i -v "$PWD:/w" ghcr.io/sitpirajendran/vercio \
  node dist/cli.js decrypt-backup /w/db.sql.gz.enc /w/db.sql.gz
```

### Backup before deployment and restore test

Two options in the **Sauvegardes** (Backups) tab of a project, on by default for a new configuration:

- **Avant chaque déploiement** (Before each deployment): running databases are backed up right before the version changes. If this backup fails, the deployment is cancelled and nothing is replaced. To return to an older version, **Revenir à ce commit** (Go back to this commit) brings back its images and its Compose file. The current variables are kept; if they have changed since, **Revenir avec les anciennes variables** (Roll back with the old variables) brings back the old ones too. An administrator can also tick **Remettre aussi les données de cette version** (Also restore the data from this version): the current state is backed up, then the databases are replaced. Whatever was written since is gone from the databases. Volumes do not change.
- **Tester la restauration chaque semaine** (Test the restore every week): after a scheduled backup, each database is restored into a throwaway container, with no network, from the same image. Vercio counts the tables and rows and shows how long it took. Volume archives are read in full, not restored. A failure sends the failed backup notification. Allow room for a copy of your databases during the test.

### Restoring Vercio by hand (if it no longer starts)

Download the Vercio backup (the file is already decrypted), then, with the same `VERCIO_SECRET_KEY` in `.env`:

```sh
docker compose stop vercio
(echo 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; gunzip -c vercio-YYYY-MM-DD-vercio.sql.gz) \
  | docker compose exec -T db psql -v ON_ERROR_STOP=1 --single-transaction -U vercio vercio
docker compose start vercio
```

The first line empties the database so that the backup is restored exactly, even if it was made by an older version; Vercio upgrades it when it starts. Everything happens in one transaction: if the import fails, the database is left as it was.

## Emergency access

When two-factor authentication is turned on, Vercio gives 10 single-use recovery codes: keep them in a password manager or on paper. On the sign-in page, « Utiliser un code de secours » accepts one instead of the authenticator code. New codes can be generated from the account menu (« Double authentification »).

If an administrator loses their phone, password and recovery codes, another administrator can reset them. Otherwise, from the server (anyone who can run this already controls the server, so it adds no risk):

```sh
docker compose exec vercio node dist/cli.js reset-totp <username>
docker compose exec vercio node dist/cli.js reset-password <username>
```

If every authenticator code is refused, check the server clock first: codes are only valid for about 30 seconds, so a clock off by a minute rejects them all. When update checks are on, Vercio measures the gap with GitHub's clock, compensates it for authenticator codes and shows it in Settings → « Pour les nerds ». `timedatectl` should show `System clock synchronized: yes`; otherwise enable NTP (`sudo timedatectl set-ntp true`) and make sure outbound UDP port 123 is allowed. After too many refused codes the account is locked for 15 minutes; `docker compose restart vercio` lifts the lock.

## Updating Vercio

When a new version is published, Vercio shows it at the bottom of the sidebar. An administrator can update from there in one click: Vercio backs up its database first (to the Vercio backup destination if one is set, otherwise to its data folder), restarts on the new version, and goes back to the previous one if the new one does not start. Your sites keep running during the update.

PostgreSQL, the database of Vercio itself, gets its fixes separately: Settings → « Pour les nerds » → « Mettre à jour la base ». Vercio backs up its database, downloads the latest image of the same tag (`postgres:17`), then stops for about a minute while the database restarts. If the new image does not work, the previous one is put back. The major version never changes this way: moving from 17 to 18 is still done by hand, with an export and an import. The button needs the database to be in the same Compose project as Vercio, as in the provided `docker-compose.yml`, with the official `postgres` image.

To update by hand instead:

```sh
docker compose pull && docker compose up -d
```

Images are published to `ghcr.io/sitpirajendran/vercio` (amd64 and arm64). To stay on a given version, set for example `VERCIO_TAG=v0.2.8` in `.env`. What changed in each version is listed in the [changelog](../CHANGELOG.md) and on the [releases page](https://github.com/SitpiRajendran/Vercio/releases).
