'use strict';
/**
 * Point d'entrée serverless hors Vercel.
 *
 * Deux garanties sont vérifiées :
 *  1. avec le module compilé présent, l'API répond sur `/api/health` ;
 *  2. sans dépendances ni module compilé (le cas d'une fonction mal
 *     assemblée), la fonction rend un JSON lisible au lieu de planter —
 *     c'est ce qui produisait « FUNCTION_INVOCATION_FAILED » en production.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.INTERNAL_API_SECRET = 'secret-interne';
process.env.PREVIEW_SECRET = 'secret-apercu';
process.env.NVIDIA_API_KEY = 'nv-key';

const backend = path.join(__dirname, '..');

const serve = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer((req, res) => handler(req, res));
    server.listen(0, '127.0.0.1', async () => {
      const port = server.address().port;
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      const body = await res.text();
      server.close(() => resolve({ status: res.status, body }));
    });
  });

// Le point d'entrée est un module ESM : il se charge par `import()`.
const loadEntry = (file) => import(pathToFileURL(file).href);

test("le point d'entrée sert l'API quand le module compilé est présent", async () => {
  const { default: handler } = await loadEntry(path.join(backend, 'api', '[...path].js'));
  const res = await serve(handler);
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).ok, true);
});

test("le point d'entrée explique son échec au lieu de planter", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vercel-fn-'));
  const cwd = process.cwd();
  try {
    fs.mkdirSync(path.join(tmp, 'api'));
    // Sans le marqueur ESM, le fichier serait lu comme CommonJS.
    fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}\n');
    fs.copyFileSync(
      path.join(backend, 'api', '[...path].js'),
      path.join(tmp, 'api', '[...path].js'),
    );
    // On travaille hors du dépôt : sinon le point d'entrée retrouverait le
    // `dist/` du projet via le dossier courant et servirait quand même l'API.
    process.chdir(tmp);
    const { default: handler } = await loadEntry(path.join(tmp, 'api', '[...path].js'));
    const res = await serve(handler);
    assert.equal(res.status, 503);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, false);
    assert.ok(body.error && body.error.length > 0, 'la panne doit être décrite');
  } finally {
    process.chdir(cwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
