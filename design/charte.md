# Langage visuel de Vercio

Ce document fixe le langage visuel de l'application à partir de trois sources : le PDF `.github/brand/vercio-regles-usage.pdf` (version 2, 26 décembre 2026), le site vitrine (`apps/site`) et les tokens actuels (`apps/web/src/index.css`).

Chaque point porte son origine :

- **[R]** règle écrite dans le PDF ou dans votre demande ;
- **[S]** déduit du site, donc observé mais pas écrit ;
- **[P]** proposition de ma part, à valider.

`.github/brand/` ne contient pas de document plus complet que ce PDF. Il couvre le logo, les couleurs, les marges et les motifs. Tout le reste (typographie, rayons, mouvement, thème sombre) est déduit ou proposé.

## 1. L'idée

> **Une pilule et un point.** La pilule est ce qui contient, le point est ce qui vit.

Le logo est un V dont le bout porte un point. Les glissières du site sont des pilules où un point coulisse. Toute l'interface peut se construire avec ces deux formes : un serveur, un projet, un port ou une étape sont des pilules ; un conteneur, un statut ou « maintenant » sont des points. **[P]**

Trois conséquences :

1. **La forme porte l'information avant la couleur.** Un point plein tourne, un anneau est arrêté, une croix est en panne, un pointillé est inconnu.
2. **Le Lagon veut dire « ça vit ».** Trafic, étape en cours, élément choisi. Il ne sert pas à décorer un écran où rien ne se passe.
3. **Les blocs remplacent les bordures.** La hiérarchie vient de l'aplat et de la taille du titre.

## 2. Couleurs

### Couleurs de marque [R]

| Nom         | Valeur        | Rôle                                            | Interdit                |
| ----------- | ------------- | ----------------------------------------------- | ----------------------- |
| Lagon       | `#19C5F0`     | Point, fonds, boutons, texte Encre dessus       | Texte sur blanc         |
| Encre       | `#07151B`     | Textes, nom, fonds sombres                      |                         |
| Lagon foncé | `#006E8C`     | Liens et accents sur fond clair                 | Texte sur Lagon (2,9:1) |
| Lagon clair | `#DDF6FD`     | Aplats discrets                                 |                         |
| Vert, rouge | voir plus bas | Statuts « en ligne » et « en erreur » seulement | Boutons, liens, décor   |

### Tokens proposés pour l'application [P]

Les noms sont ceux d'`index.css` quand ils existent déjà.

| Rôle                      | Token                  | Clair     | Sombre    | Origine                     |
| ------------------------- | ---------------------- | --------- | --------- | --------------------------- |
| Page                      | `--background`         | `#FFFFFF` | `#07151B` | [S] / [P]                   |
| Bloc neutre               | `--card`               | `#F1F5F6` | `#122129` | [S] `--mist` / [P]          |
| Élément posé sur un bloc  | `--raised` (nouveau)   | `#FFFFFF` | `#1C2E37` | [S] lignes `.images li`     |
| Aplat calme               | `--accent`             | `#DDF6FD` | `#0D3B4A` | [R] / [P]                   |
| Aplat fort                | `--strong` (nouveau)   | `#07151B` | `#1C2E37` | [S] tuile `.night` / [P]    |
| Aplat vivant              | `--lagoon`             | `#19C5F0` | `#19C5F0` | [R]                         |
| Texte                     | `--foreground`         | `#07151B` | `#F3F7F8` | [R] / existant              |
| Texte secondaire          | `--muted-foreground`   | `#465560` | `#B8C4CA` | existant / [S] `--on-night` |
| Lien, accent              | `--brand`              | `#006E8C` | `#4FD4F7` | [R] / [S]                   |
| Action principale, fond   | `--primary`            | `#07151B` | `#F3F7F8` | [S] `.btn` / [P]            |
| Action principale, texte  | `--primary-foreground` | `#FFFFFF` | `#07151B` | [S] / [P]                   |
| Piste vide (jauge, champ) | `--muted`              | `#E4EBEE` | `#22313A` | [S] `.gauge`                |
| Contour de contrôle       | `--input`              | `#70828B` | `#8296A0` | [S] `.track` / [P]          |
| Filet de tableau          | `--border`             | `#D9E1E4` | `#263A44` | [S] `--rule` / [P]          |
| Focus                     | `--ring`               | `#006E8C` | `#4FD4F7` | existant                    |
| Console                   | `--console`            | `#07151B` | `#050E12` | [S] `.log` / [P]            |

**Règle du thème sombre [P].** Le site n'a que des blocs sombres, pas de thème. Le thème sombre part donc de l'Encre comme page, avec des blocs plus clairs à mesure qu'ils se rapprochent de l'utilisateur : `#07151B`, `#122129`, `#1C2E37`. Le Lagon ne change pas : c'est le même aplat avec le même texte Encre dessus, et c'est lui qui fait reconnaître la marque. Le Lagon clair devient un bleu profond (`#0D3B4A`), parce qu'un grand aplat pâle éblouirait. Le noir pur est exclu.

