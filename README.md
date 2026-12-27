# Monco Coder

Tuteur de code pour les élèves du Bac Informatique (Tunisie). Chat avec streaming
NVIDIA, éditeur Monaco, aperçu en direct, mémoire et suivi de tâches.

Ce dépôt contient **deux applications distinctes** :

| Dossier | Application | Déploiement | État |
|---|---|---|---|
| `server.js` + `public/` | Monco Coder v1 — page unique (Node sans dépendance) | [monco-coder.vercel.app](https://monco-coder.vercel.app) | en production, **inchangée** |
| `backend/` + `frontend/` | **Monco Coder v2 — application de code séparée** (NestJS + Next.js) | [monco-coder-web.vercel.app](https://monco-coder-web.vercel.app) | en production |

La version 2 ne touche pas la version 1 : elle a ses propres tables
(`coder_*`), son propre compte Supabase Auth, son propre modèle de session et
sa propre direction visuelle.

| Projet Vercel | Rôle | Adresse |
|---|---|---|
| `monco-coder-api` | API NestJS (`backend/api/[...path].js`) | `https://monco-coder-api.vercel.app` |
| `monco-coder-web` | interface Next.js (`frontend/`) | `https://monco-coder-web.vercel.app` |

Le lien entre les deux se fait par `BACKEND_URL` côté interface et
`ALLOWED_ORIGINS` côté API. Le callback Google autorisé est
`https://monco-coder-web.vercel.app/api/auth/callback/google`.

---

## Version 2 — architecture

```
Navigateur ── session Auth.js (Google) ──▶ Next.js (interface, :3000)
                                               │  jeton interne HS256 (15 min)
                                               ▼
                                            NestJS (API, :3001)
                                               │  clé de service
                                               ▼
                                        Supabase (tables coder_*)
```

- **Un seul mode : coder.** Ni Chat, ni Study, ni Max.
- **Google uniquement.** Aucun formulaire e-mail/mot de passe, aucun compte
  à créer : un compte Google suffit.
- **Mobile d'abord** : 320 px sans débordement, navigation basse en quatre
  destinations, cibles tactiles de 44 px minimum.
- **Le secret interne ne sort jamais du serveur.** Le navigateur reçoit un
  jeton court ; le backend ne fait confiance qu'à la signature.
- **Supabase reste le registre des comptes** : chaque identité Google est
  rattachée à un utilisateur Supabase Auth, créé sans mot de passe. C'est cet
  identifiant qui cloisonne fichiers, mémoire et tâches.

### Démarrer en local

```bash
# 1. API
cd backend
cp .env.example .env      # SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
                          # NVIDIA_API_KEY, INTERNAL_API_SECRET, PREVIEW_SECRET
npm install
npm run start:dev         # http://127.0.0.1:3001

# 2. Interface (dans un autre terminal)
cd frontend
cp .env.example .env.local
                          # AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET,
                          # BACKEND_URL, INTERNAL_API_SECRET (le même secret)
npm install
npm run dev               # http://localhost:3000
```

`AUTH_SECRET` se génère avec `npx auth secret`. Les identifiants Google
proviennent d'une application OAuth 2.0 de type « Web » ; l'URI de
redirection autorisée est `{AUTH_URL}/api/auth/callback/google`.

### Tests

```bash
npm test              # application v1 — 44 cas
npm run test:backend  # API NestJS — 15 cas
npm run test:frontend # passerelle Next.js ↔ API + logique de flux — 12 cas
npm run test:all      # les trois — 71 cas
```

Les tests de la v2 démarrent de vrais serveurs ; seules les sorties réseau
vers Supabase et NVIDIA sont doublées en mémoire
(`backend/test/mock-backend.js`).

### Base de données

Les tables `coder_*` (mêmes colonnes et mêmes contraintes que `monco_*`, mais
dans un espace séparé) :

| Table | Contenu |
|---|---|
| `coder_users` | le profil de l'élève, rattaché à son compte Supabase Auth |
| `coder_memory` | les faits retenus (`unique (owner, content)`) |
| `coder_messages` | l'historique des conversations, par `session` |
| `coder_tasks` | l'état des tâches de code (`en_cours` / `termine`) |
| `coder_files` | le contenu des fichiers écrits (`unique (owner, path)`) |
| `coder_settings` | le modèle NVIDIA choisi par l'élève |

RLS est activé sur les six tables ; toutes les requêtes passent par la clé de
service, côté serveur. Aucune migration n'est exécutée depuis une requête :
le schéma se change par migration.

### Sécurité du produit

- Aucune route d'exécution de code côté serveur : `/api/run` n'existe pas.
- Chemins validés serveur (`safePath`) : pas de traversée, extensions limitées
  à `html, css, js, py, json, txt, md`.
- Aperçu signé (HMAC) liant le propriétaire, le chemin exact et l'expiration ;
  l'iframe est sandboxée (`Content-Security-Policy: sandbox allow-scripts`).
- Quotas par élève : 60 messages par jour, 40 fichiers, 100 souvenirs,
  200 000 octets par fichier, 8 000 caractères par message.

### Ergonomie du produit (version 2)

- **Streaming lissé** : les fragments sont tamponnés et affichés une fois par
  image d'animation ; seule la dernière bulle est re-rendue, le texte déjà
  écrit n'est jamais réanalysé ni effacé. Un curseur clignotant marque la
  fin de la bulle en cours.
- **Étapes visibles** : avant chaque outil, l'API émet un événement `step`
  (« J'écris index.html… ») ; l'élève voit ce que fait Monco.
- **Arrêter / Réessayer** : un flux qui dérive s'interrompt, une réponse ratée
  se rejoue en un geste.
- **Défilement libre** : si l'élève remonte la page, le fil ne le force plus à
  redescendre.
- **Nouvelle page** : crée un fil réellement distinct (historique isolé).
- **Fichiers modifiables** : l'élève corrige son code dans l'éditeur et
  l'enregistre (`POST /api/file`) ; confirmation « Enregistré. ».
- **Pas de doubles requêtes** : un chargement par fichier, jeton d'aperçu mis
  en cache 30 minutes.
- **320 px d'abord** : bandeau de fichiers défilant, navigation basse à
  icônes SVG, cibles de 44 px.
- **Erreurs parlantes** : connexion Google refusée ou déjà liée à un autre
  compte → phrase française explicite, jamais « une erreur est survenue ».

---

## Version 1 — application d'origine (inchangée)

Tuteur de code pour les élèves du Bac Informatique (Tunisie). Chat avec streaming
NVIDIA, éditeur Monaco, aperçu en direct, mémoire et suivi de tâches.

### Démarrer

```bash
cp .env.example .env   # puis remplis les clés
node server.js         # http://localhost:3000
```

Aucune dépendance à installer : le serveur n'utilise que les modules natifs de Node.

### Base de données

Les données vivent dans **Supabase Postgres** (projet `monco-coder`, ref
`kimmbcvoxbfjhougoteu`, région `eu-west-1`). Le serveur passe par l'API PostgREST
avec la clé de service — aucune dépendance npm, pas de pool de connexions.

Tables (toutes cloisonnées par la colonne `owner`, qui vaut l'identifiant du compte) :

| Table | Contenu |
|---|---|
| `monco_memory` | les faits retenus par l'élève (`unique (owner, content)`) |
| `monco_messages` | l'historique des conversations, par `session` |
| `monco_tasks` | l'état des tâches de code (`en_cours` / `terminé`) |
| `monco_files` | le contenu des fichiers écrits (`unique (owner, path)`) |
| `monco_settings` | le modèle NVIDIA choisi par l'élève |

RLS est activé sur les cinq tables. Toutes les requêtes passent par la clé de
service, côté serveur ; le navigateur ne parle jamais directement à PostgREST.

### Comptes et quotas

L'authentification passe par Supabase Auth (e-mail + mot de passe, confirmation
automatique). Le jeton est posé dans un cookie `HttpOnly` — l'aperçu, qui vit
dans une iframe sandboxée, est donc authentifié sans jamais exposer le jeton
dans l'URL.

Les quotas protègent la base et le budget NVIDIA : 60 messages par jour et par
élève, 40 fichiers, 100 souvenirs, 200 000 octets par fichier, 8 000 caractères
par message.

### Syntaxe et sécurité

Le programme du Bac Informatique couvre HTML, CSS, JavaScript et Python : ce sont
les seules extensions acceptées. Les chemins sont validés (pas de `..`, pas de
chemin absolu) et le code n'est **jamais exécuté** par le serveur — il est
affiché et prévisualisé dans une iframe sandboxée, servie par un jeton signé
qui expire.

### Documentation

- `docs/STYLE.md` — la direction visuelle retenue (« Cahier ») et les deux
  directions écartées.
- `NOTES.md` — journal chronologique du projet.

### Déploiement

Le projet Vercel `monco-coder` sert `public/` en statique et `api/[...path].js`
comme fonction : `vercel.json` fait le lien. Les variables d'environnement
(`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`,
`NVIDIA_API_KEY`, `ALLOWED_HOSTS`) sont définies dans le projet Vercel.
