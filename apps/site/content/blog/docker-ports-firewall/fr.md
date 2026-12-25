---
slug: docker-contourne-ufw
title: Votre pare-feu ne protège pas vos ports Docker
description: Docker publie ses ports en contournant ufw. Comment le vérifier en une commande, et comment fermer une base de données exposée sans le savoir.
date: 2026-12-26
---

Vous avez activé `ufw`, bloqué tout sauf 22, 80 et 443. Votre base PostgreSQL est pourtant peut-être joignable depuis n’importe où. Ce n’est pas un bug, c’est le fonctionnement normal de Docker.

## Ce qui se passe

Quand un conteneur publie un port, Docker écrit ses propres règles réseau. Le trafic vers le conteneur est redirigé avant d’atteindre les règles d’`ufw`. [La documentation de Docker le dit clairement](https://docs.docker.com/engine/network/packet-filtering-firewalls/) : Docker et ufw sont incompatibles sur ce point.

Cette ligne d’un fichier Compose suffit à exposer une base :

```yaml
ports: ['5432:5432']
```

Sans adresse devant, Docker écoute sur toutes les interfaces du serveur, y compris la publique.

## Vérifier en une commande

```bash
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Cherchez `0.0.0.0:` ou `[::]:`. Tout ce qui suit est ouvert à Internet, sauf si un pare-feu extérieur au serveur le bloque. `127.0.0.1:` veut dire : joignable depuis le serveur seulement.

## Fermer ce qui doit l’être

**Le service n’est utilisé que par d’autres conteneurs.** Supprimez la section `ports`. Les services d’un même projet Compose se parlent déjà par leur nom.

**Le service passe par votre reverse proxy.** Écoutez en local :

```yaml
ports: ['127.0.0.1:8080:3000']
```

**Vous vouliez juste ouvrir la base depuis votre poste.** Passez par un tunnel SSH plutôt que par un port public.

## Et avec Vercio

Vercio montre sur une carte les ports de tous vos projets, et ceux qui sont ouverts à Internet. Vous n’avez plus à relire vos fichiers un par un. Pour consulter une base PostgreSQL, il propose un explorateur de tables et une console SQL sans ouvrir de port.

Un conseil vaut aussi pour Vercio : son interface pilote Docker. Gardez-la derrière un VPN ou une liste d’adresses autorisées, comme l’explique [le guide d’installation](page:docs/install).
