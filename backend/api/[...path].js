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
// Point de vigilance : aucun `require` applicatif n'est fait au chargement du
// module. Si une dépendance manque dans la fonction, l'erreur doit être
// remontée en JSON, pas provoquer un « FUNCTION_INVOCATION_FAILED » muet.
const fs = require('fs');
const path = require('path');

/**
 * Où peut se trouver le module compilé ?
 *
 * Selon la façon dont Vercel assemble la fonction (dossier de la fonction,
 * racine du projet, répertoire racine du dépôt), `dist/` se trouve à des
 * endroits différents. Plutôt que de deviner un chemin, on cherche : une
 * API muette est bien plus coûteuse à diagnostiquer qu'une recherche.
 */
function findAppModule() {
  const roots = [
    __dirname,
    path.join(__dirname, '..'),
    process.cwd(),
    '/var/task',
    '/var/task/backend',
  ];
  const seen = new Set();
  for (const root of roots) {
    for (const candidate of [
      path.join(root, 'dist', 'app.module.js'),
      path.join(root, 'backend', 'dist', 'app.module.js'),
      path.join(root, 'app.module.js'),
    ]) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const appModulePath = findAppModule();

let pending = null;

async function build() {
  // Les dépendances ne sont chargées qu'ici : un module manquant produit
  // une réponse JSON lisible au lieu d'un échec muet de la fonction.
  // `import()` dynamique et non `require()` : NestJS 12 est publié en ESM,
  // et seul un import dynamique fonctionne sur tous les runtimes Node.
  const { NestFactory } = await import('@nestjs/core');
  if (!appModulePath) {
    throw new Error(
      `Module NestJS introuvable (dist/app.module.js absent). Dossier de la fonction : ${__dirname}`,
    );
  }
  let appModule;
  try {
    const loaded = await import(appModulePath);
    appModule = loaded.AppModule ? loaded : loaded.default;
  } catch (e) {
    throw new Error(`Module NestJS illisible (${appModulePath}) : ${(e && e.message) || e}`);
  }
  const app = await NestFactory.create(appModule.AppModule, { logger: false });
  await app.init();
  return app.getHttpAdapter().getInstance();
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
        appModulePath,
        cwd: process.cwd(),
        node: process.version,
      }),
    );
  }
}

module.exports = handler;
module.exports.handler = handler;
