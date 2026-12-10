/* A STAND-IN ERP_SYNC ENDPOINT for tests, built to the ERP team's spec (docs/erp-sync-endpoint-2026-12-10.md) — their real
 * one is not built yet. In memory: the FabriCrush Inventory documents as InvSync.gs writes them (invWriteSet_, invOrdMerge_,
 * invPutW_: { json: <text>, at }), answered by GET /erp-sync/docs and GET /erp-sync/list as the spec says:
 *   - `json` is handed over as TEXT; every id asked comes back in exactly one of docs / missing / unchanged / notDone;
 *   - 50 ids and `cap` bytes of json a call (8 MB; a test can make it small): the rest come back in notDone, `more` true;
 *   - `since`: a document not newer than it goes to `unchanged`, without its body;
 *   - one bad id → nothing is read: ok:false naming the id; 401 without the right Bearer token; 429 + Retry-After when
 *     told to be busy.
 * It RECORDS every request and REFUSES (and lists in `refused`) anything that is not a GET of those two paths, or that
 * carries the token anywhere but the Authorization header — test/erp-readonly.test.ts checks that list is clean.
 * It also counts how many requests were in flight at once and when each arrived (on the test's own clock).
 * Not a test file itself. Vansh's (CLAUDE.md rule 16). */

export const SYNC_URL = 'https://erp-standin.example/test-backend/erp-sync';
export const SYNC_TOKEN = 'erp-sync-token-SHOULD-NEVER-SHOW';

interface Doc { json: string; at: number; updateTime: string }
type Body = Record<string, unknown>;
const ID_RE = /^(idx|ord|cat|catedit|inv|ship)\/[A-Za-z0-9_.-]{1,120}$/;

