---
slug: alternative-watchtower
title: Watchtower est archivé : par quoi le remplacer ?
description: Le dépôt de Watchtower est en lecture seule depuis décembre 2025. Les alternatives pour mettre à jour vos conteneurs Docker, avec leurs limites.
date: 2027-01-14
---

Pendant des années, Watchtower a mis à jour des conteneurs pendant que tout le monde dormait. Son dépôt officiel, `containrrr/watchtower`, est [archivé depuis le 17 décembre 2025](https://github.com/containrrr/watchtower). Il ne recevra plus de correctifs, y compris de sécurité.

## Faut-il l’enlever tout de suite ?

Vos conteneurs ne vont pas s’arrêter. Mais Watchtower a accès au socket Docker, donc à tout le serveur. Garder un programme aussi puissant sans correctifs n’est pas une bonne idée. Prévoyez son remplacement.

## Ce que Watchtower ne faisait pas

C’est l’occasion de se demander si la mise à jour silencieuse vous convenait. Watchtower remplaçait l’image, puis passait à la suite. Si la nouvelle version ne démarrait pas, vous l’appreniez par vos visiteurs. Il ne connaissait pas non plus vos fichiers Compose : il recréait les conteneurs un par un.

## Les options

| Besoin                                               | Solution                                            |
| ---------------------------------------------------- | --------------------------------------------------- |
| Garder exactement le même fonctionnement             | Un fork maintenu, comme `nicholas-fedor/watchtower` |
| Être prévenu, et décider soi-même                    | Un outil de notification, comme Diun                |
| Suivre les versions dans Git, avec une relecture     | Renovate ou Dependabot                              |
| Déployer, vérifier et revenir en arrière si ça casse | Un outil de déploiement, comme Vercio               |

**Le fork** demande le moins d’efforts : vous changez le nom de l’image. Vérifiez qu’il est toujours actif avant de lui confier votre serveur.

**Renovate** convient très bien si vos fichiers Compose sont dans Git. Il ouvre une demande de modification pour chaque nouvelle version, et vous gardez l’historique.

## Mettre à jour tout seul, ou pas ?

Tout dépend du service.

- **Votre propre application** : oui, si elle a un healthcheck et un moyen de revenir en arrière.
- **Un correctif du même tag**, comme `postgres:17` reconstruit avec une faille en moins : oui, de préférence à une heure choisie.
- **Une version majeure de base de données** : jamais. [Passer à PostgreSQL 18](page:blog/postgres-upgrade) demande un export et un import.

## Une version simple avec cron

Pour un petit serveur, ceci suffit souvent :

```bash
cd /srv/mon-site && docker compose pull --quiet && docker compose up -d --wait
```

Avec `--wait`, la commande échoue si un service n’est pas sain. Envoyez-vous un message dans ce cas, sinon vous aurez refait Watchtower.

## Ce que fait Vercio

Vercio surveille le registry ou reçoit un webhook de votre CI, déploie la nouvelle image, attend qu’elle soit saine, et remet la précédente en cas d’échec. Pour postgres, redis et les autres images que vous ne construisez pas, il signale les correctifs et vous laisse choisir le moment. Il ne fait rien dans votre dos.

Il travaille par projet Compose, pas sur tous les conteneurs de la machine. Si vous cherchez un outil invisible qui met tout à jour, le fork reste plus adapté. Sinon, [voyez comment il fonctionne au quotidien](page:docs/everyday).
