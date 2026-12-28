# Audit de l'interface

## Synthèse

**Vercio fait bien son travail, mais son interface ne dit pas toujours ce qu'il sait.** Il revient seul à l'ancienne version après un échec, et l'accueil reste tout vert. Il connaît la raison d'une panne, et l'affiche à trois clics, dans une fenêtre technique. Un site tombé seul a la même couleur qu'un site que vous avez arrêté.

Quatre causes expliquent presque tout :

1. **L'état est calculé trop simplement.** Quelques règles dans `lib/overview.ts` décident de ce qui est vert. Trois cas importants leur échappent. C'est la correction la plus rentable.
2. **Tout a la même taille.** Une nouvelle version de nginx occupe autant de place que « 1 service en erreur ». Une carte de projet a la même forme que le projet aille bien ou mal. Sur l'accueil, 17 lignes de mises à jour d'images passent avant l'état des projets.
3. **L'interface suit Docker, pas les questions de l'utilisateur.** 9 onglets par projet, 10 dans Paramètres, et des mots comme « healthcheck », « images fixes », « Suivre la CI ». « Est-ce que mon site marche ? » n'a pas d'endroit à lui.
4. **La marque s'arrête aux couleurs et aux polices.** Rayons de 4 à 12 px contre 16 à 40 sur le site, titres de 30 px contre 38 à 148, des dizaines d'encadrés bordés. Rien ne bouge quand les serveurs travaillent, alors que le site met tout en scène.

Les bases sont saines : tous les textes actifs dépassent le contraste AA, les états se lisent sans la couleur, le mouvement réduit est respecté, et les dialogues disent ce qui va se passer. **Il faut réordonner, pas reconstruire.**

| Gravité        | Nombre | Sens                                                                          |
| -------------- | ------ | ----------------------------------------------------------------------------- |
| **Bloquant**   | 5      | L'interface dit le contraire de la réalité, ou un parcours principal s'arrête |
| **Gênant**     | 23     | On y arrive, mais avec une hésitation, un détour ou un risque                 |
| **Vu en vrai** | 8      | Relevé ensuite sur une instance en service, V1 à V8                           |
| **Finition**   | 14     | Défaut visible, sans conséquence sur la tâche                                 |

**Méthode.** Application lancée en local avec 6 projets et 31 conteneurs : un projet sain à deux environnements, un en panne, un arrêté, un déploiement refusé, un projet de 12 services. Écrans regardés dans les deux thèmes, sur ordinateur et mobile, avec les rôles administrateur, déployeur et lecteur, en français et en anglais. Vercio s'utilise surtout sur ordinateur : un défaut limité au mobile n'est jamais classé au-dessus de « gênant ».

Chemins relatifs à `apps/web/src/` sauf mention contraire. Effort : **S** moins d'une journée, **M** quelques jours, **L** plus d'une semaine. « Code » : lu dans le code, sans l'avoir vu à l'écran.

---

## Bloquant

### B1. Une mise à jour refusée laisse l'accueil tout vert

![Newsletter après un retour automatique](captures/app/32-newsletter-echec--clair.webp)

- **Écran** : accueil, page projet, panneau « Mettre à jour ».
- **Problème** : la nouvelle version de Newsletter échoue, Vercio remet l'ancienne. Le projet affiche « 1 en marche », en vert. L'accueil écrit « Aucun service en erreur » quand rien d'autre ne va mal. Le bouton propose de redéployer la version qui vient d'échouer.
- **Conséquence** : vous croyez votre nouvelle version en ligne. Elle ne l'est pas.
- **Cause** : l'état se lit sur le dernier déploiement. Or le dernier est le retour automatique, qui a réussi. L'encart de l'accueil annonce dans son commentaire « services en erreur et déploiements échoués », mais ne garde que les services.
- **Correction** : un état « Mise à jour annulée, ancienne version en ligne », avec « Voir pourquoi » et « Réessayer », jusqu'au prochain déploiement réussi. L'information existe déjà : `lastDeployment.trigger === 'auto_rollback'`.
- **Effort** : S. **Fichiers** : `lib/overview.ts:112`, `pages/home.tsx:123-194`, `components/projects/project-overview-card.tsx:165-177`, `components/workbench/deploy-sheet.tsx:225-235`.
- **À vérifier en même temps (code)** : la surveillance du registry compare l'image du registry à celle du dernier déploiement _réussi_. Après un retour automatique, elle semble donc relancer à chaque intervalle la version qui échoue (`apps/server/src/webhooks/watch.ts:103-109`, `apps/server/src/deploy/engine.ts:268-293`). Je ne l'ai pas exécuté.

