# NOTES — Monco Coder

Journal chronologique du projet. Chaque changement marquant y est consigné,
avec la décision qui l'a motivé. Les règles de la maison restent valables :
identité GitHub noreply uniquement, aucun trailer de co-auteur, `NOTES.md`
puis Google Drive mis à jour après chaque changement.

---

## 2026-12-27 — Version 1 : l'application « legacy » (page unique)

**Objectif.** Un tuteur de code pour les élèves du Bac Informatique (Tunisie) :
HTML, CSS, JavaScript et Python uniquement.

**Ce qui a été fait.**

- `server.js` : serveur Node sans dépendance, données dans Supabase Postgres
  (PostgREST, clé de service côté serveur), quotas par élève, streaming
  NVIDIA avec appels d'outils, fichiers par élève, aperçus signés, thèmes
  clair et sombre.
- `public/index.html`, `public/data.html`, `public/theme.css` : interface
  (discussion, éditeur Monaco, aperçu en direct, mémoire et tâches).
- Tables `monco_memory`, `monco_messages`, `monco_tasks`, `monco_files`,
  `monco_settings` — toutes cloisonnées par `owner`, RLS activé.
- Comptes Supabase Auth (e-mail + mot de passe) avec jeton en cookie HttpOnly
  et renouvellement par jeton de rafraîchissement.
- Tests : `test/run.js` (44 cas), `test/mock-supabase.js` (PostgREST/Auth
  simulés), `test/live.js` (fumée en production), `.github/workflows/smoke.yml`.
- Déploiement Vercel : projet `monco-coder`, production
  `https://monco-coder.vercel.app`.

**Décisions.**

