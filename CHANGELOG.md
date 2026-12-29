# Changelog

All notable changes to Vercio are listed here. Versions follow [semantic versioning](https://semver.org).

## [Unreleased]

## [0.2.13] - 2026-12-29

### Added

- « Tout corriger », in the « Sécurité » tab of a project, gives the command that updates the vulnerable JavaScript packages (npm, pnpm or yarn) and a prompt for an AI assistant that covers the whole list: dependencies, system packages and third-party images.
- Settings → « Pour les nerds » has a button to look for a new version of Vercio and install it.
- « Mettre à jour la base », on the same page, installs the latest fixes of Vercio's own PostgreSQL without changing its major version: backup first, then a restart of about a minute, and the previous image comes back if the new one does not start.
- Settings → « Accueil » chooses the statistics of the home page banner and their place: 16 to choose from (critical vulnerabilities, projects online, outages, last deployment, projects never backed up, CPU, memory…), four places, with a preview.

### Changed

- Vulnerabilities are shown in a table, 10 per page, with one row per package: several vulnerabilities fixed by the same update are no longer listed one by one.
- The banner of the home page changes colour with the state of the server: turquoise when everything runs and is up to date, blue when updates are waiting, yellow when a container is stopped, orange for a project with a problem, red for several or when Docker does not answer, grey when everything is stopped.
- The gauges of the home page say what is left to do: « 6 · Projets avec des failles graves » and « 1 · Projet à mettre à jour », instead of the share of projects without a severe vulnerability or already up to date.
- The home page speaks in sentences: « Tous vos projets sont en ligne » with a check mark instead of 6/6, « Tous sauf Boutique » when one is missing, « Vos 6 projets tournent, avec 18 conteneurs ». Counts across the application no longer show « conteneur(s) ».
- « Accepter le risque » offers a list of reasons (not applicable, not used, not exposed…), and « Autre » to write your own.

### Fixed

- Vercio no longer offers its own installation in the list of Compose projects to take over: it would have stopped itself during the first deployment.
- « Activer live-restore » always failed with « Docker a refusé live-restore », even when Docker had accepted it: the check now asks the Docker engine of the server. In swarm mode, where live-restore is not supported, nothing is changed and the message says why.

## [0.2.12] - 2026-12-28

### Added

- The home page is now a dashboard: the state of the server at a glance (vulnerabilities, projects up to date, backups, disk), then « À faire », the list of what needs you, from the most to the least urgent, each with its button.
- When a new major version of PostgreSQL is out, « Préparer le passage » gives the steps and commands for your database: export, new volume, reload, way back.
- The home page shows the backups of the last 14 days, with their size and the ones that failed.

### Changed

- « Sécurité » and « Mises à jour » have their own pages in the menu, with a counter, visible to every role. The old links in Settings lead there.
- The projects on the home page show their vulnerabilities and available updates, and the ones with a problem come first.
- The logo in the application is the name alone.

## [0.2.11] - 2026-12-28

### Added

- The project page says when the saved configuration is not the running one, for example after a rollback or a failed deployment, and lists the differences. Administrators can go back to the running configuration in one click.
- Before a deployment, Vercio shows what will change, service by service, with the variables added, changed or removed, and warns when the same Compose file already failed. « Redéployer la version en ligne » redeploys exactly what is running.
- Warning when the Compose file uses variables that have no value, on the « Variables » tab, before a deployment and when creating a project.
- Deleting a project or an environment first lists what is deleted and what stays on the server (named volumes, backups). Backups of deleted projects can be downloaded or deleted in Settings → « Sauvegardes ».
- « Carte et ports » lists every port published by Docker on the server, including containers started outside Vercio.
- Automatic rollback after going live: when a service changed by the new version crashes, Vercio puts the previous version back. Three rules (at startup, right after going live, after several restarts), set for each environment in « Paramètres → Retour automatique ».
- The home page and the project page show the commits: the one online, the ones ready to deploy and the one that was refused, with the reason and a way back.
- The deployment window lets you pick the commit to deploy, with the list of changes updated for that choice.

### Changed

- Interface: denser layout, smaller corners and flat blocks, in the light and dark themes. Blue is kept for the button that puts a version online.
- Logs: errors and health checks are easier to tell apart, and can be filtered or downloaded.
- Variables: a single list to read and edit, shared and environment variables together, with the services that use each one and where it comes from. « Secret » is a checkbox, ticked by default for names such as `DB_PASSWORD` or `API_TOKEN`.
- Deployment history: each version shows what it changed (images, settings, variables). On a phone, one card per version.
- Going back to a version now keeps the current variables by default; a second button brings back the old ones. Automatic rollbacks still bring back the variables of the healthy version.

### Fixed

- A webhook or the registry watch no longer redeploys, again and again, a version that was just refused.

## [0.2.10] - 2026-12-27

### Added

- Variable history: each deployment keeps the variables it ran with (encrypted), shown on its page with the ones changed or removed since. Going back to a version now brings them back too, automatic rollbacks included. Deployments made before this version have no history: current values are used, and the log says so.
- Backup before each deployment (project → « Sauvegardes »): running databases are saved right before the version changes. If the backup fails, the deployment is cancelled and nothing is replaced. Administrators can then go back with the data as well, after typing the project name; the current state is saved first. If a database cannot be restored, or if the old version does not start, the current data is put back before the current version restarts. When that is not possible either, the message names the backup to restore.
- Restore tests: every week after a scheduled backup, or on demand, each database is restored into a throwaway container with no network, then its tables and rows are counted. Volume archives are read in full. The result, the duration and the log are shown in « Sauvegardes », and a failure is notified.
- API tokens (Settings → « API »): limited to the deployer or viewer role, with an expiry, revocable, stored as a hash.
- Interface in English, chosen in the account menu or on the sign-in page. It follows the browser language by default. Notifications and the command line stay in French.

### Fixed

- Restoring a MySQL 8 backup no longer fails with “Access to system schema 'mysql' is rejected”.

## [0.2.8] - 2026-12-27

### Changed

- New logo and colours, in the interface and the README.
- Interface redesigned with the new brand, in the light and dark themes: Funnel and Geist Mono fonts (served by Vercio, nothing loaded from outside), larger text, new sign-in page, menu and tabs.
- Accessibility: readable contrast in both themes, visible keyboard focus everywhere, « Aller au contenu » link, page titles, statuses told apart by shape and not only by colour, wide tables reachable with the keyboard, form errors announced, animations reduced when the system asks for it.

### Security

- Dependencies updated to fix the known vulnerabilities (Vite, undici, nodemailer, ws, fast-uri, glob, seroval…): `pnpm audit` reports none.

## [0.2.6] - 2026-12-25

### Added

- « Sécurité » tab on projects: every running image is scanned with Trivy (0.76.2, pinned by digest, in its own short-lived container) after each deployment and every day with the day's vulnerability database. System packages and application dependencies (npm `node_modules`, pip, Go, Java…) are covered; packages shipped with the base image (npm, corepack, yarn) are listed apart and never alert. Each image states what is known: « Aucune faille connue », the vulnerabilities with installed and fixed versions and a link, « code non visible » when only the system could be scanned (compiled front served by nginx: tip to keep the lockfile in the image), « Analyse impossible » with the reason, or an end-of-life system. Fixable-only filter, « Accepter le risque » for 1 to 12 months with a reason (audited), « Analyser maintenant ».
- Settings → « Sécurité »: every environment ranked by fixable critical and high vulnerabilities, with images not scanned or not visible.
- Notification type « Faille critique corrigeable », on by default for new channels: one message per environment and per new vulnerability.
- Optional per environment (off by default): refuse to deploy an image with a fixable critical vulnerability. Accepted risks and base-image tools do not block, nor does a scan that cannot run (noted in the deployment log).
- Behind a corporate proxy, Trivy gets the proxy settings and the internal certificate authority (`NODE_EXTRA_CA_CERTS`); `VERCIO_TRIVY_DB_REPOSITORY` points to an internal mirror of its database. `VERCIO_VULN_SCAN=false` turns scanning off.
- Updates for the images Vercio does not build (postgres, redis, adminer, Drizzle Gateway…): every 6 hours, or on demand in Settings → « Mises à jour », Vercio compares the image each service runs with its tag on the registry (a HEAD request, not counted by Docker Hub's pull limit; saved registry credentials are used for private ones). When the same tag was rebuilt (security fixes), the project shows « Nouvelle image » and « Mettre à jour » downloads it. Newer versions of the same shape are listed too (`postgres:16-alpine` → `18-alpine`, `16.4` → `16.16` or `18.7`, never betas), to choose by changing the tag in the Compose file.
- Newer versions of an image can be muted for 1 week, 1 month, 3 months, 6 months or 1 year (menu on the version, in the project and in « Mises à jour »): no longer shown on the project nor notified until then, and can be turned back on at any time. New images for the same tag are still reported.
- Docker engine version check: the host's version is compared with the latest stable Docker release (download.docker.com), shown in « Mises à jour » and « Pour les nerds ».
- « Mettre à jour Docker » in Settings → « Mises à jour », for Docker installed from Docker's official packages (apt or dnf) on a host with systemd. Vercio hands the upgrade to systemd on the host (`systemd-run`, through a short-lived privileged helper container), so it survives the restart of Docker and of Vercio itself. The exact installed package versions are recorded first; if Docker or Vercio is not back within 3 minutes, they are reinstalled automatically. « Revenir à Docker X » reinstalls them later on demand, for a problem found after the upgrade. Progress, the host's log on failure, the audit log and a notification follow each operation.
- « Activer live-restore » adds `"live-restore": true` to /etc/docker/daemon.json (backup kept, original restored if Docker refuses) and reloads Docker without stopping containers, so they keep running while Docker restarts.
- New notification type « Mises à jour » (new image of a service, new Docker version): one message per environment and per novelty, never repeated.

## [0.2.5] - 2026-11-12

### Added

- « Base de données » tab on projects with a PostgreSQL service: pick a database, browse its tables (estimated rows and size), read rows page by page with sorting and a search across all columns, NULL shown as such. Administrators get an SQL console: read-only by default (the session refuses writes, even after a COMMIT in the query), a box to allow changes, a 15 s limit, 1 000 rows at most, and every query in the audit log. psql commands (`\d`, `\!`…) are refused. Everything runs inside the database container with its own credentials: no port to open, no extra service.
- « Ajouter un service » on projects whose Compose file is managed by Vercio (pasted or « service seul »): ready-made Drizzle Gateway and Adminer, or any image, with its port, variables (secret ones saved encrypted and referenced as `${NAME}`), a data folder, an optional port opened on the server and an immediate deployment. A « service seul » project becomes a Compose project: its service keeps its variables, named explicitly, and the new service only receives its own.
- The Compose file of these projects can be edited by hand in Settings → « Fichier Compose ».

### Fixed

- Rolling back to a deployment made before a project changed type passes the same variables as at the time (a database could otherwise restart without its password variable).

## [0.2.4] - 2026-11-12

### Added

- « Connecter un service » replaces « Connecter à un autre projet » and does everything in one window: pick the service to reach (Vercio lists the services of the other projects and recognises PostgreSQL, MySQL, MariaDB, MongoDB and Redis), choose which of your services reach it (back-end services preselected), and for a database let Vercio create a dedicated database and user with a random password. The connection variable (`DATABASE_URL`, `REDIS_URL`, `MONGODB_URI`, or `<NAME>_URL` for an API) is saved as a secret and the project can be redeployed in the same step.
- Compose file of each environment in the project settings (« Fichier Compose »), read-only: your file, Vercio's additions (`compose.vercio.yml`) and the final file Docker received at the last deployment, merged by `docker compose config`, with copy and download. Secret values are masked: Vercio secret variables, names that look like secrets (password, token, key…) and addresses with credentials; `${VARIABLES}` stay as references and `env_file` contents are never shown.
- Registry watch, for when GitLab or GitHub cannot reach Vercio (VPN, internal network): in the project's « Webhooks » tab, Vercio checks the followed images itself every 2, 5, 15, 30 or 60 minutes and deploys new ones, with the same rules as a webhook (nothing while the environment is locked, one deployment at a time). Detections appear in « Derniers appels », and these deployments are labelled « Surveillance ».

### Changed

- Each link between projects now gets its own network: two applications connected to the same database can no longer reach each other. Dedicated PostgreSQL databases are closed to other users (`REVOKE ALL … FROM PUBLIC`). Link names only need to be unique within a project. Existing links keep working as they are.
- « Mettre à jour » only appears when the registry has new images for the environment (checked every 2 minutes and after each webhook). Otherwise a discreet « Redéployer » button redeploys the same version, for example after changing variables.

## [0.2.3] - 2026-11-10

### Added

- SSO from the interface: Settings → « Connexion SSO » configures Keycloak (or any OpenID Connect provider) without editing `.env` or restarting. A « Tester » button checks the realm address, client and secret; the addresses to copy into Keycloak are listed with a copy button. The client secret is stored encrypted. `OIDC_*` variables in `.env` still take precedence (the page is then read-only), and local accounts stay available. Turning SSO off removes the button and closes open SSO sessions; it cannot be done from an SSO session.
- Recovery codes: 10 single-use codes given when two-factor authentication is turned on, usable on the sign-in page instead of the authenticator code, and generated again from « Double authentification » (current password asked). Accounts without codes see a reminder in the sidebar.
- Server clock check: Vercio compares its clock with GitHub's at each update check, compensates the gap for authenticator codes (up to 15 minutes) and shows it in « Pour les nerds », with a warning when NTP should be turned on.
- New Vercio logo (sidebar, login page, browser tab icon that follows the light or dark system theme, README); brand files and usage rules in `.github/brand`. Primary buttons use the deep petrol blue of the logo; links, focus and charts use a lighter petrol blue in dark mode so they stay readable. Backgrounds and text are unchanged.
- Deployment history as a searchable table: commit id and message (matched by tag, read from the image's OCI revision label, or taken from the last successful GitLab pipeline / GitHub workflow of the branch, with no CI change needed), followed version, trigger, start time and duration, with pagination. The deployment page shows the commit too.

### Fixed

- Sign-in works with password managers (1Password, Bitwarden, browsers): the username, password and authenticator code fields are recognised and filled, and the code offered is the one of the right account.
- Turning on two-factor authentication keeps the same key if the screen is requested twice, so the QR code shown always matches the expected one.
- A refused authenticator code is no longer sent again when a password manager fills it a second time, which could lock the account in a few seconds.
- Clearer messages when a code is refused: code already used (wait for the next one), server or phone clock out of sync (with the gap), and how long the account stays locked after too many attempts.

## [0.2.2] - 2026-10-22

### Added

- A project with a site address and a single open port shows the full route (address → server port → service) in its « Ports ouverts » card.
- Settings → « Pour les nerds »: version, uptime, Node.js, Vercio database (server, connection, latency, size, migrations), Docker, Vercio container and mounts, with a JSON copy for support requests.
- Vercio backup card: status at a glance (protected or not, last and next backup, destination), settings behind a « Réglages » button.
- Deployment history: past deployments of the latest build show the commit (or version tag) they deployed; the current one shows the followed tag (`prod`) with its commit.
- New versions are announced at the bottom of the sidebar; administrators update Vercio in one click (backup first, automatic return to the previous version if the new one does not start).
- Several authenticator apps per account: list, add and remove them from the account menu (at least one is kept; the current password is asked).
- Project page: the main buttons follow the environment state (Deploy, Start, Update, Restart, Stop).
- « Connect to another project »: a service of another project (its database, for example) becomes reachable by name in one step; running containers are connected at once.
- Open ports to the outside from the project page (« Ports ouverts »): server port → service port, TCP or UDP, applied at the next deployment, with conflict checks between environments.
- « Site temporarily unavailable » page instead of a 502 while a service restarts: optional on ports opened from Vercio (a small nginx relay keeps the port), and always on zero-downtime relays.
- Version picker: when the CI does not push the expected tags, Vercio suggests the right tag convention and applies it in one click.
- Terminal: when the connection is refused, the actual cause is shown (role, PUBLIC_URL mismatch, reverse proxy without WebSockets).

### Fixed

- Restoring a Vercio backup made by an older version works: the database is emptied first (in the same transaction), then upgraded at restart. The manual restore steps are updated the same way.
- Version choices are no longer served from cache right after the tag convention changes.
- Pages refresh by themselves: after any action, the data shown everywhere is reloaded, as well as when coming back to the tab; project pages and backup lists also pick up what happens in the background.
- Folder backup destinations show where they are on the server, with a warning when the folder is only inside the Vercio container.
- The deployment history of a project is refreshed when a deployment starts and ends, and picks up deployments started elsewhere (webhook).
- Compose files using YAML merge keys (`<<: *common`) are read like Docker Compose does: a service whose image comes from an anchor is no longer reported as having no image.
- `OIDC_ROLES_CLAIMS` is now passed to the container by `docker-compose.yml`.
- README: installation without curl, missing settings, custom certificate authority for SSO.

## [0.2.1] - 2026-10-19

First public version of Vercio. (Version 0.2.0 was withdrawn: same content, but its release commit was not signed.)

### Deployment

- Compose projects (from a Git repository or pasted) and single-service projects, with several environments each.
- Deploy by branch, by tag or the latest build; images pinned by digest.
- Automatic rollback when a deployment fails, manual rollback in one click.
- Zero-downtime updates through a relay container, per service.
- Webhooks from GitLab, GitHub or any CI, with signature checks and IP allowlists; Vercio can create them on GitLab and GitHub. Webhooks can be turned off for the whole instance.
- Version locking per environment.
- Import of Compose projects started outside Vercio.

### Operations

- Home page with every project, its containers, health, open ports and resource usage.
- Live deployment log followed by container logs; live logs, statistics, inspection and browser terminal for each container.
- Map of traffic between containers, shared networks and ports exposed to the Internet.
- Alerts on repeated CPU or memory saturation, container failures and low disk space.
- Notifications by email, Microsoft Teams and outgoing webhook.
- Activity feed and audit log with CSV export.

### Backups

- Backups of PostgreSQL, MySQL, MariaDB and MongoDB databases and of Docker volumes, to S3 or a folder.
- Optional encryption (AES-256-GCM), schedules, retention, integrity check before any restore.
- Restore from the interface, for projects and for Vercio itself.

### Security

- Local accounts with mandatory two-factor authentication, three roles, optional SSO with Keycloak (OpenID Connect).
- Secrets encrypted at rest, never sent back by the API.
- Content Security Policy, HSTS over HTTPS, `__Host-` session cookie.
