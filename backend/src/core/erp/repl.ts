/* THE REPLROWS BRIDGE (12 Dec 2026, the hybrid plan) — CATALOG_SOURCE=repl / STOCK_SOURCE=repl. New Sellora fills
 * sellora.catalog and sellora.erp_stock from the Replenish app's snapshot instead of the ERP's endpoint (ERP_SYNC), so the
 * children / parents / basket / stock screens can be compared with old Sellora. A BRIDGE: Sellora's own Amazon catalog and
 * stock (source `amazon`, Vansh) will replace it, and it is only as fresh as old Sellora's Apps Script keeps it.
 *
 * WHERE THE SNAPSHOT COMES FROM: ReplSnap.gs (ridhi-apps Pricing-API/ReplSnap.gs, step `repl` of InvSync.gs's job, after
 * every inventory refresh) works one row per SKU out of InvSync.gs's stock set (inv/<B>), writes it to the Replenish app's
 * Firestore, and SbMirror.gs copies it into core.fs_docs. Sellora reads it through sellora.repl_docs (migration 0020, the
 * store core/db/repl-docs.ts):
 *   repl/<B>            the header { chunks, n, at, recCols, … } — written AFTER the rows
 *   replrows/<B>_<i>    chunk i = 0 … chunks-1: { r: [rows] }, 700 rows a chunk
 *
 * COMPLETE only when every chunk 0 … header.chunks-1 is there and they hold header.n rows in all. Otherwise (a chunk
 * missing, the count differs: the snapshot is being rewritten) nothing is written: Sellora's old rows stay (kept_old) and
 * the run's details say why. A chunk numbered past header.chunks (left over) is not read; it is counted (extraChunks).
 *
 * ONE ROW (ReplSnap.gs replSnapRows_): sku, image, asin, parent, color, size, subcat, totalStock, warehouse, fulfillable,
 * unsellable, resOrders, inbReceiving, awdAvail, awdTransit, rec { "<Mon> '<yy> Rec.": units }, last7, last14, last30,
 * last90, l90amt, airDos, airQty, seaDos, seaQty, then its own figures (status, category, monthlyAmt, lym, oosDays, …).
 *
 * CATALOG: sku, asin, parent → parent_asin, image → image_url, color, size, subcat → sub_category; every other catalog
 *   column is null (the snapshot does not carry them). Then catalogForTable (no empty SKU, each SKU once).
 * STOCK: { idx: { cols, at, … }, rows } with the ERP stock set's OWN column names (InvSync.gs), because the readers look
 *   columns up BY NAME in idx.cols (SalesLive.gs liveAmzInv_). The snapshot's fields map to them (STOCK_COLS below); the
 *   "Rec." month columns come from header.recCols. An ERP column the snapshot does not have — reserved, inbound_working,
 *   inbound_shipped, Yesterday, Today, This Month — is LEFT OUT of cols, never filled with 0 (a reader then finds no such
 *   column). Every copy lists them in the run's details (leftOut).
 *
 * WHAT CHANGED: the change key is header.at + header.n, kept per part and brand in job_cursor (REPL_COPY_STATE). The same
 * key and Sellora still has rows → nothing is written (changed: false). `--full` writes again whatever the key says.
 * KEEP OLD: no header, an incomplete snapshot, or a snapshot with no rows while Sellora has rows → the old rows stay.
 * A failing read (the function missing, the database down) throws: erp-copy.ts fails that part only. */
import type { Brand } from '../amazon/types.ts';
import type { Services } from '../services.ts';
import type { PropertyStore } from '../gas/properties.ts';
import { getJson, setJson } from '../gas/properties.ts';
import type { CatalogLine, CatalogTable } from '../db/catalog.ts';
import { STOCK_BIG_BYTES, type ErpStockStore } from '../db/erp-stock.ts';
import type { ReplDocsStore } from '../db/repl-docs.ts';
import { catalogForTable, type PartRun, type PartRunner } from '../jobs/erp-copy.ts';

