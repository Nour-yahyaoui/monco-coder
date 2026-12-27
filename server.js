const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { execFile } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

const PORT = 3000, KEY = process.env.NVIDIA_API_KEY;
const RETIRED = 'nvidia/nemotron-3-super-120b-a12b';
let MODEL = process.env.NVIDIA_MODEL && process.env.NVIDIA_MODEL !== RETIRED ? process.env.NVIDIA_MODEL : 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const WS = path.join(__dirname, 'workspace'); fs.mkdirSync(WS, { recursive: true });
const db = new DatabaseSync(path.join(__dirname, 'monco.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY, content TEXT UNIQUE, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, session TEXT, role TEXT, content TEXT);
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, session TEXT, title TEXT, done TEXT, missing TEXT, status TEXT, updated TEXT DEFAULT CURRENT_TIMESTAMP);`);
const all = (q, ...a) => db.prepare(q).all(...a);
const run = (q, ...a) => db.prepare(q).run(...a);

function safe(p) {
  const full = path.resolve(WS, String(p));
  if (!full.startsWith(WS + path.sep) || !/\.(html|css|js|py|json|txt|md)$/i.test(full)) throw new Error('Chemin ou extension refusé');
  return full;
}
const files = () => fs.readdirSync(WS, { recursive: true }).map(f => f.replaceAll('\\', '/'))
  .filter(f => fs.statSync(path.join(WS, f)).isFile());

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

function tool(name, a, session) {
  if (name === 'save_memory') { run('INSERT OR IGNORE INTO memory(content) VALUES(?)', a.content); return 'saved'; }
  if (name === 'write_file') { const f = safe(a.path); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, a.content); return 'written'; }
  if (name === 'read_file') return fs.readFileSync(safe(a.path), 'utf8').slice(0, 20000);
  if (name === 'log_task') {
    if (a.id && run('UPDATE tasks SET title=?,done=?,missing=?,status=?,updated=CURRENT_TIMESTAMP WHERE id=?', a.title, a.done, a.missing, a.status, a.id).changes) return 'updated task ' + a.id;
    return 'created task ' + run('INSERT INTO tasks(session,title,done,missing,status) VALUES(?,?,?,?,?)', session, a.title, a.done, a.missing, a.status).lastInsertRowid;
  }
  return 'unknown tool';
}

// Lit une chaîne JSON encore incomplète (le code pendant qu'il arrive)
function partial(json, key) {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json); if (!m) return null;
  const body = /^(?:[^"\\]|\\u[0-9a-fA-F]{4}|\\[^u])*/.exec(json.slice(m.index + m[0].length))[0];
  try { return JSON.parse(`"${body}"`); } catch { return null; }
}

async function nvidia(messages, emit) {
  const r = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(300000),
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, tools: TOOLS, max_tokens: 8000, temperature: 0.3, stream: true })
  });
  if (r.status === 404 || r.status === 410) throw new Error(`Le modèle ${MODEL} n’est plus disponible. Choisis-en un autre dans la liste en haut.`);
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

async function chat(session, text, emit) {
  const history = all('SELECT role,content FROM messages WHERE session=? ORDER BY id DESC LIMIT 20', session).reverse();
  const system = `You are Monco, a tutor for Tunisian Bac Informatique students. Reply in the student's language (French by default).
You can code only in HTML, CSS, JavaScript and Python. Save important facts with save_memory.
When you write code, use write_file (never paste code in the chat), then ALWAYS call log_task saying what was built and what is still missing. Be honest: you have not run the code.
MEMORY: ${JSON.stringify(all('SELECT content FROM memory'))}
TASKS: ${JSON.stringify(all('SELECT id,title,done,missing,status FROM tasks ORDER BY updated DESC LIMIT 10'))}
FILES: ${JSON.stringify(files().slice(0, 100))}`;
  const msgs = [{ role: 'system', content: system }, ...history, { role: 'user', content: text }];
  const used = []; let wrote = false, logged = false, nudged = false, reply = '';
  for (let i = 0; i < 10; i++) {
    const m = await nvidia(msgs, emit);
    msgs.push({ role: 'assistant', content: m.content || '', ...(m.tool_calls?.length && { tool_calls: m.tool_calls }) });
    if (!m.tool_calls?.length) {
      reply = (m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (wrote && !logged && !nudged) { nudged = true; msgs.push({ role: 'user', content: 'Call log_task now, then give your answer again.' }); continue; }
      break;
    }
    for (const c of m.tool_calls) {
      let out;
      try {
        out = tool(c.function.name, JSON.parse(c.function.arguments), session);
        used.push(c.function.name);
        if (c.function.name === 'write_file') wrote = true;
        if (c.function.name === 'log_task') logged = true;
      } catch (e) { out = 'ERROR: ' + e.message; }
      msgs.push({ role: 'tool', tool_call_id: c.id, content: String(out) });
    }
  }
  reply ||= 'Je me suis arrêté avant de finir. Écris « continue ».';
  run('INSERT INTO messages(session,role,content) VALUES(?,?,?),(?,?,?)', session, 'user', text, session, 'assistant', reply);
  return { reply, used };
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const send = (res, code, body, type = 'application/json', extra = {}) => {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', ...extra });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];

http.createServer(async (req, res) => {
  try {
    if (!hosts.includes(req.headers.host)) return send(res, 403, { error: 'refusé' });
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
    if (req.method === 'GET') {
      if (p === '/api/data') return send(res, 200, { memory: all('SELECT * FROM memory ORDER BY id DESC'), tasks: all('SELECT * FROM tasks ORDER BY updated DESC'), files: files() });
      if (p === '/theme.css') return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'theme.css')), 'text/css');
      if (p === '/api/models') {
        const r = await fetch('https://integrate.api.nvidia.com/v1/models', { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(15000) });
        const list = r.ok ? (await r.json()).data.map(m => m.id).sort() : [];
        return send(res, 200, { current: MODEL, list });
      }
      if (p === '/api/file') return send(res, 200, { code: fs.readFileSync(safe(url.searchParams.get('path')), 'utf8') });
      if (p === '/api/history') return send(res, 200, all('SELECT role,content FROM messages WHERE session=? ORDER BY id', url.searchParams.get('session')));
      if (p.startsWith('/preview/')) {
        const f = safe(p.slice(9));
        return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'text/plain', { 'Content-Security-Policy': 'sandbox allow-scripts' });
      }
      const page = p === '/data' ? 'data.html' : 'index.html';
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', page)), 'text/html');
    }
    const origin = req.headers.origin;
    if (origin && !hosts.includes(origin.replace('http://', ''))) return send(res, 403, { error: 'origine refusée' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON requis' });
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 100000) throw new Error('Message trop long'); }
    const body = JSON.parse(raw);
    if (p === '/api/chat') {
      if (!KEY) throw new Error('Ajoute NVIDIA_API_KEY dans le fichier .env puis relance.');
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
      const emit = e => res.write(JSON.stringify(e) + '\n');
      try { emit({ type: 'done', ...await chat(body.session, body.message, emit) }); }
      catch (e) { emit({ type: 'error', error: e.message }); }
      return res.end();
    }
    if (p === '/api/model') { MODEL = String(body.model); return send(res, 200, {}); }
    if (p === '/api/forget') { run('DELETE FROM memory WHERE id=?', body.id); return send(res, 200, {}); }
    if (p === '/api/run') {
      const f = safe(body.file), py = process.platform === 'win32' ? 'python' : 'python3';
      const cmd = f.endsWith('.py') ? py : f.endsWith('.js') ? process.execPath : null;
      if (!cmd) throw new Error('Seulement .py ou .js');
      const env = { ...process.env }; delete env.NVIDIA_API_KEY;
      return execFile(cmd, [f], { cwd: path.dirname(f), env, timeout: 8000 }, (e, out, err) =>
        send(res, 200, { output: (out + err + (e?.killed ? '\nArrêté après 8 s' : '')) || e?.message || '(aucune sortie)' }));
    }
    send(res, 404, { error: 'introuvable' });
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Monco : http://localhost:${PORT}`));
