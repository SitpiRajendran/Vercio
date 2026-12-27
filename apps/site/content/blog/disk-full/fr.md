---
slug: docker-disque-plein
title: Docker a rempli votre disque : que supprimer sans risque
description: « No space left on device » : trouvez ce que Docker garde sur le disque, libérez de la place sans perdre de données et évitez que ça recommence.
date: 2027-01-04
---

`no space left on device`. Les sites tombent, la base refuse d’écrire, et le déploiement qui devait tout arranger échoue aussi. Voici l’ordre à suivre, du plus sûr au plus dangereux.

## Trouver le coupable

```bash
docker system df
```

La colonne `RECLAIMABLE` indique ce qui peut être libéré. Quatre suspects reviennent toujours : les images anciennes, le cache de build, les volumes et les logs. Attention, les logs n’apparaissent pas dans ce tableau.

Pour peser les logs :

```bash
sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log | sort -h | tail'
```

## Libérer sans risque

**1. Le cache de build.** Il se reconstruit tout seul, le prochain build sera seulement plus lent.

```bash
docker builder prune
```

**2. Les images qui ne servent à aucun conteneur.** Elles seront téléchargées à nouveau si besoin.

```bash
docker image prune -a
```

Un doute avant de valider ? Si vous gardez d’anciennes images pour revenir en arrière, limitez la commande aux plus vieilles :

```bash
docker image prune -a --filter "until=720h"
```

**3. Un fichier de log énorme.** Videz-le, ne le supprimez pas : Docker garde le fichier ouvert, et l’espace ne serait pas rendu.

```bash
sudo truncate -s 0 /var/lib/docker/containers/<id>/<id>-json.log
```

## Ce qu’il ne faut pas lancer en panique

```bash
docker system prune -a --volumes
```

Cette commande circule beaucoup. Elle supprime les conteneurs arrêtés, puis les volumes anonymes qui ne sont plus utilisés. Une base arrêtée « juste le temps de libérer de la place » peut y passer. Évitez aussi `docker compose down -v`, qui efface les volumes du projet.

Listez d’abord les volumes orphelins, et regardez ce qu’ils contiennent :

```bash
docker volume ls --filter dangling=true
```

## Pourquoi ça revient

Chaque déploiement laisse l’ancienne image sur le disque. Avec une image de 500 Mo et deux mises en ligne par jour, vous pouvez remplir jusqu’à 30 Go en un mois. Trois habitudes suffisent :

- limitez la taille des logs dans la configuration de Docker ;
- nettoyez les images inutilisées une fois par semaine, avec un filtre d’âge ;
- surveillez le disque, avec une alerte à 80 %.

## Avec Vercio

La page **Hôte** montre l’espace restant et ce que Docker occupe : images, conteneurs, volumes, cache. Vous choisissez ce qui part, avec le détail sous les yeux. Vercio peut aussi [vous prévenir](page:docs/everyday) quand le disque devient faible, avant que la base ne s’arrête.

Et avant tout grand ménage, [vérifiez vos sauvegardes](page:blog/test-your-backups).
