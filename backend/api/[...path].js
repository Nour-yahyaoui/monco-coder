// Point d'entrée serverless Vercel (@vercel/node) pour l'API Monco Coder.
//
// L'application NestJS est compilée dans `dist/` (`npm run build`). Ce fichier
// l'expose au routeur de fonctions de Vercel en conservant le chemin
// d'origine : Nest continue de voir `/api/chat`, `/api/me`, `/api/preview`…
//
// On ne passe pas par serverless-http : le runtime Node de Vercel fournit
// déjà une paire (req, res) compatible avec l'instance Express de Nest, et
// le flux NDJSON du chat reste donc réellement incrémental.
//
// Le backend est compilé en ESM (NestJS 12 et `jose` n'existent qu'en ESM) :
// le point d'entrée est donc lui aussi un module ESM, et il charge
// l'application par `import()` — jamais par `require()`, qui échouerait sur
// les runtimes Node trop anciens pour charger un module ESM.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Où peut se trouver le module compilé ?
 *
 * Selon la façon dont Vercel assemble la fonction (dossier de la fonction,
 * racine du projet, répertoire racine du dépôt), `dist/` se trouve à des
 * endroits différents. Plutôt que de deviner un chemin, on cherche : une
 * API muette est bien plus coûteuse à diagnostiquer qu'une recherche.
 */
function findBootstrap() {
  const roots = [here, path.join(here, '..'), process.cwd(), '/var/task', '/var/task/backend'];
  const seen = new Set();
  for (const root of roots) {
    for (const candidate of [
      path.join(root, 'dist', 'bootstrap.js'),
      path.join(root, 'backend', 'dist', 'bootstrap.js'),
    ]) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const bootstrapPath = findBootstrap();

let pending = null;

async function build() {
  if (!bootstrapPath) {
    throw new Error(
      `Module NestJS introuvable (dist/bootstrap.js absent). Dossier de la fonction : ${here}`,
    );
  }
  // L'import est dynamique : une application absente ou cassée produit une
  // réponse JSON lisible, jamais un échec muet de la fonction.
  const mod = await import(pathToFileURL(bootstrapPath).href);
  return mod.createHttpHandler();
}

async function handler(req, res) {
  try {
    pending = pending || build();
    const express = await pending;
    return express(req, res, () => {
      res.statusCode = 404;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Route inconnue.' }));
    });
  } catch (e) {
    const message = e && e.message ? e.message : String(e);
    // eslint-disable-next-line no-console
    console.error('Monco Coder API — démarrage impossible :', e);
    pending = null;
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        ok: false,
        error: message,
        bootstrapPath,
        cwd: process.cwd(),
        node: process.version,
      }),
    );
  }
}

export default handler;
export { handler };
