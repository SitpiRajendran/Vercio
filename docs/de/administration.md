# Administrationshandbuch

Einstellungen, Konten, SSO, Backups und Wiederherstellung. Für eine Erstinstallation beginnst du mit der [README](../../README.md#get-started). Wie Vercio intern funktioniert, wie du Fehler behebst und wie du Schritt für Schritt eine Anwendung hinzufügst, steht im [Betriebshandbuch](exploitation.md).

> Die Oberfläche gibt es auf Französisch und Englisch: Jede Person wählt im Menü ihres Kontos. Die Menünamen stehen unten auf Französisch, zusammen mit ihrer Bedeutung.

- [Konfiguration](#konfiguration)
- [Tägliche Nutzung](#tägliche-nutzung)
- [Konten und Rollen](#konten-und-rollen), [SSO mit Keycloak](#sso-mit-keycloak-einrichten)
- [Backups](#backups), [Vercio von Hand wiederherstellen](#vercio-von-hand-wiederherstellen-wenn-es-nicht-mehr-startet)
- [Notfallzugang](#notfallzugang)
- [Vercio aktualisieren](#vercio-aktualisieren)

## Konfiguration

Die Installationseinstellungen stehen in der Datei `.env` neben `docker-compose.yml`. Nach einer Änderung: `docker compose up -d`. Alles andere (Git-Anbieter, Registries, SSO, Benachrichtigungen, Backups) stellst du auf der Seite **Paramètres** (Einstellungen) ein.

| Variable                                              | Zweck                                                                                                    |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`                                          | Öffentliche Adresse von Vercio, zum Beispiel `https://vercio.example.com`                                |
| `VERCIO_SECRET_KEY`                                   | Schlüssel, der gespeicherte Geheimnisse verschlüsselt. **Bewahre eine Kopie außerhalb des Servers auf.** |
| `DB_PASSWORD`                                         | Passwort der eigenen Datenbank von Vercio                                                                |
| `VERCIO_SETUP_CODE`                                   | Code, der beim Erstellen des ersten Administratorkontos abgefragt wird                                   |
| `TZ`                                                  | Zeitzone der geplanten Backups (standardmäßig `Europe/Paris`)                                            |
| `TRUST_PROXY`                                         | Anzahl der Reverse Proxys vor Vercio (standardmäßig `1`)                                                 |
| `VERCIO_ADMIN_USERNAME`, `VERCIO_ADMIN_PASSWORD`      | Ersten Administrator beim Start anlegen, ohne die Einrichtungsseite                                      |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | SSO-Anmeldung (optional; auch über die Einstellungsseite möglich, siehe unten)                           |
| `OIDC_PROVIDER_NAME`                                  | Name auf dem Button für die SSO-Anmeldung (standardmäßig `Keycloak`)                                     |
| `OIDC_ROLES_CLAIMS`                                   | Stelle im SSO-Token, an der die Rollen gelesen werden (siehe unten)                                      |
| `VERCIO_LOCAL_AUTH`                                   | `false`, um nur SSO zu erlauben                                                                          |
| `VERCIO_TAG`                                          | Version des Images, die laufen soll (standardmäßig `latest`)                                             |
| `VERCIO_UPDATE_CHECK`                                 | `false`, um nicht mehr auf GitHub nach neuen Versionen zu suchen                                         |
| `VERCIO_VULN_SCAN`                                    | `false`, um den Schwachstellenscan der laufenden Images (Trivy) abzuschalten                             |
| `VERCIO_TRIVY_DB_REPOSITORY`                          | Interner Spiegel der Schwachstellendatenbank von Trivy, ohne Internet                                    |
| `VERCIO_PORT`                                         | Lokaler Port, auf dem Vercio lauscht (standardmäßig `9000`)                                              |

## Tägliche Nutzung

1. **Paramètres → Code et images** (Einstellungen → Code und Images): Verbinde GitLab oder GitHub mit einem Token. Die passende Image-Registry wird automatisch hinzugefügt.
2. **Nouveau projet** (Neues Projekt): Wähle das Repository und die Compose-Datei aus oder füge ihren Inhalt ein. Vercio findet die Images, die deine CI gebaut hat.
3. **Déployer** (Bereitstellen) zeigt zuerst, was sich ändert, und stellt dann die gewählte Version bereit. Das Deployment-Protokoll wird live angezeigt, danach die Container-Logs.
4. Für automatische Updates fügst du den Webhook hinzu, der im Tab **Webhooks** des Projekts angezeigt wird (Vercio kann ihn auf GitLab oder GitHub für dich anlegen). Wenn GitLab oder GitHub Vercio nicht erreichen kann (hinter einem VPN, in einem internen Netzwerk), aktiviere stattdessen im selben Tab **Surveillance du registry** (Registry-Überwachung): Vercio prüft die verfolgten Images dann selbst alle 2 bis 60 Minuten und stellt neue bereit, nach denselben Regeln wie bei einem Webhook.
5. Images, die Vercio nicht baut (postgres, redis, adminer…), werden alle 6 Stunden mit ihrer Registry abgeglichen: Bekommt derselbe Tag ein neues Image (Sicherheitskorrekturen), zeigt das Projekt **Nouvelle image** (Neues Image) an, und **Déployer** (Bereitstellen) lädt es herunter. Neuere Versionen (postgres 16 → 18) stehen auf der Seite **Mises à jour** (Updates), zusammen mit der Version der Docker Engine auf dem Host. Stammt Docker aus den offiziellen Paketen von Docker (apt oder dnf, mit systemd), aktualisiert **Mettre à jour Docker** (Docker aktualisieren) es von dort aus: Die vorherigen Versionen werden automatisch wieder installiert, wenn Docker oder Vercio nicht neu startet, und mit **Revenir à Docker X** (Zurück zu Docker X) kannst du auch später noch zurückwechseln.
6. **Sécurité** (Sicherheit, Tab im Projekt): Trivy scannt jedes laufende Image nach jedem Deployment und täglich mit der Schwachstellendatenbank des Tages (Systempakete und Abhängigkeiten der Anwendung: npm, pip, Go, Java…). Für jedes Image steht klar da, was bekannt ist: keine bekannte Schwachstelle, die Liste mit den korrigierten Versionen, _Code nicht sichtbar_ (ein kompiliertes Frontend, das nginx ausliefert: nur dessen System wird gescannt) oder _Scan nicht möglich_ mit dem Grund. Schwachstellen sind nach Paket gruppiert, und **Tout corriger** (Alles beheben) liefert den Update-Befehl und einen Prompt für einen KI-Assistenten, beides für das Repository des Projekts. Risiken lassen sich pro Schwachstelle für 1 bis 12 Monate akzeptieren, kritische behebbare Schwachstellen werden gemeldet, und eine Umgebung kann die Bereitstellung eines Images mit einer solchen Schwachstelle verweigern. Trivy läuft in einem eigenen, kurzlebigen Container (`aquasec/trivy`, per Digest fixiert) und lädt seine Datenbank von mirror.gcr.io oder ghcr.io herunter.
7. **Paramètres → Accueil** (Einstellungen → Startseite): Wähle, was das Banner der Startseite zeigt und an welcher Stelle. Vier Plätze, 16 Statistiken (kritische Schwachstellen, Projekte online, Ausfälle, letztes Deployment, nie gesicherte Projekte, Prozessor, Speicher…), mit Vorschau. Die Auswahl gilt für alle Benutzer.

## Konten und Rollen

Administratoren legen Konten unter **Paramètres → Utilisateurs** (Einstellungen → Benutzer) an. Alle richten bei der ersten Anmeldung die Zwei-Faktor-Authentifizierung ein und erhalten 10 einmalig verwendbare Wiederherstellungscodes. Weitere Authenticator-Apps und neue Wiederherstellungscodes verwaltest du im Kontomenü („Double authentification“, Zwei-Faktor-Authentifizierung).

| Rolle             | Kann…                                                    |
| ----------------- | -------------------------------------------------------- |
| `vercio-admin`    | alles, einschließlich Einstellungen und Konten           |
| `vercio-deployer` | bereitstellen, neu starten, Variablen ändern, Logs lesen |
| `vercio-viewer`   | lesen                                                    |

### SSO mit Keycloak einrichten

Lokale Konten und SSO funktionieren nebeneinander: Die Anmeldeseite bietet beides an.

1. Lege in deinem Realm einen vertraulichen OpenID-Connect-Client `vercio` an, nur mit dem _Standard flow_:
   - _Valid redirect URIs_: `https://vercio.example.com/api/auth/oidc/callback`
   - _Valid post logout redirect URIs_: `https://vercio.example.com/connexion`
   - _Backchannel logout URL_: `https://vercio.example.com/api/auth/oidc/backchannel-logout` (mit _Backchannel logout session required_)
   - _Advanced → Proof Key for Code Exchange_: `S256`
2. Lege im Tab _Roles_ des Clients `vercio-admin`, `vercio-deployer` und `vercio-viewer` an und weise sie deinen Benutzern oder Gruppen zu. Ohne eine dieser Rollen wird die Anmeldung verweigert.
3. Öffne in Vercio die Einstellungen → „Connexion SSO“ (SSO-Anmeldung), gib die Adresse des Realms (zum Beispiel `https://keycloak.example.com/realms/my-realm`), die Client-ID und das Secret ein, klicke auf „Tester“ (Testen) und dann auf „Enregistrer“ (Speichern). Das gilt sofort, ohne Neustart; die Seite listet auch die Adressen auf, die du in Keycloak eintragen musst.

   Alternativ setzt du `OIDC_ISSUER`, `OIDC_CLIENT_ID` und `OIDC_CLIENT_SECRET` in `.env` und führst `docker compose up -d` aus. Variablen in `.env` haben Vorrang: Die Einstellungsseite zeigt sie dann schreibgeschützt an. Lokale Konten lassen sich nur über `.env` abschalten (`VERCIO_LOCAL_AUTH=false`), damit dich ein Fehler auf der Einstellungsseite nie aussperrt.

Die Rollen werden bei jeder Anmeldung neu gelesen. Vercio sucht sie in den Client-Rollen, den Realm-Rollen und den Gruppen der obersten Ebene (eine Gruppe `/vercio-admin` verleiht die Rolle `vercio-admin`; eine Untergruppe wie `/team/vercio-admin` nicht). Mit `OIDC_ROLES_CLAIMS` änderst du, wo sie gelesen werden. Wenn Keycloak ein Zertifikat einer internen Zertifizierungsstelle verwendet, füge es mit einer `docker-compose.override.yml` neben `docker-compose.yml` hinzu:

```yaml
services:
  vercio:
    environment:
      NODE_EXTRA_CA_CERTS: /etc/vercio/ca.pem
    volumes:
      - ./ca.pem:/etc/vercio/ca.pem:ro
```

### API-Tokens

Ein Administrator erstellt ein Token unter **Paramètres → API** (Einstellungen → API), mit einer Rolle (`vercio-deployer` oder `vercio-viewer`) und einem Ablaufdatum. Es wird nur einmal angezeigt. Ein Token erreicht weder die Administrator-Einstellungen noch die Konten und funktioniert nicht mehr, wenn das Konto deaktiviert wird, das es erstellt hat.

```sh
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/projects
```

Diese Liste enthält die Kennung jedes Projekts und seiner Umgebungen. So deployst du und verfolgst dann das Ergebnis (`status`):

```sh
curl -X POST -H "Authorization: Bearer $VERCIO_TOKEN" \
  https://vercio.example.com/api/projects/PROJEKT/environments/UMGEBUNG/deployments
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/deployments/DEPLOYMENT
```

Damit wird die gespeicherte Konfiguration bereitgestellt. Um die laufende Version unverändert erneut bereitzustellen, ergänze den ersten Befehl um `-H 'Content-Type: application/json' -d '{"version":"current"}'`.

## Backups

Füge unter **Paramètres → Sauvegardes** (Einstellungen → Backups) ein Ziel hinzu, einen S3-Bucket oder einen Ordner, und konfiguriere dann jedes Projekt in seinem Tab **Sauvegardes** (Backups). Aktiviere auf derselben Einstellungsseite auch das Backup von Vercio selbst.

Wird ein Projekt oder eine Umgebung gelöscht, bleiben die Backups am Ziel erhalten. Sie stehen unten auf dieser Seite unter „Sauvegardes sans projet“ (Backups ohne Projekt): Ein Administrator kann sie bereits entschlüsselt herunterladen oder löschen.

Wenn du Backups verschlüsselst, notiere die Passphrase an einem anderen Ort: Ohne sie sind die Backups nicht lesbar. So entschlüsselst du eine Datei ohne Vercio:

```sh
docker run --rm -i -v "$PWD:/w" ghcr.io/sitpirajendran/vercio \
  node dist/cli.js decrypt-backup /w/db.sql.gz.enc /w/db.sql.gz
```

### Backup vor dem Deployment und Wiederherstellungstest

Zwei Optionen im Tab **Sauvegardes** (Backups) eines Projekts, bei einer neuen Konfiguration standardmäßig aktiv:

- **Avant chaque déploiement** (Vor jedem Deployment): Laufende Datenbanken werden direkt vor dem Versionswechsel gesichert. Schlägt dieses Backup fehl, wird das Deployment abgebrochen und nichts ersetzt. Um zu einer älteren Version zurückzukehren, holt **Revenir à ce commit** (Zu diesem Commit zurück) ihre Images und ihre Compose-Datei zurück. Die aktuellen Variablen bleiben erhalten; haben sie sich seitdem geändert, holt **Revenir avec les anciennes variables** (Zurück mit den alten Variablen) auch die alten zurück. Ein Administrator kann zusätzlich **Remettre aussi les données de cette version** (Auch die Daten dieser Version wiederherstellen) ankreuzen: Der aktuelle Stand wird gesichert, dann werden die Datenbanken ersetzt. Alles, was seitdem geschrieben wurde, ist dann nicht mehr in den Datenbanken. Volumes ändern sich nicht.
- **Tester la restauration chaque semaine** (Wiederherstellung jede Woche testen): Nach einem geplanten Backup wird jede Datenbank in einem Wegwerf-Container ohne Netzwerk aus demselben Image wiederhergestellt. Vercio zählt Tabellen und Zeilen und zeigt die Dauer an. Volume-Archive werden vollständig gelesen, aber nicht wiederhergestellt. Ein Fehler löst die Meldung für fehlgeschlagene Backups aus. Plane während des Tests Platz für eine Kopie deiner Datenbanken ein.

### Vercio von Hand wiederherstellen (wenn es nicht mehr startet)

Lade das Backup von Vercio herunter (die Datei ist bereits entschlüsselt) und führe dann, mit demselben `VERCIO_SECRET_KEY` in `.env`, Folgendes aus:

```sh
docker compose stop vercio
(echo 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; gunzip -c vercio-YYYY-MM-DD-vercio.sql.gz) \
  | docker compose exec -T db psql -v ON_ERROR_STOP=1 --single-transaction -U vercio vercio
docker compose start vercio
```

Die erste Zeile leert die Datenbank, damit das Backup exakt wiederhergestellt wird, auch wenn es von einer älteren Version stammt; Vercio aktualisiert sie beim Start. Alles geschieht in einer einzigen Transaktion: Schlägt der Import fehl, bleibt die Datenbank, wie sie war.

## Notfallzugang

Wenn die Zwei-Faktor-Authentifizierung eingerichtet wird, gibt Vercio 10 einmalig verwendbare Wiederherstellungscodes aus: Bewahre sie in einem Passwortmanager oder auf Papier auf. Auf der Anmeldeseite nimmt „Utiliser un code de secours“ (Wiederherstellungscode verwenden) einen davon anstelle des Authenticator-Codes an. Neue Codes kannst du im Kontomenü erzeugen („Double authentification“, Zwei-Faktor-Authentifizierung).

Verliert ein Administrator Telefon, Passwort und Wiederherstellungscodes, kann ein anderer Administrator sie zurücksetzen. Andernfalls geht es vom Server aus (wer das ausführen kann, kontrolliert den Server ohnehin schon, es entsteht also kein zusätzliches Risiko):

```sh
docker compose exec vercio node dist/cli.js reset-totp <benutzername>
docker compose exec vercio node dist/cli.js reset-password <benutzername>
```

Wenn jeder Authenticator-Code abgelehnt wird, prüfe zuerst die Uhr des Servers: Codes sind nur etwa 30 Sekunden gültig, bei einer Abweichung von einer Minute werden also alle abgelehnt. Ist die Suche nach Updates aktiv, misst Vercio die Abweichung zur Uhr von GitHub, gleicht sie bei Authenticator-Codes aus und zeigt sie unter Einstellungen → „Pour les nerds“ (Für Nerds) an. `timedatectl` sollte `System clock synchronized: yes` anzeigen; andernfalls aktiviere NTP (`sudo timedatectl set-ntp true`) und stelle sicher, dass ausgehender Verkehr über UDP-Port 123 erlaubt ist. Nach zu vielen abgelehnten Codes wird das Konto für 15 Minuten gesperrt; `docker compose restart vercio` hebt die Sperre auf.

## Vercio aktualisieren

Wenn eine neue Version erscheint, zeigt Vercio sie unten in der Seitenleiste an. Ein Administrator kann von dort aus mit einem Klick aktualisieren: Vercio sichert zuerst seine Datenbank (am Backup-Ziel von Vercio, falls eines eingerichtet ist, sonst in seinem Datenordner), startet mit der neuen Version neu und kehrt zur vorherigen zurück, wenn die neue nicht startet. Deine Websites laufen während des Updates weiter.

PostgreSQL, die Datenbank von Vercio selbst, erhält ihre Korrekturen getrennt: Einstellungen → „Pour les nerds“ (Für Nerds) → „Mettre à jour la base“ (Datenbank aktualisieren). Vercio sichert seine Datenbank, lädt das neueste Image desselben Tags (`postgres:17`) und hält dann etwa eine Minute an, während die Datenbank neu startet. Funktioniert das neue Image nicht, wird das vorherige wiederhergestellt. Die Hauptversion ändert sich so nie: Der Wechsel von 17 auf 18 erfolgt weiterhin von Hand, mit Export und Import. Die Schaltfläche setzt voraus, dass die Datenbank im selben Compose-Projekt wie Vercio liegt, wie in der mitgelieferten `docker-compose.yml`, und das offizielle Image `postgres` verwendet.

So aktualisierst du stattdessen von Hand:

```sh
docker compose pull && docker compose up -d
```

Die Images werden unter `ghcr.io/sitpirajendran/vercio` veröffentlicht (amd64 und arm64). Um bei einer bestimmten Version zu bleiben, setze zum Beispiel `VERCIO_TAG=v0.2.8` in `.env`. Was sich in jeder Version geändert hat, steht im [Changelog](../../CHANGELOG.md) und auf der [Seite mit den Releases](https://github.com/SitpiRajendran/Vercio/releases).