### Statuts

Chaque statut a une **forme** propre, un mot et une couleur, dans cet ordre d'importance.

| Statut         | Forme                       | Clair, forme / texte           | Sombre, forme / texte | Origine                          |
| -------------- | --------------------------- | ------------------------------ | --------------------- | -------------------------------- |
| En ligne       | point plein                 | `#12864A` / `#0E6B37`          | `#5BE098`             | [R] vert                         |
| En erreur      | disque barré d'une croix    | `#D3302F` / `#B3261E`          | `#FF6B63` / `#FF9A92` | [R] rouge                        |
| À surveiller   | triangle                    | `#C46200` / `#994300`          | `#FFB95C`             | [S], absent du PDF               |
| En cours       | pilule dont le point avance | `#19C5F0` avec piste `#006E8C` | `#19C5F0`             | [P]                              |
| Arrêté         | anneau vide                 | `#70828B` / `#465560`          | `#8296A0` / `#B8C4CA` | existant                         |
| Sans nouvelles | anneau en pointillé         | `#70828B` / `#465560`          | `#8296A0` / `#B8C4CA` | [P], pour un serveur injoignable |

« Sans nouvelles » est nouveau et indispensable au multi-serveur : quand un serveur ne répond plus, Vercio **ne sait pas** si les projets tournent. Les afficher en rouge serait faux.

### Contrastes mesurés

| Couple                                          | Rapport                       |
| ----------------------------------------------- | ----------------------------- |
| Encre sur Lagon                                 | 9,1:1                         |
| Texte secondaire sur blanc / bloc               | 7,7 / 7,0:1                   |
| Lagon foncé sur blanc / bloc / Lagon clair      | 5,8 / 5,3 / 5,2:1             |
| Vert texte, rouge texte sur bloc                | 6,0 / 6,0:1                   |
| Vert forme, rouge forme sur blanc               | 4,6 / 5,0:1                   |
| Sombre : texte secondaire sur les trois niveaux | 10,4 / 9,2 / 7,9:1            |
| Sombre : Lagon sur les trois niveaux            | 9,1 / 8,1 / 6,9:1             |
| **Statut coloré posé sur Lagon**                | **moins de 3,3:1 : interdit** |

La dernière ligne compte : sur un aplat Lagon, un statut se pose toujours dans une pilule blanche ou Encre.

## 3. Typographie

Familles **[R]** : Funnel Display pour les titres et les chiffres clés, Funnel Sans pour l'interface, Geist Mono pour ce qui se copie (ports, images, commits, logs). Geist Mono ne sert pas à « faire technique ».

| Niveau      | Usage                                 | Taille / interligne / approche              | Origine              |
| ----------- | ------------------------------------- | ------------------------------------------- | -------------------- |
| Affiche     | La phrase d'état, un seul par écran   | `clamp(40px, 5.6vw, 72px)` / 0,98 / −0,04em | [S] réduit de moitié |
| Titre 1     | Nom du projet, de la page             | 40 px / 1,05 / −0,035em (30 px sur mobile)  | [S]                  |
| Titre 2     | Titre de bloc                         | 26 px / 1,1 / −0,025em                      | [S]                  |
| Titre 3     | Nom de projet dans une liste, section | 19 px / 1,2 / −0,015em                      | [P]                  |
| Chiffre clé | Compteur, version, durée              | 32 à 56 px / 1 / −0,04em                    | [S] `.pg`            |
| Texte       | Interface                             | 16 px / 1,5                                 | [P] (site : 17 px)   |
| Petit       | Méta, tableau                         | 14 px / 1,45                                | [S]                  |
| Mono        | Technique                             | 14 px / 1,6, plancher 13 px                 | [S]                  |

Les titres sont en graisse 600 **[S]**. Aucun texte sous 13 px. Pas de capitales espacées.

## 4. Formes

| Rayon  | Usage                                                                   | Origine     |
| ------ | ----------------------------------------------------------------------- | ----------- |
| Pilule | Boutons, champs d'une ligne, onglets, étiquettes, jauges, ports, étapes | [S]         |
| 36 px  | Grand aplat, dialogue, bandeau d'état                                   | [S] 32 à 40 |
| 28 px  | Bloc courant                                                            | [S]         |
| 20 px  | Bloc dans un bloc, console, champ multiligne                            | [S]         |
| 12 px  | Ligne de tableau survolée, petit élément dense                          | [P]         |

Règle d'emboîtement **[P]** : rayon intérieur = rayon extérieur − marge intérieure, sans descendre sous 12 px. L'application est aujourd'hui sur 4 à 12 px (`--radius: 0.5rem`).

