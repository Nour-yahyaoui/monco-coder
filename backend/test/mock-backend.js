'use strict';
/**
 * Doublure en mémoire de Supabase (PostgREST + Auth admin) et de l'API NVIDIA.
 * Le test parle au vrai serveur NestJS : seule la sortie réseau est simulée.
 */
const { createHash } = require('node:crypto');

const uuidFor = (email) => {
  const h = createHash('sha256').update(email).digest('hex');
  return `00000000-0000-4000-8000-${h.slice(0, 12)}`;
};

function createMock({ nvidiaScript } = {}) {
  const tables = {
    coder_users: [],
    coder_messages: [],
    coder_memory: [],
    coder_tasks: [],
    coder_files: [],
    coder_settings: [],
  };
  const authUsers = [];
  const calls = { nvidia: 0, postgrest: 0 };
  let script = nvidiaScript ? [...nvidiaScript] : [];
  let scriptIndex = 0;
  /** Fixe la séquence de réponses NVIDIA pour le test suivant. */
  const setScript = (next) => {
    script = [...next];
    scriptIndex = 0;
  };

  const uniqueKey = (table) => {
    if (table === 'coder_files') return ['owner', 'path'];
    if (table === 'coder_memory') return ['owner', 'content'];
    if (table === 'coder_settings') return ['owner'];
    if (table === 'coder_users') return ['email'];
    return null;
  };

  const match = (row, filters) => {
    for (const [key, raw] of Object.entries(filters)) {
      if (!key || raw === undefined) continue;
      const value = String(row[key] ?? '');
      if (raw.startsWith('eq.')) {
        if (value !== raw.slice(3)) return false;
      } else if (raw.startsWith('gte.')) {
        if (value < raw.slice(4)) return false;
      } else if (raw.startsWith('neq.')) {
        if (value === raw.slice(4)) return false;
      }
    }
    return true;
  };

  const parseQuery = (query) => {
    const filters = {};
    const params = new URLSearchParams(query);
    for (const [key, value] of params.entries()) {
      if (['select', 'order', 'limit', 'on_conflict'].includes(key)) continue;
      filters[key] = value;
    }
    return {
      filters,
      select: params.get('select'),
      order: params.get('order'),
      limit: params.get('limit') ? Number(params.get('limit')) : null,
      onConflict: params.get('on_conflict'),
    };
  };

  const applySelect = (row, select) => {
    if (!select || select === '*') return row;
    const cols = select.split(',');
    const out = {};
    for (const c of cols) out[c] = row[c] ?? null;
    return out;
  };

  const sortRows = (rows, order) => {
    if (!order) return rows;
    const [col, dir] = order.split('.');
    return [...rows].sort((a, b) => {
      const av = String(a[col] ?? '');
      const bv = String(b[col] ?? '');
      return dir === 'desc' ? (av < bv ? 1 : -1) : av < bv ? -1 : 1;
    });
  };

  const json = (body, status = 200, headers = {}) =>
    new Response(body === undefined ? '' : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    });

  const postgrest = async (url, init = {}) => {
    calls.postgrest++;
    const parsed = new URL(url);
    const table = parsed.pathname.replace(/^\/rest\/v1\//, '');
    const rows = tables[table];
    if (!rows) return json({ message: `table ${table} introuvable` }, 404);
    const { filters, select, order, limit, onConflict } = parseQuery(parsed.search);
    const method = init.method || 'GET';
    const prefer = String((init.headers && init.headers.Prefer) || '');

    if (method === 'GET') {
      let found = rows.filter((r) => match(r, filters));
      const total = found.length;
      found = sortRows(found, order);
      if (limit) found = found.slice(0, limit);
      const body = found.map((r) => applySelect(r, select));
      const headers = {};
      if (prefer.includes('count=exact')) {
        headers['Content-Range'] = `${found.length ? 0 : 0}-${Math.max(found.length - 1, 0)}/${total}`;
      }
      return json(body, 200, headers);
    }

    if (method === 'POST') {
      const payload = JSON.parse(init.body || '[]');
      const list = Array.isArray(payload) ? payload : [payload];
      const key = onConflict && onConflict !== 'do_nothing' ? uniqueKey(table) : null;
      const inserted = [];
      for (const item of list) {
        const row = { id: rows.length + 1, ...item };
        if (table === 'coder_users' && !row.id) row.id = uuidFor(row.email);
        if (key) {
          const existing = rows.find(
            (r) => key.every((k) => String(r[k]) === String(row[k])),
          );
          if (existing) {
            if (prefer.includes('ignore-duplicates')) continue;
            Object.assign(existing, row, { id: existing.id });
            inserted.push(existing);
            continue;
          }
        }
        rows.push(row);
        inserted.push(row);
      }
      if (prefer.includes('return=minimal')) return new Response(null, { status: 204 });
      return json(inserted, 201);
    }

    if (method === 'PATCH') {
      const payload = JSON.parse(init.body || '{}');
      const found = rows.filter((r) => match(r, filters));
      for (const row of found) Object.assign(row, payload);
      if (prefer.includes('return=representation')) {
        return json(found.map((r) => applySelect(r, select)), 200);
      }
      return new Response(null, { status: 204 });
    }

    if (method === 'DELETE') {
      const found = rows.filter((r) => match(r, filters));
      for (const row of found) rows.splice(rows.indexOf(row), 1);
      return new Response(null, { status: 204 });
    }

    return json({ message: 'méthode non gérée' }, 405);
  };

  const authAdmin = async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/admin/users') && init.method === 'POST') {
      const payload = JSON.parse(init.body || '{}');
      const existing = authUsers.find((u) => u.email === payload.email);
      if (existing) return json({ msg: 'User already registered' }, 422);
      const user = { id: uuidFor(payload.email), email: payload.email, ...payload };
      authUsers.push(user);
      return json(user, 200);
    }
    if (parsed.pathname.endsWith('/admin/users') && (!init.method || init.method === 'GET')) {
      return json({ users: authUsers, aud: '' }, 200);
    }
    return json({ message: 'route inconnue' }, 404);
  };

  const nvidia = async (url, init = {}) => {
    calls.nvidia++;
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/models')) {
      return json({ data: [{ id: 'nvidia/test-model' }, { id: 'nvidia/other-model' }] });
    }
    if (parsed.pathname.endsWith('/chat/completions')) {
      const step = script[scriptIndex] || { content: 'Bonjour', toolCalls: [] };
      scriptIndex++;
      const chunks = [];
      if (step.content) {
        for (const piece of String(step.content).match(/.{1,12}/gs) || []) {
          chunks.push({ choices: [{ delta: { content: piece } }] });
        }
      }
      (step.toolCalls || []).forEach((call, index) => {
        chunks.push({
          choices: [
            {
              delta: {
                tool_calls: [
                  { index, id: call.id, function: { name: call.name, arguments: call.arguments } },
                ],
              },
            },
          ],
        });
      });
      const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return json({ message: 'route inconnue' }, 404);
  };

  const realFetch = globalThis.fetch;
  const fetchMock = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : String(input.url || input);
    // Les appels au serveur de test lui-même ne sont pas doublés.
    if (url.includes('127.0.0.1') || url.includes('localhost')) return realFetch(input, init);
    if (url.includes('/rest/v1/')) return postgrest(url, init);
    if (url.includes('/auth/v1/')) return authAdmin(url, init);
    if (url.includes('integrate.api.nvidia.com') || url.includes('/v1/')) return nvidia(url, init);
    throw new Error(`Requête non mockée : ${url}`);
  };

  return { fetchMock, tables, authUsers, calls, setScript };
}

module.exports = { createMock, uuidFor };
