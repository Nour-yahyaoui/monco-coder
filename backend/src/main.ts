import 'reflect-metadata';
import { createApp } from './bootstrap.js';
import { config } from './config.js';

async function start(): Promise<void> {
  const app = await createApp();

  // CORS strict : seuls les origines déclarés (le front) peuvent appeler l'API.
  app.enableCors({
    origin: config.allowedOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  });

  app.enableShutdownHooks();
  await app.listen(config.port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`Monco Coder API — écoute sur http://0.0.0.0:${config.port}`);
}

void start();