export const REPL_COPY_STATE = 'REPL_COPY_STATE';
const MAX_CHUNKS = 5000;

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? v as J : {});

/** The ERP stock set's columns (InvSync.gs, the inv step) that the snapshot carries, in the ERP's order, with the
 *  snapshot's field for each. 'REC' marks where the month "Rec." columns go (header.recCols). */
export const STOCK_COLS: readonly (readonly [string, string])[] = [
  ['SKU', 'sku'], ['Image', 'image'], ['ASIN', 'asin'], ['Parent ASIN', 'parent'], ['Color', 'color'], ['Size', 'size'],
  ['Sub-Category', 'subcat'], ['Total Stock', 'totalStock'], ['warehouse', 'warehouse'], ['fulfillable', 'fulfillable'],
  ['Unsellable', 'unsellable'],
  ['REC', 'rec'],
  ['inbound_receiving', 'inbReceiving'], ['reserved_orders', 'resOrders'], ['AWD Available', 'awdAvail'], ['AWD Transit', 'awdTransit'],
  ['Last 7 Days', 'last7'], ['Last 14 Days', 'last14'], ['Last 30 Days', 'last30'], ['Last 90 Days', 'last90'],
  ['Last 90 Days $', 'l90amt'], ['Air DoS', 'airDos'], ['Air Qty', 'airQty'], ['Sea DoS', 'seaDos'], ['Sea Qty', 'seaQty'],
];
/** ERP stock columns the snapshot has no field for: never in cols (odd behaviour kept, core/erp/README.md). */
export const STOCK_NOT_IN_REPL = ['reserved', 'inbound_working', 'inbound_shipped', 'Yesterday', 'Today', 'This Month'] as const;

/* ================================ reading the snapshot ================================ */

export type ReplRead =
  | { state: 'none' }
  | { state: 'incomplete'; why: string; at: string | null }
  | { state: 'ok'; rows: J[]; recCols: string[]; at: string | null; atMs: number | null; n: number; chunks: number; extraChunks: number; key: string };

/** The header's time (an ISO text in core.fs_docs; a number of ms is taken too). */
function atOf(v: unknown): { text: string | null; ms: number | null } {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return { text: new Date(v).toISOString(), ms: v };
  if (typeof v === 'string' && v) { const ms = Date.parse(v); return { text: v, ms: Number.isNaN(ms) ? null : ms }; }
  const ts = obj(v).__ts;
  if (typeof ts === 'number') return atOf(ts);
  return { text: null, ms: null };
}

/** One brand's snapshot: the header, then the chunks it names (see the header of this file). */
export async function readRepl(store: ReplDocsStore, b: Brand): Promise<ReplRead> {
  const docs = await store.docs(b);
  const head = docs.find(d => d.coll === 'repl' && d.doc_id === b);
  if (!head || head.value == null) return { state: 'none' };
  const count = (v: unknown) => (typeof v === 'number' ? v : NaN);   // Number(null) would be 0: a missing count is not 0
  const h = obj(head.value), chunks = count(h.chunks), n = count(h.n), at = atOf(h.at);
  const bad = (why: string): ReplRead => ({ state: 'incomplete', why, at: at.text });
  if (!Number.isInteger(chunks) || chunks < 0 || chunks > MAX_CHUNKS) return bad('the header has no chunk count (chunks)');
  if (!Number.isInteger(n) || n < 0) return bad('the header has no row count (n)');
  const byId = new Map(docs.filter(d => d.coll === 'replrows').map(d => [d.doc_id, d]));
  const rows: J[] = [];
  for (let i = 0; i < chunks; i++) {
    const id = b + '_' + i, d = byId.get(id);
    if (!d) return bad(`chunk replrows/${id} is missing (the header names ${chunks})`);
    const r = obj(d.value).r;
    if (!Array.isArray(r)) return bad(`chunk replrows/${id} holds no rows`);
    for (const row of r) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return bad(`chunk replrows/${id} has a row that is not an object`);
      rows.push(row as J);
    }
  }
  if (rows.length !== n) return bad(`the header says ${n} rows, the chunks hold ${rows.length}`);
  let extraChunks = 0;
  for (const id of byId.keys()) { const i = Number(/_(\d+)$/.exec(id)?.[1] ?? -1); if (i >= chunks) extraChunks++; }
  const recCols = Array.isArray(h.recCols) ? h.recCols.filter((c): c is string => typeof c === 'string' && !!c) : [];
  return { state: 'ok', rows, recCols, at: at.text, atMs: at.ms, n, chunks, extraChunks, key: (at.ms ?? at.text ?? '') + '|' + n };
}

