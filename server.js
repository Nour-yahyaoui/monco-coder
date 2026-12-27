const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const crypto = require('node:crypto');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

// ---------- Configuration ----------
const PORT = Number(process.env.PORT) || 3000;
const KEY = process.env.NVIDIA_API_KEY;
const RETIRED = 'nvidia/nemotron-3-super-120b-a12b';
const DEFAULT_MODEL = process.env.NVIDIA_MODEL && process.env.NVIDIA_MODEL !== RETIRED
  ? process.env.NVIDIA_MODEL : 'nvidia/nemotron-3.5-super-vl-120b-a12b';
// Point d'entrée NVIDIA (surchargeable pour les tests).
const NV = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');

// Supabase (PostgREST + GoTrue). Les clés restent côté serveur.
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SB_ANON = process.env.SUPABASE_ANON_KEY || '';
const DB_ON = Boolean(SB_URL && SB_KEY);
const AUTH_ON = Boolean(SB_URL && SB_ANON);

// Quotas par utilisateur : protègent la base et le budget NVIDIA.
const QUOTA = {
  messagesPerDay: Number(process.env.QUOTA_MESSAGES_PER_DAY) || 60,
  filesPerUser: Number(process.env.QUOTA_FILES_PER_USER) || 40,
  fileBytes: Number(process.env.QUOTA_FILE_BYTES) || 200000,
  memoryPerUser: Number(process.env.QUOTA_MEMORY_PER_USER) || 100,
  maxMessageChars: Number(process.env.QUOTA_MESSAGE_CHARS) || 8000
};

// Syntaxe autorisée : uniquement ce que le programme du Bac Informatique couvre.
const ALLOWED_EXT = /\.(html|css|js|py|json|txt|md)$/i;
// Hôtes acceptés : par défaut la machine locale ; "*" pour un hébergement public.
// Une entrée "*.exemple.com" accepte n'importe quel sous-domaine.
const HOSTS = (process.env.ALLOWED_HOSTS || `localhost:${PORT},127.0.0.1:${PORT},*.vercel.app`).split(',').map(s => s.trim()).filter(Boolean);

// Dossier des fichiers statiques : en local il vaut <projet>/public ; sur Vercel
// le bundle de la fonction peut le placer à un autre niveau, on le cherche.
const PUBLIC_DIR = (() => {
  const cands = [path.join(__dirname, 'public'), path.join(process.cwd(), 'public')];
  for (let d = __dirname, i = 0; i < 4; i++, d = path.dirname(d)) cands.push(path.join(d, 'public'));
  for (const c of cands) {
    try { if (fs.existsSync(path.join(c, 'index.html'))) return c; } catch {}
  }
  return cands[0];
})();

