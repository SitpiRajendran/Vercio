---
slug: docker-compose-sans-coupure
title: Mettre à jour un site avec Docker Compose sans coupure
description: docker compose up arrête l’ancienne version avant de lancer la nouvelle. Ce qu’on peut faire avec Traefik, nos mesures et les cas où il faut renoncer.
date: 2027-02-08
---

Vous lancez `docker compose up -d`, et pendant quelques secondes vos visiteurs voient une erreur 502. C’est le fonctionnement normal de Compose : il arrête l’ancien conteneur, puis démarre le nouveau. Peut-on faire mieux sans passer à Kubernetes ?

## Commencez par mesurer

Une coupure de 3 secondes à 6 h du matin ne gêne souvent personne. Avant d’ajouter des pièces, chronométrez la vôtre pendant une mise à jour :

```bash
while true; do
  curl -s -o /dev/null -w '%{time_total}s %{http_code}\n' https://mon-site.fr/health
  sleep 0.2
done
```

Si l’essentiel du temps vient du démarrage de l’application, c’est là qu’il faut travailler d’abord.

## Le principe

Il faut que deux versions tournent ensemble quelques instants, derrière un reverse proxy qui sait à laquelle parler :

1. lancer la nouvelle version à côté de l’ancienne ;
2. attendre qu’elle soit saine ;
3. arrêter l’ancienne.

## Avec Compose et Traefik

Votre service ne doit avoir ni `container_name` ni port publié sur l’hôte : deux conteneurs ne peuvent pas partager le même. C’est Traefik qui reçoit les visiteurs. Un [healthcheck](page:blog/healthcheck) est obligatoire.

```bash
docker compose pull web
ancien=$(docker compose ps -q web)
docker compose up -d --no-deps --no-recreate --scale web=2 --wait web
docker stop "$ancien" && docker rm "$ancien"
docker compose up -d --no-deps --no-recreate --scale web=1 web
```

## Ce que nous avons mesuré

Nous avons lancé 250 requêtes pendant cette bascule, avec Traefik v3.6 et un petit serveur web. Résultat : 248 réponses correctes, une erreur 502 et un délai dépassé.

C’est bien mieux qu’une coupure franche, mais ce n’est pas zéro. Au moment de l’arrêt, Traefik envoie encore une ou deux requêtes à l’ancien conteneur. Pour réduire ce reste, l’application doit terminer les requêtes en cours quand elle reçoit `SIGTERM`, et le proxy peut réessayer celles qui échouent.

## Quand il faut renoncer

- **Une base de données.** Deux PostgreSQL ne doivent jamais écrire dans le même volume. Une courte coupure est la bonne réponse.
- **Une migration qui casse l’ancienne version.** Si vous renommez une colonne, l’ancien code plante pendant la bascule. Ajoutez la nouvelle colonne d’abord, supprimez l’ancienne lors d’une mise en ligne suivante.
- **Une tâche planifiée.** Deux exemplaires, et vos clients reçoivent deux fois le même e-mail.

## Avec Vercio

Vercio propose une « mise à jour sans coupure », à activer service par service. Un petit relais nginx garde le port, la nouvelle version démarre à côté, et l’ancienne ne s’arrête qu’une fois la nouvelle saine. Vercio vous dit quand un service ne s’y prête pas, et pourquoi.

Les limites ci-dessus restent valables : aucun outil ne rend compatibles deux versions qui ne le sont pas. Si vous avez besoin de plusieurs serveurs, il vous faut un orchestrateur, et Vercio n’en est pas un. Sinon, [voyez comment se passe un déploiement](page:docs/how-it-works).