/* ================================ the two shapes ================================ */

const text = (v: unknown) => (v == null ? '' : String(v).trim());
const orNull = (v: unknown) => text(v) || null;

/** The snapshot's rows as catalog lines (before catalogForTable). */
export function replCatalogLines(rows: J[]): CatalogLine[] {
  return rows.map(r => ({
    sku: text(r.sku), asin: orNull(r.asin), fnsku: null, parent_asin: orNull(r.parent), title: null, brand_name: null,
    image_url: orNull(r.image), color: orNull(r.color), size: orNull(r.size), sub_category: orNull(r.subcat), updated_at: null,
    listing_type: null, parent_title: null,
  }));
}

const has = (r: J, k: string) => Object.prototype.hasOwnProperty.call(r, k) && r[k] !== undefined;
const cell = (v: unknown): unknown => (v == null ? '' : v);

/** The snapshot's rows as the ERP's stock set { idx, rows }: the ERP's column names, only the columns the snapshot has
 *  (a field no row carries is left out too), in the ERP's order. */
export function replStockSet(b: Brand, got: Extract<ReplRead, { state: 'ok' }>): { idx: J; rows: unknown[][]; leftOut: string[] } {
  const cols: string[] = [], pick: ((r: J) => unknown)[] = [], leftOut: string[] = [...STOCK_NOT_IN_REPL];
  for (const [col, field] of STOCK_COLS) {
    if (col === 'REC') {
      for (const label of got.recCols) {
        if (!got.rows.some(r => has(obj(r.rec), label))) { leftOut.push(label); continue; }
        cols.push(label); pick.push(r => cell(obj(r.rec)[label]));
      }
      continue;
    }
    if (!got.rows.some(r => has(r, field))) { leftOut.push(col); continue; }
    cols.push(col); pick.push(r => cell(r[field]));
  }
  const months = got.recCols.filter(c => cols.includes(c));
  const idx: J = { n: got.chunks, count: got.rows.length, at: got.atMs ?? 0, cols, brand: b, months, source: 'repl', replAt: got.at };
  return { idx, rows: got.rows.map(r => pick.map(p => p(r))), leftOut };
}

/* ================================ the two part runners ================================ */

interface ReplState { v: 1; catalog: Partial<Record<Brand, string>>; stock: Partial<Record<Brand, string>> }
const loadState = async (props: PropertyStore): Promise<ReplState> => {
  const s = await getJson<Partial<ReplState>>(props, REPL_COPY_STATE, {});
  return { v: 1, catalog: s.v === 1 ? obj(s.catalog) as ReplState['catalog'] : {}, stock: s.v === 1 ? obj(s.stock) as ReplState['stock'] : {} };
};
/** Kept per part: the other part's key is read again first, so neither overwrites the other's. */
const saveKey = async (props: PropertyStore, part: 'catalog' | 'stock', b: Brand, key: string) => {
  const s = await loadState(props);
  s[part][b] = key;
  await setJson(props, REPL_COPY_STATE, s);
};

type Log = { info(o: object, msg: string): void; warn(o: object, msg: string): void };
export interface ReplDeps { docs: ReplDocsStore; props: PropertyStore; log?: Log }

