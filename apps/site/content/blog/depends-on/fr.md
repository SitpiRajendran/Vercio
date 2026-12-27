---
slug: depends-on-docker-compose
title: depends_on n’attend pas que votre base soit prête
description: « Connection refused » au démarrage ? depends_on ne gère que l’ordre. Voici comment attendre la base et lancer les migrations avec Docker Compose.
date: 2027-01-11
---

Votre application démarre, cherche la base, reçoit `connection refused` et s’arrête. Vous relancez, ça marche. Pourtant, `depends_on` est bien dans le fichier.

## Ce que fait vraiment depends_on

Dans sa forme courte, `depends_on` ne garantit qu’une chose : le conteneur de la base est **lancé** avant celui de l’application. PostgreSQL a ensuite besoin de quelques secondes pour accepter des connexions, et Compose ne les attend pas.

```yaml
depends_on:
  - db
```

## Attendre que la base réponde

Il faut un healthcheck sur la base, et la forme longue de `depends_on` :

```yaml
services:
  web:
    image: ghcr.io/mon-organisation/mon-site:latest
    depends_on:
      db:
        condition: service_healthy

  db:
    image: postgres:17
    environment:
      POSTGRES_USER: app
      POSTGRES_DB: app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U app -d app']
      interval: 5s
      retries: 10
```

Compose attend maintenant que la base soit saine avant de lancer `web`. Vous trouverez d’autres commandes dans nos [exemples de healthcheck](page:blog/healthcheck).

## Lancer les migrations au bon moment

Les migrations doivent passer après la base et avant l’application. Un service qui s’exécute une fois suffit :

```yaml
services:
  migrate:
    image: ghcr.io/mon-organisation/mon-site:latest
    command: npm run migrate
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    image: ghcr.io/mon-organisation/mon-site:latest
    depends_on:
      migrate:
        condition: service_completed_successfully
```

Si la migration échoue, `web` ne démarre pas. C’est ce que vous voulez.

## Les trois conditions

| Condition                        | Compose attend que le service…     |
| -------------------------------- | ---------------------------------- |
| `service_started`                | soit lancé (c’est la forme courte) |
| `service_healthy`                | passe son healthcheck              |
| `service_completed_successfully` | se termine sans erreur             |

## La limite à connaître

Ces conditions ne jouent qu’au moment d’un `docker compose up`. Si la base redémarre à 3 h du matin, ou si le serveur entier redémarre, Docker relance les conteneurs sans respecter cet ordre.

Votre application doit donc savoir réessayer sa connexion. La plupart des bibliothèques proposent une option pour cela. À défaut, laissez-la s’arrêter et ajoutez `restart: unless-stopped` : Docker la relancera jusqu’à ce que la base réponde.

Oubliez en revanche `sleep 10` dans la commande de démarrage. C’est trop long neuf fois sur dix, et trop court le jour où ça compte.

## Avec Vercio

Vercio déploie votre fichier Compose tel quel, avec ses conditions. Un service de migration en échec fait échouer le déploiement, et la version précédente est remise en place. Sa carte des conteneurs montre aussi qui démarre après qui. Pour préparer votre fichier, suivez le guide [Ajouter une application](page:docs/new-app).

Référence : [l’ordre de démarrage dans la documentation de Docker](https://docs.docker.com/compose/how-tos/startup-order/).
