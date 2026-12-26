---
slug: deployer-sans-ssh
title: Déployer en SSH marche très bien, jusqu’au jour où
description: git pull et docker compose up suffisent longtemps. Cinq signes que votre script de déploiement a fait son temps, et quoi mettre à la place.
date: 2026-12-26
---

```bash
ssh serveur 'cd mon-site && docker compose pull && docker compose up -d'
```

Cette ligne a mis en ligne d’innombrables sites, et elle n’a rien de honteux. Si vous avez un seul projet et que vous êtes seul à y toucher, gardez-la. Voici quand elle commence à coûter cher.

## Cinq signes qu’il est temps de changer

1. **Personne ne sait quelle version tourne.** Le tag dit `latest`, le serveur a trois semaines de retard, et il faut ouvrir un terminal pour le savoir.
2. **Revenir en arrière prend une recherche dans l’historique du shell.** En pleine panne, bien sûr.
3. **Votre clé SSH traîne dans la CI.** Celui qui modifie le pipeline peut faire ce qu’il veut sur le serveur.
4. **Un collègue veut redémarrer un service** et vous devez lui donner un accès complet.
5. **Les sauvegardes sont dans un cron** que personne n’a regardé depuis un an.

## Pourquoi pas Kubernetes ?

Parce que vous avez un serveur, pas une flotte. Kubernetes répond à des questions que vous ne vous posez pas encore, et il en apporte de nouvelles.

## Le juste milieu

Gardez votre fichier Compose et votre CI. Ajoutez seulement ce qui manque entre les deux : un historique, un contrôle de santé, un retour arrière, des droits par personne.

C’est la place de Vercio. Votre CI construit l’image, Vercio la déploie, attend qu’elle soit saine, et remet la précédente si besoin. Il n’a pas besoin de votre clé SSH : il tourne sur le serveur et la CI lui envoie un webhook. Si elle ne peut pas le joindre, il surveille lui-même le registry.

Et si vous arrêtez Vercio ? Vos sites continuent de tourner. Vos fichiers Compose restent les vôtres.

[Installer Vercio](page:docs/install) prend un script et quelques lignes de configuration pour votre proxy.
