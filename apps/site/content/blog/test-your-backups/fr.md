---
slug: sauvegarder-postgres-docker
title: Une sauvegarde jamais restaurée n’est pas une sauvegarde
description: Sauvegarder PostgreSQL dans Docker, la sortir du serveur et surtout la restaurer pour de vrai : la méthode en quatre commandes.
date: 2026-12-26
---

Un fichier `backup.sql.gz` créé chaque nuit rassure. Il peut aussi être vide depuis trois mois. La seule preuve, c’est une restauration.

## Ne copiez pas le volume à chaud

Copier le dossier de données d’une base qui tourne donne souvent une copie incohérente. Utilisez l’outil de la base :

```bash
docker compose exec -T db pg_dump -U app app | gzip > app-$(date +%F).sql.gz
```

Attention à un piège : si `pg_dump` échoue, `gzip` crée quand même un fichier. Dans un script bash, ajoutez `set -o pipefail` au début pour que l’erreur remonte.

## Sortez-la du serveur

Une sauvegarde sur le même disque disparaît avec lui. Envoyez-la vers un stockage S3 ou une autre machine. Si vous la chiffrez, rangez la phrase secrète ailleurs que sur ce serveur.

## Restaurez-la, vraiment

Lancez une base jetable et rejouez le fichier dedans :

```bash
docker run --rm -d --name test-restauration -e POSTGRES_PASSWORD=test postgres:17
```

```bash
gunzip -c app-2026-12-26.sql.gz | docker exec -i test-restauration psql -v ON_ERROR_STOP=1 -U postgres
```

Des erreurs sur un rôle inconnu ? Créez-le dans la base de test, ou ajoutez `--no-owner --no-acl` à `pg_dump`. Comptez ensuite les lignes d’une table que vous connaissez, puis supprimez la base :

```bash
docker stop test-restauration
```

Mettez un rappel tous les trois mois. Notez le temps que ça prend : c’est la durée de votre prochaine vraie panne.

## Avec Vercio

Vercio planifie les sauvegardes de PostgreSQL, MySQL, MariaDB, MongoDB et de vos volumes, vers S3 ou un dossier, chiffrées si vous le demandez. La restauration se lance depuis l’interface.

Et il fait l’essai à votre place : chaque semaine, il restaure vos bases dans un conteneur jetable, sans réseau, compte les tables et les lignes, et note la durée. Si une base ne revient pas, vous êtes prévenu.

Pensez aussi à sauvegarder Vercio lui-même, et à garder `VERCIO_SECRET_KEY` hors du serveur. Tout est dans [le guide des sauvegardes](page:docs/backups).
