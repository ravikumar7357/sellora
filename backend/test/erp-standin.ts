/* A STAND-IN ERP for tests: the ERP's Supabase table core.fs_docs (project, path, coll, doc_id, value, update_time, gone_at …),
 * answering the database web API's GET as the real one would, in memory. It RECORDS every request and REFUSES anything that
 * is not a GET of /rest/v1/fs_docs in schema core — test/erp-readonly.test.ts checks that list is clean.
 * Documents are written as InvSync.gs writes them (invWriteSet_, invOrdMerge_, invPutW_). Not a test file itself. */
import { ERP_PROJECT } from '../src/core/erp/fs-docs.ts';

export type Shape = 'plain' | 'typed' | 'fields';
interface Doc { project: string; path: string; coll: string; doc_id: string; value: unknown; update_time: string; gone_at: string | null }

export const ERP_URL = 'https://erp-standin.supabase.co';
export const ERP_KEY = 'erp-key-SHOULD-NEVER-SHOW';

export function erpStandIn(o: { shape?: Shape } = {}) {
  const docs = new Map<string, Doc>();
  const requests: { method: string; url: string; headers: Record<string, string> }[] = [];
  const refused: string[] = [];
  let clock = Date.parse('2026-12-07T09:00:00Z');
  let failWith: number | null = null;
  const shape = o.shape ?? 'plain';

  const wrap = (json: unknown, at: number): unknown => {
    const text = JSON.stringify(json);
    if (shape === 'typed') return { json: { stringValue: text }, at: { integerValue: String(at) } };
    if (shape === 'fields') return { fields: { json: { stringValue: text }, at: { integerValue: String(at) } } };
    return { json: text, at };
  };
  /** invPutW_: one document { json, at }. */
  const put = (path: string, json: unknown, project = ERP_PROJECT) => {
    const at = (clock += 1000);
    const [coll, ...rest] = path.split('/');
    docs.set(project + ' ' + path, { project, path, coll: coll!, doc_id: rest.join('/'), value: wrap(json, at), update_time: new Date(at).toISOString(), gone_at: null });
    return at;
  };
  const gone = (path: string) => { const d = docs.get(ERP_PROJECT + ' ' + path); if (d) d.gone_at = new Date(clock).toISOString(); };
  const drop = (path: string) => docs.delete(ERP_PROJECT + ' ' + path);

  /** invWriteSet_: rows cut into chunks of `per`, then idx/<idxName> LAST. */
  const writeSet = (coll: string, base: string, idxName: string, rows: unknown[][], meta: Record<string, unknown>, per = 3) => {
    const chunks: unknown[][][] = [];
    for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
    if (!chunks.length) chunks.push([]);
    chunks.forEach((c, i) => put(coll + '/' + base + '_' + i, c));
    const at = put('idx/' + idxName, { n: chunks.length, count: rows.length, at: clock, ...meta });
    return at;
  };
  /** The brand's orders: each month a set, then the summary idx/ord_<B> (invOrdMerge_). */
  const orders = (b: string, months: Record<string, unknown[][]>, opts: { per?: number; counts?: Record<string, number> } = {}) => {
    for (const [ym, rows] of Object.entries(months)) writeSet('ord', b + '_' + ym, 'ord_' + b + '_' + ym, rows, { brand: b, month: ym }, opts.per ?? 3);
    const counts: Record<string, number> = {};
    for (const [ym, rows] of Object.entries(months)) counts[ym] = opts.counts?.[ym] ?? rows.length;
    put('idx/ord_' + b, { months: counts, at: clock, cols: [] });
  };
  const catalog = (b: string, rows: unknown[][], edits: Record<string, Record<string, string>> | null = null, per = 3) => {
    writeSet('cat', b, 'cat_' + b, rows, { brand: b }, per);
    if (edits) put('catedit/' + b, edits);
  };

  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetch = async (url: string, init: { method?: string; headers?: Record<string, string> } = {}): Promise<Response> => {
    const method = String(init.method ?? 'GET').toUpperCase(), headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    requests.push({ method, url, headers });
    const u = new URL(url);
    const why = method !== 'GET' ? 'method ' + method
      : u.origin !== ERP_URL ? 'another address ' + u.origin
      : u.pathname !== '/rest/v1/fs_docs' ? 'another path ' + u.pathname
      : headers['accept-profile'] !== 'core' ? 'another schema ' + (headers['accept-profile'] ?? '(none)')
      : headers['content-profile'] ? 'a write profile' : '';
    if (why) { refused.push(why + ' — ' + method + ' ' + u.pathname); return json(405, { message: 'stand-in ERP refuses: ' + why }); }
    if (headers.apikey !== ERP_KEY || headers.authorization !== 'Bearer ' + ERP_KEY) return json(401, { message: 'Invalid API key ' + headers.apikey });
    if (failWith) return json(failWith, { message: 'stand-in ERP is down (key ' + ERP_KEY + ')' });
    const q = u.searchParams;
    const eq = (k: string) => { const v = q.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
    const ids = /^in\.\((.*)\)$/.exec(q.get('doc_id') ?? '')?.[1]?.split(',').map(x => x.replace(/^"|"$/g, '')) ?? null;
    const goneNull = q.get('gone_at') === 'is.null';
    const cols = (q.get('select') ?? '*').split(',');
    const out = [...docs.values()]
      .filter(d => (eq('project') == null || d.project === eq('project')) && (eq('coll') == null || d.coll === eq('coll'))
        && (!ids || ids.includes(d.doc_id)) && (!goneNull || d.gone_at == null))
      .map(d => (cols[0] === '*' ? { ...d } : Object.fromEntries(cols.map(c => [c, (d as unknown as Record<string, unknown>)[c] ?? null]))));
    return json(200, out);
  };

  return {
    docs, requests, refused, fetch, put, gone, drop, orders, catalog, writeSet,
    fail(status: number | null) { failWith = status; },
    /** The documents read (coll/doc_id), in the order asked. */
    read(): string[] {
      return requests.flatMap(r => {
        const u = new URL(r.url), coll = (u.searchParams.get('coll') ?? '').slice(3);
        const ids = /^in\.\((.*)\)$/.exec(u.searchParams.get('doc_id') ?? '')?.[1]?.split(',').map(x => x.replace(/^"|"$/g, '')) ?? [];
        return ids.map(id => coll + '/' + id);
      });
    },
  };
}

/** One ERP order row (invOrdParse_): [Order ID, Purchase Date/Time, Date, SKU, ASIN, Units, Revenue, Order Status, Sales Channel, MCF 1/0]. */
export const erpOrder = (id: string, day: string, sku: string, asin: string, units = 1, rev = 10, o: { status?: string; chan?: string; mcf?: 0 | 1; purch?: string } = {}): unknown[] =>
  [id, o.purch ?? day + 'T12:00:00+00:00', day, sku, asin, units, rev, o.status ?? 'Shipped', o.chan ?? 'Amazon.com', o.mcf ?? 0];

/** One ERP catalog row: the 13 INV_CAT_COLS. */
export const erpCat = (sku: string, asin: string, o: Partial<Record<'fnsku' | 'parent' | 'title' | 'brand' | 'image' | 'color' | 'size' | 'subcat' | 'type' | 'ptitle', string>> & { at?: number } = {}): unknown[] =>
  [sku, asin, o.fnsku ?? 'X00' + sku, o.parent ?? '', o.title ?? 'Title ' + sku, o.brand ?? 'Ridhi', o.image ?? '', o.color ?? '', o.size ?? '', o.subcat ?? '',
    o.at ?? 1764547200000, o.type ?? 'Old', o.ptitle ?? ''];
