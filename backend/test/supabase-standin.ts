/* A STAND-IN SUPABASE for tests: just enough of PostgREST (the database's web API) and Storage for the requests OUR stores
 * send, kept in memory. It is reached through the real Supabase client (createDb with a test fetch), so the stores run
 * exactly the code they run against the real project. Not a test file itself (no .test. in the name). */
import { createDb } from '../src/core/db/supabase.ts';

type Row = Record<string, unknown>;

/** Tables with an "id" made by the database. */
const IDENTITY = new Set(['job_runs', 'listing_changes', 'live_changes', 'ai_calls']);

function splitTop(s: string): string[] {
  const out: string[] = []; let cur = '', q = false, depth = 0;
  for (const ch of s) {
    if (ch === '"') q = !q;
    if (!q && ch === '(') depth++;
    if (!q && ch === ')') depth--;
    if (ch === ',' && !q && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function colValue(row: Row, col: string): unknown {
  const m = /^(\w+)->>(\w+)$/.exec(col);
  if (m) { const o = row[m[1]!] as Row | null | undefined; return o == null ? null : o[m[2]!] == null ? null : String(o[m[2]!]); }
  return row[col];
}

/** One PostgREST condition: "eq.x", "lt.\"…\"", "is.null", "not.is.null". */
function test(row: Row, col: string, cond: string): boolean {
  let neg = false;
  if (cond.startsWith('not.')) { neg = true; cond = cond.slice(4); }
  const dot = cond.indexOf('.');
  const op = cond.slice(0, dot);
  let v = cond.slice(dot + 1);
  if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  const x = colValue(row, col);
  let ok: boolean;
  switch (op) {
    case 'eq': ok = x != null && String(x) === v; break;
    case 'gte': ok = x != null && String(x) >= v; break;
    case 'lt': ok = x != null && String(x) < v; break;
    case 'is': ok = v === 'null' ? x == null : String(x) === v; break;
    default: throw new Error('stand-in Supabase: no operator ' + op);
  }
  return neg ? !ok : ok;
}

export function supabaseStandIn() {
  const tables: Record<string, Row[]> = {};
  const files = new Map<string, { bytes: Buffer; type: string }>();
  const requests: { method: string; path: string }[] = [];
  let nextId = 0;
  const table = (t: string) => (tables[t] ??= []);

  const json = (status: number, body: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const u = new URL(req.url);
    requests.push({ method: req.method, path: decodeURIComponent(u.pathname + u.search) });

    const st = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(u.pathname);
    if (st) {
      const key = st[1] + '/' + decodeURIComponent(st[2]!);
      if (req.method !== 'POST') return json(400, { message: 'stand-in: only uploads' });
      if (files.has(key)) return json(409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      files.set(key, { bytes: Buffer.from(await req.arrayBuffer()), type: req.headers.get('content-type') ?? '' });
      return json(200, { Key: key, Id: key });
    }

    const m = /^\/rest\/v1\/(\w+)$/.exec(u.pathname);
    if (!m) return json(404, { message: 'stand-in: unknown path ' + u.pathname });
    const rows = table(m[1]!);
    const prefer = req.headers.get('prefer') ?? '', one = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
    const filters: [string, string][] = [];
    let select = '*', order = '', limit = Infinity, offset = 0, onConflict = '';
    for (const [k, v] of u.searchParams) {
      if (k === 'select') select = v;
      else if (k === 'order') order = v;
      else if (k === 'limit') limit = Number(v);
      else if (k === 'offset') offset = Number(v);
      else if (k === 'on_conflict') onConflict = v;
      else filters.push([k, v]);
    }
    const match = (r: Row) => filters.every(([k, v]) => {
      if (k === 'or') return splitTop(v.replace(/^\(|\)$/g, '')).some(c => { const d = c.indexOf('.'); return test(r, c.slice(0, d), c.slice(d + 1)); });
      return test(r, k, v);
    });
    const project = (r: Row) => (select === '*' ? { ...r } : Object.fromEntries(select.split(',').map(c => [c, r[c] ?? null])));
    const answer = (out: Row[], status = 200) => {
      if (!prefer.includes('return=representation') && req.method !== 'GET') return json(status === 200 ? 204 : status, undefined);
      const list = out.map(project);
      if (one) return list.length === 1 ? json(status, list[0]) : json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${list.length} rows` });
      return json(status, list);
    };

    if (req.method === 'GET') {
      let out = rows.filter(match);
      if (order) {
        const keys = order.split(',').map(o => { const [c, dir] = o.split('.'); return { c: c!, desc: dir === 'desc' }; });
        out = [...out].sort((a, b) => {
          for (const { c, desc } of keys) {
            const x = a[c] as string | number, y = b[c] as string | number;
            if (x === y) continue;
            return (x < y ? -1 : 1) * (desc ? -1 : 1);
          }
          return 0;
        });
      }
      return answer(out.slice(offset, offset + limit));
    }
    if (req.method === 'POST') {
      const body = JSON.parse(await req.text()) as Row | Row[];
      const out: Row[] = [];
      for (const r of Array.isArray(body) ? body : [body]) {
        const clash = onConflict ? rows.find(x => x[onConflict] === r[onConflict]) : undefined;
        if (clash) {
          if (prefer.includes('resolution=ignore-duplicates')) continue;
          if (prefer.includes('resolution=merge-duplicates')) { Object.assign(clash, r); out.push(clash); continue; }
          return json(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
        }
        const row = IDENTITY.has(m[1]!) ? { id: ++nextId, ...r } : { ...r };
        rows.push(row); out.push(row);
      }
      return answer(out, 201);
    }
    if (req.method === 'PATCH') {
      const patch = JSON.parse(await req.text()) as Row;
      const out = rows.filter(match);
      for (const r of out) Object.assign(r, patch);
      return answer(out);
    }
    if (req.method === 'DELETE') {
      const out = rows.filter(match);
      tables[m[1]!] = rows.filter(r => !out.includes(r));
      return answer(out);
    }
    return json(405, { message: 'stand-in: ' + req.method });
  }) as typeof fetch;

  return { db: createDb({ SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }, { fetch: f })!, tables, files, requests, fetch: f };
}
