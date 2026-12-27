---
slug: docker-exit-code-137
title: Exit code 137 : pourquoi Docker a tué votre conteneur
description: Le code 137 veut dire que le conteneur a été arrêté de force, souvent par manque de mémoire. Comment le confirmer, trouver la cause et fixer une limite.
date: 2027-02-01
---

`Exited (137)`. Pas de message d’erreur, pas de trace dans les logs de l’application : elle n’a pas eu le temps d’en écrire. Le chiffre, lui, dit déjà beaucoup.

## Ce que veut dire 137

137, c’est 128 + 9. Le processus a reçu le signal 9, `SIGKILL`, celui qu’on ne peut pas refuser. Deux causes couvrent presque tous les cas :

- **le manque de mémoire** : Linux a tué le processus pour protéger le reste ;
- **un arrêt trop lent** : après `docker stop`, l’application n’a pas quitté dans les 10 secondes, et Docker a forcé.

## Savoir laquelle

```bash
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' mon-conteneur
```

`true 137` : c’est la mémoire. `false 137` : regardez plutôt du côté de l’arrêt, ou de la mémoire du serveur entier. Dans ce dernier cas, le noyau garde une trace :

```bash
sudo journalctl -k | grep -i "killed process"
```

## Cause n° 1 : la mémoire

Regardez d’abord ce que consomment vos conteneurs :

```bash
docker stats --no-stream
```

Sans limite, un conteneur peut prendre toute la mémoire du serveur, et Linux choisit alors sa victime. C’est parfois la base de données, qui n’y était pour rien. Une limite garde le problème chez le coupable :

```yaml
services:
  web:
    image: ghcr.io/mon-organisation/mon-site:latest
    mem_limit: 512m
    restart: unless-stopped
```

Mesurez la consommation en temps normal, puis ajoutez de la marge, autour de 50 %. Une limite trop juste crée exactement la panne que vous vouliez éviter.

Certains programmes doivent aussi connaître leur limite :

| Programme | Réglage                                                           |
| --------- | ----------------------------------------------------------------- |
| Node.js   | `NODE_OPTIONS=--max-old-space-size=384`                           |
| Java      | `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75`                       |
| Redis     | `--maxmemory 256mb --maxmemory-policy allkeys-lru`, pour un cache |

Si la consommation monte sans jamais redescendre, vous avez une fuite de mémoire. Augmenter la limite ne fait que retarder l’arrêt suivant.

## Cause n° 2 : un arrêt trop lent

Au moment d’un `docker stop`, l’application reçoit `SIGTERM` et doit se fermer. Souvent, elle ne le voit jamais, parce qu’un shell se trouve entre les deux :

```dockerfile
# Le shell reçoit le signal, pas node
CMD npm start

# node reçoit le signal
CMD ["node", "server.js"]
```

Si votre application a vraiment besoin de plus de temps, pour finir une tâche par exemple, donnez-lui en avec `stop_grace_period: 60s`.

## Avec Vercio

Vercio garde dix minutes d’historique du processeur et de la mémoire de chaque conteneur, et peut vous alerter en cas de saturation répétée. Quand un conteneur est tué, la notification précise « arrêté par manque de mémoire (OOM) » : vous savez où chercher avant d’avoir ouvert un terminal. [Voir l’usage au quotidien](page:docs/everyday).

Référence : [les limites de ressources dans la documentation de Docker](https://docs.docker.com/engine/containers/resource_constraints/).
