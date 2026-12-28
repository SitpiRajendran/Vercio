# Améliorations communes

À faire quelle que soit la direction choisie. Classées par gain rapporté à l'effort. Les numéros renvoient à [`audit.md`](audit.md). Effort : **S** moins d'une journée, **M** quelques jours, **L** plus d'une semaine.

> **Direction retenue** : évolution nette de l'écran actuel, dans l'esprit de « La veille ». Maquette : [`maquettes/evolution.html`](maquettes/evolution.html). La barre de gauche et les onglets restent ; la carte du projet rejoint la vue d'ensemble. Priorité aux deux usages quotidiens : déployer un commit (V1, V2) et lire des logs (V3).

## D'abord : dire la vérité (environ une semaine)

| Ordre | Amélioration                                                                                                                     | Règle                                                                                       | Problèmes   | Effort | Composants                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------- | ------ | ----------------------------------------------------------- |
| 1     | **Trois états qui manquent** : « Mise à jour annulée », « Arrêté tout seul », et un seul vocabulaire d'état pour tous les écrans | Vert veut dire « ce que vous avez demandé est en ligne ». Tout le reste se dit autrement.   | B1, B3, G10 | S à M  | `lib/overview.ts`, `status-dot.tsx`, `pages/containers.tsx` |
| 2     | **Garder l'environnement dans les liens**                                                                                        | Un lien ne change jamais d'environnement sans le dire.                                      | G13         | S      | `workbench.tsx`, `deployment.tsx`                           |
| 3     | **La raison et le remède dans l'encart d'erreur**                                                                                | Un problème se lit en trois temps : ce qui se passe, pourquoi, quoi faire.                  | B2, G6      | M      | `pages/home.tsx`, `inspect-sheet.tsx`, `diagnostics.ts`     |
| 4     | **Une phrase sur l'exposition**                                                                                                  | « Tout Internet » ou « Ce serveur seulement ». Une base est réservée au serveur par défaut. | G11, G12    | S à M  | `ports-table.tsx`, `environment-ports.tsx`                  |
| 5     | **Rendre le focus en fermant une fenêtre**                                                                                       | Le clavier revient là où il était.                                                          | G21         | S      | `ui/dialog.tsx`, `ui/sheet.tsx`                             |

Le point 1 change la réponse à « est-ce que tout va bien ? » pour quelques heures de travail. C'est la première chose à faire, même sans refonte.

## Ensuite : mettre de l'ordre (deux à trois semaines)

| Ordre | Amélioration                               | Règle                                                                                            | Problèmes        | Effort | Composants                                            |
| ----- | ------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------- | ------ | ----------------------------------------------------- |
| 6     | **« Déployer », un seul nom, écrit**       | Une seule action principale par bloc. Redémarrer et Arrêter dans un menu, sans rouge.            | G3, G16          | S      | `project-overview-card.tsx`, `deploy-sheet.tsx`       |
| 7     | **Les mises à jour d'images en une ligne** | « 5 mises à jour » à la place de 5 lignes. Les bases de données à part.                          | G1, G17          | M      | `image-snooze-menu.tsx`, `detail.tsx`                 |
| 8     | **La place suit la gravité**               | Projet sain : une ligne. Projet en difficulté : ouvert, avec la raison.                          | G2               | M      | `project-overview-card.tsx`                           |
| 9     | **Cinq entrées par projet**                | Voir le tableau ci-dessous.                                                                      | G4, G19          | M      | `detail.tsx`, `command-palette.tsx`                   |
| 10    | **Un premier projet sans impasse**         | L'assistant ne demande que ce qui s'applique, et refuse ce qui échouera.                         | B4, B5, G18, G20 | M      | `pages/projects/new.tsx`, `compose-analysis.tsx`      |
| 11    | **Les étapes d'un déploiement**            | Image, Démarrage, Contrôle, En ligne : les mêmes que sur le site. Le journal en dessous, neutre. | G7               | M      | `deployment-log.tsx`, `deploy-sheet.tsx`, `engine.ts` |

**Les cinq entrées.** Aucune fonction ne disparaît.

| Entrée       | Question                            | Réunit                                              |
| ------------ | ----------------------------------- | --------------------------------------------------- |
| **Aperçu**   | Est-ce que ça marche ?              | Vue d'ensemble, logs, ressources                    |
| **Versions** | Qu'est-ce qui est en ligne ?        | Déploiements, retour arrière, mises à jour d'images |
| **Accès**    | Qui peut l'ouvrir ?                 | Ports, carte, liens, adresse du site                |
| **Données**  | Est-ce que je peux tout retrouver ? | Sauvegardes, base de données                        |
| **Réglages** | Comment est-ce configuré ?          | Variables, sécurité, webhooks, paramètres           |

