---
slug: secrets-docker-compose
title: Où ranger ses mots de passe avec Docker Compose
description: Fichier .env, variables ou secrets Compose : ce que chaque méthode protège vraiment, et comment garder un mot de passe hors de Git et de vos images.
date: 2027-01-18
---

`POSTGRES_PASSWORD: motdepasse123`, écrit en clair dans un fichier Compose, lui-même envoyé dans Git. Presque tout le monde l’a fait une fois. Voici comment faire mieux, sans installer un coffre-fort d’entreprise.

## Qui peut lire quoi ?

| Méthode                     | Dans Git ?                    | Visible avec `docker inspect` ? |
| --------------------------- | ----------------------------- | ------------------------------- |
| En clair dans `compose.yml` | Oui                           | Oui                             |
| `.env` et `${VARIABLE}`     | Non, s’il est ignoré          | Oui                             |
| `secrets` de Compose        | Non, si le fichier est ignoré | Non                             |

Toute personne qui a accès à Docker sur le serveur peut lancer `docker inspect`. Mais elle pourrait aussi devenir administratrice de la machine. Le vrai danger est ailleurs : Git, les logs, les captures d’écran et les images.

## Le minimum : un fichier .env

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD:?mot de passe manquant}
```

```bash
echo "DB_PASSWORD=$(openssl rand -hex 24)" >> .env
chmod 600 .env
echo ".env" >> .gitignore
```

Le `:?` change tout. Sans lui, une variable oubliée devient une chaîne vide et le conteneur démarre avec un réglage bancal. Avec lui, Compose s’arrête et vous dit laquelle manque.

## Mieux : les secrets de Compose

Compose peut monter un secret comme un fichier, dans `/run/secrets`. Il n’apparaît plus dans l’environnement du conteneur.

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

Les images officielles de PostgreSQL, MySQL et MariaDB acceptent ces variables qui finissent par `_FILE`. Votre propre application doit savoir lire le fichier.

Ne vous y trompez pas : le fichier reste en clair sur le serveur. Les secrets de Compose évitent les fuites accidentelles, ils ne chiffrent rien.

## Le piège des images

Un secret passé avec `ARG` ou copié pendant le build reste dans l’image, même si une étape suivante le supprime. N’importe qui peut le relire avec `docker history`. Pour un token nécessaire au build, utilisez un montage temporaire :

```dockerfile
RUN --mount=type=secret,id=npm_token \
    NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

## Un mot de passe est parti dans Git

Changez-le tout de suite. Le supprimer dans un nouveau commit ne suffit pas, l’historique le garde. Réécrire l’historique vient ensuite, si vous y tenez.

## Avec Vercio

Vous écrivez `${DB_PASSWORD}` dans le fichier Compose et vous saisissez la valeur dans l’interface. Vercio la chiffre dans sa base et la transmet au moment du déploiement. Tout repose sur une clé, `VERCIO_SECRET_KEY` : [gardez-en une copie hors du serveur](page:docs/data).

Pour aller plus loin : [les secrets dans la documentation de Compose](https://docs.docker.com/compose/how-tos/use-secrets/).
