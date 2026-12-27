// Point d'entrée serverless Vercel (@vercel/node) pour l'API Monco Coder.
//
// L'application NestJS est compilée dans `dist/` (`npm run build`). Ce fichier
// l'expose au routeur de fonctions de Vercel en conservant le chemin
// d'origine : Nest continue de voir `/api/chat`, `/api/me`, `/api/preview`…
//
// On ne passe pas par serverless-http : le runtime Node de Vercel fournit
// déjà une paire (req, res) compatible avec l'instance Express de Nest, et
// le flux NDJSON du chat reste donc réellement incrémental.
const { NestFactory } = require('@nestjs/core');

/**
 * Le module compilé peut se trouver à plusieurs endroits selon la façon dont
 * Vercel a assemblé la fonction (sortie statique,arborescence du projet,
 * dossier de la fonction). On les essaie dans l'ordre et on garde le premier
 * qui se charge : mieux vaut un chemin inhabituel qu'une API muette.
 */
const APP_PATHS = [
  '../dist/app.module',
  './dist/app.module',
  '../dist/app.module.js',
  '/var/task/dist/app.module',
];

let appModule = null;
let loadError = null;
for (const path of APP_PATHS) {
  try {
    appModule = require(path);
    break;
  } catch (e) {
    loadError = e;
  }
}

let pending = null;

async function build() {
  if (!appModule) {
    throw new Error(
      `Module NestJS introuvable (${APP_PATHS.join(', ')}) : ${loadError && loadError.message}`,
    );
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
      res.end('Route inconnue');
    });
  } catch (e) {
    // Une erreur de démarrage doit se voir : une page blanche n'apprend rien.
    const message = e && e.message ? e.message : String(e);
    // eslint-disable-next-line no-console
    console.error('Monco Coder API — démarrage impossible :', e);
    pending = null;
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: message }));
  }
}

module.exports = handler;
module.exports.handler = handler;
