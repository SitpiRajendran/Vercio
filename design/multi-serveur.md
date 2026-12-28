# Plusieurs serveurs

Maquette des deux parcours : [`maquettes/parcours-serveurs.html`](maquettes/parcours-serveurs.html). La vue d'un serveur injoignable est dans chacune des trois directions (situation « 4 serveurs, 1 injoignable »).

## Où on en est dans le code

- La base est en partie prête : une table `hosts` avec les types `local` et `agent` (`apps/server/src/db/schema.ts:171`) et un `host_id` obligatoire sur chaque environnement (`:293`).
- **Rien ne lit encore `host_id`.** Le serveur utilise un seul accès à Docker, la commande `docker` locale et des fichiers Compose écrits sur la machine de Vercio (`apps/server/src/deploy/engine.ts:343`, `:411`, `:708`). C'est le plus gros morceau du chantier.
- L'hypothèse demandée tient : un environnement sur un seul serveur, un projet réparti sur plusieurs.

## Principes

1. **Le serveur apparaît quand il aide à décider.** Avec un seul serveur : pas de filtre, pas de colonne, pas de choix à la création. Son nom et sa charge restent visibles à un seul endroit. Le deuxième serveur fait apparaître les groupes.
2. **Un serveur est un lieu nommé par l'utilisateur**, jamais une adresse IP. L'adresse est une information secondaire.
3. **Injoignable n'est pas en panne.** Vercio ne sait plus. Forme en pointillé, gris, jamais de rouge, et l'heure des dernières nouvelles partout où un ancien état s'affiche.
4. **Une cause, une alerte.** Un serveur injoignable donne une seule alerte qui nomme les projets touchés, pas une par conteneur.
5. **Un seul mot.** « Serveur » partout. Aujourd'hui l'interface dit « hôte » (menu, carte) et « serveur » (ports, sauvegardes) pour la même machine. « Serveur principal » pour celui où tourne Vercio, « Vercio » pour l'application.

## Place dans l'interface

| Niveau        | Un serveur                                  | Plusieurs serveurs                                                          |
| ------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| Menu          | « Serveur »                                 | « Serveurs »                                                                |
| Accueil       | Une ligne ou un aplat, sans titre de groupe | Projets groupés par serveur, ceux qui demandent attention en premier        |
| Projet        | Rien                                        | Le nom du serveur à côté de l'environnement : « Production, sur Francfort » |
| Environnement | Rien à la création                          | Choix du serveur, un par environnement                                      |
| Conteneur     | Rien                                        | Rien : l'environnement le dit déjà                                          |
| Recherche     |                                             | Les serveurs sont trouvables, et « @francfort » filtre                      |

## Parcours 1 : ajouter un serveur, puis choisir où déployer

**Ajouter**

1. **Le nommer.** Un nom et une adresse publique. L'adresse sert à ouvrir les sites : aujourd'hui l'interface affiche celle de Vercio (`apps/web/src/components/projects/environment-ports.tsx:108`), ce qui serait faux pour tout autre serveur.
2. **Le relier.** Une commande à lancer sur la machine, avec un code valable 15 minutes. L'écran attend et passe seul à la suite quand le serveur appelle.
3. **Vérifier.** Docker, disque, mémoire, fuseau horaire, projets déjà lancés à la main. Un point orange n'empêche pas de continuer.

L'image à côté montre deux pilules reliées, comme le port et son service sur le site : pointillé fixe tant que rien ne répond, pointillé qui circule une fois relié.

**Choisir où déployer**

- Une ligne par serveur : nom, processeur, mémoire libre, et un choix par environnement.
- Le résultat s'affiche à côté : quel projet tourne où, avec le nouveau en Lagon.
- Un serveur injoignable reste visible, non sélectionnable, avec la raison.
- La conséquence est écrite : « Un essai raté ne gênera pas vos visiteurs » quand production et préproduction sont séparées.

