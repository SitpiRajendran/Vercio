---
slug: mettre-a-jour-postgresql-docker
title: Passer à PostgreSQL 18 dans Docker sans perdre ses données
description: Changer le tag postgres:17 en postgres:18 ne suffit pas. La méthode complète avec Docker Compose : export, nouveau volume, import et vérification.
date: 2027-01-07
---

Vous remplacez `postgres:17` par `postgres:18`, vous relancez, et la base refuse de démarrer. C’est normal, et vos données sont toujours là. PostgreSQL ne sait pas lire les fichiers d’une autre version majeure.

## Ce qui change avec PostgreSQL 18

L’image officielle a aussi déplacé son dossier de données. Le volume se monte désormais un niveau plus haut :

| Version     | Volume à monter            |
| ----------- | -------------------------- |
| 17 et avant | `/var/lib/postgresql/data` |
| 18 et après | `/var/lib/postgresql`      |

Si vous gardez l’ancien chemin, l’image s’arrête avec un long message qui commence par `Error: in 18+, these Docker images are configured to store database data in a format…`.

## La méthode, étape par étape

Prévoyez une coupure : arrêtez l’application pour que personne n’écrive pendant l’opération. Ici, le service s’appelle `db` et l’utilisateur `app`.

**1. Exporter depuis l’ancienne version**

```bash
docker compose stop web
docker compose exec -T db pg_dumpall -U app > dump.sql
tail -n 3 dump.sql
```

La fin du fichier doit contenir `PostgreSQL database cluster dump complete`. Sinon, l’export est incomplet : arrêtez-vous là.

**2. Changer l’image et utiliser un nouveau volume**

```yaml
services:
  db:
    image: postgres:18
    volumes:
      - pgdata18:/var/lib/postgresql

volumes:
  pgdata:
  pgdata18:
```

Gardez l’ancien volume `pgdata` dans le fichier. C’est votre billet de retour.

**3. Démarrer et importer**

```bash
docker compose up -d --wait db
docker compose exec -T db psql -U app -d postgres < dump.sql
```

Deux erreurs sont attendues : `role "app" already exists` et `database "app" already exists`. L’image vient de les créer. Toute autre erreur mérite d’être lue.

**4. Recalculer les statistiques**

```bash
docker compose exec -T db vacuumdb -U app --all --analyze-in-stages
```

Sans elles, les premières requêtes peuvent être très lentes.

**5. Vérifier, puis rouvrir**

Comptez les lignes d’une table que vous connaissez, puis relancez l’application avec `docker compose up -d`.

## Revenir en arrière

Remettez `postgres:17` et l’ancien volume dans le fichier, puis relancez. Rien n’a été modifié dans `pgdata`. Ne le supprimez qu’après quelques jours sans souci, et une sauvegarde réussie sur la nouvelle version.

## Et pg_upgrade ?

`pg_upgrade` va bien plus vite sur une grosse base, car il réutilise les fichiers. Il demande en revanche les programmes des deux versions dans le même conteneur, ce que l’image officielle ne fournit pas. En dessous de quelques dizaines de gigaoctets, l’export reste le chemin le plus simple.

## Avec Vercio

Vercio signale qu’une version plus récente existe, mais ne change jamais de version majeure à votre place. Avant l’opération, lancez une [sauvegarde du projet](page:docs/backups). Après, l’explorateur de tables permet de vérifier vos données sans ouvrir de port.

Pour les détails du changement de dossier, voyez la [page de l’image officielle](https://hub.docker.com/_/postgres).
