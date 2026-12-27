---
slug: rotation-logs-docker
title: Limiter la taille des logs Docker une bonne fois pour toutes
description: Par défaut, Docker garde les logs sans limite. Le réglage à mettre dans daemon.json ou dans Compose, et l’étape oubliée pour qu’il s’applique.
date: 2027-01-28
---

Un conteneur bavard peut écrire plusieurs gigaoctets de logs par semaine. Par défaut, Docker les garde tous, dans un seul fichier, jusqu’à remplir le disque. Deux lignes de configuration règlent la question.

## Le réglage pour tout le serveur

Ouvrez `/etc/docker/daemon.json`, ou créez-le :

```json
{
  "log-driver": "local",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

Chaque conteneur garde alors au plus trois fichiers de 10 Mo. Les valeurs doivent être entre guillemets, même le chiffre 3. Vérifiez le fichier avant de redémarrer, car une virgule de trop empêche Docker de se lancer :

```bash
sudo dockerd --validate --config-file /etc/docker/daemon.json
```

```bash
sudo systemctl restart docker
```

Ce redémarrage arrête vos conteneurs quelques instants. Faites-le à une heure calme.

## L’étape que tout le monde oublie

Le nouveau réglage ne concerne que les conteneurs **créés après**. Redémarrer un conteneur ne suffit pas, il faut le recréer :

```bash
docker compose up -d --force-recreate
```

Pour vérifier :

```bash
docker inspect --format '{{json .HostConfig.LogConfig}}' mon-conteneur
```

## Le réglage pour un seul service

Si vous ne pouvez pas toucher au serveur, ou si un service parle plus que les autres, mettez la limite dans le fichier Compose :

```yaml
services:
  web:
    image: ghcr.io/mon-organisation/mon-site:latest
    logging:
      driver: local
      options:
        max-size: 10m
        max-file: '3'
```

## local ou json-file ?

| Driver      | Par défaut ? | Rotation d’origine  | À savoir                               |
| ----------- | ------------ | ------------------- | -------------------------------------- |
| `json-file` | Oui          | Aucune              | Lisible par beaucoup d’outils externes |
| `local`     | Non          | 5 fichiers de 20 Mo | Plus compact, recommandé par Docker    |

`docker logs` fonctionne avec les deux. Gardez `json-file`, avec les mêmes limites, si un collecteur comme Promtail lit directement les fichiers.

## Combien garder ?

30 Mo par service représentent souvent plusieurs jours pour un petit site. Si vous devez conserver des logs plus longtemps, par exemple pour une obligation légale, n’augmentez pas la limite : envoyez-les vers un autre serveur.

Pensez aussi à la source. Une application en mode `debug` en production remplit ses 30 Mo en une heure, et l’erreur que vous cherchez a disparu.

Le disque est déjà plein ? Commencez par [libérer de la place sans risque](page:blog/disk-full).

## Avec Vercio

Vercio affiche les logs de chaque conteneur en direct et respecte les réglages de votre fichier Compose. Il ne remplace pas la rotation : posez la limite d’abord. Son alerte de disque faible sert de filet, et [le guide du quotidien](page:docs/everyday) montre où trouver le reste.

Référence : [la configuration des logs dans la documentation de Docker](https://docs.docker.com/engine/logging/configure/).