**Cas à prévoir** : port déjà pris sur ce serveur (la vérification est globale aujourd'hui, `apps/server/src/routes/projects.ts:920`), mémoire insuffisante, version de Docker trop ancienne, code expiré, perte de liaison pendant la vérification.

## Parcours 2 : un serveur ne répond plus

| Moment             | Ce que l'utilisateur voit                                                                     | Ce qu'il peut faire                                                |
| ------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Moins de 30 s      | Rien : une coupure brève n'est pas une alerte                                                 |                                                                    |
| Ensuite            | « Archives ne donne plus de nouvelles », les projets touchés, l'heure des dernières nouvelles | Ouvrir le site pour vérifier, réessayer, voir la marche à suivre   |
| Pendant la coupure | États en pointillé, avec leur heure. Actions impossibles désactivées, raison écrite           | Lire l'historique, les versions, les sauvegardes stockées ailleurs |
| Retour             | Les états se remplissent, une ligne d'activité : « Archives est revenu après 14 min »         | Relancer ce qui attendait, si vous avez choisi d'attendre          |

**Marche à suivre proposée**, dans l'ordre : le site répond-il depuis Internet ; la machine est-elle allumée chez l'hébergeur ; peut-on s'y connecter en SSH ; le programme de liaison tourne-t-il.

**Ce qui reste possible** : lire l'historique, les versions, les variables, et télécharger une sauvegarde stockée sur S3. **Ce qui ne l'est plus** : déployer, revenir en arrière, logs, terminal, sauvegarder.

Vercio pourrait aussi tester l'adresse publique du site depuis le serveur principal. « Archives ne donne plus de nouvelles, mais Statistiques répond » rassure bien plus que « injoignable ». Cette mesure n'existe pas aujourd'hui (petit ajout).

## Écrans touchés

| Écran                    | Ce qui change                                                                                                        | Effort d'interface |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Accueil                  | Groupes par serveur ; une erreur Docker par serveur au lieu d'une seule pour tout (`apps/web/src/pages/home.tsx:86`) | M                  |
| Hôte → Serveurs          | Liste, puis page par serveur : charge, disque, Docker, projets, nettoyage                                            | M                  |
| Carte et ports           | Un bloc par serveur ; « hôte seulement » devient « serveur seul »                                                    | M à L              |
| Ports d'un environnement | Adresse du bon serveur ; conflit vérifié par serveur                                                                 | S                  |
| Création d'un projet     | Étape « Où ? » à partir de deux serveurs ; reprise de projets existants sur le serveur choisi                        | M                  |
| Liens entre projets      | Limités au même serveur, avec la raison                                                                              | S                  |
| Sauvegardes              | Préciser de quel « dossier du serveur » et de quelle heure on parle                                                  | S                  |
| Mises à jour de Docker   | Une ligne par serveur, mise à jour un par un                                                                         | M                  |
| Alertes                  | Nom du serveur dans chaque message, filtre par serveur, alerte « injoignable »                                       | S à M              |
| Palette de commandes     | Serveurs trouvables, action « Ajouter un serveur »                                                                   | S                  |

L'effort côté serveur est bien plus lourd. L'ordre conseillé : lire `host_id` partout avec le seul serveur local, puis le programme de liaison, puis les déploiements à distance, puis sauvegardes et mises à jour de Docker.

**Pièges relevés dans le code** : deux serveurs ont le même chemin de disque `/`, leurs alertes se confondraient (`apps/server/src/db/schema.ts:588`) ; un seul Docker lent bloquerait tout l'accueil (`apps/server/src/routes/overview.ts:121`) ; les réseaux partagés sont locaux à une machine (`apps/server/src/deploy/engine.ts:1355`).

## Questions de produit à trancher

Chaque question indique l'hypothèse prise dans les maquettes. Aucune n'est décidée.

| #   | Question                                                                                                                                                                                                    | Hypothèse des maquettes                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1   | **Comment relier un serveur ?** Programme qui appelle Vercio, SSH, ou Docker en TLS ? Docker en TLS seul ne suffit pas : les fichiers Compose, les sauvegardes et les mesures passent aussi par la machine. | Programme installé par une commande, sans port à ouvrir |
| 2   | **Que devient ce qui était prévu quand un serveur est injoignable ?** Un push, une sauvegarde, un déploiement : attendre (combien de temps ?), refuser, abandonner ?                                        | Refusé avec un message clair                            |
| 3   | **Que montrer pendant la coupure ?** Vercio ne garde aujourd'hui aucun dernier état.                                                                                                                        | Dernier état connu, avec son heure, donc à enregistrer  |
| 4   | **Deux projets sur deux serveurs peuvent-ils se joindre ?** Interdire, passer par un port public, ou fournir un réseau privé ?                                                                              | Interdit, avec l'explication                            |
| 5   | **Peut-on déplacer un environnement avec ses données ?** Avec quelle coupure, et que deviennent l'adresse et les fichiers montés ?                                                                          | Non promis dans la maquette                             |
| 6   | **Où vont les secrets et les sauvegardes ?** Un autre serveur reçoit-il les identifiants des registries ? Une sauvegarde locale reste-t-elle sur sa machine ?                                               | Non montré                                              |
| 7   | **Des droits par serveur ?** Par exemple un déployeur limité à la recette. Le terminal donne un accès total à la machine.                                                                                   | Rôles globaux, comme aujourd'hui                        |
| 8   | **Qui met à jour Docker et le programme de liaison, dans quel ordre, avec quel écart de version ?**                                                                                                         | Un serveur à la fois, à la demande                      |
| 9   | **Si le serveur principal tombe ?** Les sites continuent, mais sans retour arrière, alertes ni sauvegardes. Faut-il une alerte extérieure ?                                                                 | Non montré                                              |
| 10  | **Un déploiement coupé par la perte de liaison** : reprendre, annuler, revenir en arrière ?                                                                                                                 | Non montré                                              |
| 11  | **Retirer un serveur** : arrêter ses projets, les oublier, garder l'historique ?                                                                                                                            | Non montré                                              |
| 12  | **Quand une alerte « injoignable » part-elle ?** 30 secondes, 2 minutes, réglable ?                                                                                                                         | Affichage après 30 s                                    |
