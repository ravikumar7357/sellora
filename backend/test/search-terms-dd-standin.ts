/* SEARCH TERMS FROM DATADIVE (17 Dec 2026) — Vansh's stand-ins for search-terms-dd.test.ts (rule 16: a file of its own).
 *   a STAND-IN DataDive: a fake fetch that answers GET /v1/… only (anything else fails the test), counts every call, and can be
 *     "down" for chosen paths. No real DataDive, Amazon or Claude; no money, no Dive tokens.
 *   our listings: the ListingMatch cache (lmMeta + one part per brand) and the ERP catalog copy, Ridhi (SP) and CPC.
 *   the server through the real door (buildServer), and the same services' ListingDeps for `sellora keywords`.
 *
 * The niches (ids are DataDive-like):
 *   NicheTbl01  tablecloths, researched 12 Dec — holds our tablecloth B0OURTC001 (and two competitors)
 *   NicheTbl00  tablecloths, researched June  — holds B0OURTC001 too (older: listed as "others")
 *   NicheCus01  cushion covers (CPC)          — holds our CPC PARENT B0CPCCCP01
 *   NicheNap01  napkins                       — competitors only (a NEW listing finds it by its competitors' ASINs)
 *   NicheRun01  table runners                 — holds our runner B0OURRN001 (TABLE_RUNNER: the "one niche per product type" rule)
 *   NicheNew01  placemats                     — NOT in the niche list (dived after the index was read): only ?searchAsin= finds it */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryCatalogStore, type CatalogRow } from '../src/core/db/catalog.ts';
import { MemoryDdCacheStore } from '../src/core/db/dd-cache.ts';
import type { Brand } from '../src/core/amazon/types.ts';
import { lmHash_ } from '../src/modules/listing/ai.ts';
import { listingDeps, type J, type ListingDeps } from '../src/modules/listing/plumbing.ts';

export const ST_DD_KEY = 'dd-test-NEVER-SHOWN-st';
export const ST_NOW = Date.parse('2026-12-17T06:00:00Z');
export const DAY = 24 * 3600 * 1000;

export const N_TBL = 'NicheTbl01', N_OLD = 'NicheTbl00', N_CUS = 'NicheCus01', N_NAP = 'NicheNap01', N_RUN = 'NicheRun01', N_NEW = 'NicheNew01';

/* ---------------- our listings (the ListingMatch cache records, as lm writes them) ---------------- */

export interface LmRec { sku: string; asin: string; pt: string; t: string; bl: string[]; d: string; hl: string[]; kw: string; va: Record<string, string>; itk?: string }
export const TABLECLOTH: LmRec = {
  sku: 'RT-TC-BLU-6090', asin: 'B0OURTC001', pt: 'TABLECLOTH', itk: 'Tablecloth',
  t: 'Ridhi Blue Floral Hand Block Print Tablecloth 60x90 Inch Rectangle Cotton Table Cover',
  bl: ['Cotton table cover for your dining table', 'Machine washable and easy care', 'Made by hand in Jaipur'],
  d: 'A hand block printed tablecloth.', hl: [], kw: 'hand block print Ridhi tablecloth linens linens and Angry Orange',
  va: { color: 'Blue', size: '60x90', material: 'Cotton', item_shape: 'Rectangle' },
};
/** a sibling not in any niche (same parent as TABLECLOTH) */
export const TABLECLOTH_3: LmRec = { ...TABLECLOTH, sku: 'RT-TC-BLU-60144', asin: 'B0OURTC003', t: 'Ridhi Blue Floral Hand Block Print Tablecloth 60x144 Inch Rectangle Cotton', kw: '', va: { ...TABLECLOTH.va, size: '60x144' } };
export const RUNNER: LmRec = { sku: 'RT-RN-GRN-72', asin: 'B0OURRN001', pt: 'TABLE_RUNNER', t: 'Ridhi Green Hand Block Print Table Runner 14x72 Inch', bl: ['Cotton runner'], d: '', hl: [], kw: '', va: { color: 'Green', size: '14x72', material: 'Cotton' } };
/** a runner in no niche, no parent: found by our niche rule (one niche per product type) */
export const RUNNER_2: LmRec = { ...RUNNER, sku: 'RT-RN-GRN-90', asin: 'B0OURRN002', t: 'Ridhi Green Hand Block Print Table Runner 14x90 Inch', va: { ...RUNNER.va, size: '14x90' } };
/** a napkin set in no niche, of a product type no niche holds: no niche at all */
export const NAPKIN: LmRec = { sku: 'RT-NK-BLU-4', asin: 'B0OURNK001', pt: 'TABLE_NAPKIN', t: 'Ridhi Blue Hand Block Print Cotton Napkins Set of 4', bl: [], d: '', hl: [], kw: 'napkins', va: { color: 'Blue', number_of_items: '4' } };
/** a placemat only DataDive's ?searchAsin= knows (NicheNew01) */
export const PLACEMAT: LmRec = { sku: 'RT-PM-BLU-6', asin: 'B0OURPM001', pt: 'PLACEMAT', t: 'Ridhi Blue Hand Block Print Placemats Set of 6', bl: [], d: '', hl: [], kw: '', va: { color: 'Blue', number_of_items: '6' } };
export const CUSHION: LmRec = {
  sku: 'CPC-CC-RED-18', asin: 'B0CPCCC001', pt: 'PILLOW', itk: 'Cushion Cover',
  t: 'Cotton Print Club Red Paisley Cushion Cover 18x18 Inch Square Cotton', bl: ['Zipper closure', 'Soft cotton'], d: '', hl: [],
  kw: 'cotton print club pillow case decorative', va: { color: 'Red', size: '18x18', material: 'Cotton', item_shape: 'Square' },
};
export const LISTINGS: Record<Brand, LmRec[]> = { SP: [TABLECLOTH, TABLECLOTH_3, RUNNER, RUNNER_2, NAPKIN, PLACEMAT], CPC: [CUSHION] } as Record<Brand, LmRec[]>;

