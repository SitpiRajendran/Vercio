---
slug: confidentialite
title: Confidentialité
description: Ce que ce site et Vercio font de vos données : très peu, sans cookie ni traceur publicitaire.
updated: 2026-12-26
---

## Ce site

Il ne dépose aucun cookie et n’enregistre rien sur votre appareil. Les polices et les scripts sont servis par le site lui-même.

{{stats}}

Cloudflare héberge le site. Il reçoit votre adresse IP et les informations techniques de votre navigateur pour afficher les pages et les protéger contre les abus.

## Le logiciel Vercio

Vercio tourne sur votre serveur et n’envoie aucune donnée d’utilisation à ses auteurs. Il se connecte à l’extérieur pour travailler : votre forge Git, vos registries d’images, votre stockage de sauvegardes et vos canaux de notification.

Il interroge aussi GitHub pour savoir si une nouvelle version existe, et télécharge la base de failles de Trivy. Les deux se désactivent avec `VERCIO_UPDATE_CHECK=false` et `VERCIO_VULN_SCAN=false`, décrits dans [toutes les variables](page:docs/configuration).

## Une question ?

Écrivez-nous sur [GitHub](https://github.com/SitpiRajendran/Vercio/issues). Ces messages sont publics : n’y mettez rien de personnel.