/** What every repl part does before its own write: read, say why when there is nothing to write. null = go on. */
async function start(d: ReplDeps, part: 'catalog' | 'stock', b: Brand, haveRows: boolean, full: boolean, res: PartRun, det: J) {
  const got = await readRepl(d.docs, b);
  if (got.state === 'none') {
    if (haveRows) { res.keptOld = true; det.keptOld = 'no Replenish snapshot for this brand: kept'; } else det.note = 'no Replenish snapshot for this brand yet';
    return null;
  }
  if (got.state === 'incomplete') {
    det.incomplete = got.why; det.replAt = got.at;
    if (haveRows) res.keptOld = true;
    d.log?.warn({ brand: b, part, why: got.why, replAt: got.at }, 'repl copy: the Replenish snapshot is incomplete — the old copy is kept, tried again next hour');
    return null;
  }
  det.replAt = got.at; det.n = got.n;
  if (got.extraChunks) det.extraChunks = got.extraChunks;
  if (!full && haveRows && (await loadState(d.props))[part][b] === got.key) { det.same = true; return null; }
  if (!got.rows.length) {
    if (haveRows) { res.keptOld = true; det.keptOld = 'the Replenish snapshot has no rows: kept'; } else det.note = 'the Replenish snapshot has no rows yet';
    return null;
  }
  return got;
}

/** CATALOG_SOURCE=repl: sellora.catalog from the snapshot. */
export function catalogFromRepl(d: ReplDeps & { catalog: CatalogTable }): PartRunner {
  return async (b, run): Promise<PartRun> => {
    const det: J = {}, res: PartRun = { rows: 0, changed: false, details: det };
    const oldN = (await d.catalog.rows(b)).length;
    const got = await start(d, 'catalog', b, oldN > 0, run.full, res, det);
    if (!got) return res;
    const { rows, dropped } = catalogForTable(replCatalogLines(got.rows));
    if (!rows.length && oldN) { res.keptOld = true; det.keptOld = 'the Replenish snapshot has no SKUs: kept'; return res; }
    res.rows = await d.catalog.replaceAll(b, rows);
    res.changed = true;
    if (dropped) det.dropped = dropped;
    await saveKey(d.props, 'catalog', b, got.key);
    return res;
  };
}

/** STOCK_SOURCE=repl: sellora.erp_stock from the snapshot, with the ERP's column names. */
export function stockFromRepl(d: ReplDeps & { stock: ErpStockStore }): PartRunner {
  return async (b, run): Promise<PartRun> => {
    const det: J = {}, res: PartRun = { rows: 0, changed: false, details: det };
    const have = await d.stock.info(b);
    if (have) { det.has = have.rows; det.bytes = have.bytes; }
    const got = await start(d, 'stock', b, !!have && have.rows > 0, run.full, res, det);
    if (!got) return res;
    const set = replStockSet(b, got);
    const info = await d.stock.replace(b, set.idx, set.rows);
    res.rows = info.rows; res.changed = true;
    Object.assign(det, { has: info.rows, bytes: info.bytes, erpAt: info.erpAt, leftOut: set.leftOut });
    d.log?.info({ brand: b, rows: info.rows, bytes: info.bytes, replAt: got.at }, 'repl copy: stock copied');
    if (info.bytes > STOCK_BIG_BYTES) {
      det.big = `over 5 MB (${info.bytes} bytes): tell the team`;
      d.log?.warn({ brand: b, rows: info.rows, bytes: info.bytes }, 'repl copy: this brand\'s stock row is over 5 MB — tell the team');
    }
    await saveKey(d.props, 'stock', b, got.key);
    return res;
  };
}

/* ================================ the makers (core/jobs/sources.ts) ================================ */

const NO_DB = { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] };

export const replCatalogSource = (s: Services): PartRunner | { missing: string[] } =>
  (s.replDocs && s.catalog && s.props ? catalogFromRepl({ docs: s.replDocs, catalog: s.catalog, props: s.props, log: s.log }) : { missing: [...NO_DB.missing] });

export const replStockSource = (s: Services): PartRunner | { missing: string[] } =>
  (s.replDocs && s.erpStock && s.props ? stockFromRepl({ docs: s.replDocs, stock: s.erpStock, props: s.props, log: s.log }) : { missing: [...NO_DB.missing] });