### B2. Vercio sait pourquoi c'est en panne, mais ne le dit pas

![Les logs ouverts depuis l'encart d'erreur ne montrent qu'un démarrage normal](captures/app/71-panne-logs--clair.webp)

- **Écran** : accueil, projet API météo.
- **Problème** : l'encart rouge propose « Voir les logs ». Ils montrent un démarrage normal. La vraie raison, le contrôle de santé qui échoue depuis 81 essais, est dans « … » → « Inspecter (variables, volumes, réseaux) » ([capture](captures/app/71-panne-inspecter--clair.webp)). L'encart ne propose ni de redémarrer, ni de revenir en arrière.
- **Conséquence** : on sait que c'est cassé, pas pourquoi ni quoi faire. C'est le moment où l'outil est le plus attendu.
- **Correction** : dans l'encart, la raison en une phrase (« Le contrôle de santé échoue depuis 5 min »), la réponse reçue, puis « Revenir à la version d'avant », « Redémarrer » et « Voir les logs ». S'il n'existe pas de version précédente, le dire.
- **Effort** : M. **Fichiers** : `pages/home.tsx:196-219`, `components/containers/container-list.tsx:188`, `components/containers/inspect-sheet.tsx:107-137`.

### B3. Un site tombé seul ressemble à un site que vous avez arrêté

![Newsletter hors ligne, en gris dans la barre latérale et absent de l'encart d'erreur](captures/app/79-accueil-conteneur-tue-137--clair.webp)

- **Écran** : accueil, barre latérale.
- **Problème** : un conteneur tué (code 137) est « Arrêté », en gris, et n'entre pas dans l'encart d'erreur. Vercio range ce code dans les arrêts normaux. Le serveur, lui, le décrit comme « souvent un manque de mémoire ». Et « Arrêté » passe avant « Dernier déploiement échoué ».
- **Conséquence** : un site hors ligne ne se remarque pas.
- **Correction** : distinguer « Arrêté par vous » et « Arrêté tout seul ». Le second va dans l'encart, en rouge. Pour ses alertes, le serveur fait déjà la différence entre un arrêt demandé et une chute (`apps/server/src/notifications/containers.ts:31` et `:246`), mais l'interface ne reçoit pas cette information.
- **Effort** : M. **Fichiers** : `lib/overview.ts:68` et `:111`, `pages/home.tsx:124-142`.
- **Réserve** : provoqué avec `docker kill`, pas par un vrai manque de mémoire.

### B4. Le premier projet commence par une impasse

![Étape « Depuis un dépôt » sans fournisseur](captures/app/70-assistant-2-depot--clair.webp)

- **Écran** : nouveau projet, étape 2.
- **Problème** : l'onglet ouvert par défaut demande un dépôt. Sans GitLab ni GitHub, il affiche « Un administrateur doit d'abord ajouter… », sans lien, même à l'administrateur. « Suivant » est grisé.
- **Conséquence** : la première tentative s'arrête sur un message qui renvoie vers soi-même.
- **Correction** : sans fournisseur, ouvrir « Saisir le fichier ». Dans l'onglet dépôt, un bouton « Connecter GitHub ou GitLab » qui ramène ensuite dans l'assistant.
- **Effort** : S. **Fichiers** : `pages/projects/new.tsx:86`, `components/projects/repository-picker.tsx:46-53`.

### B5. L'assistant laisse créer un projet qui ne démarrera pas

![L'exemple prérempli peut être validé tel quel](captures/app/70-assistant-2-saisie--clair.webp)

- **Écran** : nouveau projet, étapes 2 à 4.
- **Problème** : trois pièges. Le service proposé par défaut est `postgres:17` sans mot de passe, que l'image refuse. Le fichier d'exemple, aux images fictives, se valide tel quel. Un service à construire (`build:`) passe avec un simple avertissement ([capture](captures/app/70-assistant-2-build--clair.webp)), alors que Vercio ne construit pas d'images. L'assistant ne parle jamais des variables.
- **Conséquence** : le premier déploiement échoue sans que vous ayez fait d'erreur.
- **Correction** : l'exemple en texte indicatif, une étape « Variables » qui liste celles attendues, un blocage expliqué pour `build:`. À la fin, dire que rien n'est en ligne et proposer « Créer et déployer ».
- **Effort** : M. **Fichiers** : `pages/projects/new.tsx:61-102`, `components/projects/compose-analysis.tsx:36-38`, `apps/server/src/compose/analyze.ts:35-38`.

---

## Gênant

### Savoir où regarder

| N°     | Écran et capture                                                         | Problème                                                                                                                                          | Conséquence                                                                                        | Correction                                                                        | Effort | Fichier                                                                                  |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| **G1** | Accueil, projet · [capture](captures/app/20-boutique-apercu--clair.webp) | L'état est noyé : 5 lignes « image → version disponible » à la même taille que « 5 en marche ». 17 lignes sur l'accueil.                          | Le regard tombe sur l'entretien, pas sur ce qui tourne.                                            | Un résumé « 5 mises à jour » qui ouvre la liste. L'état en grand.                 | M      | `pages/projects/detail.tsx:217-231`, `components/projects/project-overview-card.tsx:278` |
| **G2** | Accueil · [capture](captures/app/10-accueil-entier--clair.webp)          | Un projet sain prend autant de place qu'un projet en panne, avec ses conteneurs, ses logs et un terminal par ligne.                               | Avec 6 projets il faut déjà faire défiler. Avec 30, l'accueil ne répond plus à « tout va bien ? ». | Projet sain sur une ligne, projet en difficulté ouvert.                           | M      | `components/projects/project-overview-card.tsx:440-500`                                  |
| **G3** | Accueil · [capture](captures/app/10-accueil--clair.webp)                 | « Redéployer » et « Redémarrer » sont deux flèches rondes presque identiques, sans texte. « Arrêter » est rouge en permanence, sur chaque projet. | On clique au hasard ou on n'ose pas. Le rouge perd son sens de panne.                              | Une action écrite, « Déployer ». Le reste dans un menu. Le rouge pour les pannes. | S      | `components/projects/project-overview-card.tsx:167-228`                                  |
| **G4** | Projet · [capture](captures/app/20-boutique-apercu--clair.webp)          | 9 onglets de même poids, 10 dans Paramètres, et trois sujets (webhooks, sauvegardes, sécurité) présents aux deux endroits.                        | On cherche un réglage en les ouvrant un par un.                                                    | 5 entrées par projet : Aperçu, Versions, Accès, Données, Réglages.                | M      | `pages/projects/detail.tsx:241-249`, `pages/settings/index.tsx`                          |
| **G5** | Accueil, Hôte · [capture](captures/app/14-hote--clair.webp)              | Rien ne montre que ça vit : l'hôte tient en deux lignes de texte, la carte est figée, le trafic est caché.                                        | Un serveur chargé et un serveur au repos ont la même apparence.                                    | Charge, débit et activité reliés à de vraies mesures (voir les directions).       | L      | `components/host/host-cards.tsx`, `pages/home.tsx`                                       |

### Comprendre un échec

| N°      | Écran et capture                                                                | Problème                                                                                                                                                               | Conséquence                                                        | Correction                                                                                                         | Effort   | Fichier                                                                                   |
| ------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- |
| **G6**  | Déploiement échoué · [capture](captures/app/78-deploiement-termine--clair.webp) | « Voir ses logs » n'a pas de lien, et ces logs ont disparu avec le retour automatique. Pas de « Réessayer ». Le panneau ne dit pas si l'ancienne version est en ligne. | La preuve est perdue au moment où on en a besoin.                  | Garder les dernières lignes du conteneur avec le déploiement. Écrire « L'ancienne version est toujours en ligne ». | M        | `pages/projects/deployment.tsx:159-163`, `apps/server/src/deploy/diagnostics.ts:39-42`    |
| **G7**  | Déploiement · [capture](captures/app/61-deploiement-echoue--clair.webp)         | Journal presque tout jaune, même pour un succès (8 lignes sur 13). Pas d'étape visible : il faut lire.                                                                 | Tout ressemble à un avertissement, la vraie erreur ne ressort pas. | Lignes neutres, couleur pour les erreurs. Une jauge d'étapes au-dessus.                                            | S puis M | `components/projects/deployment-log.tsx:73`, `components/containers/log-viewer.tsx:280`   |
| **G8**  | Activité · [capture](captures/app/8x-activite-badge-recouvre--clair.webp)       | Le badge « Échec, version précédente rétablie » recouvre la moitié du lien. Un clic au centre ne fait rien.                                                            | L'événement le plus important est le moins cliquable.              | Badge « Annulé », phrase complète dans le détail.                                                                  | S        | `components/events/activity-list.tsx:216`, `components/projects/deployment-status.tsx:15` |
| **G9**  | Déploiements · [capture](captures/app/71-newsletter-deploiements--clair.webp)   | Sans dépôt, chaque version s'appelle « images fixes ».                                                                                                                 | Impossible de choisir à laquelle revenir.                          | Afficher ce qui a changé : « nginx 1.27 → 1.31 ».                                                                  | M        | `components/projects/deployment-status.tsx:51-76`                                         |
| **G10** | Hôte · [capture](captures/app/14-hote--clair.webp)                              | Le même conteneur est « Unhealthy » en orange ici et « Ne répond plus » en rouge ailleurs.                                                                             | On se demande s'il y a deux problèmes.                             | La même fonction d'état partout.                                                                                   | S        | `pages/containers.tsx:99-119`                                                             |

### Éviter un accident

| N°      | Écran et capture                                                              | Problème                                                                                                                                | Conséquence                                                | Correction                                                                            | Effort | Fichier                                                                                       |
| ------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| **G11** | Ouvrir un port · [capture](captures/app/72-ouvrir-port-base--clair.webp)      | Ouvrir une base PostgreSQL à tout Internet ne prévient pas.                                                                             | Une base peut devenir publique en deux clics.              | « Ce serveur seulement » par défaut pour une base, avertissement sinon.               | M      | `components/projects/environment-ports.tsx:322-330`                                           |
| **G12** | Ports · [capture](captures/app/72-ports-ouverts--clair.webp)                  | Un écran dit que Docker passe outre le pare-feu, un autre que l'accès dépend de lui. Le globe « ouvert à tous » est vert.               | On peut se croire protégé à tort.                          | Une seule phrase, un globe neutre, et « 6 ouverts à Internet, 1 réservé au serveur ». | S      | `components/map/ports-table.tsx:44` et `:79`, `components/projects/environment-ports.tsx:229` |
| **G13** | Logs, déploiement                                                             | Depuis les logs de Boutique en préproduction, le lien ouvre les logs de **production**. Même écriture pour « Retour au projet » (code). | On lit le mauvais environnement, ou on agit dessus.        | Garder l'environnement dans le lien.                                                  | S      | `components/workbench/workbench.tsx:278-282`, `pages/projects/deployment.tsx:95-100`          |
| **G14** | Restaurer · [capture](captures/app/73-restaurer-dialogue--clair.webp)         | Le dialogue ne propose pas de sauvegarder d'abord l'état actuel. Un volume apparaît sous une empreinte de 64 caractères.                | Une mauvaise date choisie écrase des données sans retour.  | Case cochée « Sauvegarder d'abord ». Volumes nommés par service et dossier.           | M      | `pages/projects/backups-tab.tsx`, `apps/server/src/backups/service.ts:1713`                   |
| **G15** | Supprimer un projet · [capture](captures/app/77-supprimer-projet--clair.webp) | Rien ne dit que les données restent sur le serveur. Si l'arrêt des conteneurs échoue, le projet disparaît quand même de Vercio (code).  | On n'ose pas, ou on laisse tourner des conteneurs oubliés. | Dire ce qui part et ce qui reste, signaler l'échec.                                   | S      | `pages/projects/settings-tab.tsx:515-543`, `apps/server/src/deploy/engine.ts:1822-1848`       |

### Avancer sans aide

| N°      | Écran et capture                                                                    | Problème                                                                                                                                                          | Conséquence                                                         | Correction                                                                  | Effort | Fichier                                                                          |
| ------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------- |
| **G16** | Partout · [capture](captures/app/51-panneau-deployer--clair.webp)                   | Une action, quatre noms : « Redéployer », « Mettre à jour », « Déployer », « Télécharger et déployer ».                                                           | On croit à quatre actions différentes.                              | « Déployer » partout, « Redémarrer » pour relancer sans rien changer.       | S      | `components/workbench/deploy-sheet.tsx:78` et `:168`                             |
| **G17** | Version disponible · [capture](captures/app/77-menu-version-disponible--clair.webp) | Vercio annonce une version, mais ne propose que de la mettre en sourdine. `postgres 17 → 19`, qui demande une migration, a la même forme que `nginx 1.27 → 1.31`. | Une alerte sans suite, que l'on apprend à ignorer.                  | Expliquer quoi changer et où. Mettre à part les versions majeures de bases. | M      | `components/projects/image-snooze-menu.tsx:62-81`                                |
| **G18** | Assistant, services · [capture](captures/app/70-assistant-3-services--clair.webp)   | L'étape parle de CI et de registry même pour de simples images publiques.                                                                                         | Le vocabulaire fait croire qu'il manque quelque chose.              | Sans dépôt, passer l'étape.                                                 | S      | `pages/projects/new.tsx:562-580`, `components/projects/services-mapping.tsx:104` |
| **G19** | Recherche (Ctrl K) · [capture](captures/app/74-palette-alerte-disque--clair.webp)   | Rien pour « alerte », « sauvegarde », « restaurer », « variables », « redémarrer ». Chaque projet y apparaît deux fois.                                           | Le raccourci le plus rapide ne trouve pas les réglages.             | Y mettre les onglets, les actions et des synonymes.                         | S      | `components/layout/command-palette.tsx:95-125`                                   |
| **G20** | Projet                                                                              | Vercio ne gère ni l'adresse ni le HTTPS du site, et ne le dit qu'à travers « Votre reverse proxy doit renvoyer… ».                                                | Le projet tourne, mais personne ne peut l'ouvrir, sans explication. | Après le premier déploiement, une étape « Rendre le site accessible ».      | M      | `components/projects/environment-ports.tsx:148`                                  |

### Clavier, carte et mise en page

| N°      | Écran et capture                                                                | Problème                                                                                                                                                                                                                        | Conséquence                                                     | Correction                                                                                 | Effort | Fichier                                                                                                                         |
| ------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **G21** | Toutes les fenêtres                                                             | Après Échap, le clavier repart en haut de page : 7 fenêtres sur 7. En contraste forcé, l'onglet actif, l'environnement choisi et le point « en marche » disparaissent ([capture](captures/app/8x-contraste-force-projet.webp)). | Au clavier, chaque fenêtre fermée oblige à retraverser la page. | Rendre le focus à l'élément d'origine. Ajouter les règles `forced-colors`.                 | S      | `components/ui/dialog.tsx:53`, `components/ui/sheet.tsx:51`, `components/ui/tabs.tsx:59`, `components/common/status-dot.tsx:54` |
| **G22** | Carte · [capture](captures/app/8x-carte-selection-clavier--clair.webp)          | Le détail d'un conteneur s'ouvre 1 000 px plus bas, hors de l'écran. À 1024 px, aucun lien n'est dessiné ([capture](captures/app/8x-carte-1024--clair.webp)).                                                                   | On clique, rien ne se passe.                                    | Un panneau à côté de la carte.                                                             | M      | `components/map/topology-map.tsx:120`, `:203` et `:365`                                                                         |
| **G23** | Projet, sauvegardes · [capture](captures/app/8x-debord-sauvegardes--clair.webp) | À 1440 px, la page Sauvegardes glisse de côté (1 343 px dans 1 166). Le tableau Ressources cache la mémoire, le réseau et le disque (962 px dans 702).                                                                          | Les mesures les plus parlantes ne se voient pas.                | `min-w-0` sur le `fieldset` (essayé, ça suffit). Moins de colonnes, sans le nom technique. | S et M | `pages/projects/backups-tab.tsx:415`, `components/containers/resources-card.tsx:71`                                             |

G2 relève de la loi de Hick : le temps de choix grandit avec le nombre d'options visibles. G3 et G16 relèvent de la cohérence demandée par les HIG : une même action garde le même nom et la même forme.

---

## Vu sur une vraie instance

Ajouté le 28 décembre 2026, d'après des captures d'un Vercio en service : 6 projets, 13 conteneurs, un seul environnement par projet, des versions qui sont des commits. L'instance n'avait pas la dernière version ; les points marqués « code » sont confirmés dans le dépôt.

| N°     | Écran                         | Problème                                                                                                                                   | Conséquence                                        | Correction                                                                     | Effort | Fichier                                                           |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------ | ------ | ----------------------------------------------------------------- |
| **V1** | Accueil, projet, déploiements | La version affichée est le tag suivi, « prod », identique à chaque ligne. Le commit et son message ne sont que dans l'onglet Déploiements. | On ne sait pas ce qui est en ligne.                | Le message du commit d'abord, l'empreinte à côté.                              | S      | `components/projects/project-overview-card.tsx:355-370` (code)    |
| **V2** | Accueil                       | Rien ne dit quels commits attendent d'être déployés. Le bouton devient « Mettre à jour », sans dire ce qui change.                         | On déploie sans savoir quoi, ou on oublie.         | « 2 commits prêts », avec leur message.                                        | M      | `lib/overview.ts`, `components/workbench/deploy-sheet.tsx` (code) |
| **V3** | Logs                          | Une vérification de santé toutes les 5 s, sur deux lignes de JSON chacune.                                                                 | Les vraies requêtes et les erreurs sont noyées.    | Lire le JSON, masquer les vérifications et dire combien. Texte brut en option. | M      | `components/containers/log-viewer.tsx` (code)                     |
| **V4** | Accueil                       | Cinq projets dépendent de la même base, et rien ne le montre hors de la carte.                                                             | Si elle tombe, on voit cinq pannes au lieu d'une.  | « Utilisée par 5 projets », et une seule alerte.                               | M      | `lib/overview.ts`, `components/map/topology-map.tsx`              |
| **V5** | Accueil, activité             | Cinq fois « Déploiement de prod, Réussi ».                                                                                                 | La colonne n'apprend rien.                         | Le message du commit.                                                          | S      | `components/events/activity-list.tsx`                             |
| **V6** | Déploiements, ressources      | La dernière colonne est coupée au bord droit.                                                                                              | Le bouton du journal est à moitié caché.           | Moins de colonnes : auteur, date et durée sous le message.                     | S      | `pages/projects/deployments-tab.tsx`                              |
| **V7** | Carte                         | Une base partagée crée cinq réseaux, et dix traits qui se croisent.                                                                        | Le cas le plus courant est le moins lisible.       | Une ligne par projet, la base une seule fois.                                  | M      | `components/map/topology-map.tsx`                                 |
| **V8** | Hôte                          | Vercio se présente lui-même comme « Hors Vercio », avec « Reprendre dans Vercio ».                                                         | On peut lancer la reprise de l'outil par lui-même. | Le reconnaître, et retirer le lien.                                            | S      | `pages/containers.tsx:183-186`                                    |

---

## Finition

| N°      | Écran                                                                          | Problème                                                                                                                             | Correction                                               | Effort | Fichier                                                               |
| ------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| **F1**  | Activité                                                                       | Le menu dit « Activité », la page « Événements ».                                                                                    | « Activité » partout.                                    | S      | `pages/events.tsx:44`                                                 |
| **F2**  | Anglais · [capture](captures/app/75-double-auth-anglais--clair.webp)           | Le bouton « Retour » de la connexion devient « Rollback ». Des erreurs restent en français.                                          | Un texte par sens.                                       | S      | `pages/login.tsx:397`, `:604`, `:809`                                 |
| **F3**  | Partout                                                                        | Accords manqués : « Tous les conteneurs arrêté », « 31 conteneur(s) ». « Pour les nerds » dans Paramètres.                           | Vrais pluriels, « Informations techniques ».             | S      | `apps/web/i18n/en.json` et les écrans concernés                       |
| **F4**  | Lecteur, déployeur · [capture](captures/app/76-lecteur-parametres--clair.webp) | « Paramètres » mène à un refus. L'assistant de création s'ouvre par son adresse.                                                     | Masquer, ou dire à qui demander.                         | S      | `components/layout/app-sidebar.tsx:201-212`, `router.tsx:72`          |
| **F5**  | Hôte                                                                           | L'alerte de disque ne dit pas si quelqu'un la recevra.                                                                               | « Personne n'est prévenu : ajouter un canal ».           | S      | `components/host/host-cards.tsx:131`                                  |
| **F6**  | Projet inconnu · [capture](captures/app/70-projet-introuvable--clair.webp)     | 7 secondes d'attente, puis un message sans lien.                                                                                     | Pas de nouvel essai sur une 404, un lien vers l'accueil. | S      | `pages/projects/detail.tsx`, `app.tsx:17`                             |
| **F7**  | Thème                                                                          | Sombre par défaut, même si le système est en clair.                                                                                  | Suivre le système.                                       | S      | `apps/web/index.html:11`, `lib/theme.tsx:17`                          |
| **F8**  | Menus · [capture](captures/app/8x-menu-focus--clair.webp)                      | L'option active se voit à peine (contraste 1,12).                                                                                    | Ajouter un anneau.                                       | S      | `components/ui/dropdown-menu.tsx:61`                                  |
| **F9**  | Onglets · [capture](captures/app/8x-focus-masque-projet--clair.webp)           | Au clavier, le premier bouton passe sous la barre d'onglets.                                                                         | `scroll-padding-top`.                                    | S      | `components/layout/sticky-tabs-list.tsx:40`                           |
| **F10** | Choix d'environnement                                                          | Annoncé comme un groupe de boutons radio, mais les flèches ne marchent pas.                                                          | Le composant Radix prévu pour ça.                        | S      | `components/projects/project-overview-card.tsx:91-115`                |
| **F11** | Accueil, projet                                                                | Un changement d'état n'est pas annoncé aux lecteurs d'écran.                                                                         | Une zone `role="status"` pour les vrais changements.     | M      | `components/layout/app-layout.tsx:47`                                 |
| **F12** | Mobile                                                                         | Accueil de 4 878 px, cibles de 24 px, Notifications qui glisse de côté ([capture](captures/app/8x-debord-notif-mobile--clair.webp)). | 44 px au doigt, projets sains repliés.                   | M      | `components/ui/button.tsx:7`, `pages/settings/notifications.tsx:1078` |
| **F13** | Hôte                                                                           | « Reprendre dans Vercio » ouvre l'assistant sur le mauvais type.                                                                     | Présélectionner le projet.                               | S      | `pages/containers.tsx:183-186`                                        |
| **F14** | Composants                                                                     | 6 dessins de badge, 6 rayons, 8 hauteurs de bouton ou plus, 11 états vides différents.                                               | Voir [`ameliorations.md`](ameliorations.md).             | M      | `components/ui/*`                                                     |

---

## Ce qui fonctionne et doit rester

- **Le déploiement suivi en direct et le retour automatique.** C'est le cœur de la promesse, et il marche.
- **L'encart d'erreur en haut de l'accueil.** Le bon endroit, il lui manque la raison.
- **Les états par la forme** (disque, croix, triangle, anneau). Indispensable : le vert et le rouge ont la même luminosité (contraste 1,01).
- **Les dialogues qui nomment la conséquence** avant d'arrêter, de revenir en arrière ou de restaurer.
- **Le test de restauration**, qui prouve qu'une sauvegarde sert à quelque chose.
- **Le tableau des ports** et sa colonne « Accessible depuis ».
- **Le message « port déjà pris »**, qui nomme le conteneur occupant.
- **Les contrastes** : 5,30 au minimum en clair, 5,89 en sombre. **Le mouvement réduit**, le lien d'évitement, le focus piégé dans les fenêtres.
- **La recherche Ctrl K**, à enrichir, et **les adresses d'onglet** que l'on peut partager.
- **L'écran de connexion**, le seul qui ressemble déjà au site.

## Textes à reprendre

Le français sert de clé de traduction : chaque changement touche aussi `apps/web/i18n/en.json`.

| Actuel                                                           | Proposé                                                                                     | Anglais                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Redéployer, Mettre à jour, Télécharger et déployer               | Déployer                                                                                    | Deploy                                                                          |
| Hôte                                                             | Serveur                                                                                     | Server                                                                          |
| Unhealthy                                                        | Ne répond plus                                                                              | Not responding                                                                  |
| Healthcheck, 81 échec(s) d'affilée                               | Le contrôle de santé échoue depuis 5 min                                                    | Health check failing for 5 min                                                  |
| Inspecter (variables, volumes, réseaux)                          | Détails techniques                                                                          | Technical details                                                               |
| Échec, version précédente rétablie                               | Annulé : l'ancienne version est en ligne                                                    | Cancelled: the previous version is live                                         |
| images fixes                                                     | nginx 1.27, redis 7                                                                         | nginx 1.27, redis 7                                                             |
| Version fixe · Suivre la CI                                      | Garder la version du fichier · Suivre mon dépôt                                             | Keep the file's version · Follow my repository                                  |
| Internet (toutes les interfaces) · l'hôte seulement              | Tout Internet · Ce serveur seulement                                                        | Anyone on the internet · This server only                                       |
| Mettre en sourdine                                               | Ne plus me le rappeler pendant…                                                             | Don't remind me for…                                                            |
| Droits insuffisants                                              | Votre compte ne permet pas cette action. Demandez à un administrateur.                      | Your account can't do this. Ask an administrator.                               |
| Aucun fournisseur Git configuré. Un administrateur doit d'abord… | Aucun compte GitHub ou GitLab connecté.                                                     | No GitHub or GitLab account connected.                                          |
| VERCIO_SETUP_CODE du fichier .env, ou journal du serveur         | Ce code est dans le fichier .env, à côté de docker-compose.yml.                             | This code is in the .env file next to docker-compose.yml.                       |
| Ses environnements et variables seront supprimés.                | Ses conteneurs s'arrêtent et ses réglages sont effacés. Ses données restent sur le serveur. | Its containers stop and its settings are deleted. Its data stays on the server. |

## Non vérifié

- Lecteur d'écran réel, Safari, Firefox, Windows en contraste élevé (simulé dans Chromium).
- Vrai dépôt GitLab ou GitHub, CI, SSO, envoi réel d'une notification.
- Création d'un projet par l'assistant jusqu'à la mise en ligne : déroulée jusqu'à la dernière étape, sans valider.
- Restauration et suppression : dialogues ouverts, jamais confirmés.
