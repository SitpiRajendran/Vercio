# Audit UX/UI de Vercio

Test réalisé le 28 décembre 2026 sur une machine jetable, version `0.1.0-dev`, Docker 29.10.2, navigateur Chromium (1440 × 900, puis 390 × 844).

**Comment lire ce rapport.** Sam et Alix sont deux rôles joués pendant le test, pas deux personnes interrogées. Les réactions de Sam traduisent ce que l'écran permettait ou non de comprendre. Les faits (textes affichés, clics, durées, état de Docker) ont été relevés dans l'appli. Les avis de goût sont regroupés à part, à la fin de la partie 4.

## 1. Verdict

Sam adopterait Vercio pour surveiller, diagnostiquer, sauvegarder et reprendre l'existant : ces parcours sont au-dessus de ce qu'il connaît.
Il hésiterait à lui confier ses mises en production.
Le frein principal : **Vercio ne dit pas quand la configuration enregistrée diffère de celle qui tourne**. Après un retour arrière réussi, un simple « Redéployer » a relancé la version cassée et coupé le site environ 53 secondes.
Second frein : au moment de choisir une version, de vérifier ses variables ou de supprimer un projet, l'écran ne donne pas l'information qui permet de décider.

## 2. Les 5 changements à faire en premier

| #   | Changement                                                                                                   | Problèmes                       | Effort                                          |
| --- | ------------------------------------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------- |
| 1   | Signaler « configuration enregistrée ≠ version en service » et montrer dans « Redéployer » ce qui va changer | [P1](#p1)                       | moyen                                           |
| 2   | Une seule liste de variables : toutes modifiables, les manquantes signalées, secrètes par défaut             | [P2](#p2), [P3](#p3), [P4](#p4) | moyen                                           |
| 3   | Un historique où chaque ligne dit ce qui a changé, avec « Revenir » toujours visible, téléphone compris      | [P5](#p5), [P6](#p6)            | moyen                                           |
| 4   | Dire exactement ce que la suppression efface et garde, et laisser accès aux sauvegardes restantes            | [P7](#p7)                       | petit pour le texte, moyen pour les sauvegardes |
| 5   | Lister tous les ports ouverts du serveur, y compris hors de Vercio                                           | [P8](#p8)                       | moyen                                           |

Trois corrections à petit effort peuvent partir tout de suite : [P4](#p4) (secret par défaut), [P9](#p9) (message faux pour le lecteur) et [P10](#p10) (alerte d'échec qui tait le retour automatique).

## 3. Scénarios

« Court » est le chemin le plus court que nous avons trouvé après coup. Les clics comptent les essais ratés de Sam.

| #   | Objectif                                  | Résultat                             | Clics / court                       | Fausses pistes                                                                 | Mots ou éléments incompris                               | Savait-il que c'était fini ?                                       |
| --- | ----------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Installer, créer le compte                | Réussi                               | 4 / 3 (un code faux exprès)         | Aucune                                                                         | Aucun                                                    | Oui                                                                |
| 2   | Première app Compose                      | Réussi avec difficulté               | 16 / 12                             | Onglet « Depuis un dépôt », déploiement sans variable, bouton « Démarrer »     | « Suivre la CI », « Tous suivent `latest` », « Visible » | Oui, mais sans lien vers le site                                   |
| 3   | Tout va bien ? Qu'est-ce qui est exposé ? | **Échoué sur l'exposition**          | 2 / 2                               | Aucune                                                                         | Aucun                                                    | Il le croyait, à tort : le port 8085 manquait                      |
| 4   | « Le site ne répond plus »                | Réussi                               | 1 / 1                               | Aucune                                                                         | « Erreurs seulement » qui garde des `[notice]`           | Oui                                                                |
| 5   | Nouvelle version, puis version cassée     | Réussi avec difficulté               | 9 / 6 (nouvelle version)            | Onglet « Déploiements », section « Fichier Compose » en lecture seule          | « images fixes »                                         | En partie : l'alerte ne dit pas que l'ancienne version est revenue |
| 6   | Revenir à une version                     | Réussi avec difficulté               | 4 / 3                               | Ouvrir les journaux pour deviner la version                                    | « images fixes » sur toutes les lignes                   | Oui, mais l'éditeur gardait la version cassée                      |
| 7   | Changer un mot de passe                   | Réussi avec difficulté               | environ 16 / 6                      | Redéployer directement ; « Inspecter », où la valeur est masquée               | « healthy »                                              | Non, il a vérifié dans le conteneur                                |
| 8   | Relier un projet à la base d'un autre     | Réussi par contournement             | 32 / 11                             | « Modifier les variables », « Modifier Production », « Modifier les liaisons » | alias, exposer, liaison, réseau partagé                  | Non, jusqu'à la lecture des logs                                   |
| 9   | Lire quelques lignes                      | Réussi                               | 5 / 3 (2 clics dus à notre montage) | Aucune                                                                         | Aucun                                                    | Oui                                                                |
| 10  | Sauvegarder et restaurer                  | Réussi                               | 15 / 11                             | Aller créer la destination dans les paramètres, puis revenir                   | « heure du serveur »                                     | **Oui, avec confiance**                                            |
| 11  | Déployer à chaque push                    | Bloqué sans jeton                    | 8 / non établi                      | Section « Webhooks » du projet                                                 | « sans objet »                                           | Sans objet                                                         |
| 12  | Failles à corriger                        | Réussi avec difficulté               | environ 3 / 3                       | Pastille « 1.31 disponible », qui n'offre que la sourdine                      | Que faire d'une ligne CVE                                | Non                                                                |
| 13  | Être prévenu d'un échec                   | Réussi                               | 14 / 6 (essais d'adresses compris)  | Aucune                                                                         | Aucun                                                    | Oui, alerte reçue                                                  |
| 14  | Accès d'un collègue, puis lecture seule   | Réussi avec difficulté               | non compté                          | Menu « Paramètres » visible mais interdit                                      | « vercio-admin »                                         | Oui                                                                |
| 15  | Reprendre un projet existant              | Réussi                               | 10 / 8                              | Le bouton « Reprendre » n'ouvre pas la reprise                                 | Aucun                                                    | Oui, donnée conservée                                              |
| 16  | Supprimer un projet                       | **Échoué sur « savoir exactement »** | 7 / 5                               | Aucune                                                                         | Aucun                                                    | Non : rien sur les conteneurs, les volumes et les sauvegardes      |

## 4. Problèmes, du plus grave au moins grave

Gravité : **bloquant** = provoque une panne ou empêche d'aboutir sans contournement ; **majeur** = induit en erreur ou fait perdre beaucoup de temps ; **mineur** ; **cosmétique**.

<a id="p1"></a>

### P1. « Redéployer » relance une version cassée sans prévenir · bloquant · effort moyen

**Écran :** en-tête du projet et dialogue « Mettre à jour ».

**Ce qui s'est passé.** Sam enregistre un Compose cassé. Le déploiement échoue, puis il revient avec succès à une version saine. L'éditeur garde pourtant le Compose cassé, et rien ne l'indique. Il clique sur « Redéployer » : le dialogue annonce « Images écrites dans le fichier Compose » et « En service : `images fixes` ». Le site ne répond plus de 23:53:16 à 23:54:07 UTC, puis le retour automatique le rétablit. Le même silence existe pour les variables : un mot de passe enregistré mais refusé par la base n'est signalé ni dans « Variables » ni dans la vue d'ensemble.

**Sam :** « Je suis revenu en arrière, donc je suis tranquille. Pourquoi redéployer casse tout ? »

**Alix, la cause.** « Revenir » restaure le contenu d'un ancien déploiement, mais « Redéployer » lit toujours le Compose enregistré (`engine.ts`, `composeContent`). Il y a donc deux vérités, et l'écran n'en montre qu'une.

**Solution.** Un bandeau dès que les deux diffèrent, avec « Reprendre la configuration en service ». Dans le dialogue, la liste de ce qui change par service. Chaque déploiement stocke déjà son Compose et ses variables, et le code sait déjà comparer les variables.

| Actuel                                                      | Proposé ([HTML](maquettes/1-configuration-non-deployee.html))     |
| ----------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Dialogue actuel](captures/43-redeployer-apres-retour.png) | ![Maquette 1](captures/maquette-1-configuration-non-deployee.png) |

Résultat de ce clic : [capture 44](captures/44-redeployer-relance-version-cassee.png).

<a id="p2"></a>

### P2. Une variable créée par un lien est impossible à modifier · bloquant · effort petit

**Écran :** Stats › Variables.

**Ce qui s'est passé.** « Connecter un service » crée `DB_HOST`. Elle apparaît dans « Ce que reçoit chaque service », mais « Modifier les variables » affiche « Aucune variable. » Sam en ajoute une du même nom : elle est ignorée, et le conteneur garde l'ancienne valeur (vérifié dans le conteneur). Il finit par écrire l'adresse en dur dans le Compose, après 32 clics.

**Sam :** « Elle est là, juste au-dessus, et tu me dis qu'il n'y en a aucune ? »

**Alix, la cause.** Le lien crée une variable propre à l'environnement. Le sélecteur qui permet d'éditer cette portée n'est affiché que si le projet a plusieurs environnements (`variables-tab.tsx`, condition `several`). Or l'interface dit elle-même que « la plupart des projets n'en ont qu'un ».

**Solution.** Correctif minimal : afficher aussi ces variables quand il n'y a qu'un environnement. À terme : une seule liste modifiable, avec l'origine sur chaque ligne.

| Actuel                                                            | Proposé ([HTML](maquettes/3-variables.html))     |
| ----------------------------------------------------------------- | ------------------------------------------------ |
| ![Variables actuelles](captures/58b-stats-variables-recharge.png) | ![Maquette 3](captures/maquette-3-variables.png) |

La variable ajoutée en double : [capture 61](captures/61-stats-variable-en-double.png).

<a id="p3"></a>

### P3. Une variable manquante n'est jamais signalée · majeur · effort petit

**Écran :** création de projet, dialogue « Déployer », onglet « Variables ».

**Ce qui s'est passé.** Le Compose cite `${DB_PASSWORD}`, sans valeur. Ni la création, ni le dialogue, ni l'onglet « Variables » ne le disent. Le déploiement échoue avec « n'est pas devenu healthy à temps (120 s max) », deux secondes après le démarrage. La vraie cause est dans le journal, en anglais, répétée 6 fois. Vercio signale pourtant l'inverse : une variable définie mais inutilisée.

**Sam :** « Il a lu mon fichier et trouvé mes trois services. Il pouvait me dire qu'il manquait le mot de passe. »

**Alix, la cause.** L'analyse du Compose sert à relier les variables existantes aux services, pas à trouver celles qui manquent.

**Solution.** Préremplir « Variables » avec les noms cités, marqués « Valeur à renseigner », et afficher un avertissement dans « Déployer ». Voir la maquette 3. Capture : [17](captures/17-deploiement-sans-variable.png).

<a id="p4"></a>

### P4. Les mots de passe sont visibles par défaut, même pour un lecteur · majeur · effort petit

**Écran :** Variables.

**Ce qui s'est passé.** Une variable ajoutée est « Visible » tant qu'on ne change rien, même nommée `DB_PASSWORD`. Connecté avec le compte en lecture seule, nous avons lu `motdepasse-2` en clair. Le bouton « Visible » / « Secret » ne dit pas s'il montre l'état ou l'action.

**Sam :** « Visible, c'est ce que c'est ou ce que ça va faire ? »

**Alix, la cause.** Le réglage risqué est celui par défaut, et le libellé est ambigu.

**Solution.** Case à cocher « Secret », cochée d'office pour les noms contenant PASSWORD, SECRET, TOKEN ou KEY. Capture : [97b, vue du lecteur](captures/97b-noa-variables-apres-20s.png).

<a id="p5"></a>

### P5. L'historique ne permet pas de choisir une version · majeur · effort moyen

**Écran :** Déploiements, ordinateur et téléphone.

**Ce qui s'est passé.** Toutes les lignes affichent « images fixes », dans « Commit » et dans « Version ». Pour savoir laquelle contenait nginx 1.27, Sam ouvre les journaux. À 1440 px, le tableau demande 1408 px pour 1116 disponibles : « Durée » et les actions sont hors du cadre. À 390 px, « Revenir » est à x = 1330, soit environ trois écrans de défilement, et le statut de la ligne n'est alors plus visible.

**Sam :** « Dix versions qui s'appellent pareil. Je clique au hasard, en prod ? »

**Alix, la cause.** Le tableau est pensé pour des images construites par une CI. Pour un fichier collé, ses deux colonnes principales sont vides de sens, et elles repoussent l'action hors de l'écran.

**Solution.** Première colonne : ce qui a changé (« web nginx:1.27 → 1.28 », « Fichier Compose modifié : web »). Colonne d'actions fixe. Sur téléphone, une carte par version.

| Actuel                                                    | Proposé ([HTML](maquettes/2-historique-des-versions.html))     |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| ![Historique actuel](captures/132-deploiements-clair.png) | ![Maquette 2](captures/maquette-2-historique-des-versions.png) |

Sur téléphone : [arrivée sur l'onglet](captures/164-mobile-deploiements.png), [après défilement](captures/165-mobile-revenir-defile.png).

<a id="p6"></a>

### P6. « Revenir » remet un ancien mot de passe sans prévenir · majeur · effort petit

**Écran :** dialogue « Revenir à la version… ».

**Ce qui s'est passé.** Depuis le téléphone, Sam choisit le premier « Revenir » proposé. Cette version contient l'ancien `DB_PASSWORD`, que la base refuse : échec après 24 s, puis retour automatique. Le dialogue disait que les variables sont reprises, mais pas que celle-ci avait changé. La page du déploiement, elle, affiche « Modifiée depuis ».

**Sam :** « Tu le savais, et tu me l'écris après. »

**Alix, la cause.** L'information existe, mais sur l'écran où l'on ne décide pas.

**Solution.** Reprendre ce tableau de comparaison dans le dialogue, et garder les variables actuelles par défaut (décision D1). Capture : [166](captures/166-mobile-dialogue.png).

<a id="p7"></a>

### P7. La suppression ne dit pas ce qui est effacé · majeur · effort petit (texte), moyen (sauvegardes)

**Écran :** Paramètres du projet › Supprimer le projet.

**Ce qui s'est passé.** Le dialogue dit seulement : « Ses environnements et variables seront supprimés. » Nous avons supprimé deux projets et vérifié dans Docker :

| Élément                 | Sort réel                                                             | Annoncé ? |
| ----------------------- | --------------------------------------------------------------------- | --------- |
| Conteneurs et réseau    | Supprimés                                                             | Non       |
| Volumes (données)       | **Conservés**                                                         | Non       |
| Fichiers de sauvegarde  | Conservés sur le disque                                               | Non       |
| Accès à ces sauvegardes | **Plus aucun écran trouvé** ; la destination devient « Non utilisée » | Non       |
| Historique et activité  | Effacés (le journal d'audit reste)                                    | Non       |

Point positif : la dépendance de Stats envers la base de Boutique était annoncée. Mais ensuite, Stats affiche « En marche » et l'accueil « Aucun service en erreur », alors que ses logs répètent « base injoignable ». Le lien a disparu de sa page sans laisser de trace.

**Sam :** « Mes données partent ou pas ? Je ne tape pas le nom avant de le savoir. »

**Alix, la cause.** Le texte décrit les objets de Vercio, pas ce que l'utilisateur possède.

**Solution.** Deux listes, « Supprimé » et « Conservé », avec les noms réels des volumes et le nombre de sauvegardes. Montrer les sauvegardes sans projet dans Paramètres › Sauvegardes. Captures : [111](captures/111-supprimer-legacy.png), [110](captures/110-supprimer-boutique.png), [170](captures/170-stats-sans-base.png), [171](captures/171-sauvegardes-orphelines.png).

<a id="p8"></a>

### P8. « Ports ouverts » oublie les conteneurs hors de Vercio · majeur · effort moyen

**Écran :** Carte et ports.

**Ce qui s'est passé.** Un projet lancé à la main publie le port 8085 sur toutes les interfaces. L'écran affiche « Aucun port ouvert sur l'hôte », puis seulement le 8080. La page « Hôte » connaît ce port, mais y présente de la même façon un port public (8085) et un port local (9002).

**Sam :** « Un seul port ouvert, parfait. » Il a tort, et rien ne pouvait le lui faire deviner.

**Alix, la cause.** La liste est construite à partir des seuls projets Vercio (`topology.ts`), alors que le titre parle de l'hôte.

**Solution.** Ajouter les autres conteneurs avec l'étiquette « Hors Vercio », déjà utilisée dans « Hôte ». En attendant, écrire « projets Vercio uniquement ». Captures : [04b](captures/04b-ports-vide.png), [25](captures/25-ports-ouverts.png), [05](captures/05-hote.png).

<a id="p9"></a>

### P9. Le lecteur reçoit une information fausse sur les variables · majeur · effort petit

**Écran :** Variables, compte en lecture seule.

**Ce qui s'est passé.** Pour `DB_PASSWORD`, le lecteur voit « ⚠ aucun service » et « n'atteint aucun conteneur ». Le déployeur voit, au même moment, `api` et `db`. Après quelques secondes s'ajoute « Fichier Compose illisible (Droits insuffisants) », sans retirer l'affirmation fausse.

**Sam :** « Mon collègue va m'appeler pour un problème qui n'existe pas. »

**Alix, la cause.** L'analyse du fichier exige le rôle déployeur (`catalog.ts`). Le refus est traité comme « aucun service trouvé ».

**Solution.** Autoriser cette analyse au lecteur, qui voit déjà le fichier. À défaut, afficher « Non disponible avec votre rôle ». Capture : [97](captures/97-noa-variables.png).

<a id="p10"></a>

### P10. L'alerte d'échec tait le retour automatique · majeur · effort petit

**Écran :** panneau de déploiement.

**Ce qui s'est passé.** L'alerte rouge dit « Le déploiement a échoué ». Le retour à la version saine n'apparaît que sur la dernière ligne du journal, avec un identifiant technique. L'historique, lui, le dit très bien : « Échec, version précédente rétablie ».

**Sam :** « Mon site est tombé ou pas ? C'est la seule question que je me pose. »

**Alix, la cause.** Le panneau montre le résultat du déploiement, pas l'état du site.

**Solution.** Reprendre le libellé de l'historique : « Version précédente rétablie, le site répond de nouveau », avec la cause. Capture : [36b](captures/36b-cassee-apres-retour.png).

### P11. Tous les conteneurs sont recréés, base comprise, sans le dire · majeur · effort petit (l'annoncer), gros (l'éviter)

**Écran :** Redéployer.

**Ce qui s'est passé.** Changer uniquement nginx recrée aussi `db` et `api`. Un redéploiement sans changement prend environ 19 s et recrée tout.

**Sam :** « Pourquoi tu touches à ma base ? »

**Alix, la cause.** Chaque service reçoit une étiquette contenant l'identifiant du déploiement (`render.ts`). Pour Docker, tous les services ont donc changé.

**Solution.** L'annoncer dans le dialogue (maquette 1). Ne plus recréer les services inchangés est un sujet technique à évaluer, car cette étiquette peut servir ailleurs. Capture : [28](captures/28-redeploiement-apres-panne.png).

### P12. L'éditeur du fichier Compose est caché à côté de la suppression · majeur · effort petit

**Écran :** Paramètres du projet.

**Ce qui s'est passé.** La section « Fichier Compose » est en lecture seule. Le vrai éditeur est dans « Général et suppression ». « Supprimer le projet » est sur la même ligne qu'« Enregistrer la configuration ». La page compte 4 boutons d'enregistrement différents. Après l'enregistrement, « Configuration enregistrée » ne dit pas que rien n'est encore déployé.

**Sam :** « Je cherche à modifier mon fichier, je ne vais pas cliquer sur Suppression. »

**Alix, la cause.** L'action la plus courante est rangée avec la plus rare et la plus dangereuse.

**Solution.** Mettre l'éditeur dans « Fichier Compose », isoler la suppression dans sa propre section, proposer « Enregistrer et déployer ». Captures : [31](captures/31-compose-lecture-seule.png), [33a](captures/33a-bas-general-suppression.png).

### P13. La page Sécurité ne dit pas comment corriger · majeur · effort moyen

**Écran :** Sécurité et pastille « 1.31-alpine disponible ».

**Ce qui s'est passé.** 100 lignes de failles, une page de 7830 px, et une seule action par ligne : « Accepter le risque ». Or passer nginx de 1.27 à 1.28 a fait tomber le compteur du projet de 4 critiques et 109 hautes à 1 et 32. La pastille de mise à jour ne propose que « Mettre en sourdine ». Elle suggère aussi PostgreSQL 16 → 19 sans rappeler qu'un changement majeur demande une migration des données.

**Sam :** « Je ne corrige pas une bibliothèque dans une image que je ne construis pas. Dis-moi quelle image prendre. »

**Alix, la cause.** L'écran est organisé par faille, alors que la décision se prend par image.

**Solution.** En tête de chaque image : « Changer la version de l'image », avec un lien vers l'éditeur. Regrouper une même CVE touchant plusieurs paquets. Distinguer mise à jour mineure et majeure. Captures : [82](captures/82-securite-projet.png), [83](captures/83-pastille-mise-a-jour.png), [38](captures/38-vue-ensemble-apres-retour.png).

### P14. Rien n'explique qu'un mot de passe PostgreSQL ne change pas ainsi · majeur · effort petit

**Écran :** Variables.

**Ce qui s'est passé.** Sam change `DB_PASSWORD` et redéploie : échec. PostgreSQL ne lit `POSTGRES_PASSWORD` qu'à la création du volume. L'erreur parle seulement d'`api` « pas healthy ». Sam s'en sort avec le terminal intégré.

**Sam :** « Il fallait déjà connaître le piège. »

**Alix, la cause.** Vercio reconnaît les bases PostgreSQL, mais n'utilise pas cette connaissance ici.

**Solution.** Un avertissement quand la variable alimente `POSTGRES_PASSWORD` et que le volume existe, avec la commande à lancer et un lien vers le terminal. Captures : [47](captures/47-mdp-echec.png), [48](captures/48-variables-apres-echec.png).

### P15. La création de projet commence par une impasse · mineur · effort petit

**Ce qui s'est passé.** « Depuis un dépôt » est ouvert par défaut et affiche « Un administrateur doit d'abord ajouter GitLab ou GitHub ». Sam est administrateur, et il n'y a pas de lien. Ensuite, l'étape « Services » parle de CI pour un fichier collé, et l'étape 4 annonce « Tous suivent `latest` », ce qui est faux ici. Même impasse dans la section « Webhooks » du projet : « sans objet », sans lien.

**Sam :** « L'administrateur, c'est moi. Emmène-moi au bon endroit. »

**Alix, la cause.** Un seul parcours pour deux usages, dépôt et fichier collé.

**Solution.** Ouvrir « Saisir le fichier » s'il n'y a pas de fournisseur Git, sauter l'étape « Services » si aucune CI n'est reliée, ajouter un lien direct pour les administrateurs. Captures : [11](captures/11-compose.png), [12](captures/12-services.png), [13](captures/13-environnements.png), [79](captures/79-webhooks-projet.png).

### P16. « Reprendre dans Vercio » oublie le projet choisi · mineur · effort petit

**Ce qui s'est passé.** Depuis « Hôte », le bouton ouvre la création générique avec « Projet Compose » présélectionné. Il faut choisir « Projet existant », puis de nouveau legacy-blog. Le projet créé affiche « Jamais déployé » et « Aucun conteneur », alors que l'ancien tourne encore. Le dialogue « Déployer » ne rappelle pas qu'il va être arrêté.

**Sam :** « J'ai cliqué sur legacy-blog, pas sur Nouveau. »

**Alix, la cause.** Le lien pointe vers `/projets/nouveau` sans paramètre (`containers.tsx`).

**Solution.** Transmettre le projet et ouvrir directement l'étape 2. Rappeler dans « Déployer » ce qui sera remplacé. Captures : [101](captures/101-reprendre.png), [108](captures/108-legacy-deployer.png).

### P17. « Démarré » s'affiche alors que la base redémarre en boucle · mineur · effort petit

**Ce qui s'est passé.** Après un premier déploiement raté, le bouton principal devient « Démarrer ». Sam clique et lit « Boutique (Production) démarré », alors que `db` boucle toujours.

**Sam :** « Donc c'est bon ? Ah, non. »

**Alix, la cause.** Le message confirme que l'ordre est parti, pas que le service fonctionne.

**Solution.** Garder « Déployer » comme action principale après un échec, et écrire « Démarrage demandé ». Capture : [19](captures/19-demarrer.png).

### P18. Plusieurs noms pour la même chose · mineur · effort petit

**Ce qui s'est passé.**

| Objet              | Noms rencontrés                                                         | Proposition    |
| ------------------ | ----------------------------------------------------------------------- | -------------- |
| Déployer à nouveau | Redéployer, Déployer, Mettre à jour, Télécharger et déployer            | Redéployer     |
| Page d'activité    | Activité (menu), Événements (titre)                                     | Activité       |
| Lien entre projets | Liens, Connecter un service, liaisons, réseaux partagés, exposer, alias | Lien           |
| Rôle               | Administrateur, vercio-admin                                            | Administrateur |

**Sam :** « Mettre à jour quoi ? J'ai cliqué sur Redéployer. »

**Alix, la cause.** Les noms internes et les anciens libellés remontent à l'écran.

**Solution.** Un nom par objet, repris dans le titre, le bouton et le message de fin. Captures : [20](captures/20-redeployer.png), [116](captures/116-activite.png), [98](captures/98-lou-parametres.png).

### P19. Le journal est jaune même quand tout va bien · mineur · effort petit

**Ce qui s'est passé.** Docker écrit sa progression sur la sortie d'erreur, et Vercio colore cette sortie en jaune. De même, « Erreurs seulement » garde les lignes `[notice]` de nginx.

**Sam :** « Tout est jaune, donc je ne regarde plus le jaune. »

**Alix, la cause.** Canal technique et gravité sont confondus (`deployment-log.tsx`, `log-viewer.tsx`).

**Solution.** Couleur neutre pour la progression de Docker, jaune pour les vrais avertissements, comme `variable is not set`. Capture : [21](captures/21-deploiement-reussi.png).

### P20. Les heures ne concordent pas · mineur · effort petit

**Ce qui s'est passé.** Sauvegarde programmée à 03:00 « heure du serveur », prochaine exécution affichée à 04:00. Le journal d'un retour cite « 27/12/2026 23:54:48 » quand l'écran affiche 00:54. Les deux sont exacts, dans deux fuseaux différents.

**Sam :** « 3 h ou 4 h ? »

**Alix, la cause.** Le fuseau n'est jamais nommé.

**Solution.** « 03:00 UTC, soit 04:00 chez vous ». Captures : [73](captures/73-sauvegarde-faite.png), [167](captures/167-mobile-retour-ok.png).

### P21. En anglais, les erreurs restent à moitié en français · mineur · effort petit

**Ce qui s'est passé.** « Starting containers (attente des healthchecks de web, api, db, 120 s max) : le conteneur … n'est pas devenu healthy à temps ». L'historique des notifications garde ses titres français, et la liste des événements contient « disque ». Le reste de l'interface parcourue est complet et naturel.

**Sam :** « La seule phrase que je dois comprendre est celle qui n'est pas traduite. »

**Alix, la cause.** Le serveur compose ces messages en français, et l'interface ne reconnaît pas cette combinaison.

**Solution.** Traduire séparément l'étape et la cause. Capture : [152](captures/152-en-deployments.png).

### P22. Ctrl+K ne trouve ni les réglages ni les actions · mineur · effort petit

**Ce qui s'est passé.** Il trouve les projets, les logs, les terminaux et les pages. « compose », « revenir », « restaurer », « supprimer » et « cve » ne donnent rien.

**Sam :** « C'est là que je voulais taper compose, faute de le trouver. »

**Alix, la cause.** La recherche couvre les objets, pas les onglets.

**Solution.** Ajouter les onglets de chaque projet et des paramètres. Capture : [118](captures/118-ctrlk-recherche.png).

### P23. Deux flèches rondes presque identiques sur l'accueil · mineur · effort petit

**Ce qui s'est passé.** « Redéployer » et « Redémarrer » sont deux icônes sans texte. Le nom n'apparaît qu'au survol, donc pas sur un téléphone.

**Sam :** « Je ne clique pas pour savoir laquelle est laquelle. »

**Alix, la cause.** Deux icônes voisines pour deux effets différents. La page du projet, elle, affiche le texte.

**Solution.** Afficher les libellés, comme sur la page du projet. Captures : [141](captures/141-icones-accueil.png), [161](captures/161-mobile-accueil.png).

### P24. Le clavier perd sa place en fermant « Revenir » · mineur · effort petit

**Ce qui s'est passé.** Échap ferme le dialogue, mais le focus retourne en haut de la page au lieu du bouton d'origine. Observé sur ce dialogue ; les autres n'ont pas été vérifiés un par un.

**Sam :** « Je dois retraverser toute la page. »

**Alix, la cause.** Non recherchée dans le code.

**Solution.** Rendre le focus au bouton qui a ouvert le dialogue. Capture : [142](captures/142-clavier-revenir.png).

### P25. Deux débordements visuels · cosmétique · effort petit

**Ce qui s'est passé.** La fenêtre « Secret de signature » déborde de son cadre : le champ, l'exemple de code et le bouton en sortent. Dans la carte « Activité » du projet, l'étiquette « Échec, version précédente rétablie » recouvre le mot « Déploiement ».

**Sam :** « Ça fait brouillon, mais ça marche. »

**Alix, la cause.** Un contenu large dans un cadre à largeur fixe.

**Solution.** Élargir la fenêtre et passer l'étiquette à la ligne. Captures : [88](captures/88-canal-enregistre.png), [38](captures/38-vue-ensemble-apres-retour.png).

### Désaccords entre Sam et Alix

| #   | Alix proposait                                           | Sam répond                                                 | Décision                                                                                                                                   |
| --- | -------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Un seul bouton « Revenir », avec les variables actuelles | Une version, c'est aussi ses variables : il veut choisir   | **Tranché : les variables actuelles sont gardées par défaut.** Reprendre les anciennes reste possible avec le second bouton de la maquette |
| D2  | Masquer le journal quand le déploiement réussit          | **Veto** : il y vérifie les images réellement téléchargées | Le journal reste, avec un résumé au-dessus                                                                                                 |
| D3  | Remplacer la liste des CVE par un résumé par image       | **Veto** : il a besoin des identifiants CVE                | Résumé en tête, liste complète dépliable                                                                                                   |
| D4  | Retirer de l'en-tête les versions disponibles            | Il veut les voir, mais avec les versions majeures à part   | Gardé, avec la distinction mineure/majeure                                                                                                 |

### Avis de goût, à prendre comme tels

- Le thème sombre s'impose même si le système est en clair. Suivre le système serait plus attendu.
- « Pour les nerds » détonne avec le ton du reste. « Diagnostic » serait plus clair.
- Neuf onglets par projet et dix dans les paramètres : c'est beaucoup, mais Sam s'y est repéré, sauf pour l'éditeur Compose. Nous ne recommandons pas de les réorganiser.

## 5. Ce qui fonctionne bien, à ne pas casser

- **Le bandeau de panne de l'accueil.** « web : redémarre en boucle › Voir les logs » : un clic vers la cause, y compris sur téléphone ([161](captures/161-mobile-accueil.png), [162](captures/162-mobile-logs.png)).
- **Le retour automatique.** Il a rétabli le site à chaque fois, et le dialogue l'annonce avant de déployer.
- **Le dialogue « Revenir ».** Il dit ce qui est repris et que les données ne bougent pas. Il lui manque seulement P6.
- **Les sauvegardes.** « Restauration prouvée : 1 table, 122 lignes » est la meilleure preuve de confiance de l'appli ([75](captures/75-test-restauration-ok.png)).
- **La page « Ce que fera la reprise ».** Conteneurs, ports, volumes, retour possible : tout est dit avant ([104](captures/104-legacy-choisi.png)). La donnée a été conservée, pour une coupure d'une seconde au plus. C'est le modèle à suivre pour la suppression.
- **La consultation de la base.** Lecture seule par défaut, directe ([65](captures/65-bdd-lignes.png)).
- **Le terminal intégré**, qui a sauvé le scénario 7.
- **« Connecter un service »**, trouvé du premier coup et bien expliqué.
- **Les alertes** : événements utiles déjà cochés, bouton de test, message reçu clair.
- **Les comptes** : rôles décrits, mot de passe temporaire, boutons interdits absents.
- **L'accessibilité de base.** Sur 9 écrans et dans les 2 thèmes, tout le texte mesuré respecte le contraste de 4,5:1, sauf les initiales décoratives des projets en thème clair (3,8 à 4,45). Focus visible sur les 34 premiers éléments de l'accueil. Lien « Aller au contenu ». Statuts toujours doublés d'un texte ou d'une icône.
- **Le mobile.** Aucun débordement de page sur les écrans ouverts. Sam a diagnostiqué la panne sans peine ; seul l'historique pose problème.

## 6. Ce qui n'a pas pu être testé

| Sujet                                                           | Pourquoi                                                                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Déploiement après un push, suivi d'images de CI, choix d'un tag | Aucun jeton GitLab ou GitHub. Testé jusqu'au refus d'un faux jeton, dont le message est clair                                                          |
| Mise à jour de Docker, live-restore, mise à jour de Vercio      | Interdit par la consigne. L'écran « Mises à jour » a été lu sans rien confirmer. La mise à jour de Vercio n'y était pas proposée en mode développement |
| Connexion SSO, e-mail, Teams                                    | Aucun service disponible. Alertes testées avec un webhook                                                                                              |
| Sauvegarde distante et restauration de Vercio lui-même          | Seule une destination locale a été testée                                                                                                              |
| Mise à jour sans coupure                                        | Réglage lu, non activé                                                                                                                                 |
| Projet à plusieurs environnements                               | Un seul environnement testé. P2 est donc confirmé uniquement dans ce cas                                                                               |
| Lecteur d'écran, Safari, Firefox, vrai téléphone                | Chromium uniquement, téléphone simulé                                                                                                                  |

**Biais du test.** Le service `api` utilisait l'image PostgreSQL. Vercio l'a donc pris pour une base de données ; les confusions qui en découlent ne sont pas comptées comme des défauts. Les clics étaient pilotés par un script : ils mesurent le chemin, pas l'hésitation d'une vraie personne. Avant un gros chantier, cinq tests avec de vrais utilisateurs confirmeraient les priorités.