/** the ERP catalog copy: parent ASINs and one more sibling (B0OURTC002, not in the listing cache) */
export const CATALOG: CatalogRow[] = [
  { brand: 'SP', sku: TABLECLOTH.sku, asin: TABLECLOTH.asin, parent_asin: 'B0OURTCP01', title: TABLECLOTH.t, color: 'Blue', size: '60x90' },
  { brand: 'SP', sku: 'RT-TC-BLU-60120', asin: 'B0OURTC002', parent_asin: 'B0OURTCP01', title: 'Ridhi Blue Tablecloth 60x120', color: 'Blue', size: '60x120' },
  { brand: 'SP', sku: TABLECLOTH_3.sku, asin: TABLECLOTH_3.asin, parent_asin: 'B0OURTCP01', title: TABLECLOTH_3.t, color: 'Blue', size: '60x144' },
  { brand: 'SP', sku: RUNNER.sku, asin: RUNNER.asin, parent_asin: null, title: RUNNER.t },
  { brand: 'SP', sku: RUNNER_2.sku, asin: RUNNER_2.asin, parent_asin: null, title: RUNNER_2.t },
  { brand: 'SP', sku: NAPKIN.sku, asin: NAPKIN.asin, parent_asin: null, title: NAPKIN.t },
  { brand: 'SP', sku: PLACEMAT.sku, asin: PLACEMAT.asin, parent_asin: null, title: PLACEMAT.t },
  /** in the catalog only (no listing cache record): no title or bullets known */
  { brand: 'SP', sku: 'RT-CAT-ONLY', asin: 'B0OURCT001', parent_asin: null, title: 'Ridhi Catalog Only Tablecloth', color: 'Blue', size: '60x90' },
  { brand: 'CPC', sku: CUSHION.sku, asin: CUSHION.asin, parent_asin: 'B0CPCCCP01', title: CUSHION.t, color: 'Red', size: '18x18' },
  { brand: 'CPC', sku: 'CPC-CC-RED-20', asin: 'B0CPCCC002', parent_asin: 'B0CPCCCP01', title: 'CPC Red Cushion Cover 20x20', color: 'Red', size: '20x20' },
];

