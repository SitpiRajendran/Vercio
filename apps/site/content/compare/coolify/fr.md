---
slug: alternative-coolify
title: Vercio ou Coolify ?
description: Projets Compose : Vercio revient seul en arrière, sauvegarde vos données avant chaque mise à jour et prouve chaque semaine qu’elles se restaurent.
updated: 2026-12-26
---

**En bref.** Vercio est fait pour les projets Docker Compose que vous ne pouvez pas vous permettre de casser. Il se branche sur votre CI et votre proxy, revient seul à la version saine et teste vraiment vos sauvegardes.

## Ce que Vercio fait de plus pour vos projets Compose

- **Retour automatique.** Un conteneur ne démarre pas ? La dernière version saine revient seule. Coolify précise que ses [mises à jour progressives](https://coolify.io/docs/applications/deployments/rolling-updates) et ses [retours arrière](https://coolify.io/docs/applications/deployments/rollbacks) ne couvrent pas Docker Compose.
- **Un retour complet.** Images et fichier Compose reviennent ensemble, tels qu’ils étaient. Vous gardez vos variables actuelles ou reprenez celles d’époque, au choix. Vos données reviennent aussi, si vous le demandez : les bases sont sauvegardées juste avant chaque déploiement.
- **Des sauvegardes prouvées.** Chaque semaine, Vercio restaure vos bases dans un conteneur jetable et compte les lignes. Vous savez combien de temps prend une restauration avant d’en avoir besoin.
- **Bases et volumes restaurés depuis l’interface**, avec chiffrement si vous le voulez et contrôle d’intégrité.
- **Mises à jour sans coupure** pour les services Compose qui s’y prêtent.
- **Votre installation reste la vôtre.** Votre CI construit, votre nginx, Traefik ou Caddy garde ses certificats. Si Vercio s’arrête, vos sites tournent.

{{table:coolify}}

## Quand Coolify vous ira mieux

Coolify est une plateforme plus large : il construit les images, gère les certificats, pilote plusieurs serveurs et propose un catalogue d’applications. Si vous partez de zéro, sans CI ni proxy, c’est un bon choix.

## Peut-on passer de l’un à l’autre ?

Oui, si vos projets sont en Compose. Gardez le fichier, publiez vos images dans un registry depuis votre CI, puis créez le projet dans Vercio. Le guide [Ajouter une application](page:docs/new-app) détaille chaque étape. Sauvegardez vos volumes avant de commencer.

{{sources:coolify}}