export function erpSyncStandIn(o: { cap?: number; now?: () => number } = {}) {
  const docs = new Map<string, Doc>();
  const requests: { method: string; url: string; headers: Record<string, string>; redirect: string | undefined; at: number }[] = [];
  const refused: string[] = [];
  let clock = Date.parse('2026-12-07T09:00:00Z');
  let cap = o.cap ?? 8 * 1024 * 1024;
  let failWith: number | null = null, down = false, sayNo: string | null = null, busy = 0, retryAfter: string | null = '60';
  let tamper: ((body: Body, path: string) => Body | void) | null = null, tamperOnce = false;
  let inFlight = 0, atOnce = 0;
  const now = o.now ?? Date.now;

  /** invPutW_: one document { json, at }; its update time moves on. */
  const put = (path: string, json: unknown) => {
    const at = (clock += 1000);
    docs.set(path, { json: JSON.stringify(json), at, updateTime: new Date(at).toISOString() });
    return at;
  };
  const drop = (path: string) => docs.delete(path);
  /** The document's own json, as the app would read it back. */
  const get = (path: string): unknown => { const d = docs.get(path); return d ? JSON.parse(d.json) : null; };
  /** A document rewritten with the same content (its update time moves). */
  const touch = (path: string) => { const d = docs.get(path); if (d) put(path, JSON.parse(d.json)); };

  /** invWriteSet_: rows cut into chunks of `per`, leftover chunks of a longer, older set deleted, then idx/<idxName> LAST. */
  const writeSet = (coll: string, base: string, idxName: string, rows: unknown[][], meta: Record<string, unknown>, per = 3) => {
    const old = (get('idx/' + idxName) ?? {}) as { n?: number };
    const chunks: unknown[][][] = [];
    for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
    if (!chunks.length) chunks.push([]);
    chunks.forEach((c, i) => put(coll + '/' + base + '_' + i, c));
    for (let j = chunks.length; j < (old.n ?? 0); j++) drop(coll + '/' + base + '_' + j);
    return put('idx/' + idxName, { n: chunks.length, count: rows.length, at: clock, ...meta });
  };
  /** The brand's orders: each month a set, then the summary idx/ord_<B> (invOrdMerge_). Months given before stay in the
   *  summary unless `counts` says otherwise. */
  const orders = (b: string, months: Record<string, unknown[][]>, opts: { per?: number; counts?: Record<string, number> } = {}) => {
    for (const [ym, rows] of Object.entries(months)) writeSet('ord', b + '_' + ym, 'ord_' + b + '_' + ym, rows, { brand: b, month: ym }, opts.per ?? 3);
    const counts: Record<string, number> = { ...(((get('idx/ord_' + b) ?? {}) as { months?: Record<string, number> }).months ?? {}) };
    for (const [ym, rows] of Object.entries(months)) counts[ym] = rows.length;
    Object.assign(counts, opts.counts ?? {});
    put('idx/ord_' + b, { months: counts, at: clock, cols: ['Order ID', 'Purchase Date/Time', 'Date', 'SKU', 'ASIN', 'Units', 'Revenue', 'Order Status', 'Sales Channel', 'MCF'] });
  };
  const catalog = (b: string, rows: unknown[][], edits: Record<string, Record<string, string>> | null = null, per = 3) => {
    writeSet('cat', b, 'cat_' + b, rows, { brand: b, cols: [], fnErr: '' }, per);
    if (edits) put('catedit/' + b, edits);
  };
  /** The brand's stock: `cols` the column names, each row a list in that order. */
  const stock = (b: string, cols: string[], rows: unknown[][], per = 3, meta: Record<string, unknown> = {}) =>
    writeSet('inv', b, 'inv_' + b, rows, { brand: b, cols, months: [], fbaSkus: rows.length, ...meta }, per);

  const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  function docsAnswer(q: URLSearchParams): Body {
    const raw = q.get('ids');
    if (!raw) return { ok: false, error: 'ids is required' };
    const ids = raw.split(',');
    if (ids.length > 50) return { ok: false, error: 'too many ids: at most 50 a call' };
    for (const id of ids) if (!ID_RE.test(id)) return { ok: false, error: 'bad id: ' + id };
    const sinceRaw = q.get('since');
    const since = sinceRaw == null ? null : /^\d+$/.test(sinceRaw) ? Number(sinceRaw) : Date.parse(sinceRaw);
    if (since != null && Number.isNaN(since)) return { ok: false, error: 'bad since' };
    const out: Body[] = [], missing: string[] = [], unchanged: Body[] = [], notDone: string[] = [];
    let size = 0, full = false;
    for (const path of ids) {
      const d = docs.get(path), [coll, ...rest] = path.split('/'), id = rest.join('/');
      if (!d) { missing.push(path); continue; }
      if (since != null && Date.parse(d.updateTime) <= since) { unchanged.push({ coll, id, updateTime: d.updateTime }); continue; }
      if (full || (out.length && size + d.json.length > cap)) { full = true; notDone.push(path); continue; }
      size += d.json.length;
      out.push({ coll, id, json: d.json, at: d.at, updateTime: d.updateTime, bytes: d.json.length });
    }
    return { ok: true, at: new Date(clock).toISOString(), docs: out, missing, unchanged, notDone, more: notDone.length > 0 };
  }

  function listAnswer(q: URLSearchParams): Body {
    const set = q.get('set') ?? '', brand = q.get('brand') ?? '';
    if (!['ord', 'cat', 'inv', 'ship'].includes(set)) return { ok: false, error: 'unknown set: ' + set };
    if (brand !== 'SP' && brand !== 'CPC') return { ok: false, error: 'unknown brand: ' + brand };
    const idxName = set + '_' + brand, top = docs.get('idx/' + idxName);
    const paths: string[] = [];
    if (top) {
      const j = JSON.parse(top.json) as { n?: number; months?: Record<string, number> };
      if (set === 'ord') {
        for (const ym of Object.keys(j.months ?? {}).sort()) {
          const n = ((get('idx/ord_' + brand + '_' + ym) ?? {}) as { n?: number }).n ?? 0;
          for (let i = 0; i < n; i++) paths.push('ord/' + brand + '_' + ym + '_' + i);
        }
      } else for (let i = 0; i < (j.n ?? 0); i++) paths.push(set + '/' + brand + '_' + i);
    }
    return {
      ok: true, set, brand,
      index: top ? { id: idxName, updateTime: top.updateTime } : null,
      docs: paths.filter(p => docs.has(p)).map(p => ({ id: p.slice(p.indexOf('/') + 1), bytes: docs.get(p)!.json.length, updateTime: docs.get(p)!.updateTime })),
    };
  }

  const fetch = async (url: string, init: { method?: string; headers?: Record<string, string>; redirect?: string } = {}): Promise<Response> => {
    const method = String(init.method ?? 'GET').toUpperCase(), headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    requests.push({ method, url, headers, redirect: init.redirect, at: now() });
    inFlight++; atOnce = Math.max(atOnce, inFlight);
    try {
      await new Promise<void>(r => setImmediate(r));          // a real answer takes a moment: two at once would both be in flight
      const u = new URL(url), path = u.origin + u.pathname;
      const why = method !== 'GET' ? 'method ' + method
        : path !== SYNC_URL + '/docs' && path !== SYNC_URL + '/list' ? 'another address ' + path
        : url.includes(SYNC_TOKEN) ? 'the token in the address'
        : Object.entries(headers).some(([k, v]) => k !== 'authorization' && v.includes(SYNC_TOKEN)) ? 'the token in another header' : '';
      if (why) { refused.push(why + ' — ' + method + ' ' + u.pathname); return answer(405, { ok: false, error: 'stand-in ERP refuses: ' + why }); }
      if (down) throw new TypeError('fetch failed (connect ECONNREFUSED, token ' + SYNC_TOKEN + ')');
      if (headers.authorization !== 'Bearer ' + SYNC_TOKEN) return answer(401, { ok: false, error: 'unauthorized' });
      if (busy > 0) { busy--; return answer(429, { ok: false, error: 'slow down' }, retryAfter == null ? {} : { 'retry-after': retryAfter }); }
      if (failWith) return answer(failWith, { ok: false, error: 'stand-in ERP is down (token ' + SYNC_TOKEN + ')' });
      if (sayNo) return answer(200, { ok: false, error: sayNo });
      const which = u.pathname.endsWith('/docs') ? 'docs' : 'list';
      let body = which === 'docs' ? docsAnswer(u.searchParams) : listAnswer(u.searchParams);
      if (tamper && body.ok === true) {
        const t = tamper; if (tamperOnce) tamper = null;
        body = t(body, which) ?? body;
      }
      return answer(200, body);
    } finally { inFlight--; }
  };

  return {
    docs, requests, refused, fetch, put, get, drop, touch, writeSet, orders, catalog, stock,
    /** Every status but 200, until fail(null). */
    fail(status: number | null) { failWith = status; },
    /** No answer at all (the connection fails), until down(false). */
    down(on = true) { down = on; },
    /** 200 with ok:false and this sentence, until refuse(null). */
    refuse(msg: string | null) { sayNo = msg; },
    /** The next n requests answer 429 with this Retry-After (null = no such header). */
    busy(n: number, after: string | null = '60') { busy = n; retryAfter = after; },
    /** Change the next ok answer (or every one) before it is sent: to send a broken one. */
    tamper(fn: ((body: Body, path: string) => Body | void) | null, once = true) { tamper = fn; tamperOnce = once; },
    setCap(bytes: number) { cap = bytes; },
    /** The most requests in flight at the same moment. */
    get atOnce() { return atOnce; },
    /** The documents asked for through /docs, in the order asked. */
    read(): string[] {
      return requests.flatMap(r => { const u = new URL(r.url); return u.pathname.endsWith('/docs') ? (u.searchParams.get('ids') ?? '').split(',') : []; });
    },
    /** Each request in short: 'list ord SP', 'docs idx/ord_SP,ord/SP_2026-12_0'. */
    calls(): string[] {
      return requests.map(r => { const u = new URL(r.url), q = u.searchParams; return u.pathname.endsWith('/docs') ? 'docs ' + q.get('ids') + (q.get('since') ? ' since' : '') : 'list ' + q.get('set') + ' ' + q.get('brand'); });
    },
  };
}
export type ErpSyncStandIn = ReturnType<typeof erpSyncStandIn>;