/** ListingMatch's cache docs: lmMeta + ONE part per brand (lmHash_ % 1 = 0 → every SKU in part 0). */
export async function seedListings(docs: MemoryCacheDocStore, which: Record<Brand, LmRec[]> = LISTINGS) {
  const parts: Record<string, string[]> = {};
  for (const b of Object.keys(which) as Brand[]) {
    const tab = 'lmListings_' + b + '_0';
    parts[b] = [tab];
    const items: Record<string, LmRec> = {};
    for (const r of which[b]) { assert.equal(lmHash_(r.sku) % 1, 0); items[r.sku] = r; }
    await docs.write('lm', tab, { items });
  }
  await docs.write('lm', 'lmMeta', { parts: { listings: parts, catalog: {} } });
}

/* ---------------- the stand-in DataDive ---------------- */

export interface DdKw { keyword: string; searchVolume: number; relevancy: number | 'Outlier'; origin?: string }
const K = (keyword: string, searchVolume: number, relevancy: number | 'Outlier', origin = 'mkl'): DdKw => ({ keyword, searchVolume, relevancy, origin });

/** words for a long tail of '<word> tablecloth' keywords: enough that 249 bytes are not enough for all of them */
export const TAIL = ['holiday', 'party', 'thanksgiving', 'easter', 'spring', 'summer', 'autumn', 'rustic', 'vintage', 'modern', 'elegant', 'buffet',
  'banquet', 'birthday', 'shower', 'garden', 'cottage', 'coastal', 'tropical', 'moroccan', 'indian', 'bohemian', 'paisley', 'botanical', 'mandala',
  'geometric', 'ethnic', 'traditional', 'classic', 'everyday', 'family', 'festive', 'seasonal', 'dinner', 'brunch', 'cafe', 'restaurant', 'hotel',
  'event', 'reception', 'housewarming'];

export const KEYWORDS: Record<string, DdKw[]> = {
  [N_TBL]: [
    K('tablecloth', 120000, 0.95), K('table cloth', 80000, 0.9), K('tablecloths for rectangle tables', 40000, 0.85), K('farmhouse tablecloth', 30000, 0.7),
    K('red tablecloth', 25000, 0.6), K('waterproof tablecloth', 20000, 0.6), K('vinyl tablecloth', 15000, 0.5), K('tablecloth 60x120', 14000, 0.7),
    K('best tablecloth', 13000, 0.5), K('mantel de mesa', 12000, 0.6), K('christmas tablecloth', 11000, 0.6), K('boho table linens', 10000, 0.6),
    K('wedding tablecloth', 9500, 0.55), K('fennco styles tablecloth', 9200, 0.5), K('outdoor tablecloth', 9000, 0.5), K('picnic tablecloth', 8500, 0.5),
    K('kitchen table cover', 8400, 0.5), K('dining table cloth', 8300, 0.5), K('benson mills tablecloth', 8100, 0.5), K('machine washable tablecloth', 8000, 0.5),
    K('b0comptc01', 7000, 0.3), K('60 x 90', 6000, 0.3), K('Table Cloth', 5000, 0.9), K('angry orange tablecloth', 500, 0.2),
    K('tablecloth big outlier', 99000, 'Outlier', 'outlier'),
    ...TAIL.map((w, i) => K(w + ' tablecloth', 7000 - i * 100, 0.5)),
  ],
  [N_OLD]: [K('tablecloth', 100000, 0.9), K('linen tablecloth', 9000, 0.5)],
  [N_CUS]: [
    K('cushion covers', 50000, 0.9), K('throw pillow covers', 40000, 0.85), K('pillow cases 18x18', 20000, 0.7), K('miulee pillow covers', 18000, 0.6),
    K('blue pillow covers', 17000, 0.6), K('decorative pillow covers', 15000, 0.6), K('pillow covers 20x20', 12000, 0.6), K('boho pillow covers', 9000, 0.6),
    K('cotton print club cushion', 3000, 0.5),
  ],
  [N_NAP]: [K('cloth napkins', 30000, 0.9), K('dinner napkins', 20000, 0.8), K('hiasan napkins', 3000, 0.4)],
  [N_RUN]: [K('table runner', 30000, 0.9), K('christmas table runner', 10000, 0.6), K('boho table runner', 8000, 0.6)],
  [N_NEW]: [K('placemats', 20000, 0.9), K('table mats', 15000, 0.7), K('dining placemats', 9000, 0.6)],
};

