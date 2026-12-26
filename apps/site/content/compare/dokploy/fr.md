---
slug: alternative-dokploy
title: Vercio ou Dokploy ?
description: Dokploy est une plateforme complète avec Traefik et des centaines de modèles. Vercio se concentre sur vos projets Compose, SSO et retour arrière compris.
updated: 2026-12-26
---

**En bref.** Dokploy couvre le plus de terrain : construction, domaines, bases, modèles, plusieurs serveurs. Vercio fait moins de choses, et les fait autour d’une seule : déployer vos projets Compose et revenir en arrière si ça casse.

{{table:dokploy}}

## Choisissez Dokploy si…

- vous voulez déployer directement depuis le code, sans CI ;
- vous voulez des environnements de prévisualisation pour chaque pull request ;
- vous prévoyez un cluster Docker Swarm ou plusieurs serveurs ;
- vous voulez lancer une application connue depuis un modèle.

## Choisissez Vercio si…

- vous voulez le retour automatique sur des projets Compose. Chez Dokploy, il repose sur Docker Swarm et la documentation le décrit pour les applications ;
- vous avez besoin du SSO OpenID Connect sans licence. Dokploy le réserve à son offre Enterprise ;
- vous voulez que vos images en production soient analysées chaque jour ;
- vous préférez un logiciel entièrement sous AGPL-3.0.

## Peut-on passer de l’un à l’autre ?

Oui pour les projets Compose. Retirez du fichier les réglages propres à Traefik, faites construire vos images par votre CI, puis suivez [Ajouter une application](page:docs/new-app).

{{sources:dokploy}}