**Hauteurs [P]** : 44 px par défaut (site : 44 à 50), 36 px dans une ligne de tableau à la souris, toujours 44 px au doigt.

**Espacements [P]** : 4, 8, 12, 16, 24, 36, 56, 88. Entre deux blocs voisins, 12 ou 16 px : le site les serre pour qu'ils forment un tout.

**Élévation [S]** : aucune ombre sur un bloc. Une seule ombre, `0 24px 50px -16px rgb(7 21 27 / .4)`, pour ce qui flotte vraiment (menu, palette, dialogue). En sombre, un filet `--border` la remplace.

## 5. Mouvement

Une seule courbe **[S]** : `cubic-bezier(0.16, 1, 0.3, 1)`, sauf pour ce qui défile en continu (linéaire).

| Nom       | Déclencheur                       | Durée            | Mouvement                            | Mouvement réduit                |
| --------- | --------------------------------- | ---------------- | ------------------------------------ | ------------------------------- |
| Retour    | Appui, survol                     | 150 ms           | Échelle 0,97, fond                   | Fond seul                       |
| Glissière | Bascule, onglet, choix            | 350 ms           | Le point ou la pilule coulisse       | Changement direct               |
| Jauge     | Une étape avance                  | 600 ms           | La pilule se remplit                 | Remplissage direct              |
| Entrée    | Un élément arrive (log, activité) | 400 ms           | 8 px vers le haut, fondu             | Apparition directe              |
| Flux      | Du trafic est mesuré              | 0,9 s en boucle  | Pointillés qui circulent             | Pointillés fixes et débit écrit |
| Relève    | Une version prend le relais       | 700 ms           | La nouvelle pilule pousse l'ancienne | Changement direct et annonce    |
| Chute     | Un conteneur tombe                | 500 ms, une fois | Le point devient une croix           | Changement direct et annonce    |

Règles **[P]** :

- **Une boucle ne tourne que si une donnée la justifie.** Pas de trafic mesuré, pas de pointillés mobiles.
- **Rien ne se rejoue** en revenant sur un écran. Une chute s'anime une fois, puis l'état est fixe.
- **Un réglage « Mettre les animations en pause »** dans le menu du compte : la règle WCAG 2.2.2 demande de pouvoir arrêter ce qui bouge plus de 5 secondes, et `prefers-reduced-motion` ne suffit pas à y répondre.
- On n'anime que `transform` et `opacity`, et tout s'arrête quand l'onglet du navigateur est caché.

## 6. Motifs

**[R]** Glissières pour les grands fonds, trame de points pour les motifs. Jamais les deux ensemble, jamais derrière un texte long.

**[P] Ces motifs peuvent porter une donnée.** Une glissière peut être un serveur, une période ou une étape ; une trame peut être un ensemble de conteneurs. La règle « jamais les deux ensemble » devient alors un vrai choix de direction : chaque maquette n'emploie qu'un seul des deux.

Un point de statut isolé n'est pas une trame de points.

## 7. Logo [R]

Fichiers fournis, sans modification. Variante sombre sur fond sombre. Marge libre de deux diamètres du point. Minimum : 16 px pour le symbole, 96 px de large pour le logo horizontal. Il ne s'anime pas.

## 8. Composants de base

| Composant           | Sur le site                           | Dans l'application                                                                                                            |
| ------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Bouton principal    | Pilule Encre, 50 px                   | Pilule `--primary`, 44 px, **un seul par écran ou par bloc**                                                                  |
| Bouton « Déployer » |                                       | Seul geste Lagon de l'application : il met une version en ligne. « Revenir à… » le partage, car il fait la même chose **[P]** |
| Bouton secondaire   | Pilule blanche sur aplat              | Pilule `--raised` sur un bloc, `--card` sur la page                                                                           |
| Action risquée      |                                       | Pas de rouge **[R]** : pilule neutre, puis dialogue qui nomme la conséquence                                                  |
| Bascule             | 56 × 32 px, point de 22 px            | Reprise telle quelle, 48 × 28 px dans une liste dense                                                                         |
| Onglets             | Pilules empilées, choisie en Lagon    | Pilules en ligne, choisie en Encre ; cinq au plus **[P]**                                                                     |
| Champ               | Pilule grise sans bord                | Pilule avec contour `--input` : un champ sans bord n'atteint pas 3:1 (WCAG 1.4.11)                                            |
| Port et service     | Deux pilules reliées par un pointillé | Reprise telle quelle, reliée aux vrais ports                                                                                  |
| Jauge d'étapes      | Quatre pilules                        | Reprise, avec durée et étape nommée                                                                                           |
| Frise               | Barres arrondies et curseur           | Reprise pour les sauvegardes ; hauteur = taille réelle                                                                        |
| Console             | Bloc Encre, rayon 18 px               | Bloc 20 px, étapes repliables                                                                                                 |
| Notice              | Pilule `#FFF0D6`                      | Pilule `--accent`, triangle si c'est à surveiller                                                                             |

