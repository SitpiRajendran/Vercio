# Guide d'administration

Réglages, comptes, SSO, sauvegardes et récupération. Pour une première installation, commencez par le [README](../../README.md#get-started). Pour le fonctionnement interne de Vercio, le dépannage et l'ajout d'une application pas à pas, consultez le [guide d'exploitation](../exploitation.md).

> L'interface existe en français et en anglais : chacun choisit dans le menu de son compte. Les noms de menus ci-dessous sont ceux de la version française.

- [Configuration](#configuration)
- [Utilisation au quotidien](#utilisation-au-quotidien)
- [Comptes et rôles](#comptes-et-rôles), [SSO avec Keycloak](#configurer-le-sso-avec-keycloak)
- [Sauvegardes](#sauvegardes), [restaurer Vercio à la main](#restaurer-vercio-à-la-main-sil-ne-démarre-plus)
- [Accès de secours](#accès-de-secours)
- [Mettre à jour Vercio](#mettre-à-jour-vercio)

## Configuration

Les réglages d'installation se trouvent dans le fichier `.env`, à côté de `docker-compose.yml`. Après une modification : `docker compose up -d`. Tout le reste (fournisseurs Git, registries, SSO, notifications, sauvegardes) se règle depuis la page **Paramètres**.

| Variable                                              | Rôle                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`                                          | Adresse publique de Vercio, par exemple `https://vercio.example.com`                        |
| `VERCIO_SECRET_KEY`                                   | Clé qui chiffre les secrets enregistrés. **Gardez-en une copie hors du serveur.**           |
| `DB_PASSWORD`                                         | Mot de passe de la base de données propre à Vercio                                          |
| `VERCIO_SETUP_CODE`                                   | Code demandé à la création du premier compte administrateur                                 |
| `TZ`                                                  | Fuseau horaire des sauvegardes planifiées (`Europe/Paris` par défaut)                       |
| `TRUST_PROXY`                                         | Nombre de reverse proxies devant Vercio (`1` par défaut)                                    |
| `VERCIO_ADMIN_USERNAME`, `VERCIO_ADMIN_PASSWORD`      | Créent le premier administrateur au démarrage, sans passer par la page d'installation       |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Connexion SSO (facultatif ; se règle aussi depuis la page des paramètres, voir plus bas)    |
| `OIDC_PROVIDER_NAME`                                  | Nom affiché sur le bouton de connexion SSO (`Keycloak` par défaut)                          |
| `OIDC_ROLES_CLAIMS`                                   | Emplacement des rôles dans le jeton SSO (voir plus bas)                                     |
| `VERCIO_LOCAL_AUTH`                                   | `false` pour n'autoriser que le SSO                                                         |
| `VERCIO_TAG`                                          | Version de l'image à lancer (`latest` par défaut)                                           |
| `VERCIO_UPDATE_CHECK`                                 | `false` pour ne plus rechercher les nouvelles versions sur GitHub                           |
| `VERCIO_VULN_SCAN`                                    | `false` pour désactiver l'analyse de vulnérabilités des images en cours d'exécution (Trivy) |
| `VERCIO_TRIVY_DB_REPOSITORY`                          | Miroir interne de la base de vulnérabilités de Trivy, sans accès à internet                 |
| `VERCIO_PORT`                                         | Port local sur lequel Vercio écoute (`9000` par défaut)                                     |

## Utilisation au quotidien

1. **Paramètres → Code et images** : connectez GitLab ou GitHub avec un token. Le registry d'images correspondant est ajouté automatiquement.
2. **Nouveau projet** : choisissez le dépôt et le fichier Compose, ou collez ce dernier. Vercio trouve les images construites par votre CI.
3. **Déployer** montre d'abord ce qui va changer, puis déploie la version choisie. Le journal de déploiement s'affiche en direct, puis les logs des conteneurs.
4. Pour des mises à jour automatiques, ajoutez le webhook affiché dans l'onglet **Webhooks** du projet (Vercio peut le créer pour vous sur GitLab ou GitHub). Si GitLab ou GitHub ne peut pas joindre Vercio (derrière un VPN, sur un réseau interne), activez plutôt la **Surveillance du registry** dans le même onglet : Vercio vérifie lui-même les images suivies toutes les 2 à 60 minutes et déploie les nouvelles, avec les mêmes règles qu'un webhook.
5. Les images que Vercio ne construit pas (postgres, redis, adminer…) sont comparées à leur registry toutes les 6 heures : quand le même tag reçoit une nouvelle image (correctifs de sécurité), le projet affiche **Nouvelle image** et **Déployer** la télécharge. Les versions plus récentes (postgres 16 → 18) sont listées sur la page **Mises à jour**, avec la version du moteur Docker de l'hôte. Quand Docker provient de ses paquets officiels (apt ou dnf, avec systemd), **Mettre à jour Docker** le met à niveau depuis cette page : les versions précédentes sont réinstallées automatiquement si Docker ou Vercio ne redémarre pas, et **Revenir à Docker X** permet de revenir en arrière plus tard, à la demande.
6. **Sécurité** (onglet du projet) : Trivy analyse chaque image en cours d'exécution après chaque déploiement, puis tous les jours avec la base de vulnérabilités du jour (paquets système et dépendances applicatives : npm, pip, Go, Java…). Chaque image indique clairement ce que l'on sait : aucune vulnérabilité connue, la liste avec les versions corrigées, _code non visible_ (un front compilé servi par nginx : seul son système est analysé), ou _analyse impossible_ avec la raison. Les vulnérabilités sont regroupées par paquet, et **Tout corriger** donne la commande de mise à jour et un prompt pour un assistant IA, à utiliser dans le dépôt du projet. Les risques peuvent être acceptés vulnérabilité par vulnérabilité, pour 1 à 12 mois, les vulnérabilités critiques corrigeables sont notifiées, et un environnement peut refuser de déployer une image qui en contient une. Trivy s'exécute dans son propre conteneur éphémère (`aquasec/trivy`, épinglé par digest) et télécharge sa base depuis mirror.gcr.io ou ghcr.io.
7. **Paramètres → Accueil** : choisissez ce qu'affiche le bandeau de l'accueil, et à quelle place. Quatre emplacements, 16 statistiques (failles critiques, projets en ligne, pannes, dernier déploiement, projets jamais sauvegardés, processeur, mémoire…), avec un aperçu. Le choix vaut pour tous les utilisateurs.

## Comptes et rôles

Les administrateurs créent les comptes dans **Paramètres → Utilisateurs**. Chacun configure la double authentification à sa première connexion et reçoit 10 codes de secours à usage unique. Les autres applications d'authentification et les nouveaux codes de secours se gèrent depuis le menu du compte (« Double authentification »).

| Rôle              | Peut…                                                       |
| ----------------- | ----------------------------------------------------------- |
| `vercio-admin`    | tout faire, y compris gérer les paramètres et les comptes   |
| `vercio-deployer` | déployer, redémarrer, modifier les variables, lire les logs |
| `vercio-viewer`   | consulter                                                   |

### Configurer le SSO avec Keycloak

Les comptes locaux et le SSO fonctionnent ensemble : la page de connexion propose les deux.

1. Dans votre realm, créez un client OpenID Connect confidentiel `vercio` avec uniquement le _Standard flow_ :
   - _Valid redirect URIs_ : `https://vercio.example.com/api/auth/oidc/callback`
   - _Valid post logout redirect URIs_ : `https://vercio.example.com/connexion`
   - _Backchannel logout URL_ : `https://vercio.example.com/api/auth/oidc/backchannel-logout` (avec _Backchannel logout session required_)
   - _Advanced → Proof Key for Code Exchange_ : `S256`
2. Dans l'onglet _Roles_ du client, créez `vercio-admin`, `vercio-deployer` et `vercio-viewer`, puis attribuez-les à vos utilisateurs ou à vos groupes. Sans l'un de ces rôles, la connexion est refusée.
3. Dans Vercio, ouvrez Paramètres → « Connexion SSO », saisissez l'adresse du realm (par exemple `https://keycloak.example.com/realms/mon-realm`), l'identifiant et le secret du client, cliquez sur « Tester », puis sur « Enregistrer ». Le réglage s'applique immédiatement, sans redémarrage ; la page liste aussi les adresses à copier dans Keycloak.

   Vous pouvez aussi définir `OIDC_ISSUER`, `OIDC_CLIENT_ID` et `OIDC_CLIENT_SECRET` dans `.env`, puis lancer `docker compose up -d`. Les variables du fichier `.env` sont prioritaires : la page des paramètres les affiche alors en lecture seule. La désactivation des comptes locaux (`VERCIO_LOCAL_AUTH=false`) n'est possible que depuis `.env` : une erreur sur la page des paramètres ne peut donc jamais vous bloquer l'accès.

Les rôles sont relus à chaque connexion. Vercio les cherche dans les rôles du client, les rôles du realm et les groupes de premier niveau (un groupe `/vercio-admin` donne le rôle `vercio-admin` ; un sous-groupe comme `/team/vercio-admin` ne le donne pas). `OIDC_ROLES_CLAIMS` permet de changer l'endroit où ils sont lus. Si Keycloak utilise un certificat émis par une autorité interne, ajoutez-le avec un fichier `docker-compose.override.yml` à côté de `docker-compose.yml` :

```yaml
services:
  vercio:
    environment:
      NODE_EXTRA_CA_CERTS: /etc/vercio/ca.pem
    volumes:
      - ./ca.pem:/etc/vercio/ca.pem:ro
```

### Jetons d'API

Un administrateur crée un jeton dans **Paramètres → API**, avec un rôle (`vercio-deployer` ou `vercio-viewer`) et une expiration. Il ne s'affiche qu'une fois. Un jeton n'accède ni aux paramètres réservés aux administrateurs, ni aux comptes, et cesse de fonctionner si le compte qui l'a créé est désactivé.

```sh
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/projects
```

Cette liste donne l'identifiant de chaque projet et de ses environnements. Pour déployer, puis suivre le résultat (`status`) :

```sh
curl -X POST -H "Authorization: Bearer $VERCIO_TOKEN" \
  https://vercio.example.com/api/projects/PROJET/environments/ENVIRONNEMENT/deployments
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/deployments/DEPLOIEMENT
```

Cette commande déploie la configuration enregistrée. Pour redéployer à l'identique la version en ligne, ajoutez `-H 'Content-Type: application/json' -d '{"version":"current"}'` à la première commande.

## Sauvegardes

Ajoutez une destination dans **Paramètres → Sauvegardes**, un bucket S3 ou un dossier, puis configurez chaque projet dans son onglet **Sauvegardes**. Sur la même page de paramètres, activez aussi la sauvegarde de Vercio lui-même.

Quand un projet ou un environnement est supprimé, ses sauvegardes restent à la destination. Elles sont listées en bas de cette page, sous « Sauvegardes sans projet » : un administrateur peut les télécharger, déjà déchiffrées, ou les supprimer.

Si vous chiffrez les sauvegardes, notez la phrase de chiffrement ailleurs : sans elle, elles sont illisibles. Pour déchiffrer un fichier sans Vercio :

```sh
docker run --rm -i -v "$PWD:/w" ghcr.io/sitpirajendran/vercio \
  node dist/cli.js decrypt-backup /w/db.sql.gz.enc /w/db.sql.gz
```

### Sauvegarde avant déploiement et test de restauration

Deux options de l'onglet **Sauvegardes** d'un projet, activées par défaut pour une nouvelle configuration :

- **Avant chaque déploiement** : les bases en marche sont sauvegardées juste avant de changer de version. Si cette sauvegarde échoue, le déploiement est annulé et rien n'est remplacé. Pour revenir à une ancienne version, **Revenir à ce commit** reprend ses images et son fichier Compose. Les variables actuelles sont gardées ; si elles ont changé depuis, **Revenir avec les anciennes variables** reprend aussi celles de l'époque. Un administrateur peut cocher **Remettre aussi les données de cette version** : l'état actuel est sauvegardé, puis les bases sont remplacées. Ce qui a été écrit depuis disparaît des bases. Les volumes ne changent pas.
- **Tester la restauration chaque semaine** : après une sauvegarde planifiée, chaque base est restaurée dans un conteneur jetable, sans réseau, à partir de la même image. Vercio compte les tables et les lignes et affiche la durée. Les archives de volumes sont relues en entier, sans être restaurées. Un échec envoie la notification des sauvegardes échouées. Prévoyez la place pour une copie de vos bases pendant le test.

### Restaurer Vercio à la main (s'il ne démarre plus)

Téléchargez la sauvegarde de Vercio (le fichier est déjà déchiffré), puis, avec la même `VERCIO_SECRET_KEY` dans `.env` :

```sh
docker compose stop vercio
(echo 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; gunzip -c vercio-AAAA-MM-JJ-vercio.sql.gz) \
  | docker compose exec -T db psql -v ON_ERROR_STOP=1 --single-transaction -U vercio vercio
docker compose start vercio
```

La première ligne vide la base pour que la sauvegarde soit restaurée à l'identique, même si elle provient d'une version plus ancienne ; Vercio la met à niveau à son démarrage. Tout se passe dans une seule transaction : si l'import échoue, la base reste telle qu'elle était.

## Accès de secours

Quand la double authentification est activée, Vercio fournit 10 codes de secours à usage unique : conservez-les dans un gestionnaire de mots de passe ou sur papier. Sur la page de connexion, « Utiliser un code de secours » en accepte un à la place du code de l'application d'authentification. Vous pouvez générer de nouveaux codes depuis le menu du compte (« Double authentification »).

Si un administrateur perd son téléphone, son mot de passe et ses codes de secours, un autre administrateur peut les réinitialiser. Sinon, depuis le serveur (qui peut lancer ces commandes contrôle déjà le serveur, elles n'ajoutent donc aucun risque) :

```sh
docker compose exec vercio node dist/cli.js reset-totp <identifiant>
docker compose exec vercio node dist/cli.js reset-password <identifiant>
```

Si tous les codes d'authentification sont refusés, vérifiez d'abord l'horloge du serveur : les codes ne sont valables qu'environ 30 secondes, une horloge décalée d'une minute les fait donc tous rejeter. Quand la recherche de mises à jour est activée, Vercio mesure l'écart avec l'horloge de GitHub, le compense pour les codes d'authentification et l'affiche dans Paramètres → « Pour les nerds ». `timedatectl` doit afficher `System clock synchronized: yes` ; sinon, activez NTP (`sudo timedatectl set-ntp true`) et vérifiez que le port UDP 123 est autorisé en sortie. Après trop de codes refusés, le compte est bloqué pendant 15 minutes ; `docker compose restart vercio` lève le blocage.

## Mettre à jour Vercio

Quand une nouvelle version est publiée, Vercio l'affiche en bas de la barre latérale. Un administrateur peut faire la mise à jour depuis cet endroit en un clic : Vercio sauvegarde d'abord sa base (vers la destination de la sauvegarde de Vercio si elle est définie, sinon dans son dossier de données), redémarre sur la nouvelle version, et revient à la précédente si la nouvelle ne démarre pas. Vos sites continuent de tourner pendant la mise à jour.

PostgreSQL, la base de Vercio lui-même, reçoit ses correctifs à part : Paramètres → « Pour les nerds » → **Mettre à jour la base**. Vercio sauvegarde sa base, télécharge la dernière image du même tag (`postgres:17`), puis s'arrête environ une minute, le temps de redémarrer la base. Si la nouvelle image ne fonctionne pas, la précédente est remise en place. La version majeure ne change jamais de cette façon : passer de la 17 à la 18 se fait toujours à la main, par un export puis un import. Le bouton demande que la base soit dans le même projet Compose que Vercio, comme dans le `docker-compose.yml` fourni, avec l'image officielle `postgres`.

Pour faire la mise à jour à la main :

```sh
docker compose pull && docker compose up -d
```

Les images sont publiées sur `ghcr.io/sitpirajendran/vercio` (amd64 et arm64). Pour rester sur une version donnée, définissez par exemple `VERCIO_TAG=v0.2.8` dans `.env`. Les changements de chaque version sont listés dans le [changelog](../../CHANGELOG.md) et sur la [page des versions](https://github.com/SitpiRajendran/Vercio/releases).