export interface DdComp { asin: string; brand: string; title: string; sales: number }
const C = (asin: string, brand: string, sales = 100): DdComp => ({ asin, brand, title: brand + ' product ' + asin, sales });
export const COMPETITORS: Record<string, DdComp[]> = {
  [N_TBL]: [C('B0COMPTC01', 'Fennco Styles', 900), C('B0COMPTC02', 'Benson Mills', 800), C('B0OURTC001', 'Ridhi', 300)],
  [N_OLD]: [C('B0COMPTC01', 'Fennco Styles'), C('B0OURTC001', 'Ridhi')],
  [N_CUS]: [C('B0COMPCC01', 'MIULEE', 700), C('B0CPCCCP01', 'Cotton Print Club', 200)],
  [N_NAP]: [C('B0COMPNP01', 'Hiasan'), C('B0COMPNP02', 'Utopia Home')],
  [N_RUN]: [C('B0COMPRN01', 'Homewei'), C('B0OURRN001', 'Ridhi')],
  [N_NEW]: [C('B0COMPPM01', 'DII'), C('B0OURPM001', 'Ridhi')],
};
export const META: Record<string, { label: string; researched: string }> = {
  [N_TBL]: { label: 'tablecloth', researched: '2026-12-12T06:00:00Z' },
  [N_OLD]: { label: 'tablecloth (old)', researched: '2026-06-01T06:00:00Z' },
  [N_CUS]: { label: 'cushion covers', researched: '2026-12-01T06:00:00Z' },
  [N_NAP]: { label: 'cloth napkins', researched: '2026-11-20T06:00:00Z' },
  [N_RUN]: { label: 'table runner', researched: '2026-11-10T06:00:00Z' },
  [N_NEW]: { label: 'placemats', researched: '2026-12-16T06:00:00Z' },
};
/** the niches DataDive's list shows (NicheNew01 is left out: dived after the index was read) */
export const LISTED = [N_TBL, N_OLD, N_CUS, N_NAP, N_RUN];

export const QUOTA = { nextRefreshDate: '2027-01-01T00:00:00Z', features: { DIVED_ASINS: { used: 412, capacity: 1000 }, KEYWORD_RESEARCH: { used: 3, capacity: 50 } } };

export interface DdOpts {
  /** filler niches added to the list (each with one competitor), to test pages and steps */
  extra?: number;
  /** a path for which DataDive is "down" (answers 503) */
  down?: (path: string) => boolean;
  /** the quota answer (default QUOTA) */
  quota?: unknown;
}

const nicheItem = (id: string) => ({ nicheId: id, nicheLabel: META[id]?.label ?? 'filler ' + id, heroKeyword: META[id]?.label ?? 'filler', marketplace: 'US', latestResearchDate: META[id]?.researched ?? '2026-10-01T00:00:00Z' });

/** The stand-in DataDive's answer to one GET path (status + JSON), or null for "unknown path" (404). */
export function ddAnswer(path: string, o: DdOpts = {}): { status: number; json: unknown } {
  const u = new URL('https://api.datadive.tools' + path);
  const fillers = Array.from({ length: o.extra ?? 0 }, (_, i) => 'Filler' + String(i).padStart(4, '0'));
  if (u.pathname === '/v1/quota') return { status: 200, json: o.quota ?? QUOTA };
  if (u.pathname === '/v1/niches') {
    const size = Number(u.searchParams.get('pageSize') || 50), page = Number(u.searchParams.get('currentPage') || 1);
    const by = u.searchParams.get('searchAsin');
    const all = by ? Object.keys(COMPETITORS).filter(id => COMPETITORS[id]!.some(c => c.asin === by)) : [...LISTED, ...fillers];
    const slice = all.slice((page - 1) * size, page * size);
    return { status: 200, json: { data: slice.map(nicheItem), currentPage: page, pageSize: size, totalCount: all.length, hasNext: page * size < all.length } };
  }
  const m = /^\/v1\/niches\/([A-Za-z0-9_-]+)\/(keywords|roots|competitors|ranking-juices)$/.exec(u.pathname);
  if (!m) return { status: 404, json: { message: 'not found' } };
  const [, id, what] = m;
  const filler = id!.startsWith('Filler');
  if (!filler && !KEYWORDS[id!]) return { status: 404, json: { message: 'niche not found' } };
  if (what === 'keywords') return { status: 200, json: { data: { keywords: filler ? [] : KEYWORDS[id!]!.map(k => ({ ...k, asinRanks: {} })), latestResearchDate: META[id!]?.researched ?? '' } } };
  if (what === 'roots') return { status: 200, json: { data: { normalizedRoots: [{ root: 'tablecloth', frequency: 10, broadSearchVolume: 100000 }] } } };
  if (what === 'competitors') return { status: 200, json: { data: { marketplace: 'US', competitors: filler ? [C('B0FILL' + id!.slice(-4), 'Filler Co')] : COMPETITORS[id!]!.map(c => ({ ...c, price: 20, kwRankedOnP1: 10, svRankedOnP1: 1000 })) } } };
  return { status: 200, json: { data: { optimizedListing: { rankingJuice: 1000 }, competitors: [] } } };
}

