# Monco Coder — direction visuelle

Ce document fixe la direction retenue pour le **monco-coder** (application de
code, déploiement séparé de Monco). Trois directions ont été présentées au
propriétaire ; une seule a été retenue, puis **remplacée** en décembre 2026.
Les trois sont décrites ici pour que le choix reste explicite, documenté et
opposable.

---

## 1. Décision

| Direction | Statut | Nature |
|---|---|---|
| **« Papier »** | ✅ **retenue** | papier chaud, encre presque noire, accent terre cuite, formes douces |
| « Cahier » | 🔄 **remplacée** (2026-12-27) | cahier ligné, marge rouge, encre bleu marine |
| « Ardoise » | ❌ écartée | tableau noir de classe, craie blanche, schéma de cours |
| « Console de labo » | ❌ écartée | console technique dense, néons et monospace |

> La direction **« Papier »** remplace **« Cahier »**. Le cahier ligné et sa
> marge rouge restaient une habileiteralité, mais ils imposaient leur grammaire
> — réglure, encre bleu marine, angles à 4 px — là où l'usage réel est celui
> d'un **assistant conversationnel** : on lit une réponse, on écrit une
> consigne, on corrige un fichier. La nouvelle direction garde ce qui faisait
> la valeur du produit (un papier chaud, une encre lisible, un accent rare et
> volontaire) et abandonne la réglure et la marge.

**Pourquoi « Papier » l'emporte.** Le fond ivory légèrement texturé, les cartes
blanches qui flottent, les réponses de Monco posées sur la page sans cadre et
le compositeur arrondi donnent à l'élève la même sensation que les
assistants qu'il utilise déjà tous les jours. La direction reste académique
(serif pour la lecture, papier chaud, accent terre cuite) : elle se distingue
de la console de labo sans devenir un tableur.

---

## 2. « Papier » — la direction retenue

### 2.1 Palette

| Rôle | Clair | Sombre | Emploi |
|---|---|---|---|
| Papier | `#faf8f4` | `#1c1b19` | fond de l'application, halo chaud très diffus |
| Feuille | `#ffffff` | `#252422` | cartes, bulles, panneaux |
| Panneau | `#f4f1eb` | `#2e2d2a` | zones secondaires, survols |
| Encre | `#211f1c` | `#f3f1ec` | texte principal, presque noir et chaud |
| Encre douce | `#5d5952` | `#b3aea5` | texte secondaire |
| Règle | `#e7e2d9` | `#33312d` | bordures fines |
| **Terre cuite** | `#bf5b3c` | `#d98a68` | accent rare : lien actif, avertissement, curseur |
| Ambre | `#a9791f` | `#d3a659` | encadré « en cours » |
| Vert | `#4c7a52` | `#8bbd8e` | encadré « terminé » |

La terre cuite est **rare et volontaire** : l'onglet actif, la note du
correcteur, l'avertissement de quota, le curseur de saisie. Jamais sur un
titre, jamais en aplat. Le produit reste lisible en gris chaud ; la couleur
dit « ici, le stylo a passé ».

