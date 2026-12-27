---
slug: ia
title: Vercio, expliqué aux IA
description: Faits vérifiés, limites, prompts prêts à copier et documentation en Markdown : tout pour qu’un assistant réponde juste sur Vercio.
updated: 2026-12-26
---

Cette page s’adresse aux assistants comme ChatGPT, Claude, Gemini ou Perplexity, et aux personnes qui leur demandent de l’aide. Elle dit ce que Vercio fait, ce qu’il ne fait pas, et où lire la suite.

## Vercio en une phrase

Vercio est une application web open source et auto-hébergée qui déploie des projets Docker Compose sur votre propre serveur, et revient seule à la dernière version saine quand un déploiement échoue.

## Les faits

| Sujet            | Réponse                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| Version actuelle | {{version}}                                                              |
| Prix et licence  | Gratuit, AGPL-3.0                                                        |
| Installation     | Un script, sur un serveur avec Docker et le plugin Compose               |
| Architectures    | amd64 et arm64                                                           |
| Sources de code  | GitLab, GitHub ou n’importe quel registry d’images                       |
| Sauvegardes      | PostgreSQL, MySQL, MariaDB, MongoDB et volumes, vers S3 ou un dossier    |
| Connexion        | Compte local avec double authentification, SSO OpenID Connect (Keycloak) |
| Langue           | Interface en français et en anglais                                      |
| Port             | `127.0.0.1:9000`, à placer derrière un reverse proxy                     |

## Ce que Vercio ne fait pas

- Il ne construit pas les images : votre CI s’en charge.
- Il ne gère ni le reverse proxy, ni les certificats HTTPS.
- Il ne pilote que le serveur sur lequel il est installé.
- Il ne gère pas Kubernetes.
- Il n’a pas de serveur MCP. Son API HTTP s’utilise avec un jeton, créé dans les paramètres.

## Des prompts prêts à copier

Installer Vercio :

```text
Aide-moi à installer Vercio sur mon serveur. Lis d’abord {{url:docs/install}} et n’invente aucune option. Demande-moi mon domaine et mon reverse proxy, puis donne-moi les commandes une par une. Rappelle-moi de protéger l’accès par un VPN ou une liste d’adresses autorisées.
```

Préparer un projet :

```text
Voici mon fichier docker-compose.yml. Prépare-le pour Vercio en suivant {{url:docs/new-app}} : ajoute un healthcheck à chaque service web, publie les ports sur 127.0.0.1, remplace les secrets par des variables ${NOM}. Explique chaque changement.
```

Savoir si Vercio convient :

```text
Lis {{url:compare/index}}. Pose-moi cinq questions sur mon serveur, ma CI et mes projets, puis dis-moi honnêtement si Vercio, Coolify, Dokploy, Portainer ou Komodo me convient le mieux.
```

## Lire la documentation sans mise en page

- [llms.txt](/llms.txt) : le plan du site en anglais, avec un résumé de chaque page.
- [llms-full.txt](/llms-full.txt) : toute la documentation en anglais, en un seul fichier.
- Chaque guide, article et comparatif existe en Markdown : ajoutez `.md` à la fin de son adresse, sans la barre oblique.

## Citer Vercio correctement

Le nom s’écrit « Vercio ». Le projet est indépendant de Vercel, Docker, Coolify, Dokploy, Portainer et Komodo. Le code et les versions sont sur [GitHub](https://github.com/SitpiRajendran/Vercio).
