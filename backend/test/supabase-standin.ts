/* A STAND-IN SUPABASE for tests: just enough of PostgREST (the database's web API) and Storage for the requests OUR stores
 * send, kept in memory. It is reached through the real Supabase client (createDb with a test fetch), so the stores run
 * exactly the code they run against the real project. Not a test file itself (no .test. in the name). */
import { createDb } from '../src/core/db/supabase.ts';

type Row = Record<string, unknown>;

/** Tables with an "id" made by the database. */
const IDENTITY = new Set(['job_runs', 'listing_changes', 'live_changes', 'ai_calls']);
/** Columns the database fills with now() when a new row leaves them out (migration 0002: listing_changes.sent_at, ai_calls.at). */
const NOW_DEFAULT: Record<string, string> = { listing_changes: 'sent_at', ai_calls: 'at' };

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
  // numbers compare as numbers (seq …), everything else as text
  const cmp = (a: unknown, b: string) => (typeof a === 'number' && b !== '' && !Number.isNaN(Number(b)) ? a - Number(b) : String(a) < b ? -1 : String(a) > b ? 1 : 0);
  let ok: boolean;
  switch (op) {
    case 'eq': ok = x != null && String(x) === v; break;
    case 'gte': ok = x != null && cmp(x, v) >= 0; break;
    case 'lt': ok = x != null && cmp(x, v) < 0; break;
    case 'is': ok = v === 'null' ? x == null : String(x) === v; break;
    default: throw new Error('stand-in Supabase: no operator ' + op);
  }
  return neg ? !ok : ok;
}

/* The functions of migration 0006, as the SQL does them (orders_months, orders_replace_month, catalog_replace). */
const SEQ = 1_000_000;
const RPC: Record<string, (table: (t: string) => Row[], a: Record<string, unknown>) => unknown> = {
  orders_months: (table, a) => {
    const n = new Map<number, number>();
    for (const r of table('orders')) if (r.brand === a.p_brand) { const m = Math.floor(Number(r.seq) / SEQ); n.set(m, (n.get(m) ?? 0) + 1); }
    return [...n.entries()].sort((x, y) => x[0] - y[0]).map(([m, c]) => ({ ym: String(Math.floor(m / 100)) + '-' + String(m % 100).padStart(2, '0'), n: c }));
  },
  orders_replace_month: (table, a) => {
    const b = String(a.p_brand), ym = String(a.p_ym), rows = a.p_rows as unknown[][];
    if (b !== 'SP' && b !== 'CPC') throw new Error('orders_replace_month: brand must be SP or CPC');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw new Error('orders_replace_month: month must be yyyy-MM');
    const lo = Number(ym.replace('-', '')) * SEQ, t = table('orders');
    for (let i = t.length - 1; i >= 0; i--) { const s = Number(t[i]!.seq); if (t[i]!.brand === b && s >= lo && s < lo + SEQ) t.splice(i, 1); }
    rows.forEach((v, i) => t.push({ brand: b, seq: lo + i, order_id: v[0] ?? '', purchased_at: v[1] ?? null, day_pt: v[2] ?? null, sku: v[3] ?? '',
      asin: v[4] ?? null, units: v[5] == null ? null : Number(v[5]), revenue: v[6] == null ? null : String(v[6]), status: v[7] ?? null, channel: v[8] ?? null, mcf: v[9] ?? null }));
    return rows.length;
  },
  catalog_replace: (table, a) => {
    const b = String(a.p_brand), rows = a.p_rows as unknown[][];
    if (b !== 'SP' && b !== 'CPC') throw new Error('catalog_replace: brand must be SP or CPC');
    const t = table('catalog'), seen = new Set<unknown>();
    for (const v of rows) { if (seen.has(v[0])) throw new Error('duplicate key value violates unique constraint "catalog_pkey"'); seen.add(v[0]); }
    for (let i = t.length - 1; i >= 0; i--) if (t[i]!.brand === b) t.splice(i, 1);
    const k = ['sku', 'asin', 'fnsku', 'parent_asin', 'title', 'brand_name', 'image_url', 'color', 'size', 'sub_category', 'updated_at', 'listing_type', 'parent_title'];
    rows.forEach((v, pos) => t.push({ brand: b, pos, ...Object.fromEntries(k.map((c, i) => [c, v[i] ?? null])) }));
    return rows.length;
  },
  /* The function of migration 0009, as the SQL does it: finished rows older than p_days days that have a NEWER row of the
   * same job go (p_dry_run: only counted); a running row never; the old running rows are counted and the oldest 20 listed.
   * It touches job_runs only. */
  job_runs_trim: (table, a) => {
    const days = Number(a.p_days), dry = a.p_dry_run === true;
    if (a.p_days == null || !Number.isInteger(days) || days < 7) throw new Error('job_runs_trim: days must be 7 or more');
    const t = table('job_runs'), cut = Date.now() - days * 86_400_000;
    const at = (r: Row) => Date.parse(String(r.started_at));
    const newer = (r: Row) => t.some(x => x.job === r.job && (at(x) > at(r) || (at(x) === at(r) && Number(x.id) > Number(r.id))));
    const gone = t.filter(r => at(r) < cut && r.status !== 'running' && newer(r));
    const stale = t.filter(r => at(r) < cut && r.status === 'running').sort((x, y) => at(x) - at(y) || Number(x.id) - Number(y.id));
    if (!dry) for (const r of gone) t.splice(t.indexOf(r), 1);
    return { deleted: gone.length, stale_running: stale.length, stale: stale.slice(0, 20).map(r => ({ job: r.job, started_at: r.started_at })) };
  },
};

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

    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(u.pathname);
    if (fn) {
      if (req.method !== 'POST') return json(405, { message: 'stand-in: rpc is POST' });
      const args = JSON.parse((await req.text()) || '{}') as Record<string, unknown>;
      const f = RPC[fn[1]!];
      if (!f) return json(404, { code: 'PGRST202', message: 'stand-in: no function ' + fn[1] });
      try { return json(200, f(table, args)); } catch (e) { return json(400, { code: 'P0001', message: String((e as Error).message) }); }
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
        const row: Row = IDENTITY.has(m[1]!) ? { id: ++nextId, ...r } : { ...r };
        const dc = NOW_DEFAULT[m[1]!];
        if (dc && row[dc] == null) row[dc] = new Date().toISOString();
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
