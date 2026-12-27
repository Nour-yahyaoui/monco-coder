// Test de bout en bout contre un déploiement en ligne (production Vercel).
//
//   node test/live.js https://monco-coder.vercel.app
//
// Aucun secret n'est nécessaire : le client s'inscrit par l'API publique et
// parle au serveur, qui garde la clé NVIDIA et les clés Supabase côté serveur.
const BASE = (process.argv[2] || process.env.MONCO_URL || 'https://monco-coder.vercel.app').replace(/\/+$/, '');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
};

const stamp = Date.now();
const emailA = `monco-live-a-${stamp}@gmail.com`;
const emailB = `monco-live-b-${stamp}@gmail.com`;
const PASSWORD = 'motdepasse1';

async function call(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual'
  });
  const text = await r.text();
  const setCookie = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  return { status: r.status, text, headers, setCookie, cookie: setCookie.map(c => c.split(';')[0]).join('; ') };
}
const json = r => { try { return JSON.parse(r.text); } catch { return null; } };

(async () => {
  console.log(`\nMonco en ligne : ${BASE}\n`);

  console.log('— Page —');
  const home = await call('GET', '/');
  ok('la page principale répond 200', home.status === 200, `→ ${home.status}`);
  ok('la page contient le nom Monco', home.text.includes('Monco'));
  ok('la page contient l’écran de connexion', home.text.includes('id="gate"'));
  ok('la page ne contient plus le bouton Exécuter', !home.text.includes('id="exec"'));
  const theme = await call('GET', '/theme.css');
  ok('la feuille de style répond 200', theme.status === 200, `→ ${theme.status}`);
  ok('les deux thèmes sont conservés', theme.text.includes('[data-theme=light]') && theme.text.includes(':root{color-scheme:dark'));
  const dataPage = await call('GET', '/data');
  ok('la page mémoire répond 200', dataPage.status === 200, `→ ${dataPage.status}`);

  console.log('\n— Cloisonnement sans compte —');
  const anonMe = await call('GET', '/api/me');
  ok('GET /api/me renvoie null sans jeton', anonMe.status === 200 && json(anonMe).user === null, `→ ${anonMe.status}`);
  const anonData = await call('GET', '/api/data');
  ok('GET /api/data refuse sans compte', anonData.status === 401, `→ ${anonData.status}`);
  const anonRun = await call('POST', '/api/run', { body: { file: 'x.html' } });
  ok('POST /api/run renvoie 404', anonRun.status === 404, `→ ${anonRun.status}`);

  console.log('\n— Inscription —');
  const signA = await call('POST', '/api/auth/signup', { body: { email: emailA, password: PASSWORD } });
  ok('POST /api/auth/signup répond 200', signA.status === 200, `→ ${signA.status} ${signA.text.slice(0, 160)}`);
  ok('l’inscription pose un cookie HttpOnly', /monco_token=/.test(signA.cookie) && /HttpOnly/i.test(signA.setCookie.join(' ')));
  const cookieA = signA.cookie;
  const meA = await call('GET', '/api/me', { cookie: cookieA });
  ok('GET /api/me reconnaît le compte', json(meA).user && json(meA).user.email === emailA, `→ ${meA.text.slice(0, 160)}`);

  console.log('\n— Chat (clé NVIDIA côté serveur) —');
  const chat = await call('POST', '/api/chat', {
    cookie: cookieA,
    body: { session: 'live', message: 'Écris un fichier index.html dans le dossier smoke avec un titre « Bonjour ».' }
  });
  ok('POST /api/chat répond 200', chat.status === 200, `→ ${chat.status} ${chat.text.slice(0, 200)}`);
  ok('le flux NDJSON contient un événement done', chat.text.includes('"type":"done"'), chat.text.slice(-200));
  ok('le flux NDJSON n’est pas une erreur', !chat.text.includes('"type":"error"'), chat.text.slice(-300));

  const filesA = await call('GET', '/api/data', { cookie: cookieA });
  const paths = (json(filesA) && json(filesA).files) || [];
  ok('le compte A a des fichiers', paths.length > 0, JSON.stringify(paths));
  const file = paths.find(p => p.endsWith('.html')) || paths[0];
  ok('un fichier HTML a été écrit', !!file, JSON.stringify(paths));

  if (file) {
    console.log('\n— Aperçu (iframe sandboxée) —');
    const tok = await call('GET', '/api/preview-token?path=' + encodeURIComponent(file), { cookie: cookieA });
    ok('GET /api/preview-token renvoie un jeton', tok.status === 200 && !!json(tok).token, `→ ${tok.status}`);
    const prev = await call('GET', '/preview/' + file + '?t=' + encodeURIComponent(json(tok).token));
    ok('le jeton ouvre l’aperçu sans cookie', prev.status === 200, `→ ${prev.status}`);
    ok('l’aperçu renvoie le contenu du fichier', prev.text.length > 0);
    const prevNo = await call('GET', '/preview/' + file);
    ok('l’aperçu sans jeton est refusé', prevNo.status === 403, `→ ${prevNo.status}`);
  }

  console.log('\n— Cloisonnement entre deux comptes —');
  const signB = await call('POST', '/api/auth/signup', { body: { email: emailB, password: PASSWORD } });
  ok('le second compte s’inscrit', signB.status === 200, `→ ${signB.status} ${signB.text.slice(0, 160)}`);
  const cookieB = signB.cookie;
  const filesB = await call('GET', '/api/data', { cookie: cookieB });
  ok('B ne voit aucun fichier de A', !((json(filesB) && json(filesB).files) || []).includes(file), JSON.stringify(json(filesB) && json(filesB).files));
  if (file) {
    const readB = await call('GET', '/api/file?path=' + encodeURIComponent(file), { cookie: cookieB });
    ok('B ne peut pas lire le fichier de A', readB.status === 404, `→ ${readB.status}`);
    const prevB = await call('GET', '/preview/' + file);
    ok('B ne peut pas prévisualiser le fichier de A', prevB.status === 403 || prevB.status === 404, `→ ${prevB.status}`);
  }

  console.log('\n— Quotas et limites —');
  const badPath = await call('GET', '/api/file?path=..%2Fetc%2Fpasswd', { cookie: cookieA });
  ok('la traversée de chemin est refusée', badPath.status === 404 || badPath.status === 500, `→ ${badPath.status}`);
  const badExt = await call('GET', '/api/file?path=x.exe', { cookie: cookieA });
  ok('l’extension .exe est refusée', badExt.status === 404 || badExt.status === 500, `→ ${badExt.status}`);
  const runA = await call('POST', '/api/run', { cookie: cookieA, body: { file: 'x.html' } });
  ok('POST /api/run renvoie 404 même connecté', runA.status === 404, `→ ${runA.status}`);

  console.log('\n— Déconnexion —');
  const out = await call('POST', '/api/auth/logout', { cookie: cookieA });
  ok('POST /api/auth/logout efface le cookie', /monco_token=;/.test(out.setCookie.join(' ')), out.setCookie.join(' '));

  console.log(`\n${pass} réussis, ${fail} échoués`);
  console.log(`comptes de test : ${emailA} ${emailB}`);
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error('\nErreur :', e.message);
  console.log(`\n${pass} réussis, ${fail + 1} échoués`);
  process.exit(1);
});
