---
slug: scanner-image-docker-trivy
title: Chercher les failles d’une image Docker avec Trivy
description: Analysez une image Docker en une commande avec Trivy, triez les résultats sans paniquer et bloquez les failles critiques dans votre CI.
date: 2027-02-04
---

Votre code est à jour. Mais l’image qui le transporte contient aussi un système, des bibliothèques et des outils que vous n’avez pas choisis. Trivy, un outil libre, compare tout cela aux failles connues.

## Un premier scan, sans rien installer

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image postgres:17
```

Le premier lancement télécharge la base de failles, les suivants sont plus rapides grâce au volume `trivy-cache`. Notez que l’accès au socket Docker donne beaucoup de pouvoir : pour un usage régulier, figez la version de Trivy au lieu de prendre `latest`.

## Trop de résultats ? C’est normal

Une image courante peut afficher des dizaines de lignes. Ne gardez que celles qui appellent une action :

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed postgres:17
```

`--ignore-unfixed` cache les failles sans correctif publié. Vous ne pouvez rien y faire aujourd’hui, à part changer d’image.

## Par quoi commencer

1. **Critique, corrigeable, dans un service ouvert sur Internet** : cette semaine, voire aujourd’hui.
2. **Critique, corrigeable, dans un service interne** : à la prochaine mise à jour.
3. **Dans un outil jamais lancé**, comme un paquet du système que votre application n’utilise pas : à surveiller.

Un score mesure la gravité de la faille, pas le danger pour vous. Une faille dans un lecteur d’images ne vous concerne pas de la même façon si vos visiteurs envoient des photos ou non.

## Corriger, dans l’ordre du plus simple

- **Reconstruisez l’image** avec une base à jour : `docker build --pull`. Cela suffit souvent.
- **Mettez à jour vos dépendances**, si la faille vient de votre `package.json` ou équivalent.
- **Prenez une base plus petite**, comme une variante `slim` ou `alpine`. Moins de paquets, moins de failles.

## Bloquer dans la CI

Avec `--exit-code 1`, Trivy fait échouer le job :

```bash
trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 ghcr.io/mon-organisation/mon-site:latest
```

Commencez par les failles critiques et corrigeables. Un contrôle qui bloque pour tout finit désactivé au bout d’une semaine. Pour accepter un cas précis, notez son identifiant dans un fichier `.trivyignore`, avec la raison.

## La limite du scan au build

Une image saine en janvier peut être vulnérable en mars, sans avoir changé d’un octet : ce sont les failles connues qui évoluent. Il faut donc analyser aussi **ce qui tourne**, régulièrement.

## Avec Vercio

Vercio lance Trivy après chaque déploiement, puis chaque jour, sur les images en service. Vous recevez un message pour une nouvelle faille critique corrigeable, vous pouvez accepter un risque pour une durée limitée, et refuser de déployer une image touchée si vous activez l’option. Pour postgres ou redis, il indique aussi quand [une image reconstruite](page:blog/latest-tag) est disponible. [Voir la mise à jour des images](page:docs/updating).

Documentation : [trivy.dev](https://trivy.dev/).
