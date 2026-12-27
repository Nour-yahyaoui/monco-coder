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
- `docs/STYLE.md` : les trois directions, le choix « Cahier », la palette, la
  typographie, la signature (marge rouge) et la liste des écartées.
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
