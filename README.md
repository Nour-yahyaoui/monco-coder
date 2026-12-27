# Monco

Tuteur de code pour les élèves du Bac Informatique (Tunisie). Chat avec streaming
NVIDIA, éditeur Monaco, aperçu en direct, mémoire et suivi de tâches.

## Démarrer

```bash
cp .env.example .env   # puis remplis les clés
node server.js         # http://localhost:3000
```

Aucune dépendance à installer : le serveur n'utilise que les modules natifs de Node.

## Base de données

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

## Comptes et quotas

L'authentification passe par Supabase Auth (e-mail + mot de passe, confirmation
automatique). Le jeton est posé dans un cookie `HttpOnly` — l'aperçu, qui vit
dans une iframe sandboxée, est donc authentifié sans jamais exposer le jeton
dans l'URL.

L'access token Supabase expire au bout d'une heure. Un second cookie `HttpOnly`
porte le jeton de rafraîchissement : le serveur le renouvelle seul quand
l'accès expire, et l'élève n'est pas déconnecté. Un cookie absent, falsifié ou
expiré donne simplement une session anonyme — aucune donnée n'est renvoyée.

Toutes les routes de données (`/api/data`, `/api/file`, `/api/history`, `/api/chat`,
`/api/model`, `/api/forget`, `/preview/…`) exigent un compte et ne renvoient que
les lignes du propriétaire. Les quotas sont configurables par variable
d'environnement : 60 messages par jour, 40 fichiers, 200 Ko par fichier,
100 souvenirs, 8000 caractères par message.

## Variables d'environnement

Voir `.env.example`. Les essentielles :

- `NVIDIA_API_KEY` — obligatoire pour le chat.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` — base et auth.
- `PREVIEW_SECRET` — signe les jetons d'aperçu (générateur à tirage aléatoire).
- `ALLOWED_HOSTS` — hôtes acceptés, séparés par des virgules. `*` en hébergement public.

## Déploiement (Vercel)

Le dépôt est prêt pour Vercel : une fonction serverless Node sert l'application.

- `api/[...path].js` — point d'entrée Vercel ; il délègue à `server.js`.
- `server.js` — fonctionne en local (`node server.js`) et en serverless (export `handler`).
- `vercel.json` — réécrit `/data` vers `data.html` et `/preview/*` vers `/api/preview/*`.
- `public/` — fichiers statiques servis directement par Vercel.

Variables à définir dans le projet Vercel (Production **et** Preview) :
`NVIDIA_API_KEY`, `NVIDIA_MODEL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`SUPABASE_ANON_KEY`, `PREVIEW_SECRET`, `ALLOWED_HOSTS`.

L'aperçu vit dans une iframe `sandbox` (origine opaque) : le cookie de session n'y
arrive pas. Le client demande donc un jeton signé à `/api/preview-token` et le passe
dans l'URL ; le serveur refuse toute requête d'aperçu sans jeton valide.

## Syntaxe autorisée

Monco n'écrit que du **HTML, CSS, JavaScript et Python** (`html`, `css`, `js`, `py` ;
`json`, `txt` et `md` sont acceptés pour les données et les notes). Toute autre
extension est refusée, comme toute traversée de chemin.

## Tests

```bash
node test/run.js
```

Le banc d'essai simule Supabase (PostgREST + Auth) et l'API NVIDIA, puis vérifie
l'inscription, le cloisonnement entre deux comptes, la persistance, l'aperçu, les
quotas, les deux thèmes et la disparition de `/api/run`.

Contre un deploiement en ligne (aucun secret requis cote client) :

```bash
node test/live.js https://monco-coder.vercel.app
```

Le workflow `Smoke` (`.github/workflows/smoke.yml`) lance ce second test depuis
GitHub Actions à chaque modification du serveur sur `master`.

## Choix de conception

- **Pas de `/api/run`.** Exécuter du code arbitraire sur le serveur n'a pas sa place
  dans une app publique : le student relit et exécute chez lui, dans l'aperçu.
- **Pas de DDL au démarrage.** Le schéma vit dans les migrations Supabase ; le
  serveur ne crée jamais de table.
- **Modèle par élève.** Chaque compte garde son modèle NVIDIA dans `monco_settings`.
