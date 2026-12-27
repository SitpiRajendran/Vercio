---
slug: healthcheck-docker-compose
title: Healthcheck Docker Compose : exemples prêts à copier
description: Des healthchecks Docker Compose testés pour PostgreSQL, MySQL, Redis, Node.js et nginx, les bons réglages et les erreurs qui les rendent inutiles.
date: 2026-12-31
---

Un conteneur « Up » n’est pas une application qui répond. Docker sait seulement que le processus tourne. Le `healthcheck` lui apprend à poser la vraie question : est-ce que ça marche ?

## Les exemples par service

**PostgreSQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'pg_isready -U app -d app']
  interval: 10s
  timeout: 5s
  retries: 5
```

**MySQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'mysqladmin ping -h 127.0.0.1 -p"$$MYSQL_ROOT_PASSWORD" --silent']
  interval: 10s
  retries: 5
  start_period: 30s
```

Le double `$$` est voulu : sans lui, Compose remplace la variable avant de lancer le conteneur.

**Redis**

```yaml
healthcheck:
  test: ['CMD', 'redis-cli', 'ping']
  interval: 10s
```

**nginx, ou toute image qui contient wget**

```yaml
healthcheck:
  test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1/']
  interval: 10s
```

**Node.js, sans curl ni wget**

```yaml
healthcheck:
  test:
    - CMD
    - node
    - -e
    - "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  interval: 10s
```

## Que veulent dire les réglages ?

| Réglage        | Rôle                                                      | Par défaut |
| -------------- | --------------------------------------------------------- | ---------- |
| `interval`     | Temps entre deux vérifications                            | 30 s       |
| `timeout`      | Au-delà, la vérification compte comme un échec            | 30 s       |
| `retries`      | Nombre d’échecs de suite avant `unhealthy`                | 3          |
| `start_period` | Délai de démarrage pendant lequel les échecs sont tolérés | 0 s        |

Avec les valeurs par défaut, un service cassé peut mettre plus d’une minute à être signalé. Un `interval` de 10 secondes convient à la plupart des sites.

## Quatre erreurs fréquentes

1. **Utiliser `curl` dans une image qui ne l’a pas.** Le service est déclaré `unhealthy` alors qu’il va bien. Testez la commande avec `docker compose exec`.
2. **Écrire `localhost`.** Selon l’image, ce nom peut désigner l’adresse IPv6 alors que l’application n’écoute qu’en IPv4. `127.0.0.1` évite la surprise.
3. **Tester une page qui répond toujours.** Une page d’accueil statique reste verte quand la base est tombée. Prévoyez une route `/health` qui vérifie l’essentiel.
4. **Croire que Docker redémarre un service `unhealthy`.** Il ne le fait pas : `restart: always` ne réagit qu’à l’arrêt du processus.

## Lire le résultat

```bash
docker inspect --format '{{json .State.Health}}' mon-conteneur
```

Vous y trouvez les dernières vérifications, avec le message d’erreur de chacune.

## À quoi il sert ensuite

Un healthcheck devient utile quand quelqu’un le lit. `docker compose up --wait` échoue si un service n’est pas sain, ce qui rend possible [un retour arrière automatique](page:blog/automatic-rollback). Vercio s’appuie dessus à chaque déploiement : si la nouvelle version ne devient pas saine, il remet la précédente. Il peut aussi vous prévenir quand un service passe `unhealthy`.

La [documentation de Compose](https://docs.docker.com/reference/compose-file/services/#healthcheck) décrit toutes les options.
