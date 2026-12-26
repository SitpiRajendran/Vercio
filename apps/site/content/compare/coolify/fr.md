---
slug: alternative-coolify
title: Vercio ou Coolify ?
description: Coolify construit vos images et gère le HTTPS. Vercio garde votre CI et votre proxy, et ramène vos projets Compose à la dernière version saine.
updated: 2026-12-26
---

**En bref.** Prenez Coolify si vous partez de zéro et voulez une plateforme qui fait tout. Prenez Vercio si vous avez déjà une CI, un reverse proxy et des fichiers Compose, et que vous voulez les déployer sans risque.

{{table:coolify}}

## Choisissez Coolify si…

- vous voulez que l’outil construise vos images depuis Git ;
- vous n’avez pas de reverse proxy et voulez des certificats automatiques ;
- vous gérez plusieurs serveurs depuis un seul écran ;
- vous cherchez un catalogue d’applications prêtes à lancer.

## Choisissez Vercio si…

- votre CI GitLab ou GitHub construit déjà vos images ;
- vos projets sont des fichiers Compose, et vous voulez un retour automatique quand un déploiement échoue. La documentation de Coolify précise que ses mises à jour progressives ne couvrent pas les applications Docker Compose ;
- vous tenez à votre nginx, votre Traefik ou votre Caddy tel qu’il est ;
- vous voulez une interface en français.

## Peut-on passer de l’un à l’autre ?

Oui, si vos projets sont en Compose. Gardez le fichier, publiez vos images dans un registry depuis votre CI, puis créez le projet dans Vercio. Le guide [Ajouter une application](page:docs/new-app) détaille chaque étape. Sauvegardez vos volumes avant de commencer.

{{sources:coolify}}
