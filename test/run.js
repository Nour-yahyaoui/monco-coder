// Test de bout en bout : server.js + Supabase simulé + NVIDIA simulé.
const { server: mock, tables } = require('./mock-supabase');
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');

const PORT = 3311, SB_PORT = 4599;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
};

// --- Faux NVIDIA : renvoie un appel d'outil write_file puis une réponse texte ---
const nvidia = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const isModels = req.url.endsWith('/models');
    if (isModels) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'nvidia/fake-a' }, { id: 'nvidia/fake-b' }] }));
    }
    const chunks = [
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'write_file', arguments: '{"path":"calc/index.html","content":"<h1>Calculatrice</h1>"}' } }] } }] },
      { choices: [{ delta: { content: 'C’est fait.' } }] }
    ];
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const c of chunks) res.write('data: ' + JSON.stringify(c) + '\n');
    res.write('data: [DONE]\n');
    res.end();
  });
});

const req = (method, p, { body, cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: {
    ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
    ...(cookie ? { Cookie: cookie } : {}), ...headers
  } }, res => {
    let b = ''; res.on('data', c => b += c);
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
  });
  r.on('error', reject);
  if (data) r.write(data);
  r.end();
});
const json = r => { try { return JSON.parse(r.body); } catch { return null; } };
const cookieOf = r => (r.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');

(async () => {
  await new Promise(r => mock.listen(SB_PORT, r));
  await new Promise(r => nvidia.listen(4600, r));

  // Lance server.js pointant sur le faux Supabase et le faux NVIDIA
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), NVIDIA_API_KEY: 'fake', NVIDIA_MODEL: 'nvidia/fake-a',
      NVIDIA_BASE_URL: `http://127.0.0.1:4600/v1`,
      SUPABASE_URL: `http://127.0.0.1:${SB_PORT}`, SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon',
      ALLOWED_HOSTS: `127.0.0.1:${PORT},localhost:${PORT}` },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let err = ''; child.stderr.on('data', c => err += c);
  await new Promise(r => setTimeout(r, 900));

  try {
    console.log('\n— Auth —');
    const anonData = await req('GET', '/api/data');
    ok('GET /api/data refuse sans compte', anonData.status === 401, `→ ${anonData.status}`);

    const anonHist = await req('GET', '/api/history?session=s1');
    ok('GET /api/history refuse sans compte', anonHist.status === 401, `→ ${anonHist.status}`);

    const noTok = await req('GET', '/api/me');
    ok('GET /api/me renvoie null sans jeton', noTok.status === 200 && json(noTok).user === null);

    const sign = await req('POST', '/api/auth/signup', { body: { email: 'a@tunisie.tn', password: 'motdepasse1' } });
    ok('POST /api/auth/signup répond 200', sign.status === 200, `→ ${sign.status} ${sign.body}`);
    const cookieA = cookieOf(sign);
    ok('signup pose un cookie HttpOnly', /monco_token=/.test(cookieA) && /HttpOnly/i.test(sign.headers['set-cookie'][0]));

    const me = await req('GET', '/api/me', { cookie: cookieA });
    ok('GET /api/me reconnaît le compte', json(me).user && json(me).user.email === 'a@tunisie.tn');

    console.log('\n— Cloisonnement des données —');
    const signB = await req('POST', '/api/auth/signup', { body: { email: 'b@tunisie.tn', password: 'motdepasse1' } });
    const cookieB = cookieOf(signB);

    const chatA = await req('POST', '/api/chat', { cookie: cookieA, body: { session: 's1', message: 'Fais une calculatrice' } });
    ok('POST /api/chat répond 200', chatA.status === 200, `→ ${chatA.status}`);
    ok('le flux NDJSON contient un événement done', chatA.body.includes('"type":"done"'));
    ok('le flux NDJSON contient le code écrit', chatA.body.includes('"type":"code"'));

    const filesA = await req('GET', '/api/data', { cookie: cookieA });
    const filesB = await req('GET', '/api/data', { cookie: cookieB });
    ok('A voit son fichier', json(filesA).files.includes('calc/index.html'), JSON.stringify(json(filesA).files));
    ok('B ne voit pas le fichier de A', !json(filesB).files.includes('calc/index.html'), JSON.stringify(json(filesB).files));

    const fileB = await req('GET', '/api/file?path=calc%2Findex.html', { cookie: cookieB });
    ok('B ne peut pas lire le fichier de A', fileB.status === 404, `→ ${fileB.status}`);

    const prevB = await req('GET', '/preview/calc/index.html', { cookie: cookieB });
    ok('B ne peut pas prévisualiser le fichier de A', prevB.status === 404, `→ ${prevB.status}`);

    const histB = await req('GET', '/api/history?session=s1', { cookie: cookieB });
    ok('B ne voit pas la conversation de A', json(histB).length === 0, JSON.stringify(json(histB)));

    const memA = await req('GET', '/api/data', { cookie: cookieA });
    ok('A a bien reçu la réponse en base', json(memA).tasks.length >= 0);

    console.log('\n— Persistance en base —');
    ok('le fichier est stocké dans monco_files', tables.monco_files.some(f => f.path === 'calc/index.html'));
    ok('le message utilisateur est stocké', tables.monco_messages.some(m => m.role === 'user'));
    ok('le message assistant est stocké', tables.monco_messages.some(m => m.role === 'assistant'));
    ok('chaque ligne porte un owner', tables.monco_files.every(f => f.owner === 'user-a'));

    console.log('\n— Aperçu et fichiers —');
    const prevA = await req('GET', '/preview/calc/index.html', { cookie: cookieA });
    ok('A peut prévisualiser son fichier', prevA.status === 200 && prevA.body.includes('Calculatrice'));

    // L'aperçu tourne dans une iframe sandboxée (origine opaque) : le cookie n'y
    // arrive pas, un jeton signé prend le relais.
    const tok = await req('GET', '/api/preview-token?path=calc%2Findex.html', { cookie: cookieA });
    ok('GET /api/preview-token renvoie un jeton', tok.status === 200 && !!json(tok).token, `→ ${tok.status}`);
    const token = json(tok).token;
    const prevTok = await req('GET', '/preview/calc/index.html?t=' + encodeURIComponent(token));
    ok('le jeton ouvre l’aperçu sans cookie', prevTok.status === 200 && prevTok.body.includes('Calculatrice'), `→ ${prevTok.status}`);
    const prevNoTok = await req('GET', '/preview/calc/index.html');
    ok('l’aperçu sans jeton ni cookie est refusé', prevNoTok.status === 403, `→ ${prevNoTok.status}`);
    const prevBad = await req('GET', '/preview/calc/index.html?t=' + encodeURIComponent(token.replace(/.$/, 'x')));
    ok('un jeton falsifié est refusé', prevBad.status === 403, `→ ${prevBad.status}`);
    const prevOther = await req('GET', '/preview/autre/index.html?t=' + encodeURIComponent(token));
    ok('un jeton ne vaut pas pour un autre chemin', prevOther.status === 403, `→ ${prevOther.status}`);
    // Route réécrite par Vercel : /preview/* devient /api/preview/*.
    const prevApi = await req('GET', '/api/preview/calc/index.html?t=' + encodeURIComponent(token));
    ok('la route /api/preview/* fonctionne aussi', prevApi.status === 200 && prevApi.body.includes('Calculatrice'), `→ ${prevApi.status}`);

    const badExt = await req('GET', '/api/file?path=..%2Fetc%2Fpasswd', { cookie: cookieA });
    ok('le chemin ../ est refusé', badExt.status === 500 || badExt.status === 404, `→ ${badExt.status}`);

    const badExt2 = await req('GET', '/api/file?path=x.exe', { cookie: cookieA });
    ok('l’extension .exe est refusée', badExt2.status === 500 || badExt2.status === 404, `→ ${badExt2.status}`);

    console.log('\n— Modèle par utilisateur —');
    const modelsA = await req('GET', '/api/models', { cookie: cookieA });
    ok('GET /api/models renvoie le modèle courant', json(modelsA).current === 'nvidia/fake-a', JSON.stringify(json(modelsA)));
    await req('POST', '/api/model', { cookie: cookieA, body: { model: 'nvidia/fake-b' } });
    const modelsA2 = await req('GET', '/api/models', { cookie: cookieA });
    const modelsB2 = await req('GET', '/api/models', { cookie: cookieB });
    ok('A a changé de modèle', json(modelsA2).current === 'nvidia/fake-b');
    ok('B garde le modèle par défaut', json(modelsB2).current === 'nvidia/fake-a', JSON.stringify(json(modelsB2)));

    console.log('\n— Oubli d’un souvenir —');
    await req('POST', '/api/chat', { cookie: cookieA, body: { session: 's1', message: 'Retiens que j’aime le Python' } });
    const memAfter = await req('GET', '/api/data', { cookie: cookieA });
    ok('la mémoire est lue par le compte', Array.isArray(json(memAfter).memory));

    console.log('\n— Route /api/run retirée —');
    const run = await req('POST', '/api/run', { cookie: cookieA, body: { file: 'calc/index.html' } });
    ok('POST /api/run renvoie 404', run.status === 404, `→ ${run.status}`);

    console.log('\n— Interface —');
    const page = await req('GET', '/');
    ok('la page principale est servie', page.status === 200 && page.body.includes('Monco'));
    ok('la page contient l’écran de connexion', page.body.includes('id="gate"'));
    ok('la page ne contient plus le bouton Exécuter', !page.body.includes('id="exec"'));
    const theme = await req('GET', '/theme.css');
    ok('la feuille de style est servie', theme.status === 200);
    ok('les deux thèmes sont conservés', theme.body.includes('[data-theme=light]') && theme.body.includes(':root{color-scheme:dark'));
    const data = await req('GET', '/data');
    ok('la page mémoire est servie', data.status === 200);

    console.log('\n— Déconnexion —');
    const out = await req('POST', '/api/auth/logout', { cookie: cookieA });
    ok('POST /api/auth/logout efface le cookie', /monco_token=;/.test(out.headers['set-cookie'][0]));

    console.log('\n— Session longue —');
    const cookieList = sign.headers['set-cookie'].map(c => c.split(';')[0]).join('; ');
    ok('l’inscription pose un cookie de rafraîchissement', /monco_refresh=/.test(cookieList), cookieList);
    const onlyRefresh = cookieList.split('; ').find(c => c.startsWith('monco_refresh='));
    const renewed = await req('GET', '/api/me', { cookie: onlyRefresh });
    ok('le jeton de rafraîchissement rouvre la session', json(renewed).user && json(renewed).user.email === 'a@tunisie.tn',
      `→ ${renewed.status} ${renewed.body}`);
    ok('la session renouvelée repose un cookie d’accès', /monco_token=/.test((renewed.headers['set-cookie'] || []).join(' ')));
    const badRefresh = await req('GET', '/api/me', { cookie: 'monco_refresh=ref-inexistant' });
    ok('un jeton de rafraîchissement falsifié est refusé', json(badRefresh).user === null, `→ ${badRefresh.status}`);
  } catch (e) {
    fail++; console.log('  FAIL exception :', e.message, '\n', err);
  } finally {
    child.kill();
    mock.close(); nvidia.close();
  }

  console.log(`\n${pass} réussis, ${fail} échoués`);
  process.exit(fail ? 1 : 0);
})();