## 9. Du site à l'application

**Repris tel quel** : la pilule, la courbe de mouvement, la jauge d'étapes, le port relié à son service, la bascule, la console Encre, les aplats sans bordure.

**Adapté** : la taille des titres (la phrase du site monte à 148 px, celle de l'application s'arrête à 72 px, une seule par écran) ; les hauteurs (44 px au lieu de 50) ; les aplats Lagon (un seul grand par écran, sinon plus rien ne ressort) ; la frise de sauvegardes, qui doit dire ce que contient chaque barre.

**Laissé au site** : les textes qui s'encrent au défilement, les glissières qui bougent au défilement, les boutons qui se soulèvent au survol, les titres-slogans, les jeux de couleurs du mug (jaune, corail, violet, menthe). Une animation liée au défilement gêne quand on cherche une ligne de log.

## 10. Ce qui change dans `apps/web/src/index.css`

| Aujourd'hui                                                   | Proposé                                        | Pourquoi                                                                |
| ------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| `--radius: 0.5rem`, cinq rayons de 4 à 12 px                  | 12, 20, 28, 36 px et pilule                    | Forme de la marque                                                      |
| `--primary` Lagon partout                                     | `--primary` Encre (clair) ou blanc (sombre)    | Le Lagon est réservé au vivant et au geste qui met une version en ligne |
| `--foreground: #0a1216`                                       | `#07151B`                                      | Encre exacte du PDF                                                     |
| `--background` sombre `#0a1216`, `--sidebar` sombre `#04090c` | `#07151B` et blocs plus clairs                 | Encre de marque, pas de quasi-noir                                      |
| `--destructive` rouge pour les boutons                        | Rouge pour l'état seulement                    | Règle écrite                                                            |
| `--success: #0e6b37` pour texte et forme                      | Forme `#12864A`, texte `#0E6B37`               | Un point de 10 px presque noir ne se lit pas comme vert                 |
| Pas de `--raised`, `--strong`, `--unknown`                    | Ajoutés                                        | Aplats et serveur sans nouvelles                                        |
| Pas de token de mouvement                                     | `--glide`, `--t-fast`, `--t-slide`, `--t-fill` | Une seule courbe                                                        |
| Titres en 24 à 30 px                                          | 40 px, et 72 px pour la phrase d'état          | Hiérarchie                                                              |

```css
:root {
  --radius-sm: 12px;
  --radius-md: 20px;
  --radius-lg: 28px;
  --radius-xl: 36px;
  --radius-pill: 999px;
  --glide: cubic-bezier(0.16, 1, 0.3, 1);
  --t-fast: 150ms;
  --t-slide: 350ms;
  --t-fill: 600ms;
}
```

## 11. Règles qui se contredisent ou qui bloquent

À trancher par vous. Les maquettes suivent la colonne de droite.

| Sujet                          | Constat                                                                                                                                                    | Choix retenu dans les maquettes                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Encre                          | Le PDF dit `#07151B`, le site utilise `#0a1216` pour le texte et les blocs.                                                                                | `#07151B`                                                                   |
| Vert du site                   | `#22B45F` sur blanc ne fait que 2,7:1, sous le minimum de 3:1 pour une forme qui informe.                                                                  | `#12864A`                                                                   |
| Rouge et actions destructrices | Le PDF réserve le rouge au statut « en erreur ». L'application l'emploie pour « Arrêter » et « Supprimer », et le site pour la bascule « Glisser un bug ». | Aucun bouton rouge ; la confirmation nomme la conséquence                   |
| Vert et ports ouverts          | La carte actuelle trace en vert les ports ouverts sur Internet. Vert veut dire « en ligne », pas « exposé ».                                               | Lagon, comme sur le site                                                    |
| Orange                         | Aucune couleur « à surveiller » dans le PDF, alors que le site et l'application en ont besoin.                                                             | `#994300` et `#C46200`, à ajouter à la charte                               |
| Couleurs de projet             | L'application propose dix couleurs d'avatar, dont un rouge et un vert qui imitent un statut.                                                               | Icône Encre sur aplat neutre ; l'image choisie par l'utilisateur est gardée |
| Champs sans contour            | Le site a des champs gris sans bord. Le gris sur blanc fait 1,1:1.                                                                                         | Contour `--input`                                                           |
| Glissières et points ensemble  | La règle vise les motifs. Une direction qui mêlerait serveurs en glissières et conteneurs en trame la frôlerait.                                           | Un seul des deux motifs par direction                                       |
