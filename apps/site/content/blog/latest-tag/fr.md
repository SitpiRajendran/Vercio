---
slug: tag-latest-docker
title: Le tag latest de Docker ne veut pas dire « la dernière version »
description: latest est un tag comme un autre, et il peut changer sans prévenir. Quand l’utiliser, et comment épingler une image par son empreinte.
date: 2027-01-21
---

Vous lancez `docker compose up -d`, rien ne se passe, et votre site reste sur la version du mois dernier. Le fichier dit pourtant `latest`. Docker n’a pas menti, c’est le nom du tag qui trompe.

## Ce que latest est vraiment

`latest` est le tag que Docker utilise quand vous n’en donnez pas. Rien de plus. Il pointe vers l’image que quelqu’un a publiée sous ce nom, qui peut être vieille, en test, ou destinée à une autre branche.

Et sur votre serveur, il désigne la dernière image **téléchargée**. `docker compose up` ne vérifie pas s’il en existe une plus récente. Pour cela, il faut demander :

```bash
docker compose pull && docker compose up -d
```

## Pourquoi c’est gênant en production

- **Vous ne savez pas ce qui tourne.** Deux serveurs en `latest` peuvent avoir deux versions différentes.
- **Vous ne pouvez pas revenir en arrière.** Le tag a déjà bougé, et l’ancienne image n’a plus de nom.
- **Une mise à jour peut arriver sans que vous le vouliez.** Un `pull` de routine, et vous changez de version majeure de base de données.

## Quatre façons de l’écrire

| Écriture                  | Ce qui peut changer                    | Pour quoi faire                 |
| ------------------------- | -------------------------------------- | ------------------------------- |
| `postgres:latest`         | Tout, même la version majeure          | Un essai sur votre poste        |
| `postgres:17`             | Les correctifs de la version 17        | La plupart des services         |
| `postgres:17.6`           | La reconstruction de l’image seulement | Quand chaque version compte     |
| `postgres@sha256:84962f…` | Rien                                   | Savoir exactement ce qui tourne |

Un tag est une étiquette que l’on peut décoller. L’empreinte, elle, est calculée à partir du contenu : si l’image change, l’empreinte change aussi.

## Trouver l’empreinte d’une image

Celle d’une image déjà présente :

```bash
docker inspect --format '{{index .RepoDigests 0}}' postgres:17
```

Celle qui est publiée en ce moment, sans rien télécharger :

```bash
docker buildx imagetools inspect postgres:17
```

Si les deux diffèrent, une image plus récente vous attend.

## Une règle simple pour vos propres images

Dans votre CI, publiez deux tags à chaque build : `latest` pour la commodité, et un tag qui ne bouge jamais, comme le numéro du commit ou `v1.4.2`. Vous déployez avec le premier, vous revenez en arrière avec le second.

L’épinglage a un revers : une image figée ne reçoit plus de correctifs de sécurité. Il faut donc un moyen de savoir quand la faire bouger, comme Renovate ou un outil de déploiement.

## Avec Vercio

Vous gardez `latest` dans votre fichier. Au moment de déployer, Vercio note l’empreinte exacte de chaque image et c’est elle qu’il lance. L’historique dit donc toujours ce qui tournait, et [le retour arrière](page:blog/automatic-rollback) retrouve la bonne image même si le tag a bougé. [Voir le détail d’un déploiement](page:docs/how-it-works).