// ---------- Base Supabase (PostgREST) ----------
const sbHeaders = () => ({ apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' });

async function sb(path, opts = {}) {
  if (!DB_ON) throw new Error('Supabase non configuré : mets SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY dans .env');
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...opts, headers: { ...sbHeaders(), ...(opts.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status} : ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const sbGet = (path) => sb(path, { method: 'GET' });
const sbPost = (path, body, prefer) => sb(path, { method: 'POST', body: JSON.stringify(body), headers: prefer ? { Prefer: prefer } : {} });
// PATCH : PostgREST renvoie 204 (sans corps) par défaut — on demande les lignes touchées.
const sbPatch = (path, body) => sb(path, { method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=representation' } });
const sbDelete = (path) => sb(path, { method: 'DELETE' });
// Nombre de lignes correspondant à un filtre (en-tête Content-Range).
async function sbCount(path) {
  if (!DB_ON) throw new Error('Supabase non configuré');
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { method: 'HEAD', headers: { ...sbHeaders(), Prefer: 'count=exact' } });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  // Content-Range: 0-24/125 → 125
  const m = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || '');
  return m ? Number(m[1]) : 0;
}

// ---------- Auth (Supabase Auth) ----------
async function sbAuth(path, body) {
  if (!AUTH_ON) throw new Error('Auth non configuré : mets SUPABASE_URL et SUPABASE_ANON_KEY dans .env');
  const r = await fetch(`${SB_URL}/auth/v1${path}`, {
    method: 'POST',
    headers: { apikey: SB_ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || `Auth ${r.status}`);
  return j;
}
// Vérifie un access token et renvoie l'utilisateur (id, email).
async function whoami(token) {
  if (!token || !AUTH_ON) return null;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? u : null;
}

// Le jeton d'accès Supabase expire vite (1 h par défaut). Un jeton de
// rafraîchissement permet de prolonger la session sans ressaisir le mot de passe.
async function refreshSession(refreshToken) {
  if (!refreshToken || !AUTH_ON) return null;
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SB_ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken })
  });
  if (!r.ok) return null;
  const s = await r.json().catch(() => null);
  if (!s || !s.access_token) return null;
  return { access: s.access_token, refresh: s.refresh_token || refreshToken };
}

// ---------- Utilitaires ----------
// Le jeton passe par un cookie HttpOnly : l'iframe d'aperçu (/preview/) est ainsi
// authentifiée sans exposer le jeton dans l'URL.
const COOKIE = 'monco_token';
const REFRESH_COOKIE = 'monco_refresh';
const parseCookies = (h) => Object.fromEntries(String(h || '').split(';')
  .map(c => c.trim().split('=')).filter(p => p.length === 2).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const tokenOf = (req) => {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return parseCookies(req.headers.cookie)[COOKIE] || '';
};
const refreshOf = (req) => parseCookies(req.headers.cookie)[REFRESH_COOKIE] || '';
const cookieHeader = (token, maxAge) =>
  `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
// Deux cookies : l'accès puis le rafraîchissement. Une seule réponse peut en
// poser plusieurs, d'où l'en-tête Set-Cookie répété.
const sessionCookies = (access, refresh, maxAge) => {
  const list = [cookieHeader(access, maxAge)];
  if (refresh) list.push(`${REFRESH_COOKIE}=${encodeURIComponent(refresh)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
  return list;
};

// Jeton signé pour l'aperçu : l'iframe est sandboxée (origine opaque), le cookie
// n'y arrive pas. Le jeton porte le propriétaire, le chemin et une expiration.
// Format : <owner base64url>.<exp>.<signature>
const PREVIEW_SECRET = process.env.PREVIEW_SECRET || SB_KEY || 'monco-preview-secret';
const signPreview = (owner, p, exp) => crypto.createHmac('sha256', PREVIEW_SECRET)
  .update(`${owner}\n${p}\n${exp}`).digest('base64url');
const previewToken = (owner, p) => {
  const exp = Date.now() + 30 * 60 * 1000;
  const o = Buffer.from(owner).toString('base64url');
  return `${o}.${exp}.${signPreview(owner, p, exp)}`;
};
// Renvoie le propriétaire si le jeton est valide pour ce chemin, sinon null.
const previewOwner = (p, token) => {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const [o, exp, sig] = parts;
  if (!exp || !sig || Number(exp) < Date.now()) return null;
  let owner; try { owner = Buffer.from(o, 'base64url').toString('utf8'); } catch { return null; }
  if (!owner) return null;
  const want = signPreview(owner, p, exp);
  const a = Buffer.from(want), b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return owner;
};

// Chemin relatif sûr : pas de traversée, extension autorisée.
function safePath(p) {
  const parts = String(p || '').replaceAll('\\', '/').split('/').filter(Boolean);
  if (!parts.length) throw new Error('Chemin refusé');
  if (parts.some(seg => seg === '.' || seg === '..' || seg.includes('\0'))) throw new Error('Chemin refusé');
  const clean = parts.join('/');
  if (!ALLOWED_EXT.test(clean)) throw new Error('Extension refusée (html, css, js, py, json, txt, md)');
  return clean;
}
const slug = () => crypto.randomUUID();

const fn = (name, description, props, required = Object.keys(props)) => ({ type: 'function', function: { name, description,
  parameters: { type: 'object', properties: props, required } } });
const s = { type: 'string' };
const TOOLS = [
  fn('save_memory', 'Save one durable, important fact about the student. Never passwords or keys.', { content: s }),
  fn('write_file', 'Create or overwrite a file (html, css, js, py) with its complete content. Use a folder per project.', { path: s, content: s }),
  fn('read_file', 'Read a workspace file before changing it.', { path: s }),
  fn('log_task', 'Record the state of a coding task. Give id to update an existing task.',
    { id: { type: 'integer' }, title: s, done: s, missing: s, status: { type: 'string', enum: ['en_cours', 'terminé'] } },
    ['title', 'done', 'missing', 'status'])
];

// ---------- Persistance (tout est cloisonné par propriétaire = utilisateur) ----------
const ownerOf = (user) => (user && user.id) || 'local';
const eq = (v) => `eq.${encodeURIComponent(v)}`;

async function listMemory(owner) {
  return sbGet(`monco_memory?owner=${eq(owner)}&select=id,content,created&order=id.desc`);
}
async function listTasks(owner) {
  return sbGet(`monco_tasks?owner=${eq(owner)}&select=id,session,title,done,missing,status,updated&order=updated.desc`);
}
async function listFiles(owner) {
  return sbGet(`monco_files?owner=${eq(owner)}&select=path&order=path.asc`);
}
async function listMessages(owner, session) {
  return sbGet(`monco_messages?owner=${eq(owner)}&session=${eq(session)}&select=role,content&order=id.asc`);
}
async function fileContent(owner, p) {
  const rows = await sbGet(`monco_files?owner=${eq(owner)}&path=${eq(p)}&select=content&limit=1`);
  return rows && rows[0] ? rows[0].content : null;
}
async function writeFile(owner, p, content) {
  const size = Buffer.byteLength(content || '', 'utf8');
  if (size > QUOTA.fileBytes) throw new Error(`Fichier trop gros (max ${QUOTA.fileBytes} octets)`);
  const existing = await sbGet(`monco_files?owner=${eq(owner)}&path=${eq(p)}&select=id&limit=1`);
  if (!existing.length) {
    const n = await sbCount(`monco_files?owner=${eq(owner)}`);
    if (n >= QUOTA.filesPerUser) throw new Error(`Quota atteint : ${QUOTA.filesPerUser} fichiers maximum`);
    // Upsert sur (owner, path) : pas de doublon même en cas d'écriture concurrente.
    await sb(`monco_files?on_conflict=owner,path`, { method: 'POST', body: JSON.stringify({ owner, path: p, content: content || '', updated: new Date().toISOString() }),
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
  } else {
    await sbPatch(`monco_files?id=${eq(existing[0].id)}`, { content: content || '', updated: new Date().toISOString() });
  }
}
async function saveMemory(owner, content) {
  const n = await sbCount(`monco_memory?owner=${eq(owner)}`);
  if (n >= QUOTA.memoryPerUser) throw new Error(`Quota atteint : ${QUOTA.memoryPerUser} souvenirs maximum`);
  // Upsert sur (owner, content) : un fait déjà retenu n'est pas dupliqué.
  await sb(`monco_memory?on_conflict=owner,content`, { method: 'POST', body: JSON.stringify({ owner, content }),
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
  return 'saved';
}
async function logTask(owner, session, a) {
  const now = new Date().toISOString();
  if (a.id) {
    const upd = await sbPatch(`monco_tasks?owner=${eq(owner)}&id=${eq(a.id)}`,
      { title: a.title, done: a.done, missing: a.missing, status: a.status, updated: now });
    if (upd && upd.length) return 'updated task ' + a.id;
  }
  const ins = await sbPost('monco_tasks', { owner, session, title: a.title, done: a.done, missing: a.missing, status: a.status }, 'return=representation');
  return 'created task ' + (ins && ins[0] ? ins[0].id : '?');
}
async function countToday(owner) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  return sbCount(`monco_messages?owner=${eq(owner)}&role=eq.user&created=gte.${encodeURIComponent(since)}`);
}
async function getModel(owner) {
  const rows = await sbGet(`monco_settings?owner=${eq(owner)}&select=model&limit=1`);
  return rows && rows[0] && rows[0].model ? rows[0].model : DEFAULT_MODEL;
}
async function setModel(owner, model) {
  const rows = await sbGet(`monco_settings?owner=${eq(owner)}&select=id&limit=1`);
  if (rows.length) await sbPatch(`monco_settings?id=${eq(rows[0].id)}`, { model });
  else await sbPost('monco_settings', { owner, model });
}

// ---------- Outils appelables par le modèle ----------
async function tool(name, a, owner, session) {
  if (name === 'save_memory') return saveMemory(owner, a.content);
  if (name === 'write_file') { await writeFile(owner, safePath(a.path), a.content); return 'written'; }
  if (name === 'read_file') {
    const c = await fileContent(owner, safePath(a.path));
    return c === null ? 'ERROR: fichier introuvable' : c.slice(0, 20000);
  }
  if (name === 'log_task') return logTask(owner, session, a);
  return 'unknown tool';
}

// Lit une chaîne JSON encore incomplète (le code pendant qu'il arrive)
function partial(json, key) {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json); if (!m) return null;
  const body = /^(?:[^"\\]|\\u[0-9a-fA-F]{4}|\\[^u])*/.exec(json.slice(m.index + m[0].length))[0];
  try { return JSON.parse(`"${body}"`); } catch { return null; }
}

async function nvidia(model, messages, emit) {
  const r = await fetch(`${NV}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(300000),
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, tools: TOOLS, max_tokens: 8000, temperature: 0.3, stream: true })
  });
  if (r.status === 404 || r.status === 410) throw new Error(`Le modèle ${model} n’est plus disponible. Choisis-en un autre dans la liste en haut.`);
  if (!r.ok) throw new Error(`NVIDIA ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const msg = { content: '', tool_calls: [] }, dec = new TextDecoder();
  let buf = '', last = 0;
  const show = (done) => {
    if (!done && Date.now() - last < 80) return;
    last = Date.now();
    for (const c of msg.tool_calls) {
      if (!c || c.function.name !== 'write_file') continue;
      const file = partial(c.function.arguments, 'path'), code = partial(c.function.arguments, 'content');
      if (file && code !== null) emit({ type: 'code', file, code });
    }
  };
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      const d = JSON.parse(line.slice(5)).choices?.[0]?.delta; if (!d) continue;
      if (d.content) { msg.content += d.content; emit({ type: 'text', text: d.content }); }
      for (const t of d.tool_calls || []) {
        const c = msg.tool_calls[t.index ?? 0] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
        if (t.id) c.id = t.id;
        if (t.function?.name) c.function.name = t.function.name;
        c.function.arguments += t.function?.arguments || '';
      }
      show(false);
    }
  }
  show(true);
  msg.tool_calls = msg.tool_calls.filter(Boolean);
  return msg;
}

// ---------- Boucle de chat ----------
async function chat(owner, session, text, emit) {
  const model = await getModel(owner);
  const history = await listMessages(owner, session);
  const mem = await listMemory(owner);
  const tasks = await listTasks(owner);
  const files = await listFiles(owner);
  const system = `You are Monco, a tutor for Tunisian Bac Informatique students. Reply in the student's language (French by default).
You can code only in HTML, CSS, JavaScript and Python. Save important facts with save_memory.
When you write code, use write_file (never paste code in the chat), then ALWAYS call log_task saying what was built and what is still missing. Be honest: you have not run the code.
MEMORY: ${JSON.stringify(mem.map(m => m.content))}
TASKS: ${JSON.stringify(tasks.slice(0, 10).map(t => ({ id: t.id, title: t.title, done: t.done, missing: t.missing, status: t.status })))}
FILES: ${JSON.stringify(files.map(f => f.path).slice(0, 100))}`;
  const msgs = [{ role: 'system', content: system }, ...history.slice(-20), { role: 'user', content: text }];
  const used = []; let wrote = false, logged = false, nudged = false, reply = '';
  for (let i = 0; i < 10; i++) {
    const m = await nvidia(model, msgs, emit);
    msgs.push({ role: 'assistant', content: m.content || '', ...(m.tool_calls?.length && { tool_calls: m.tool_calls }) });
    if (!m.tool_calls?.length) {
      reply = (m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (wrote && !logged && !nudged) { nudged = true; msgs.push({ role: 'user', content: 'Call log_task now, then give your answer again.' }); continue; }
      break;
    }
    for (const c of m.tool_calls) {
      let out;
      try {
        out = await tool(c.function.name, JSON.parse(c.function.arguments), owner, session);
        used.push(c.function.name);
        if (c.function.name === 'write_file') wrote = true;
        if (c.function.name === 'log_task') logged = true;
      } catch (e) { out = 'ERROR: ' + e.message; }
      msgs.push({ role: 'tool', tool_call_id: c.id, content: String(out) });
    }
  }
  reply ||= 'Je me suis arrêté avant de finir. Écris « continue ».';
  await sbPost('monco_messages', [
    { owner, session, role: 'user', content: text },
    { owner, session, role: 'assistant', content: reply }
  ], 'return=minimal');
  return { reply, used };
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.txt': 'text/plain', '.md': 'text/markdown', '.py': 'text/x-python' };
const send = (res, code, body, type = 'application/json', extra = {}) => {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', ...extra });
  const out = type === 'application/json' ? JSON.stringify(body) : String(body ?? '');
  res.end(out);
};
const hostOk = (h) => {
  if (!h) return false;
  return HOSTS.some(entry => entry === '*' || entry === h || (entry.startsWith('*.') && h.endsWith(entry.slice(1))));
};

// Le même gestionnaire sert en local (node server.js) et sur Vercel (@vercel/node).
const handler = async (req, res) => {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (!hostOk(host)) return send(res, 403, { error: 'refusé' });
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
    // Sur Vercel, /preview/* est réécrit vers /api/preview/* : on normalise.
    const route = p.startsWith('/api/preview/') ? p.slice(4) : p;
    const origin = req.headers.origin;
    if (origin && !hostOk(origin.replace(/^https?:\/\//, ''))) return send(res, 403, { error: 'origine refusée' });

    // --- Auth ---
    const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

    // Session : l'access token expire vite, le jeton de rafraîchissement prolonge.
    let user = await whoami(tokenOf(req));
    if (!user) {
      const fresh = await refreshSession(refreshOf(req));
      if (fresh) {
        user = await whoami(fresh.access);
        if (user && !res.headersSent) {
          res.setHeader('Set-Cookie', sessionCookies(fresh.access, fresh.refresh, SESSION_MAX_AGE));
        }
      }
    }

    if (p === '/api/auth/signup' && req.method === 'POST') {
      const b = await readJson(req);
      if (!b.email || !b.password || String(b.password).length < 8) throw new Error('E-mail et mot de passe (8 caractères minimum) requis');
      const r = await sbAuth('/signup', { email: b.email, password: b.password });
      const tok = r.access_token || '';
      return send(res, 200, { email: b.email, confirmed: !tok },
        'application/json', tok ? { 'Set-Cookie': sessionCookies(tok, r.refresh_token, SESSION_MAX_AGE) } : {});
    }
    if (p === '/api/auth/login' && req.method === 'POST') {
      const b = await readJson(req);
      const r = await sbAuth('/token?grant_type=password', { email: b.email, password: b.password });
      const tok = r.access_token || '';
      return send(res, 200, { email: b.email }, 'application/json', { 'Set-Cookie': sessionCookies(tok, r.refresh_token, SESSION_MAX_AGE) });
    }
    if (p === '/api/auth/logout' && req.method === 'POST') {
      return send(res, 200, {}, 'application/json', { 'Set-Cookie': [cookieHeader('', 0), `${REFRESH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`] });
    }
    if (p === '/api/me' && req.method === 'GET') {
      return send(res, 200, { user: user ? { id: user.id, email: user.email } : null });
    }

    // Session : l'access token expire vite, le jeton de rafraîchissement prolonge.
    const owner = ownerOf(user);
    // Toute donnée personnelle exige un compte : cloisonnement par utilisateur.
    const needUser = () => { if (!user) throw Object.assign(new Error('Connecte-toi pour continuer.'), { status: 401 }); };

    if (req.method === 'GET') {
      if (p === '/api/data') {
        needUser();
        return send(res, 200, {
          user: { email: user.email },
          memory: await listMemory(owner),
          tasks: await listTasks(owner),
          files: (await listFiles(owner)).map(f => f.path)
        });
      }
      if (p === '/theme.css') return send(res, 200, fs.readFileSync(path.join(PUBLIC_DIR, 'theme.css')), 'text/css');
      if (p === '/api/models') {
        const r = await fetch(`${NV}/models`, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(15000) });
        const list = r.ok ? (await r.json()).data.map(m => m.id).sort() : [];
        return send(res, 200, { current: await getModel(owner), list });
      }
      if (p === '/api/file') {
        needUser();
        const file = safePath(url.searchParams.get('path'));
        const c = await fileContent(owner, file);
        if (c === null) return send(res, 404, { error: 'introuvable' });
        return send(res, 200, { code: c });
      }
      // Jeton d'aperçu : l'iframe sandboxée ne reçoit pas le cookie de session.
      if (p === '/api/preview-token') {
        needUser();
        const file = safePath(url.searchParams.get('path'));
        return send(res, 200, { token: previewToken(owner, file) });
      }
      if (p === '/api/history') {
        needUser();
        const sess = String(url.searchParams.get('session') || '').slice(0, 64);
        return send(res, 200, await listMessages(owner, sess));
      }
      if (route.startsWith('/preview/')) {
        const file = safePath(route.slice(9));
        // Autorisé par le jeton signé (iframe) ou par la session (navigation directe).
        const tokenOwner = previewOwner(file, url.searchParams.get('t'));
        const who = tokenOwner || (user ? ownerOf(user) : null);
        if (!who) return send(res, 403, { error: 'aperçu refusé' }, 'text/plain');
        const c = await fileContent(who, file);
        if (c === null) return send(res, 404, { error: 'introuvable' }, 'text/plain');
        return send(res, 200, c, TYPES[path.extname(file)] || 'text/plain', { 'Content-Security-Policy': 'sandbox allow-scripts' });
      }
      // Pages servies par le serveur. Sur Vercel, public/ est servi statiquement ;
      // cette route reste le filet de sécurité (et sert /data).
      const page = (p === '/data' || p === '/data.html') ? 'data.html' : 'index.html';
      return send(res, 200, fs.readFileSync(path.join(PUBLIC_DIR, page)), 'text/html');
    }

    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON requis' });
    const body = await readJson(req);

    if (p === '/api/chat') {
      needUser();
      if (!KEY) throw new Error('Ajoute NVIDIA_API_KEY dans le fichier .env puis relance.');
      const text = String(body.message || '').trim();
      if (!text) throw new Error('Message vide');
      if (text.length > QUOTA.maxMessageChars) throw new Error(`Message trop long (max ${QUOTA.maxMessageChars} caractères)`);
      if (await countToday(owner) >= QUOTA.messagesPerDay) throw new Error(`Quota atteint : ${QUOTA.messagesPerDay} messages par jour.`);
      const session = String(body.session || slug()).slice(0, 64);
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
      const emit = e => res.write(JSON.stringify(e) + '\n');
      try { emit({ type: 'done', ...await chat(owner, session, text, emit) }); }
      catch (e) { emit({ type: 'error', error: e.message }); }
      return res.end();
    }
    if (p === '/api/model') {
      needUser();
      await setModel(owner, String(body.model));
      return send(res, 200, {});
    }
    if (p === '/api/forget') {
      needUser();
      await sbDelete(`monco_memory?owner=${eq(owner)}&id=${eq(body.id)}`);
      return send(res, 200, {});
    }
    send(res, 404, { error: 'introuvable' });
  } catch (e) {
    const status = e.status || 500;
    send(res, status, { error: e.message });
  }
};

// En local : on démarre un vrai serveur HTTP.
if (require.main === module && !process.env.VERCEL) {
  http.createServer(handler).listen(PORT, '0.0.0.0', () => console.log(`Monco : http://localhost:${PORT}`));
}
// Sur Vercel : le module exporte le gestionnaire (@vercel/node).
module.exports = handler;
module.exports.handler = handler;

// ---------- Helpers HTTP ----------
async function readJson(req) {
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > 100000) throw new Error('Message trop long'); }
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('JSON invalide'); }
}