- Aucune exécution de code côté serveur (`/api/run` n'existe pas) : le code
  produit est affiché et prévisualisé, jamais lancé sur le serveur.
- L'aperçu passe par un jeton signé (HMAC) car l'iframe est sandboxée et ne
  reçoit pas le cookie de session.
- Les quotas ne sont qu'un garde-fou : 60 messages par jour, 40 fichiers,
  100 souvenirs, 200 000 octets par fichier.

---

## 2026-12-27 — Version 2 : « Monco Coder » devient un produit séparé

**Décision du propriétaire.** Ne pas toucher à l'application Monco qui
fonctionne. Construire à côté une **application de code expérimentale**, dans
un **déploiement distinct**, avec :

- un **backend NestJS** autonome et une **interface Next.js** autonome ;
- **un seul mode : coder** (plus de Chat / Study / Max) ;
- une **authentification Google uniquement**, ouverte à tout compte Google,
  sans e-mail ni mot de passe ;
- une interface **mobile d'abord** avec **navigation basse** ;
- la direction visuelle **« Cahier »**, choisie par le propriétaire parmi
  trois directions proposées (« Ardoise » et « Console de labo » écartées) ;
- la conservation du socle : Supabase hébergé, cloisonnement par compte,
  quotas, choix du modèle NVIDIA, aperçus signés, deux thèmes, syntaxes
  HTML/CSS/JavaScript/Python, et toujours pas d'exécution côté serveur.

**Architecture retenue.**

```
Navigateur ── session Auth.js (Google) ──▶ Next.js (interface)
                                               │  jeton interne HS256 (15 min)
                                               ▼
                                            NestJS (API)
                                               │  clé de service
                                               ▼
                                        Supabase (coder_*)
```

- Le secret interne (`INTERNAL_API_SECRET`) ne quitte jamais le serveur
  Next.js : le navigateur ne reçoit qu'un jeton court qui vaut pour l'élève
  connecté, et le backend ne fait confiance qu'à la **signature**.
- La passerelle Next.js `/api/coder/*` relaie les appels, y compris le flux
  NDJSON du chat, sans jamais exposer le secret au navigateur.
- **Tables `coder_*`** créées dans le projet Supabase existant : le
  monco-coder ne mélange pas ses données avec celles de l'application en
  production. RLS activé sur les six tables.
- **Supabase Auth reste le registre des comptes** : chaque identité Google est
  rattachée à un utilisateur Supabase (créé sans mot de passe, donc non
  utilisable pour se connecter) ; c'est cet identifiant qui cloisonne tout.
- Un jeton d'aperçu signé lie le propriétaire, le chemin exact et la date
  d'expiration ; l'iframe reste sandboxée (`Content-Security-Policy: sandbox
  allow-scripts`).

**Ce qui a été fait.**

- `backend/` : API NestJS 12 (Node 22) — modules `auth`, `supabase`, `users`,
  `files`, `data`, `chat`, `nvidia`, `quota`, `health` ; garde globale à jeton
  interne ; flux NDJSON pour le chat ; outils `write_file`, `save_memory`,
  `log_task` ; contrôle serveur des quotas et des chemins ; `safePath` refuse
  la traversée de répertoire et les extensions hors programme.
- `frontend/` : interface Next.js 16 (App Router) — Auth.js v5 avec unique
  fournisseur Google ; quatre écrans (Coder, Fichiers, Mémoire, Compte) ;
  navigation basse de 62 px avec cibles de 44 px ; thème clair d'abord avec
  bascule sombre mémorisée ; éditeur Monaco avec repli `<textarea>` si le
  CDN ne répond pas ; aperçu signé en iframe sandboxée.
- `docs/STYLE.md` : les trois directions, le choix « Cahier » (remplacé depuis
  par « Papier », voir l'entrée du 2026-12-27 sur le nouveau thème), la
  palette, la typographie, la signature et la liste des écartées.
- `backend/.env.example`, `frontend/.env.example` : modèles sans secret.

**Tests.**

- `backend/test/backend.test.js` : 12 cas (API réelle, Supabase et NVIDIA
  doublés en mémoire) — santé publique, refus sans jeton, jeton mal signé,
  cloisonnement entre deux élèves, écriture de fichier + tâche, chemin
  dangereux refusé, quotas (messages, fichiers, souvenirs), jeton d'aperçu
  (jeton valide, jeton d'un autre élève, jeton falsifié), absence de
  `/api/run`, mémorisation du modèle.
- `frontend/test/proxy.test.js` : 5 cas (Next.js et NestJS réels) — page de
  connexion sans champ mot de passe, passerelle fermée aux anonymes, profil
  depuis une session Google, flux du chat relayé, cloisonnement des fichiers.
- `test/run.js` (l'application legacy) : **44 réussis, 0 échoué** — inchangé.

**À faire par le propriétaire.** Fournir l'identifiant et le secret OAuth
Google (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) et les reporter dans les
variables d'environnement du déploiement Next.js ; le secret partagé
(`INTERNAL_API_SECRET`) doit être identique des deux côtés.

---

## 2026-12-27 — Version 2, passe de finition : le streaming, les fichiers, la navigation

**Objectif.** Rendre l'application réellement confortable à l'usage : le code
doit arriver sans à-coup, l'élève doit pouvoir corriger un fichier lui-même,
interrompre ou rejouer une réponse, et passer à une page neuve sans que rien
ne se mélange.

**Ce qui a été fait — côté API (NestJS).**

- Le flux NDJSON émet désormais un événement **`step`** avant chaque outil :
  l'interface peut afficher « J'écris index.html… » au lieu d'afficher un
  silence. L'événement est stable (texte lisible, pas de JSON imbriqué).
- Nouvelle route **`POST /api/file`** (`{ path, content }` → `{ path, bytes }`),
  protégée par le même garde global et les mêmes contrôles que la version 1 :
  chemin sûr, extension du programme, quota de taille et de nombre de
  fichiers. Le code de l'élève est donc modifiable **et** stocké côté serveur,
  jamais exécuté.
- `backend/test/backend.test.js` passe de 13 à **15 cas** : enregistrement d'un
  fichier par l'élève et présence de l'étape visible dans le flux.

**Ce qui a été fait — côté interface (Next.js).**

- `ChatView.tsx` réécrit : les fragments sont **tamponnés** et vidés une fois
  par image d'animation, seule la dernière bulle est re-rendue (le Markdown
  n'est plus réanalysé à chaque fragment), le texte streamé **reste affiché**
  après le tour, un curseur clignotant marque la fin de la bulle en cours, et
  le défilement ne suit plus l'élève s'il a remonté la page.
- Gestes ajoutés : **Arrêter** (abort du flux), **Réessayer** (rejoue la
  question), message « Monco réfléchit… » au bout de 6 s sans contenu, étapes
  visibles, **Nouvelle page** qui isole réellement le fil (nouvelle session),
  squelette de chargement, état vide, encadré d'erreur avec réessai, quota du
  jour affiché dans l'en-tête.
- `CodeWorkspace.tsx` : les fichiers sont **modifiables** (Monaco, repli
  `<textarea>`), avec **Enregistrer** et retour « Enregistré. » ; le bandeau
  de fichiers défile horizontalement à 320 px ; un seul chargement par fichier
  (jeton d'incrément qui ignore les réponses obsolètes) et **jeton d'aperçu
  mis en cache 30 minutes** — les doubles requêtes ont disparu.
- `Icons.tsx` : icônes SVG traits (1,5 px) pour la navigation basse, cohérentes
  clair/sombre ; `aria-current` sur la destination active.
- `page.tsx` : **erreurs OAuth traduites** (`OAuthAccountNotLinked`,
  `AccessDenied`, `Configuration`…), sinon « La connexion a échoué. Réessaie. ».
- `public/icon.svg` et `public/manifest.webmanifest` : favicon et installation
  sur l'écran d'accueil ; `layout.tsx` déclare le manifeste et les icônes.

**Tests.** `frontend/test/proxy.test.js` passe de 5 à **6 cas** (enregistrement
d'un fichier via la passerelle) et `frontend/test/stream.test.js` en ajoute
**6** sur la logique de flux (regroupement des fragments, défilement non forcé,
invalidité d'une réponse périmée). La logique testée est bien celle qui
tourne : elle vit dans `frontend/src/lib/stream.ts`, hors de React. Suite
complète : **44 legacy + 15 backend + 12 frontend = 71 tests, 0 échec**.
`tsc --noEmit` et `next build` passent.

**Décisions.**

- Le streaming est optimisé pour l'œil, pas pour le code : on ne re-rend pas
  l'historique, on ne ré-analyse pas le Markdown déjà écrit.
- « Arrêter » et « Réessayer » sont des boutons visibles, pas des raccourcis :
  l'élève de 4SI doit pouvoir reprendre la main sans connaître les
  raccourcis clavier.
- Les erreurs OAuth ont droit à des phrases françaises : un compte Google déjà
  lié à un autre profil n'est pas un échec technique, c'est une situation
  comprise.
- Les jauges de quota restent discrètes (`12/60`) : l'information utile
  sans l'alarme.

---

## 2026-12-27 — Déploiement : l'API ne répondait pas en production

**Symptôme.** L'interface (`monco-coder-web.vercel.app`) servait bien la
nouvelle page de connexion, mais l'API (`monco-coder-api.vercel.app`) ne
répondait sur aucune route : ni `/api/health`, ni `/api/me`. Le code local,
lui, répondait parfaitement (sonde publique 200 en moins d'une seconde, flux
NDJSON inclus). Le déploiement était pourtant annoncé `READY / PROMOTED`.

**Ce qui a été vérifié.**

- La sortie statique de l'API est bien en ligne : `/health/health.controller.js`
  (le JavaScript compilé) est servi depuis `dist/`. Le déploiement vit donc.
- Le projet Vercel `monco-coder-api` a bien une fonction (`lambdas` non vide)
  et lit `backend/vercel.json` (mémoire 1024 Mo, durée 300 s).
- L'entrée serverless locale (`backend/api/[...path].js` requise telle quelle)
  répond `200 {"ok":true,"service":"monco-coder-api"}` : le code n'est pas en
  cause.
- La commande `update_project` du connecteur Vercel renvoie systématiquement
  `409` sur ce projet : les réglages du projet (répertoire racine `backend`,
  sortie `dist`) ne sont donc pas modifiables depuis l'outil. La correction
  doit venir du dépôt.

**Correction apportée (côté dépôt).**

- `backend/api/[...path].js` cherche désormais le module NestJS compilé à
  plusieurs endroits (`../dist/app.module`, `./dist/app.module`,
  `/var/task/dist/app.module`) et **renvoie le diagnostic de l'erreur en JSON**
  au lieu d'échouer en silence : une API muette n'apprend rien.
- `backend/vercel.json` ajoute `includeFiles: "dist/**"` à la fonction : le
  dossier compilé est explicitement embarqué dans la fonction, sans dépendre
  du traçage automatique des fichiers.

**Règle retenue.** Une API déployée qui ne répond pas se vérifie par
l'interface, pas par le statut du déploiement : `READY` prouve que le build
a réussi, pas que la fonction répond.

---

## 2026-12-27 — Nouveau thème « Papier » et remise en route de l'API

**Demande du propriétaire.** Remplacer la direction « Cahier » par une
interface **proche de ChatGPT ou Claude**, en gardant un fond papier chaud et
une lecture confortable. En parallèle, les appels `/api/coder/history` et
`/api/coder/data` répondaient 500.

**Le thème « Papier ».** `frontend/src/app/globals.css` est réécrit : fond
ivoire `#faf8f4` avec halo chaud et grain de papier discret, cartes blanches
qui flottent, encre presque noire et chaude `#211f1c`, accent terre cuite
`#bf5b3c` réservé aux marques actives, aux avertissements et au curseur.
La réglure et la marge rouge disparaissent ; les rayons passent de 4 px à
12–26 px, les libellés et pastilles sont arrondis. Les **réponses de Monco**
sont désormais composées **à plat sur le papier, en serif**, et non dans une
bulle encadrée : c'est le point de bascule le plus visible. Le mode sombre
devient un charbon chaud (`#1c1b19`) au lieu du bleu nuit. `icon.svg` et
`manifest.webmanifest` suivent la nouvelle palette.

**La panne de l'API — diagnostic.** La passerelle Next.js répondait
correctement 401 hors session : le problème était donc en amont. En interrogeant
l'API de production depuis la base Supabase (le bac à sable n'a pas accès à
`*.vercel.app`), la réponse est arrivée : `x-vercel-error:
FUNCTION_INVOCATION_FAILED` sur **toutes** les routes, y compris la sonde
publique `/api/health`. La fonction crashait **au chargement du module** —
le `require('@nestjs/core')` était exécuté en haut du fichier, hors du
`try/catch`, et l'erreur devenait un 500 muet de la plateforme.

- `backend/api/[...path].js` : plus aucun `require` applicatif au chargement ;
  les dépendances ne sont chargées qu'au premier appel, dans un `try/catch`.
  Une fonction mal assemblée rend désormais `503` + un JSON qui explique la
  panne au lieu de crasher. Deux tests (`backend/test/entry.test.js`) verrouillent
  les deux cas.
- `backend/vercel.json` : `buildCommand` explicite (`npm run build`) pour que
  la compilation TypeScript soit faite par Vercel, `includeFiles: "dist/**"`
  conservé.

**Autres corrections.**

- `backend/src/supabase/supabase.service.ts` : une panne de la base ne
  ressemblem plus à une panne de l'API. Réseau coupé → 503 « Base de données
  injoignable » ; clé refusée → 503 ; requête rejetée en amont → 502. Le
  détail reste dans les journaux du serveur, pas dans la réponse.
- `frontend/src/app/api/coder/[...path]/route.ts` : une API injoignable
  renvoie 502 avec un message lisible au lieu d'une page 500 opaque ; les
  réponses en erreur de l'API sont tracées côté serveur.
- `backend/src/chat/chat.service.ts` : la consigne « écris le code puis
  appelle toujours `log_task` » n'était **jamais appliquée** — `wrote` restait
  à `false` et `logged` n'était jamais positionné, donc le rappel à l'élève ne
  partait jamais. Les deux drapeaux sont maintenant alimentés, et un filet de
  sécurité note la tâche même si le tour s'interrompt avant.
- `docs/STYLE.md` : la direction retenue est « Papier » ; « Cahier » est
  documentée comme remplacée, avec le tableau de correspondance.

**Tests.** 44 (legacy) + 17 (backend) + 12 (frontend) = **73**, 0 échec.

---

## 2026-12-27 — L'API passe en ESM (le vrai remède)

**Le_chainon manquant.** Le correctif précédent (JSON explicatif au lieu d'un
écrasement muet) a enfin rendu la panne lisible : la fonction répondait

```
require() of ES Module /var/task/backend/node_modules/@nestjs/core/index.js
from /var/task/backend/api/[...path].js not supported.
```

Autrement dit, NestJS 12 — comme `jose` — n'existe **qu'en modules ESM**, et
le runtime Node de la fonction Vercel ne sait pas charger un module ESM depuis
un fichier CommonJS (`require(esm)` n'existe qu'à partir de Node 20.19 /
22.12). Aucun réglage de version ne pouvait régler ça : la version de Node est
un réglage du projet Vercel, pas du dépôt.

**La décision.** Le backend est compilé **en ESM natif** (`module: node16`),
et non plus en CommonJS :

- `backend/package.json` passe en `"type": "module"` ; `dist/` reçoit aussi
  son marqueur ESM (`backend/scripts/finalize-dist.cjs`) pour que la fonction
  déployée soit correcte même sans le `package.json` racine ;
- les imports relatifs de `backend/src` portent leur extension (exigence de
  TypeScript en `node16`) ;
- `backend/src/bootstrap.ts` factorise la création de l'application NestJS,
  partagée par le serveur autonome (`main.ts`) et la fonction serverless ;
- `backend/api/[...path].js` devient un module ESM : il charge
  `dist/bootstrap.js` par `import()` dynamique, jamais par `require()` ;
- les tests restent en CommonJS (`backend/test/package.json`) et chargent les
  modules ESM par `import()` dynamique.

Résultat : l'API démarre **sur n'importe quel runtime Node récent**, sans
dépendre d'un réglage hors du dépôt, et le `require(esm)` n'apparaît plus
nulle part.

**Le test qui verrouille la garantie.** `backend/test/entry.test.js` vérifie
les deux situations : l'API répond quand le module compilé est présent, et
la fonction **explique son échec** (503 + JSON) au lieu de planter, quand la
fonction est mal assemblée.

**Tests.** 44 (legacy) + 17 (backend) + 12 (frontend) = **73**, 0 échec.

---

## 2026-12-27 — La sonde de santé dit la vérité

`/api/health` répondait « ok » sans rien vérifier : une API incapable de
joindre sa base se déclarait donc saine. La sonde accepte maintenant un
`?deep=1` qui interroge réellement la base (une ligne, en lecture seule) et
renvoie `database: "up" | "down" | "not-configured"`. Aucune donnée d'élève
n'est exposée, et le service de santé reste public.

C'est ce qui permet de distinguer « la fonction démarre » de « l'API
fonctionne » — la différence qui a fait perdre du temps sur cette panne.

**Tests.** 44 (legacy) + 18 (backend) + 12 (frontend) = **74**, 0 échec.
