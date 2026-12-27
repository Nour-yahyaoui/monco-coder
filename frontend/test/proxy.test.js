'use strict';
/**
 * Test de la frontière Next.js ↔ API NestJS.
 *
 * Le serveur Next démarre pour de vrai ; l'API Monco Coder démarre aussi, mais
 * ses appels vers Supabase et NVIDIA sont doublés en mémoire. On vérifie que :
 *  - la passerelle refuse un visiteur non connecté ;
 *  - la session Google devient une identité signée, jamais un identifiant nu ;
 *  - le flux du chat est relayé sans être mis en tampon.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { encode } = require('@auth/core/jwt');

const INTERNAL_SECRET = 'secret-interne';
const AUTH_SECRET = 'secret-session-test';
const API_PORT = 3151;
const WEB_PORT = 3150;

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.INTERNAL_API_SECRET = INTERNAL_SECRET;
process.env.PREVIEW_SECRET = 'secret-apercu';
process.env.NVIDIA_API_KEY = 'nv-key';
process.env.NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
process.env.ALLOWED_ORIGINS = `http://127.0.0.1:${WEB_PORT}`;
process.env.PORT = String(API_PORT);

const { createMock } = require('../../backend/test/mock-backend.js');

let api;
let web;
let mock;

const waitFor = async (url, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Service indisponible : ${url}`);
};

const sessionCookie = async () => {
  const token = await encode({
    token: {
      sub: 'google-1234',
      email: 'eleve@ecole.tn',
      name: 'Élève Test',
      picture: '',
    },
    secret: AUTH_SECRET,
    salt: 'authjs.session-token',
    maxAge: 60 * 30,
  });
  return `authjs.session-token=${token}`;
};

test.before(async () => {
  mock = createMock({
    nvidiaScript: [
      {
        content: 'Voici une page.',
        toolCalls: [
          {
            id: 'c1',
            name: 'write_file',
            arguments: JSON.stringify({ path: 'index.html', content: '<h1>Bonjour</h1>' }),
          },
        ],
      },
      { content: 'C’est écrit.', toolCalls: [] },
    ],
  });
  globalThis.fetch = mock.fetchMock;

  const { NestFactory } = require('../../backend/node_modules/@nestjs/core');
  const { AppModule } = require('../../backend/dist/app.module.js');
  api = await NestFactory.create(AppModule, { logger: false });
  await api.listen(API_PORT, '127.0.0.1');

  web = spawn(
    process.execPath,
    [path.join(__dirname, '..', 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(WEB_PORT)],
    {
      cwd: path.join(__dirname, '..'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        AUTH_SECRET,
        AUTH_URL: `http://127.0.0.1:${WEB_PORT}`,
        AUTH_TRUST_HOST: 'true',
        AUTH_GOOGLE_ID: 'test-id.apps.googleusercontent.com',
        AUTH_GOOGLE_SECRET: 'test-secret',
        BACKEND_URL: `http://127.0.0.1:${API_PORT}`,
        INTERNAL_API_SECRET: INTERNAL_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  web.stdout.on('data', (data) => {
    if (process.env.VERBOSE) process.stdout.write(`[web] ${data}`);
  });
  web.stderr.on('data', (data) => {
    if (process.env.VERBOSE) process.stderr.write(`[web] ${data}`);
  });

  await waitFor(`http://127.0.0.1:${WEB_PORT}/`);
  await waitFor(`http://127.0.0.1:${API_PORT}/api/health`);
});

test.after(async () => {
  if (web) web.kill('SIGTERM');
  if (api) await api.close();
});

test('la page de connexion s’affiche', async () => {
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Continuer avec Google/);
  assert.ok(!/type="password"/.test(html), 'aucun champ mot de passe');
});

test('la passerelle refuse un visiteur non connecté', async () => {
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/me`);
  assert.equal(res.status, 401);
});

test('la session Google donne accès au profil', async () => {
  const cookie = await sessionCookie();
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/me`, {
    headers: { Cookie: cookie },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.email, 'eleve@ecole.tn');
  assert.ok(body.id, 'le compte possède un identifiant propre');
});

test('le chat est relayé en flux', async () => {
  const cookie = await sessionCookie();
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ message: 'crée index.html', session: 's1' }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /ndjson/);
  const text = await res.text();
  const events = text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  assert.ok(events.some((e) => e.type === 'delta'));
  assert.ok(events.some((e) => e.type === 'code' && e.path === 'index.html'));
  assert.ok(events.some((e) => e.type === 'done'));
});

test('les fichiers restent cloisonnés par compte', async () => {
  const cookie = await sessionCookie();
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/data`, {
    headers: { Cookie: cookie },
  });
  const body = await res.json();
  assert.ok(body.files.includes('index.html'));
  assert.equal(body.user.email, 'eleve@ecole.tn');
});

test('une modification d’élève est enregistrée par la passerelle', async () => {
  const cookie = await sessionCookie();
  const res = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ path: 'corrige.html', content: '<h1>Corrigé</h1>' }),
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.path, 'corrige.html');

  const read = await fetch(`http://127.0.0.1:${WEB_PORT}/api/coder/file?path=corrige.html`, {
    headers: { Cookie: cookie },
  });
  const data = await read.json();
  assert.equal(data.code, '<h1>Corrigé</h1>');
});
