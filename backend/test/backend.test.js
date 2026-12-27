'use strict';
/**
 * Tests de l'API Monco Coder.
 *
 * Le serveur NestJS démarre pour de vrai ; seules les appels vers Supabase et
 * NVIDIA sont doublés en mémoire. On vérifie le cloisonnement par compte,
 * les quotas, la validation des chemins, les jetons d'aperçu et l'absence
 * d'exécution de code côté serveur.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { SignJWT } = require('jose');

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.INTERNAL_API_SECRET = 'secret-interne';
process.env.PREVIEW_SECRET = 'secret-apercu';
process.env.NVIDIA_API_KEY = 'nv-key';
process.env.NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';
process.env.QUOTA_MESSAGES_PER_DAY = '5';
process.env.QUOTA_FILES_PER_USER = '3';
process.env.QUOTA_MEMORY_PER_USER = '2';

const { createMock } = require('./mock-backend');
const { createHmac } = require('node:crypto');

const encoder = new TextEncoder();
const sign = async (payload, secret = 'secret-interne') =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(encoder.encode(secret));

const student = (email, name = 'Élève') =>
  sign({ sub: `google-${email}`, email, name, picture: '' });

let app;
let base;
let mock;

const api = async (path, { token, method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, body: json, text };
};

const readNdjson = async (res) => {
  const text = await res.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
};

test.before(async () => {
  mock = createMock();
  globalThis.fetch = mock.fetchMock;

  // Le backend est compilé en ESM : on le charge par `import()` dynamique.
  const { AppModule } = await import('../dist/app.module.js');
  const { NestFactory } = require('@nestjs/core');
  app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
});

test.after(async () => {
  if (app) await app.close();
});

test('la sonde de santé est publique', async () => {
  const res = await api('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('la sonde profonde dit si la base répond', async () => {
  const res = await api('/api/health?deep=1');
  assert.equal(res.status, 200);
  assert.equal(res.body.database, 'up');
  assert.equal(res.body.ok, true);
});

test('une route protégée refuse un appel sans jeton', async () => {
  const res = await api('/api/me');
  assert.equal(res.status, 401);
});

test('une route protégée refuse un jeton mal signé', async () => {
  const token = await student('pirate@ecole.tn', 'Pirate');
  const forged = await sign({ sub: 'x', email: 'pirate@ecole.tn' }, 'mauvais-secret');
  assert.equal((await api('/api/me', { token: forged })).status, 401);
  assert.equal((await api('/api/me', { token })).status, 200);
});

test('chaque élève a son propre cloisonnement', async () => {
  mock.setScript([
    {
      content: 'Je crée le fichier.',
      toolCalls: [
        {
          id: 'call-a',
          name: 'write_file',
          arguments: JSON.stringify({ path: 'calc/index.html', content: '<h1>Calc</h1>' }),
        },
      ],
    },
    { content: 'C’est écrit.', toolCalls: [] },
  ]);
  const alice = await student('alice@ecole.tn', 'Alice');
  const bob = await student('bob@ecole.tn', 'Bob');

  await api('/api/chat', {
    token: alice,
    method: 'POST',
    body: { message: 'Crée index.html', session: 's1' },
  });

  const aliceFiles = await api('/api/data', { token: alice });
  const bobFiles = await api('/api/data', { token: bob });
  assert.ok(aliceFiles.body.files.includes('calc/index.html'));
  assert.deepEqual(bobFiles.body.files, []);
  assert.deepEqual(bobFiles.body.memory, []);
});

test('le chat écrit le fichier et note la tâche', async () => {
  mock.setScript([
    {
      content: 'Voici une calculatrice.',
      toolCalls: [
        {
          id: 'call-1',
          name: 'write_file',
          arguments: JSON.stringify({ path: 'calc/index.html', content: '<h1>Calc</h1>' }),
        },
      ],
    },
    {
      content: 'C’est écrit. Il reste à tester les opérations.',
      toolCalls: [
        {
          id: 'call-2',
          name: 'log_task',
          arguments: JSON.stringify({ title: 'Calculatrice', done: false, missing: 'Tests' }),
        },
      ],
    },
    { content: 'Tâche notée.', toolCalls: [] },
  ]);
  const token = await student('claire@ecole.tn', 'Claire');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'Une calculatrice', session: 's1' }),
  });
  const events = await readNdjson(res);
  assert.equal(events[0].type, 'step');
  assert.ok(events.some((e) => e.type === 'delta'));
  assert.ok(events.some((e) => e.type === 'code' && e.path === 'calc/index.html'));
  assert.ok(events.some((e) => e.type === 'task' && e.title === 'Calculatrice'));
  const done = events.find((e) => e.type === 'done');
  assert.ok(done, 'la conversation se termine par un événement done');
  assert.ok(done.used.includes('write_file'));
});

test('le chemin dangereux est refusé', async () => {
  const token = await student('danger@ecole.tn', 'Danger');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'Écris ../secret.html', session: 's2' }),
  });
  const events = await readNdjson(res);
  // Le modèle peut ignorer la consigne : le garde-fou serveur doit rester.
  const files = await api('/api/data', { token });
  assert.ok(!files.body.files.some((f) => f.includes('..')));
  assert.ok(events.length > 0);
});

test('le quota de messages par jour est appliqué', async () => {
  const token = await student('quota@ecole.tn', 'Quota');
  for (let i = 0; i < 5; i++) {
    await api('/api/chat', { token, method: 'POST', body: { message: `msg ${i}`, session: 'q' } });
  }
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'encore', session: 'q' }),
  });
  const events = await readNdjson(res);
  const error = events.find((e) => e.type === 'error');
  assert.ok(error, 'la limite doit renvoyer une erreur lisible');
  assert.match(error.error, /Quota/);
});

test('le quota de fichiers est appliqué', async () => {
  const token = await student('fichiers@ecole.tn', 'Fichiers');
  const me = await api('/api/me', { token });
  const owner = me.body.id;
  const tables = mock.tables.coder_files;
  const before = tables.length;
  for (let i = 0; i < 3; i++) {
    tables.push({ id: before + i + 1, owner, path: `p${i}.html`, content: '' });
  }
  mock.setScript([
    {
      content: 'Je crée le fichier.',
      toolCalls: [
        {
          id: 'call-f',
          name: 'write_file',
          arguments: JSON.stringify({ path: 'nouveau.html', content: '<p>x</p>' }),
        },
      ],
    },
  ]);
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'crée un fichier', session: 'f' }),
  });
  const events = await readNdjson(res);
  const warn = events.find((e) => e.type === 'warn');
  assert.ok(warn, 'le quota doit être signalé à l’élève');
  assert.match(warn.message, /Quota/);
  const files = await api('/api/data', { token });
  assert.ok(!files.body.files.includes('nouveau.html'));
});

test('le quota de souvenirs est appliqué', async () => {
  const token = await student('souvenirs@ecole.tn', 'Souvenirs');
  const me = await api('/api/me', { token });
  const owner = me.body.id;
  mock.tables.coder_memory.push(
    { id: 900, owner, content: 'a', created: new Date().toISOString() },
    { id: 901, owner, content: 'b', created: new Date().toISOString() },
  );
  mock.setScript([
    {
      content: 'Je retiens.',
      toolCalls: [
        { id: 'call-m', name: 'save_memory', arguments: JSON.stringify({ content: 'Prénom : Salma' }) },
      ],
    },
  ]);
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'retiens ceci', session: 'm' }),
  });
  const events = await readNdjson(res);
  const warn = events.find((e) => e.type === 'warn');
  assert.ok(warn, 'le quota doit être signalé à l’élève');
  assert.match(warn.message, /Quota/);
});

test("l'aperçu exige un jeton signé et lié au chemin", async () => {
  mock.setScript([
    {
      content: 'Je crée la page.',
      toolCalls: [
        {
          id: 'call-p',
          name: 'write_file',
          arguments: JSON.stringify({ path: 'page.html', content: '<h1>Page</h1>' }),
        },
      ],
    },
    { content: 'C’est fait.', toolCalls: [] },
  ]);
  const token = await student('apercu@ecole.tn', 'Aperçu');
  await api('/api/chat', {
    token,
    method: 'POST',
    body: { message: 'crée page.html', session: 'p' },
  });
  const files = await api('/api/data', { token });
  const path = files.body.files.find((f) => f.endsWith('.html'));
  assert.ok(path, 'un fichier HTML doit exister');

  const signed = await api(`/api/preview-token?path=${encodeURIComponent(path)}`, { token });
  assert.equal(signed.status, 200);
  const preview = await fetch(
    `${base}/api/preview?path=${encodeURIComponent(path)}&t=${encodeURIComponent(signed.body.token)}`,
  );
  assert.equal(preview.status, 200);

  const other = await api(`/api/preview-token?path=${encodeURIComponent(path)}`, {
    token: await student('autre@ecole.tn', 'Autre'),
  });
  // Un jeton obtenu par un autre élève ne donne accès à aucun fichier.
  const stolen = await fetch(
    `${base}/api/preview?path=${encodeURIComponent(path)}&t=${encodeURIComponent(other.body.token)}`,
  );
  assert.notEqual(stolen.status, 200);

  const tampered = createHmac('sha256', 'mauvais')
    .update(`x\n${path}\n${Date.now() + 1000}`)
    .digest('base64url');
  const forged = await fetch(
    `${base}/api/preview?path=${encodeURIComponent(path)}&t=abc.${Date.now() + 1000}.${tampered}`,
  );
  assert.equal(forged.status, 403);
});

test("aucune route d'exécution de code côté serveur", async () => {
  const token = await student('run@ecole.tn', 'Run');
  for (const path of ['/api/run', '/api/execute', '/api/eval']) {
    const res = await api(path, { token, method: 'POST', body: { code: 'print(1)' } });
    assert.equal(res.status, 404, `${path} ne doit pas exister`);
  }
});

test('le modèle sélectionné est mémorisé par élève', async () => {
  const token = await student('modele@ecole.tn', 'Modèle');
  const before = await api('/api/models', { token });
  assert.equal(before.status, 200);
  assert.ok(before.body.list.includes('nvidia/test-model'));
  await api('/api/model', { token, method: 'POST', body: { model: 'nvidia/other-model' } });
  const after = await api('/api/models', { token });
  assert.equal(after.body.current, 'nvidia/other-model');
});

test('l’élève peut enregistrer un fichier modifié', async () => {
  const token = await student('ecriture@ecole.tn', 'Écriture');
  const saved = await api('/api/file', {
    token,
    method: 'POST',
    body: { path: 'notes/index.html', content: '<h1>Correction</h1>' },
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.path, 'notes/index.html');

  const read = await api('/api/file?path=notes%2Findex.html', { token });
  assert.equal(read.body.code, '<h1>Correction</h1>');

  const refused = await api('/api/file', {
    token,
    method: 'POST',
    body: { path: '../evade.html', content: 'x' },
  });
  assert.ok(refused.status >= 400, 'la traversée de répertoire est refusée');
});

test('le chat annonce ses étapes', async () => {
  mock.setScript([
    {
      content: 'Je crée la page.',
      toolCalls: [
        {
          id: 'call-step',
          name: 'write_file',
          arguments: JSON.stringify({ path: 'etape.html', content: '<p>x</p>' }),
        },
      ],
    },
    { content: 'C’est fait.', toolCalls: [] },
  ]);
  const token = await student('etapes@ecole.tn', 'Étapes');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'crée etape.html', session: 'e' }),
  });
  const events = await readNdjson(res);
  const steps = events.filter((e) => e.type === 'step').map((e) => e.label);
  assert.ok(steps.length >= 2, 'Monco annonce ce qu’il fait');
  assert.ok(steps.some((s) => s.includes('etape.html')));
});

test('le point d’entrée serverless répond comme l’API', async () => {
  const http = require('node:http');
  const { pathToFileURL } = require('node:url');
  // Le point d'entrée est un module ESM : on le charge par `import()`.
  const { default: handler } = await import(
    pathToFileURL(require('node:path').join(__dirname, '..', 'api', '[...path].js')).href
  );
  const server = http.createServer((req, res) => {
    handler(req, res).catch(() => {
      res.statusCode = 500;
      res.end('erreur');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);

    const denied = await fetch(`http://127.0.0.1:${port}/api/me`);
    assert.equal(denied.status, 401);

    const missing = await fetch(`http://127.0.0.1:${port}/api/run`, { method: 'POST' });
    assert.equal(missing.status, 404);

    mock.setScript([{ content: 'Réponse courte.', toolCalls: [] }]);
    const token = await student('serverless@ecole.tn', 'Serverless');
    const res = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: 'bonjour', session: 's' }),
    });
    const events = await readNdjson(res);
    assert.ok(events.some((e) => e.type === 'delta'));
    assert.ok(events.some((e) => e.type === 'done'));
  } finally {
    server.close();
  }
});
