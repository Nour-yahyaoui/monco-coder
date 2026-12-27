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
const { AppModule } = require('../dist/app.module');

let pending = null;

async function build() {
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.init();
  return app.getHttpAdapter().getInstance();
}

async function handler(req, res) {
  pending = pending || build();
  const express = await pending;
  return express(req, res, () => {
    res.statusCode = 404;
    res.end('Route inconnue');
  });
}

module.exports = handler;
module.exports.handler = handler;