/** One ERP order row (invOrdParse_): [Order ID, Purchase Date/Time, Date, SKU, ASIN, Units, Revenue, Order Status, Sales Channel, MCF 1/0]. */
export const erpOrder = (id: string, day: string, sku: string, asin: string, units = 1, rev = 10, o: { status?: string; chan?: string; mcf?: 0 | 1; purch?: string } = {}): unknown[] =>
  [id, o.purch ?? day + 'T12:00:00+00:00', day, sku, asin, units, rev, o.status ?? 'Shipped', o.chan ?? 'Amazon.com', o.mcf ?? 0];

/** One ERP catalog row: the 13 INV_CAT_COLS. */
export const erpCat = (sku: string, asin: string, o: Partial<Record<'fnsku' | 'parent' | 'title' | 'brand' | 'image' | 'color' | 'size' | 'subcat' | 'type' | 'ptitle', string>> & { at?: number } = {}): unknown[] =>
  [sku, asin, o.fnsku ?? 'X00' + sku, o.parent ?? '', o.title ?? 'Title ' + sku, o.brand ?? 'Ridhi', o.image ?? '', o.color ?? '', o.size ?? '', o.subcat ?? '',
    o.at ?? 1764547200000, o.type ?? 'Old', o.ptitle ?? ''];

/** The stock columns as InvSync.gs builds them (invBuildStock_): the monthly "Rec." columns sit in the middle and move. */
export const stockCols = (rec: string[] = ["Dec '26 Rec."]): string[] =>
  ['SKU', 'Image', 'ASIN', 'Parent ASIN', 'Color', 'Size', 'Sub-Category', 'Total Stock', 'warehouse', 'fulfillable', 'Unsellable', 'reserved',
    ...rec,
    'inbound_working', 'inbound_shipped', 'inbound_receiving', 'reserved_orders', 'AWD Available', 'AWD Transit',
    'Yesterday', 'Today', 'Last 7 Days', 'Last 14 Days', 'Last 30 Days', 'Last 90 Days', 'Last 90 Days $', 'This Month', 'Air DoS', 'Air Qty', 'Sea DoS', 'Sea Qty'];

/** One stock row for `cols`: the values given BY NAME, 0 (or '' for the text columns) for the rest. */
export const stockRow = (cols: string[], v: Record<string, unknown>): unknown[] =>
  cols.map(c => (c in v ? v[c] : ['SKU', 'Image', 'ASIN', 'Parent ASIN', 'Color', 'Size', 'Sub-Category'].includes(c) ? '' : 0));