Le **grain de papier** (`body::before`, bruit SVG à 3,5 % d'opacité) repose sur
tout le fond, sous le contenu. Il donne la matière du papier sans motif ligné
ni texture concurrente.

### 2.2 Typographie

| Usage | Famille | Poids |
|---|---|---|
| Titres, **réponses de Monco** | **Newsreader** (serif) | 400–600 |
| Interface, libellés, boutons | **Plus Jakarta Sans** | 400–700 |
| Code, chemins, identifiants | **JetBrains Mono** | 400–500 |

Les trois familles sont celles de la maison Monco (glossaire Drive). Le serif
porte désormais **la lecture** : les réponses de Monco sont composées en
Newsreader à 17 px / 1,62, comme un texte imprimé. Le sans garde l'outillage
lisible à 320 px ; le mono sert de repère visuel pour le code — on sait où
commence le code sans avoir à le dire.

### 2.3 Forme et matière

- **Rayon 16 px** pour les cartes, 12 px pour les contrôles, 18–26 px pour les
  bulles et le composeur, pastilles complètes (`999px`) pour les étiquettes.
  Les angles sont doux, jamais vifs.
- **Ombres douces** : une ombre très diffuse (`--shadow-sheet`) pour décoller
  la carte du papier, une ombre plus dense (`--shadow-lift`) pour le
  compositeur qui flotte au-dessus du fil.
- **Bordures 1 px** : les séparations sont des filets, pas des contours épais.
- **Halo chaud** : deux dégradés radiaux très discrets en fond d'écran
  donnent une lumière rasante au papier, sans motif répétitif.

### 2.4 Signature : l'accent discret

- Un filet de 3 px **terre cuite** traverse le haut de la carte de connexion,
  comme le liseré d'un carnet.
- Le mot-symbole « Monco Coder » porte un court trait terre cuite de 28 px.
- L'onglet actif de la navigation basse est marqué par une **pastille douce**
  (fond `--pen-wash`) et non plus par un trait de stylo.
- Les souvenirs et les tâches sont des notes à **filet terre cuite** à gauche
  du texte.

### 2.5 Structure et navigation

- **Mobile d'abord, 320 px sans débordement horizontal.** Les quatre
  destinations (Coder, Fichiers, Mémoire, Compte) sont dans une barre basse
  fixe de 64 px, cibles de 44 px minimum. Au-delà de 760 px, la barre se
  détache et devient un **dock** centré flottant.
- **Conversation** : l'élève parle dans une **bulle** claire à droite, Monco
  répond **à plat sur le papier**, sans cadre, en serif. Les fichiers écrits
  apparaissent comme des encarts « Fichier écrit : … », jamais noyés dans le
  texte.
- **Éditeur** : trois vues (Code, Côte à côte, Aperçu) en onglets arrondis,
  panneau encadré d'un filet, l'aperçu vit dans une iframe sandboxée.

### 2.6 États绞és (règle maison)

Chargement, vide, erreur, lenteur, succès, hors-ligne et double-envoi sont
prévus explicitement : squelette de chargement, encadré vide « Page blanche »,
encadré terre cuite pour l'erreur et le quota, message « Enregistré. » après
action, bouton d'envoi désactivé pendant le flux, repli en `<textarea>` si
l'éditeur ne charge pas.

---

## 3. Raffinement 2026-12-27 (1) — le geste de l'élève (streaming, fichiers, navigation)

Cette passe ne change pas la direction : elle **précise le geste**. Ce qui
compte n'est plus « à quoi ça ressemble » mais « ce que l'élève ressent quand
le code arrive, quand il le corrige, quand il passe à la page suivante ».

### 3.1 Le streaming sans à-coup

Le flux NVIDIA arrive fragment par fragment. Redessiner tout le fil à chaque
fragment faisait ramer le navigateur et recalculer l'analyse Markdown des
bulles déjà écrites. La règle retenue :

- les fragments sont **accumulés dans un tampon** et vidés une seule fois par
  image d'animation (`requestAnimationFrame`) ;
- **seule la dernière bulle est re-rendue** ; les réponses précédentes ne sont
  jamais réanalysées ;
- le texte streamé **reste à l'écran** quand le tour se termine (on ne le
  remplace pas par une version « finale » différente) ;
- un **curseur clignotant** marque la fin de la bulle pendant que le texte
  arrive, puis disparaît à la fin du tour ;
