import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

/**
 * Démarrage commun au serveur autonome et à la fonction serverless.
 *
 * NestJS 12 et `jose` sont publiés en modules ESM : le backend est donc
 * compilé en ESM (`module: node16`). C'est ce qui permet à la fonction
 * Vercel de démarrer sur n'importe quel runtime Node récent, sans dépendre
 * du « require(esm) » — disponible seulement à partir de Node 20.19 / 22.12.
 */

/** Crée l'application NestJS, sans l'écouter. */
export async function createApp() {
  return NestFactory.create(AppModule, { logger: false });
}

/**
 * Instance HTTP prête à servir une requête.
 * En serverless, l'instance Express de Nest sert directement la requête
 * reçue : le flux NDJSON du chat reste réellement incrémental.
 */
export async function createHttpHandler() {
  const app = await createApp();
  await app.init();
  return app.getHttpAdapter().getInstance();
}
