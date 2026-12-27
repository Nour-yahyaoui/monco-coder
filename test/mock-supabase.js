// Banc d'essai : simule Supabase (PostgREST + Auth) pour tester server.js sans réseau.
const http = require('node:http');

const tables = { monco_memory: [], monco_messages: [], monco_tasks: [], monco_files: [], monco_settings: [] };
let seq = 1;
const USERS = { 'user-a': 'a@tunisie.tn', 'user-b': 'b@tunisie.tn' };
const TOKENS = { 'tok-a': 'user-a', 'tok-b': 'user-b' };
const REFRESH = { 'ref-a': 'user-a', 'ref-b': 'user-b' };

function parse(url) {
  const u = new URL(url, 'http://x');
  const parts = u.pathname.split('/').filter(Boolean);
  const table = parts[parts[0] === 'rest' ? 2 : 1];
  const filters = [];
  for (const [k, v] of u.searchParams) {
    if (k === 'select' || k === 'order' || k === 'limit') continue;
    const m = /^(eq|neq|gte|gt|lte|lt)\.(.*)$/.exec(v);
    if (m) filters.push({ col: k, op: m[1], val: decodeURIComponent(m[2]) });
  }
  return { table, filters, params: u.searchParams };
}
const matches = (row, filters) => filters.every(f => {
  const a = row[f.col], b = f.val;
  if (f.op === 'eq') return String(a) === String(b);
  if (f.op === 'neq') return String(a) !== String(b);
  if (f.op === 'gte') return new Date(a) >= new Date(b);
  if (f.op === 'gt') return new Date(a) > new Date(b);
  if (f.op === 'lte') return new Date(a) <= new Date(b);
  if (f.op === 'lt') return new Date(a) < new Date(b);
  return true;
});
const selectCols = (row, params) => {
  const sel = params.get('select');
  if (!sel) return row;
  const cols = sel.split(',');
  return Object.fromEntries(cols.map(c => [c, row[c]]));
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, headers = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };

  // --- Auth ---
  if (url.pathname.startsWith('/auth/v1')) {
    const last = url.pathname.split('/').pop();
    const grant = url.searchParams.get('grant_type');
    if (last === 'signup' || (last === 'token' && grant === 'password')) {
      const body = JSON.parse((await readBody(req)) || '{}');
      const email = body.email || 'x@tunisie.tn';
      const uid = 'user-' + email[0];
      const token = 'tok-' + email[0];
      TOKENS[token] = uid; USERS[uid] = email;
      REFRESH['ref-' + email[0]] = uid;
      return send(200, { access_token: token, refresh_token: 'ref-' + email[0], token_type: 'bearer', user: { id: uid, email } });
    }
    // Rafraîchissement : un jeton de rafraîchissement rend un nouvel access token.
    if (last === 'token' && grant === 'refresh_token') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const uid = REFRESH[body.refresh_token];
      if (!uid) return send(400, { error: 'invalid_grant' });
      const token = 'tok-' + uid.replace('user-', '') + '-' + Date.now();
      TOKENS[token] = uid;
      return send(200, { access_token: token, refresh_token: body.refresh_token, token_type: 'bearer' });
    }
    if (url.pathname === '/auth/v1/user') {
      const token = (req.headers.authorization || '').replace('Bearer ', '');
      const uid = TOKENS[token];
      if (!uid) return send(401, { error: 'invalid' });
      return send(200, { id: uid, email: USERS[uid] });
    }
  }

  // --- PostgREST ---
  const { table, filters, params } = parse(req.url);
  if (process.env.MOCK_LOG) console.log('[mock]', req.method, req.url);
  const rows = tables[table];
  if (!rows) return send(404, { error: 'table inconnue' });

  if (req.method === 'GET' || req.method === 'HEAD') {
    let out = rows.filter(r => matches(r, filters));
    const order = params.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      out.sort((a, b) => (dir === 'desc' ? -1 : 1) * String(a[col] ?? '').localeCompare(String(b[col] ?? '')));
    }
    const total = out.length;
    const limit = Number(params.get('limit'));
    if (limit) out = out.slice(0, limit);
    const range = `0-${Math.max(0, out.length - 1)}/${total}`;
    if (req.method === 'HEAD') { res.writeHead(200, { 'Content-Range': range }); return res.end(); }
    return send(200, out.map(r => selectCols(r, params)), { 'Content-Range': range });
  }
  if (req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const arr = Array.isArray(body) ? body : [body];
    const prefer = String(req.headers.prefer || '');
    const onConflict = (params.get('on_conflict') || '').split(',').filter(Boolean);
    const inserted = [];
    for (const b of arr) {
      // Upsert PostgREST : on_conflict=owner,content
      const conflict = onConflict.length
        ? rows.find(r => onConflict.every(c => String(r[c]) === String(b[c])))
        : null;
      if (conflict) {
        if (/ignore-duplicates/.test(prefer)) continue;
        if (/merge-duplicates/.test(prefer)) { Object.assign(conflict, b, { updated: new Date().toISOString() }); inserted.push(conflict); continue; }
      }
      const row = { id: seq++, created: new Date().toISOString(), updated: new Date().toISOString(), ...b };
      rows.push(row); inserted.push(row);
    }
    if (/return=minimal/.test(prefer)) { res.writeHead(201); return res.end(); }
    return send(201, inserted);
  }
  if (req.method === 'PATCH') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const hit = rows.filter(r => matches(r, filters));
    hit.forEach(r => Object.assign(r, body));
    const prefer = String(req.headers.prefer || '');
    if (/return=minimal/.test(prefer)) { res.writeHead(204); return res.end(); }
    return send(200, hit.map(r => selectCols(r, params)));
  }
  if (req.method === 'DELETE') {
    const hit = rows.filter(r => matches(r, filters));
    tables[table] = rows.filter(r => !hit.includes(r));
    return send(200, []);
  }
  send(404, { error: 'method' });
});

function readBody(req) {
  return new Promise(resolve => { let b = ''; req.on('data', c => b += c); req.on('end', () => resolve(b)); });
}

module.exports = { server, tables, USERS, TOKENS };
if (require.main === module) server.listen(4599, () => console.log('mock supabase on 4599'));