Les anciennes adresses d'onglet doivent continuer à marcher.

## Enfin : ressembler au site (selon la direction)

| Ordre | Amélioration                          | Règle                                                                                       | Problèmes | Effort | Composants                                                  |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------- | --------- | ------ | ----------------------------------------------------------- |
| 12    | **Trois rayons**                      | Pilule pour ce qui s'actionne, 20 px pour un bloc, 36 px pour une grande surface.           | F14       | S      | `index.css:16` et `:91-95`, `ui/button.tsx`, `ui/badge.tsx` |
| 13    | **Des aplats, pas des cadres**        | Un bloc se détache par sa couleur, sans bordure ni ombre. Au moins 61 encadrés à reprendre. | F14       | M      | `ui/card.tsx`, écrans                                       |
| 14    | **Un vrai écart de taille**           | Une seule grande phrase par écran, 44 px ou plus. Le reste à 15 ou 16 px.                   | G1        | S      | `layout/app-layout.tsx`                                     |
| 15    | **Deux badges**                       | Un pour l'état, avec sa forme. Un pour l'étiquette, neutre.                                 | F14       | S      | `ui/badge.tsx`, `deployment-status.tsx`                     |
| 16    | **La carte répond là où l'on clique** | Le détail s'ouvre à côté.                                                                   | G22       | M      | `topology-map.tsx`                                          |
| 17    | **Les mesures sans défilement**       | Le nom, le processeur, la mémoire, le réseau. Pas le nom technique.                         | G23       | M      | `resources-card.tsx`, `sparkline.tsx`                       |
| 18    | **Suivre le thème du système**        | Le choix enregistré reste prioritaire.                                                      | F7        | S      | `index.html`, `lib/theme.tsx`                               |

## Règles de mouvement

L'écran est calme quand il ne se passe rien. Chaque animation répond à un état réel.

| Animation                                | Déclencheur                   | Durée               | Courbe                          | Version réduite                   | Donnée                                                                  |
| ---------------------------------------- | ----------------------------- | ------------------- | ------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| Retour d'un bouton                       | Survol, appui                 | 150 ms              | `ease-out`                      | Couleur seule                     | Aucune                                                                  |
| Une ligne qui s'ouvre ou change de place | Un projet tombe ou se répare  | 350 ms              | `cubic-bezier(0.16, 1, 0.3, 1)` | Changement immédiat               | Aperçu, toutes les 5 s                                                  |
| Jauge de déploiement                     | Passage d'une étape à l'autre | 600 ms              | même courbe                     | La jauge avance d'un coup         | **À ajouter** : l'étape. Aujourd'hui, seul un texte `▶` dans le journal |
| Point qui circule                        | Un déploiement est en cours   | 1,4 s, en boucle    | linéaire                        | Point fixe et le mot « En cours » | Existe                                                                  |
| Trafic d'un environnement                | Débit réseau supérieur à zéro | Vitesse par paliers | linéaire                        | Le débit écrit                    | **À ajouter** : exposer le débit, déjà mesuré, dans l'aperçu            |
| Charge d'un serveur                      | Nouvelle mesure               | 600 ms              | même courbe                     | Valeur immédiate                  | **À ajouter** : l'hôte n'est pas mesuré                                 |

Aucun pourcentage de téléchargement d'image : Docker est lancé sans cette information. Ne pas l'inventer.

## Petits travaux côté serveur, utiles à toutes les directions

1. **L'étape d'un déploiement**, en champ structuré. **S**
2. **L'arrêt voulu ou subi**, transmis avec chaque conteneur. Le serveur le calcule déjà pour ses alertes. **S à M**
3. **Les dernières lignes du conteneur fautif**, gardées avec le déploiement. **M**
4. **Le débit réseau par environnement** dans l'aperçu. **S**
5. **La charge du serveur** : processeur et mémoire. **S** pour le serveur local
6. **Ne pas redéployer seul une version qui vient d'échouer.** À confirmer par un essai. **S**

**À corriger hors interface** : le README promet une carte du trafic entre les conteneurs (`README.md:50`). Vercio ne mesure que le débit total de chaque conteneur, et la carte montre des liens possibles. Il faut changer la phrase, ou construire la mesure (**L**).