/* ---------------- the server ---------------- */

export interface StStand {
  app: Awaited<ReturnType<typeof buildServer>>;
  get(q: string): Promise<J>;
  post(route: string, body: Record<string, unknown>): Promise<J>;
  /** the DataDive paths asked, in order */
  calls: string[];
  /** DataDive is down for these paths from now on (null = up again) */
  setDown(f: ((path: string) => boolean) | null): void;
  store: MemoryDdCacheStore;
  docs: MemoryCacheDocStore;
  catalog: MemoryCatalogStore;
  /** the same services' ListingDeps (what `sellora keywords` gets) */
  deps(): ListingDeps;
  close(): Promise<void>;
}

/** The server through the real door with the stand-in DataDive. SEARCH_TERMS_SOURCE is datadive unless env says otherwise. */
export async function stServer(o: DdOpts & { env?: Record<string, string>; listings?: boolean; catalog?: boolean; who?: string } = {}): Promise<StStand> {
  const calls: string[] = [];
  let down = o.down ?? null;
  const fetch = async (url: string, init: RequestInit = {}) => {
    if (!url.startsWith('https://api.datadive.tools/')) throw new Error('no network in tests: ' + url);
    const path = url.slice('https://api.datadive.tools'.length);
    calls.push(path);
    assert.equal(String(init.method || 'GET').toUpperCase(), 'GET', 'DataDive is only READ (a POST would spend Dive tokens): ' + path);
    assert.equal(init.body, undefined, 'a DataDive read sends no body');
    assert.ok(path.startsWith('/v1/'), path);
    assert.equal(((init.headers || {}) as Record<string, string>)['x-api-key'], ST_DD_KEY, 'the DataDive key goes only in its header');
    if (down && down(path)) return new Response(JSON.stringify({ message: 'Service Unavailable' }), { status: 503 });
    const r = ddAnswer(path, o);
    return new Response(JSON.stringify(r.json), { status: r.status });
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', WRITE_KEY: 'w', DD_API_KEY: ST_DD_KEY, SEARCH_TERMS_SOURCE: 'datadive', ...(o.env ?? {}) });
  const docs = new MemoryCacheDocStore(), store = new MemoryDdCacheStore(), catalog = new MemoryCatalogStore(o.catalog === false ? [] : CATALOG.map(r => ({ ...r })));
  if (o.listings !== false) await seedListings(docs);
  const services = createServices(config, { fetch: fetch as typeof globalThis.fetch, overrides: { cacheDocs: docs, ddCache: store, catalog } });
  const app = await buildServer(config, { writerOf: async () => ({ email: o.who ?? 'pat@example.com' }), services });
  const noKey = (payload: string) => assert.ok(!payload.includes(ST_DD_KEY), 'no key in an answer');
  const get = async (q: string) => { const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q }); assert.equal(r.statusCode, 200, r.payload); noKey(r.payload); return r.json(); };
  const post = async (route: string, body: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url: '/exec?route=' + route, headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'w', ...body }) });
    assert.equal(r.statusCode, 200, r.payload); noKey(r.payload); return r.json();
  };
  return { app, get, post, calls, setDown: f => { down = f; }, store, docs, catalog, deps: () => listingDeps(services), close: () => app.close() };
}

/** Reads the whole ASIN index through the route (one step a call); answers the last step. */
export async function readIndex(s: StStand, refresh = false): Promise<J> {
  let r = await s.get('route=st:index' + (refresh ? '&refresh=1' : ''));
  for (let n = 0; r.ok && !r.done && n < 50; n++) r = await s.get('route=st:index');
  return r;
}
