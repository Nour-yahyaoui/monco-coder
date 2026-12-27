# Monco Coder — direction visuelle

Ce document fixe la direction retenue pour le **monco-coder** (application de
code, déploiement séparé de Monco). Trois directions ont été présentées au
propriétaire ; une seule a été choisie. Les trois sont décrites ici pour que
le choix reste explicite, documenté et opposable.

---

## 1. Décision

| Direction | Statut | Nature |
|---|---|---|
| **« Cahier »** | ✅ **retenue** | cahier d'exercices ligné, encre bleu marine, stylo rouge |
| « Ardoise » | ❌ écartée | tableau noir de classe, craie blanche, schéma de cours |
| « Console de labo » | ❌ écartée | console technique dense, néons et monospace |

> La direction retenue est **« Cahier »**. Elle n'a pas été remplacée en cours
> de route par « Paper & Ink » (recette R1 de la bibliothèque de styles) :
> les deux se ressemblent, mais « Cahier » ajoute la marge rouge, l'encre
> bleu marine et la réglure — c'est ce trio qui fait la signature du produit.

**Pourquoi « Cahier » l'emporte.** L'élève de 4SI écrit du code dans un cahier
de travaux pratiques. Le produit est donc le cahier lui-même : il ne raconte
pas la technique, il **montre le travail**. « Ardoise » aurait donné une
application de cours (le contenu passe avant l'élève) ; « Console de labo »
aurait donné un outil (le technique passe avant l'élève). « Cahier » garde le
geste : on écrit, on relit, on corrige, on avance.

---

## 2. « Cahier » — la direction retenue

### 2.1 Palette

| Rôle | Clair | Sombre | Emploi |
|---|---|---|---|
| Papier | `#f4efe3` | `#121826` | fond de l'application, réglure 28 px |
| Feuille | `#fffdf7` | `#1a2233` | cartes, bulles, panneaux |
| Encre | `#16233f` | `#e9e4d6` | texte principal (bleu marine) |
| Encre douce | `#4d566c` | `#a9b2c4` | texte secondaire |
| Règle | `#ded5c0` | `#26314a` | lignes du cahier, bordures |
| **Stylo rouge** | `#c4342a` | `#e4705e` | marge, onglet actif, avertissement |
| Ambre | `#b57e1d` | `#e0b45c` | encadré « en cours » |
| Vert | `#4d7a3a` | `#8fbf7a` | encadré « terminé » |

Le rouge est **rare et volontaire** : la marge, l'onglet actif, la note du
correcteur, l'avertissement de quota. Jamais sur un titre, jamais en aplat.
Le produit reste lisible en gris-bleu ; la couleur dit « ici, le stylo a
passé ».

### 2.2 Typographie

| Usage | Famille | Poids |
|---|---|---|
| Titres, mot-symbole | **Newsreader** (serif) | 500–600 |
| Interface, texte | **Plus Jakarta Sans** | 400–700 |
| Code, chemins, identifiants | **JetBrains Mono** | 400–500 |

Les trois familles sont celles de la maison Monco (glossaire Drive). Le serif
donne le ton « manuel imprimé » ; le sans garde l'interface lisible à 320 px ;
le mono sert de repère visuel pour le code — on sait où commence le code
sans avoir à le dire.

### 2.3 Forme et matière

- **Rayon 4 px** partout : les angles ne sont ni ronds ni vifs, comme une
  feuille imprimée légèrement rognée.
- **Ombres plates** : une ombre très diffuse (`--shadow-sheet`) pour décoller
  la feuille du papier, une ombre plus dense (`--shadow-lift`) pour le
  compositeur qui flotte au-dessus du fil.
- **Bordures 1 px** : les séparations sont des règles, pas des contours épais.
- **Réglage** : le fond porte des lignes horizontales tous les 28 px. Le
  contenu se pose dessus comme du texte sur du papier.

### 2.4 Signature : la marge rouge

C'est le seul élément que les deux autres directions n'avaient pas.

- Un trait vertical rouge de 3 px borde toute la colonne de contenu, à
  gauche, comme la marge d'un cahier de français.
- Le mot-symbole « Monco Coder » est souligné d'un trait rouge qui **dépasse
  légèrement** le texte, comme un trait de stylo.
- L'onglet actif de la navigation basse porte un court trait rouge en guise
  de soulignement.
- Les souvenirs et les tâches sont des notes à **marge rouge** : filet rouge
  à gauche du texte.

### 2.5 Structure et navigation

- **Mobile d'abord, 320 px sans débordement horizontal.** Les quatre
  destinations (Coder, Fichiers, Mémoire, Compte) sont dans une barre basse
  fixe de 62 px, cibles de 44 px minimum. Au-delà de 760 px, la barre se
  détache et devient un bloc centré flottant, la marge rouge reste visible.
- **Conversation** : l'élève à droite sur une feuille d'encre, Monco à gauche
  sur une feuille de papier. Les fichiers écrits apparaissent comme des
  encarts « Fichier écrit : … », jamais noyés dans le texte.
- **Éditeur** : trois vues (Code, Côte à côte, Aperçu) en onglets pressed,
  panneau encadré d'une règle, l'aperçu vit dans une iframe sandboxée.

### 2.6 États绞és (règle maison)

Chargement, vide, erreur, lenteur, succès, hors-ligne et double-envoi sont
prévus explicitement : squelette « Chargement de ton cahier… », encadré vide
« Page blanche », encadré rouge pour l'erreur et le quota, message « Copié. »
après action, bouton d'envoi désactivé pendant le flux, repli en `<textarea>`
si l'éditeur ne charge pas.

---

## 3. « Ardoise » — écartée

**Nature.** Le tableau noir de la classe : fond ardoise `#141a17`, craie
blanche, bleu de craie pour les schémas, écriture manuscrite pour les titres.

**Ce qu'elle aurait changé.** Palette sombre par défaut (l'écran serait le
tableau), typographie manuscrite, roseaux et tablier épinglés au mur, un
« tableau de cours » où le contenu de la leçon prend toute la place.

**Pourquoi elle est écartée.** Elle transforme l'application en support de
cours : l'élève y regarderait une correction, il n'y coderait pas. Elle
contredit aussi le cahier de travaux pratiques, qui est le vrai objet du
programme. Le thème sombre existe déjà dans « Cahier », mais il se lire comme
une cahier posé le soir, pas comme un tableau.

---

## 4. « Console de labo » — écartée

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

## 5. Ce qui ne change pas

- **Interface en français** (règle de la maison).
- **Aucun dégradé, aucune ombre portée colorée, aucun emoji** dans l'interface.
- **Code, identifiants et commentaires en anglais** ; texte produit en français.
- Le rouge ne sert qu'à trois choses : la marge, l'onglet actif, l'avertissement.
- Le gris-bleu porte l'essentiel de l'information ; le rouge ne sert jamais
  de décor.

---

## 6. Où le système est codé

| Fichier | Rôle |
|---|---|
| `frontend/src/app/globals.css` | variables, palette des deux thèmes, composants |
| `frontend/src/app/layout.tsx` | chargement des polices, bascule de thème sans flash |
| `frontend/src/components/ThemeToggle.tsx` | bascule clair/sombre (mémorisée) |
| `frontend/src/components/BottomNav.tsx` | navigation basse, marque rouge active |
| `frontend/src/components/TopBar.tsx` | mot-symbole et trait de stylo |

Les valeurs de palette sont des variables CSS : un seul endroit à modifier
pour ajuster le système.
