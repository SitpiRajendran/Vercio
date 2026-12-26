---
slug: retour-arriere-docker-compose
title: Docker Compose ne revient pas en arrière. Voici comment y remédier
description: Un healthcheck, l’option --wait et une version épinglée : la recette d’un retour arrière automatique avec Docker Compose, expliquée simplement.
date: 2026-12-26
---

`docker compose up -d` remplace l’ancien conteneur par le nouveau. Si le nouveau plante, l’ancien n’est plus là. Compose n’a pas de commande pour annuler. Il faut construire ce filet soi-même, et il tient en trois morceaux.

## 1. Dire ce que « ça marche » veut dire

Un conteneur démarré n’est pas une application qui répond. Le `healthcheck` fait la différence :

```yaml
services:
  web:
    image: ghcr.io/mon-organisation/mon-site:latest
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:3000/health']
      interval: 10s
      retries: 5
```

Testez une vraie route, qui touche ce dont l’application a besoin. Vérifiez que `wget` ou `curl` existe bien dans l’image.

## 2. Attendre le verdict

```bash
docker compose up -d --wait --wait-timeout 120
```

Avec `--wait`, la commande échoue si un service n’est pas sain à temps. Votre script sait enfin si le déploiement a réussi.

## 3. Savoir où revenir

C’est ici que beaucoup de scripts échouent. Si votre fichier dit `latest`, « la version d’avant » n’existe plus : le tag pointe déjà sur l’image cassée. Notez l’empreinte de l’image qui tourne avant de déployer :

```bash
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/mon-organisation/mon-site:latest
```

En cas d’échec, relancez Compose avec cette empreinte à la place du tag.

## Ce que le retour arrière ne répare pas

Revenir à l’ancienne image ne défait pas une migration de base de données. Écrivez vos migrations pour que l’ancienne version puisse encore tourner après : ajoutez une colonne d’abord, supprimez l’ancienne une version plus tard.

## Vercio fait ces trois étapes pour vous

Vercio épingle chaque image par son empreinte, lance `docker compose up --wait` et revient seul à la dernière version saine si un service ne démarre pas. Vous pouvez aussi choisir une version plus ancienne dans l’historique, en un clic.

Il n’a besoin que d’une chose de votre part : le `healthcheck`. [Voir comment préparer votre application](page:docs/new-app).