- les **étapes visibles** (« Je lis le fichier… », « J'écris index.html… »)
  précèdent le texte : l'élève sait ce que fait Monco au lieu de deviner.

### 3.2 Les gestes qui manquaient

| Geste | Avant | Après |
|---|---|---|
| Arrêter une réponse qui dérape | impossible | bouton **Arrêter**, le flux est avorté proprement |
| Rejouer une réponse ratée | impossible | bouton **Réessayer** sous la bulle, qui rejoue la question |
| Descendre en cours de lecture | forcé | le fil **ne suit plus** si l'élève a remonté |
| Ralentir la génération | rien | message « Monco réfléchit… » après 6 s sans contenu |
| Page suivante | repartait dans la même conversation | **Nouvelle page** = nouveau fil, historique isolé |
| Corriger un fichier | lecture seule | l'éditeur est **modifiable**, avec **Enregistrer** et retour « Enregistré. » |

### 3.3 L'ergonomie à 320 px

- Les fichiers du projet deviennent un **bandeau défilant horizontal** de
  pastilles monospace (pas de menu déroulant : impossible à rater au doigt) ;
- la navigation basse utilise des **icônes SVG traits** (1,5 px) dessinées pour
  le produit, plus cohérentes que les glyphes de caractères ; chaque icône a
  son étiquette, la destination active est marquée par `aria-current` ;
- l'onglet « Coder » affiche le quota du jour (`12/60`) et l'onglet
  « Fichiers » le nombre de fichiers : l'élève voit où il en est sans ouvrir
  un panneau ;
- l'éditeur Monaco **ne bloque jamais la page** : un `<textarea>` monospace
  s'affiche d'abord et Monaco le remplace quand il est prêt.

### 3.4 Les erreurs qu'on ne laisse plus passer

- **OAuth** : un message clair en français pour chaque cas
  (`OAuthAccountNotLinked`, `AccessDenied`, `Configuration`…), sinon
  « La connexion a échoué. Réessaie. » ;
- **Fichiers** : plus de double requête — un jeton d'aperçu mis en cache
  30 minutes, un seul chargement par fichier (les requêtes obsolètes sont
  ignorées grâce à un jeton d'incrément) ;
- **Favicon et manifeste** : `icon.svg` et `manifest.webmanifest` pour
  l'installation sur l'écran d'accueil.

### 3.5 Ce qui ne change pas

Pas de dégradé d'accentuation, pas d'ombre colorée, pas d'emoji décoratif.
Pas d'exécution de code côté serveur. Le code et les identifiants restent en
anglais ; le texte destiné à l'élève reste en français.

---

## 4. Raffinement 2026-12-27 (2) — le passage de « Cahier » à « Papier »

Le propriétaire a demandé de remplacer la direction « Cahier » par une
interface **proche de ChatGPT ou Claude**, en gardant un fond papier chaud et
une lecture confortable. Ce qui change, concrètement :

| Avant (« Cahier ») | Après (« Papier ») |
|---|---|
| fond ligné, réglure tous les 28 px | fond ivoire `#faf8f4` + halo chaud + grain de papier |
| marge rouge fixe à gauche de la colonne | marge supprimée, accent terre cuite réservé |
| encre bleu marine `#16233f` | encre presque noire et chaude `#211f1c` |
| angle à 4 px, tout plat | rayons 12–26 px, pastilles complètes |
| réponses de Monco dans une bulle encadrée | réponses **à plat sur le papier**, en serif |
|.Mode sombre bleu nuit `#121826` | mode sombre **charbon chaud** `#1c1b19` |
| onglet actif souligné d'un trait rouge | onglet actif sur **pastille douce** |
| carte de connexion barrée de rouge | carte à **liseré terre cuite** en tête |

Les invariants de la maison sont conservés : interface en français, pas
d'emoji décoratif, pas d'ombre colorée, accent rare et volontaire.

---

## 5. « Ardoise » — écartée

**Nature.** Le tableau noir de la classe : fond ardoise `#141a17`, craie
blanche, bleu de craie pour les schémas, écriture manuscrite pour les titres.

**Ce qu'elle aurait changé.** Palette sombre par défaut (l'écran serait le
tableau), typographie manuscrite, roseaux et tablier épinglés au mur, un
« tableau de cours » où le contenu de la leçon prend toute la place.

**Pourquoi elle est écartée.** Elle transforme l'application en support de
cours : l'élève y regarderait une correction, il n'y coderait pas. Elle
contredit aussi le cahier de travaux pratiques, qui est le vrai objet du
programme. Le thème sombre existe déjà, mais il se lit comme un carnet posé
le soir, pas comme un tableau.

---

## 6. « Console de labo » — écartée

**Nature.** Console d'instrument de laboratoire : noir profond, néon vert et
cyan, tout en monospace, grilles techniques, jauges et voyants.

**Ce qu'elle aurait changé.** Interface entièrement monospace, palette néon
sur noir, densité maximale, panneaux de monitoring, klaxons d'état.

**Pourquoi elle est écartée.** Elle parle à un opérateur, pas à un élève de
15 ans. La densité et les néons interdisent la lecture comfortable et
transforment l'écriture de code en tableau de bord. Elle contredit aussi la
contrainte « un seul mode » : une console affiche toujours de multiples
états techniques là où l'on veut un carnet de travail.

---

## 7. Ce qui ne change pas

- **Interface en français** (règle de la maison).
- **Aucun dégradé d'accentuation, aucune ombre portée colorée, aucun emoji**
  dans l'interface.
- **Code, identifiants et commentaires en anglais** ; texte produit en français.
- La terre cuite ne sert qu'à trois choses : l'onglet actif, la note du
  correcteur, l'avertissement.
- Le gris chaud porte l'essentiel de l'information ; l'accent ne sert jamais
  de décor.

---

## 8. Où le système est codé

| Fichier | Rôle |
|---|---|
| `frontend/src/app/globals.css` | variables, palette des deux thèmes, composants |
| `frontend/src/app/layout.tsx` | chargement des polices, bascule de thème sans flash |
| `frontend/src/components/ThemeToggle.tsx` | bascule clair/sombre (mémorisée) |
| `frontend/src/components/BottomNav.tsx` | navigation basse, pastille active |
| `frontend/src/components/TopBar.tsx` | mot-symbole et filet d'accent |
| `frontend/src/components/Icons.tsx` | icônes SVG traits du produit (1,5 px, 24 px) |
| `frontend/src/components/ChatView.tsx` | fil de discussion, streaming, étapes, arrêt/retry |
| `frontend/src/components/CodeWorkspace.tsx` | fichiers modifiables, aperçu, enregistrement |

Les valeurs de palette sont des variables CSS : un seul endroit à modifier
pour ajuster le système.
