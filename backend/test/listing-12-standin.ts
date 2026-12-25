/* BATCH 12a (Vishesh): the stand-ins for lmTick (ListingMatch.gs). Stand-ins only — no network, no real Amazon:
 *   timers12      the services (the clock, stores, runner and Amazon stand-in of my batch-13 file ads-13-standin.ts)
 *   gsLm          the old ListingMatch.gs itself (read-only copy) in a sandbox, with its own clock, Script Properties, time
 *                 zone and account: a port is checked against what the .gs gives on the same input
 *   lmStubs       the same stand-in steps for the .gs and for Sellora's parts (they record what ran, and do the same thing)
 *   withLmParts   lmTick's parts switched for a test (a part not built yet is null in LM_PARTS)
 *   LmReports     (12a-2) Amazon's three listing reports per brand, the same for the .gs sandbox (gsLmAmazon) and for
 *                 Sellora (Amazon12, my batch-13 Amazon13 that also knows them)
 *   LmReads       (12a-3) Amazon's Listings Items and Catalog Items per brand, the same way; lmListing / lmCatalog make
 *                 an answer's item as Amazon gives it; (12a-5) the listings changed since a time, and the A+ documents
 *                 and their ASINs
 *   LmBoth        (12a-2, 12a-3) the .gs and Sellora's port side by side: the same LM_STATE, time and Amazon; LM_STATE,
 *                 the scratch, the calls and the waits compared; (12a-4) the write too: the caches (lmMeta, every part
 *                 tab) and the alerts compared, a cache write made slow or failing on both sides; (12a-5) the light pass
 *                 and the A+ read too
 *   lmSupText, lmStockText   (12a-4) the Suppressed listings and FBA stock reports for given rows */
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate } from '../src/core/gas/utilities.ts';
import { SP_HOSTS, type Brand } from '../src/core/amazon/types.ts';
import { cacheRead_ } from '../src/modules/ads/timers/deps.ts';
import { LM_PARTS, lmFullStep_, type LmParts } from '../src/modules/listing/timers/lm.ts';
import { lmCatalogStep_, lmItems_ } from '../src/modules/listing/timers/lm-read.ts';
import { lmReports_, lmSkuList_ } from '../src/modules/listing/timers/lm-reports.ts';
import { lmFinishFull_, lmWrite_ } from '../src/modules/listing/timers/lm-write.ts';
import { lmLight_ } from '../src/modules/listing/timers/lm-light.ts';
import { lmAplusStep_ } from '../src/modules/listing/timers/lm-aplus.ts';
import {
  LM_BUDGET_MS, LM_BRANDS, lmAplusScr_, lmCtx, lmDropScr_, lmDropScratch_, lmScr_, lmScrAll_, lmScrGet_, type LmCtx,
} from '../src/modules/listing/timers/lm-core.ts';
import { same } from './ads-standin.ts';
import { Amazon13, Clock, asin, sku, timers13, type J } from './ads-13-standin.ts';
import { gsTryAgain } from './try-again-standin.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LM_GS = readFileSync(join(HERE, '..', 'apps-script', 'ListingMatch.gs'), 'utf8');
/** InventoryAge.gs: ageCreate_ / agePoll_ (the FBA stock report), parseTsv_, pick_ — the .gs's lmAsk_ / lmCollect_ call them. */
export const INV_GS = readFileSync(join(HERE, '..', 'apps-script', 'InventoryAge.gs'), 'utf8');
/** SpApi.gs's num_ (agePoll_ uses it): the one line, as the .gs has it. */
const NUM_GS = /^function num_\(v\) \{.*\}$/m.exec(readFileSync(join(HERE, '..', 'apps-script', 'SpApi.gs'), 'utf8'))![0];

/** A time in India (the script's time zone): IST('12:30') = 8 Dec 2026 12:30 IST. */
export const IST = (hhmm: string, day = '2026-12-08'): number => Date.parse(day + 'T' + hhmm + ':00+05:30');

/** The seller ids the stand-in Amazon knows (Sellora: the settings SP_SELLER_ID / CPC_SELLER_ID; the .gs: limgSeller_). */
export const LM_SELLERS = { SP_SELLER_ID: 'SELLERSP', CPC_SELLER_ID: 'SELLERCPC' };

/** The services for lmTick: both brands' SP-API logins and seller ids, the memory stores, a clock (default 8 Dec 2026
 *  12:00 IST). */
export function timers12(o: { env?: Record<string, string>; clock?: Clock; amazon?: Amazon12 } = {}) {
  const amazon = o.amazon ?? new Amazon12();
  const t = timers13(amazon, { clock: o.clock ?? new Clock(IST('12:00')), env: { ...LM_SELLERS, ...(o.env ?? {}) } });
  return { ...t, amazon };
}

/** ListingMatch.gs in a sandbox. Its clock is `now` (new Date(), Date.now()), its Script Properties `props`. */
export function gsLm(o: { now: () => number; props?: Map<string, string>; tz?: string; mail?: string; logs?: string[] }): J {
  const props = o.props ?? new Map<string, string>(), now = o.now, RealDate = Date;
  class GsDate extends RealDate {
    constructor(...a: J[]) { super(...((a.length ? a : [now()]) as [])); }
    static override now(): number { return now(); }
  }
  const ctx: J = {
    Date: GsDate, Math, JSON, String, Number, Object, Array, console,
    Logger: { log: (s: unknown) => { o.logs?.push(String(s)); } },
    Utilities: { formatDate: (d: Date, z: string, f: string) => formatDate(new RealDate(d.getTime()), z, f), sleep: () => undefined },
    Session: { getScriptTimeZone: () => o.tz ?? 'Asia/Kolkata', getEffectiveUser: () => ({ getEmail: () => o.mail ?? '' }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: unknown) => { props.set(k, String(v)); },
        deleteProperty: (k: string) => { props.delete(k); },
      }),
    },
    setBrand_: () => undefined,
  };
  vm.createContext(ctx);
  vm.runInContext(LM_GS, ctx);
  ctx.props = props;
  return ctx;
}

/** What a stand-in step does to LM_STATE (the same on both sides). */
export type LmEffect = (st: J, b: string, xb: J) => void;
export type LmEffects = Partial<Record<keyof LmParts, LmEffect>> & {
  /** lmAplusDue_'s answer (default false), lmReportsIn_'s (default: the .gs's own). */
  apDue?: (st: J, today: string, mins: number) => boolean;
  reportsIn?: (xb: J) => boolean;
};

/** The same stand-in steps twice: `gs` for the sandbox (sync, the .gs's argument order), `ours` for LM_PARTS. Each records
 *  '<part> <brand>' in `log` and then does its effect. lmReportsIn_: `fx.reportsIn` if given (both sides); else the .gs
 *  keeps its own and ours is `gsIn` (the .gs's own, taken from a sandbox), or false. */
export function lmStubs(log: string[], fx: LmEffects = {}, gsIn?: (xb: J) => boolean): { gs: J; ours: Partial<LmParts> } {
  const rec = (k: keyof LmParts, st: J, b: string, xb: J) => { log.push(k + (b ? ' ' + b : '')); fx[k]?.(st, b, xb); };
  const reportsIn = fx.reportsIn ?? gsIn ?? (() => false);
  return {
    gs: {
      lmReports_: (st: J, b: string, xb: J) => rec('lmReports_', st, b, xb),
      lmSkuList_: (st: J, b: string, xb: J) => rec('lmSkuList_', st, b, xb),
      lmItems_: (st: J, b: string, xb: J) => rec('lmItems_', st, b, xb),
      lmCatalogStep_: (st: J, b: string, xb: J) => rec('lmCatalogStep_', st, b, xb),
      lmWrite_: (st: J, b: string, xb: J) => rec('lmWrite_', st, b, xb),
      lmFinishFull_: (st: J) => rec('lmFinishFull_', st, '', null),
      lmLight_: (st: J) => rec('lmLight_', st, '', null),
      lmAplusDue_: (st: J, today: string, mins: number) => { log.push('lmAplusDue_'); return fx.apDue ? fx.apDue(st, today, mins) : false; },
      lmAplusPlan_: (today: string) => { log.push('lmAplusPlan_'); return { day: today, B: {} }; },
      lmAplusStep_: (st: J) => rec('lmAplusStep_', st, '', null),
      ...(fx.reportsIn ? { lmReportsIn_: fx.reportsIn } : {}),
      lmDropScratch_: () => undefined, lmDropTab_: () => undefined,
    },
    ours: {
      lmReports_: async (_x, st, b, xb) => rec('lmReports_', st, b, xb),
      lmSkuList_: async (_x, st, b, xb) => rec('lmSkuList_', st, b, xb),
      lmItems_: async (_x, st, b, xb) => rec('lmItems_', st, b, xb),
      lmCatalogStep_: async (_x, st, b, xb) => rec('lmCatalogStep_', st, b, xb),
      lmWrite_: async (_x, st, b, xb) => rec('lmWrite_', st, b, xb),
      lmFinishFull_: async (_x, st) => rec('lmFinishFull_', st, '', null),
      lmLight_: async (_x, st) => rec('lmLight_', st, '', null),
      lmAplusDue_: async (_x, st, today, mins) => { log.push('lmAplusDue_'); return fx.apDue ? fx.apDue(st, today, mins) : false; },
      lmAplusPlan_: (_x, today) => { log.push('lmAplusPlan_'); return { day: today, B: {} }; },
      lmAplusStep_: async (_x, st) => rec('lmAplusStep_', st, '', null),
      lmReportsIn_: reportsIn,
    },
  };
}

/** Run `fn` with lmTick's parts switched (the rest as they are); put back after. */
export async function withLmParts<T>(parts: Partial<LmParts>, fn: () => Promise<T>): Promise<T> {
  const was = { ...LM_PARTS };
  Object.assign(LM_PARTS, parts);
  try { return await fn(); } finally { Object.assign(LM_PARTS, was); }
}

/* ============================== 12a-2: Amazon's listing reports ============================== */

/** One report of a brand: L All Listings, F Suppressed, S FBA stock. */
export type LmKind = 'L' | 'F' | 'S';
export interface LmRepPlan {
  /** createReport: an error code (the call fails), or 'noId' (accepted, but no reportId). */
  create?: number | 'noId';
  /** processingStatus at each check, the last one repeating. Default: DONE. */
  status?: string[];
  /** The file (TSV text, default lmText); its download code (default 200); gzip (default true); no download url. */
  text?: string; code?: number; gzip?: boolean; noUrl?: boolean;
}
export const LM_KIND_OF: Record<string, LmKind> = {
  GET_MERCHANT_LISTINGS_ALL_DATA: 'L', GET_MERCHANTS_LISTINGS_FYP_REPORT: 'F', GET_FBA_INVENTORY_PLANNING_DATA: 'S',
};
/** The brand's listings: SKU-<b>-1 … -3 (CPC has 2), so the two brands never mix. */
export function lmText(b: string, k: LmKind): string {
  const n = b === 'SP' ? 3 : 2, rows: string[] = [];
  for (let i = 1; i <= n; i++) {
    const s = sku(b, i), a = asin(b, i);
    if (k === 'L') rows.push([s, a, i === 3 ? 'Inactive' : 'Active', i === 2 ? '' : String(5 * i), (9.99 + i).toFixed(2), i === 1 ? 'DEFAULT' : 'AMAZON_NA'].join('\t'));
    if (k === 'F' && i === 2) rows.push([s, 'Search suppressed', 'Missing main image', '2026-12-07'].join('\t'));
    if (k === 'S') rows.push([s, 'X00' + i, a, 'Pillow ' + i, String(4 * i), String(i), String(2 * i), '0.25'].join('\t'));
  }
  const head = { L: 'seller-sku\tasin1\tstatus\tquantity\tprice\tfulfillment-channel', F: 'sku\treason\tissue description\tstatus change date',
    S: 'sku\tfnsku\tasin\tproduct-name\tafn-fulfillable-quantity\tinv-age-0-to-90-days\tinv-age-91-to-180-days\testimated-storage-cost-next-month' }[k];
  return [head, ...rows].join('\n') + '\n';
}

/** Amazon's side of the three reports (create → status → document → the file), the same for the .gs sandbox (sync: sp_,
 *  UrlFetchApp) and for Sellora (Amazon12's fetch). `plan` per brand and kind; `asked` every report asked for. */
export class LmReports {
  plan: Record<string, Partial<Record<LmKind, LmRepPlan>>> = { SP: {}, CPC: {} };
  readonly asked: { brand: string; kind: LmKind; id: string }[] = [];
  /** Every call these reports answered, in order ('<brand> <METHOD> <path>', 'file <id>'): the .gs and Sellora make the same. */
  readonly calls: string[] = [];
  private readonly ids = new Map<string, { brand: string; kind: LmKind; checks: number }>();
  private n = 0;
  private of(id: string) { const r = this.ids.get(id)!; return { r, p: this.plan[r.brand]?.[r.kind] ?? {} }; }

  /** One SP call: { status, json }, or undefined when it is not one of these reports. */
  answer(brand: string, method: string, path: string, body: J): { status: number; json: J } | undefined {
    const a = this.answer_(brand, method, path, body);
    if (a) this.calls.push(brand + ' ' + method + ' ' + path + (body?.reportType ? ' ' + body.reportType : ''));
    return a;
  }
  private answer_(brand: string, method: string, path: string, body: J): { status: number; json: J } | undefined {
    if (method === 'POST' && path === '/reports/2021-06-30/reports') {
      const kind = LM_KIND_OF[String(body?.reportType)];
      if (!kind) return undefined;
      assert.equal(JSON.stringify(body.marketplaceIds), '["ATVPDKIKX0DER"]');   // as text: the .gs sandbox's array is of another realm
      const p = this.plan[brand]?.[kind] ?? {};
      if (typeof p.create === 'number') return { status: p.create, json: { errors: [{ code: 'InvalidInput', message: 'stand-in refusal' }] } };
      if (p.create === 'noId') return { status: 202, json: {} };
      const id = 'LM' + ++this.n;
      this.ids.set(id, { brand, kind, checks: 0 });
      this.asked.push({ brand, kind, id });
      return { status: 202, json: { reportId: id } };
    }
    let m = /^\/reports\/2021-06-30\/reports\/(LM\d+)$/.exec(path);
    if (method === 'GET' && m) {
      if (!this.ids.has(m[1]!)) return { status: 404, json: { errors: [{ code: 'NotFound', message: 'no report' }] } };
      const { r, p } = this.of(m[1]!), seq = p.status ?? ['DONE'], st = seq[Math.min(r.checks++, seq.length - 1)]!;
      assert.equal(r.brand, brand, 'a report is read with its own brand\'s login');
      return { status: 200, json: { reportId: m[1], processingStatus: st, ...(st === 'DONE' ? { reportDocumentId: 'D' + m[1] } : {}) } };
    }
    m = /^\/reports\/2021-06-30\/documents\/D(LM\d+)$/.exec(path);
    if (method === 'GET' && m) {
      const { p } = this.of(m[1]!);
      return { status: 200, json: { reportDocumentId: 'D' + m[1], ...(p.noUrl ? {} : { url: 'https://files.standin/lm/D' + m[1] }),
        ...(p.gzip === false ? {} : { compressionAlgorithm: 'GZIP' }) } };
    }
    return undefined;
  }

  /** The file at https://files.standin/lm/D<id>, or undefined when it is not one of these. */
  file(url: string): { code: number; bytes: Buffer } | undefined {
    const m = /^https:\/\/files\.standin\/lm\/D(LM\d+)$/.exec(url);
    if (!m) return undefined;
    this.calls.push('file D' + m[1]);
    const { r, p } = this.of(m[1]!), raw = Buffer.from(p.text ?? lmText(r.brand, r.kind), 'utf8');
    return { code: p.code ?? 200, bytes: p.code && p.code >= 300 ? Buffer.from('boom') : p.gzip === false ? raw : gzipSync(raw) };
  }
}

/** Amazon13 (my batch-13 stand-in) that also knows lmTick's reports (12a-2) and its Listings / Catalog reads (12a-3). */
export class Amazon12 extends Amazon13 {
  readonly lm = new LmReports();
  readonly reads = new LmReads();
  constructor() {
    super();
    const base13 = this.fetch;
    this.fetch = (url, init) => this.lmFetch(url, init ?? {}, base13);
  }
  private readonly lmFetch = async (url: string, init: RequestInit, base13: Amazon13['fetch']): Promise<Response> => {
    if (url.startsWith(SP_HOSTS.na)) {
      const path = url.slice(SP_HOSTS.na.length), h = (init.headers ?? {}) as Record<string, string>;
      const brand = String(h['x-amz-access-token'] ?? '').replace('tok-', ''), method = String(init.method ?? 'GET').toUpperCase();
      const body = typeof init.body === 'string' && init.body ? JSON.parse(init.body) : undefined;
      const a = this.lm.answer(brand, method, path, body) ?? this.reads.answer(brand, method, path);
      if (a === 'down') throw new Error('stand-in: the network is down');    // urlFetch: "Address unavailable: <url>"
      if (a) {
        this.calls.push({ api: 'sp', method, path, brand, ...(body ? { body } : {}) });
        return new Response(JSON.stringify(a.json), { status: a.status });
      }
    }
    const f = this.lm.file(url);
    if (f) {
      this.calls.push({ api: 'file', method: 'GET', path: 'lm/' + url.split('/').pop(), brand: '' });
      return new Response(f.bytes as BodyInit, { status: f.code });
    }
    return base13(url, init);
  };
}

/** The .gs sandbox talks to the same reports: sp_ (Apps Script's own error text), marketplaceId_, UrlFetchApp,
 *  Utilities.ungzip; InventoryAge.gs (ageCreate_, agePoll_, parseTsv_, pick_) loaded beside ListingMatch.gs; the brand is
 *  setBrand_'s ACTIVE_PREFIX; lmGet_ / lmPut_ on `tabs` (the cache book and its scratch tabs).
 *  12a-3 (`o.reads`): ListingImages.gs's own limgSp_, limgErr_ and LIMG_ATTR and Research.gs's attrVal_ loaded too, on the
 *  same Listings / Catalog answers (getToken_, spHost_ and limgSeller_ stand in); no answer → "Address unavailable: <url>",
 *  as Apps Script; Utilities.sleep is `o.sleep` (the test's clock).
 *  12a-4: jobAlert_ (Notifications.gs, not in the sandbox: without it the .gs sends none) records into `o.alerts`; lmDropTab_
 *  records each tab it deletes into `o.dropped`. */
export function gsLmAmazon(ctx: J, lm: LmReports, tabs: Map<string, string>,
  o: { reads?: LmReads; sleep?: (ms: number) => void; alerts?: string[]; dropped?: string[] } = {}): void {
  vm.runInContext(INV_GS, ctx);
  vm.runInContext(NUM_GS, ctx);
  for (const [file, name] of [['ListingImages.gs', 'LIMG_ATTR'], ['ListingImages.gs', 'limgSp_'], ['ListingImages.gs', 'limgErr_'], ['Research.gs', 'attrVal_']]) {
    vm.runInContext(gsPiece(file!, name!), ctx);
  }
  gsTryAgain(ctx);
  ctx.getToken_ = () => 'tok-' + ctx.ACTIVE_PREFIX;
  ctx.spHost_ = () => SP_HOSTS.na;
  ctx.limgSeller_ = () => 'SELLER' + ctx.ACTIVE_PREFIX;
  if (o.sleep) ctx.Utilities.sleep = o.sleep;
  const blob = (bytes: Buffer): J => ({ bytes, setContentType() { return this; }, getDataAsString: () => bytes.toString('utf8') });
  ctx.ACTIVE_PREFIX = 'SP';
  ctx.setBrand_ = (b: string) => { ctx.ACTIVE_PREFIX = b; };
  ctx.marketplaceId_ = () => 'ATVPDKIKX0DER';
  ctx.sp_ = (path: string, method?: string, payload?: J) => {
    const a = lm.answer(ctx.ACTIVE_PREFIX, String(method || 'get').toUpperCase(), path, payload);
    if (!a) throw new Error('the stand-in Amazon does not know sp ' + method + ' ' + path);
    const text = JSON.stringify(a.json);
    if (a.status >= 300) throw new Error('SP-API ' + a.status + ' on ' + path + ' :: ' + text);
    return text ? JSON.parse(text) : {};
  };
  ctx.UrlFetchApp = { fetch: (url: string, opt?: J) => {
    const a = o.reads && url.startsWith(SP_HOSTS.na) ? o.reads.answer(ctx.ACTIVE_PREFIX, String(opt?.method || 'get').toUpperCase(), url.slice(SP_HOSTS.na.length)) : undefined;
    if (a === 'down') throw new Error('Address unavailable: ' + url);
    if (a) { const text = JSON.stringify(a.json); return { getResponseCode: () => a.status, getContentText: () => text }; }
    const f = lm.file(url);
    if (!f) throw new Error('no network in tests: ' + url);
    return { getResponseCode: () => f.code, getBlob: () => blob(f.bytes), getContentText: () => f.bytes.toString('utf8') };
  } };
  ctx.Utilities.ungzip = (b: J) => blob(gunzipSync(b.bytes));
  ctx.lmGet_ = (n: string) => (tabs.has(n) ? JSON.parse(tabs.get(n)!) : null);
  ctx.lmPut_ = (n: string, o: J) => { tabs.set(n, JSON.stringify(o)); };
  ctx.lmDropTab_ = (n: string) => { o.dropped?.push(n); tabs.delete(n); };
  if (o.alerts) ctx.jobAlert_ = (job: string, msg: string) => { o.alerts!.push(job + ': ' + msg); };
  ctx.lmDropScratch_ = (b: string) => { for (const n of [...tabs.keys()]) if (n.indexOf('lmScr_' + b + '_') === 0) tabs.delete(n); };
}

/* ============================== 12a-3: Listings Items and Catalog ============================== */

/** A top-level piece of a .gs file, as the file has it: `function name(…) {` (or `var name = …`) down to its closing line. */
export function gsPiece(file: string, name: string): string {
  const lines = readFileSync(join(HERE, '..', 'apps-script', file), 'utf8').split(/\r?\n/);
  const i = lines.findIndex(l => l.startsWith('function ' + name + '(') || l.startsWith('var ' + name + ' '));
  assert.ok(i >= 0, file + ' has no ' + name);
  if (/^function .*\}\s*$/.test(lines[i]!) || /^var .*;\s*$/.test(lines[i]!)) return lines[i]!;   // one line
  const j = lines.findIndex((l, k) => k > i && /^\};?\s*$/.test(l));
  return lines.slice(i, j + 1).join('\n');
}

/** Amazon's Listings Items (searchListingsItems) and Catalog Items (searchCatalogItems by ASIN), per brand: `items` SKU →
 *  the listing, `cat` ASIN → the catalog entry; one not there is simply not in the answer. `fail` answers a call with a
 *  code instead (by its kind, brand, first SKU / ASIN and how many times that call came before; 429 four times = after
 *  limgSp_'s own three waits). `down`: no answer at all (the network). The .gs sandbox and Sellora (Amazon12) use the
 *  same; `calls` has every call, in order ('<brand> <L|C> <id> | <id> …'). */
export class LmReads {
  items: Record<string, Record<string, J>> = { SP: {}, CPC: {} };
  cat: Record<string, Record<string, J>> = { SP: {}, CPC: {} };
  fail: (kind: 'L' | 'C', brand: string, first: string, n: number) => number | undefined = () => undefined;
  down: (kind: 'L' | 'C', brand: string, first: string) => boolean = () => false;
  readonly calls: string[] = [];
  private readonly seen = new Map<string, number>();
  /** 12a-5: a code for the changed-listings question instead (by brand and page), e.g. 400 (Amazon will not take it). */
  changedFail: (brand: string, page: number) => number | undefined = () => undefined;
  /** 12a-5: the A+ documents per brand ({ k, name, status?, badges?, asins?, gone?, extra? }), `aplusPage` to a page of
   *  searchContentDocuments, a document's ASINs `asinPage` to a page of listContentDocumentAsinRelations; `aplusFail`
   *  answers with a code instead (D: the document list, by its page; A: a document's ASIN list, by its key and page; n: how
   *  many times that call came before). A document `gone`: its ASIN list answers 404. */
  aplus: Record<string, J[]> = { SP: [], CPC: [] };
  aplusPage = 2;
  asinPage = 3;
  aplusFail: (kind: 'D' | 'A', brand: string, what: string, n: number) => number | undefined = () => undefined;

  /** One SP call: { status, json }; 'down' (no answer); undefined when it is not one of these reads. */
  answer(brand: string, method: string, path: string): { status: number; json: J } | 'down' | undefined {
    if (method !== 'GET') return undefined;
    const q = path.indexOf('?'), base = q < 0 ? path : path.slice(0, q), query = q < 0 ? '' : path.slice(q + 1);
    const ap = this.aplusAnswer(brand, base, query);
    if (ap) return ap;
    const m = /^\/listings\/2021-08-01\/items\/([^/?]+)$/.exec(base);
    if (m && /(^|&)lastUpdatedAfter=/.test(query)) return this.changed(brand, m[1]!, query);
    const kind: 'L' | 'C' | null = m ? 'L' : base === '/catalog/2022-04-01/items' && /(^|&)identifiersType=ASIN(&|$)/.test(query) ? 'C' : null;
    if (!kind) return undefined;
    // the identifiers as sent: split on the commas between them, each one decoded (a SKU may hold an encoded comma)
    const raw = /(?:^|&)identifiers=([^&]*)/.exec(query)?.[1] ?? '', ids = raw.split(',').map(decodeURIComponent);
    this.calls.push(brand + ' ' + kind + ' ' + ids.join(' | '));
    if (m) assert.equal(m[1], 'SELLER' + brand, 'each brand reads with its own seller id');
    assert.match(query, /(^|&)marketplaceIds=ATVPDKIKX0DER(&|$)/);
    assert.ok(ids.length <= 20, 'at most 20 a call');
    if (this.down(kind, brand, ids[0]!)) return 'down';
    const key = brand + kind + ids[0], n = this.seen.get(key) ?? 0;
    this.seen.set(key, n + 1);
    const code = this.fail(kind, brand, ids[0]!, n);
    if (code) return { status: code, json: { errors: [{ code: code === 429 ? 'QuotaExceeded' : 'InternalFailure', message: 'stand-in ' + code }] } };
    const have = (kind === 'L' ? this.items[brand] : this.cat[brand]) ?? {};
    const items = ids.filter(i => have[i]).map(i => have[i]);
    return { status: 200, json: { numberOfResults: items.length, items } };
  }

  /** 12a-5: the listings changed after lastUpdatedAfter, the oldest change first, 20 a page (pageToken p<n>: from the n-th). */
  private changed(brand: string, seller: string, query: string): { status: number; json: J } {
    const get = (k: string) => { const v = new RegExp('(?:^|&)' + k + '=([^&]*)').exec(query)?.[1]; return v == null ? '' : decodeURIComponent(v); };
    const since = get('lastUpdatedAfter'), from = Number(get('pageToken').replace(/^p/, '') || 0);
    this.calls.push(brand + ' L changed since ' + since + (from ? ' from ' + from : ''));
    assert.equal(seller, 'SELLER' + brand, 'each brand reads with its own seller id');
    assert.match(query, /(^|&)marketplaceIds=ATVPDKIKX0DER(&|$)/);
    assert.equal([get('sortBy'), get('sortOrder'), get('pageSize'), get('includedData')].join(' '), 'lastUpdatedDate ASC 20 summaries,attributes,issues');
    const code = this.changedFail(brand, from / 20);
    if (code) return { status: code, json: { errors: [{ code: code === 400 ? 'InvalidInput' : 'InternalFailure', message: 'stand-in ' + code }] } };
    const upd = (it: J) => Date.parse(String(it.summaries?.[0]?.lastUpdatedDate ?? ''));
    const all = Object.values(this.items[brand] ?? {}).filter(it => upd(it) > Date.parse(since)).sort((p, r) => upd(p) - upd(r));
    const next = from + 20 < all.length ? 'p' + (from + 20) : '';
    return { status: 200, json: { numberOfResults: all.length, items: all.slice(from, from + 20), ...(next ? { pagination: { nextToken: next } } : {}) } };
  }

  /** 12a-5: searchContentDocuments and listContentDocumentAsinRelations (pageToken t<n>: from the n-th). */
  private aplusAnswer(brand: string, base: string, query: string): { status: number; json: J } | undefined {
    const tok = Number(/(?:^|&)pageToken=t(\d+)/.exec(query)?.[1] ?? 0);
    const fail = (kind: 'D' | 'A', what: string) => {
      const key = brand + kind + what, n = this.seen.get(key) ?? 0;
      this.seen.set(key, n + 1);
      const code = this.aplusFail(kind, brand, what, n);
      return code ? { status: code, json: { errors: [{ code: code === 429 ? 'QuotaExceeded' : code === 403 ? 'Unauthorized' : 'InternalFailure', message: 'stand-in ' + code }] } } : null;
    };
    if (base === '/aplus/2020-11-01/contentDocuments') {
      assert.match(query, /^marketplaceId=ATVPDKIKX0DER(&|$)/);
      this.calls.push(brand + ' D ' + tok);
      const f = fail('D', String(tok));
      if (f) return f;
      const docs = this.aplus[brand] ?? [], page = docs.slice(tok, tok + this.aplusPage);
      return { status: 200, json: {
        contentMetadataRecords: page.map(d => ({ contentReferenceKey: d.k, contentMetadata: { name: d.name, marketplaceId: 'ATVPDKIKX0DER', status: d.status ?? 'APPROVED',
          badgeSet: d.badges ?? ['STANDARD'], updateTime: '2026-12-01T10:00:00Z' }, ...(d.extra ?? {}) })),
        ...(tok + this.aplusPage < docs.length ? { nextPageToken: 't' + (tok + this.aplusPage) } : {}) } };
    }
    const m = /^\/aplus\/2020-11-01\/contentDocuments\/([^/?]+)\/asins$/.exec(base);
    if (!m) return undefined;
    const key = decodeURIComponent(m[1]!);
    assert.match(query, /^marketplaceId=ATVPDKIKX0DER(&|$)/);
    this.calls.push(brand + ' A ' + key + ' ' + tok);
    const f = fail('A', key + ' ' + tok);
    if (f) return f;
    const d = (this.aplus[brand] ?? []).find(y => y.k === key);
    if (!d || d.gone) return { status: 404, json: { errors: [{ code: 'NotFound', message: 'no such document' }] } };
    const asins: string[] = d.asins ?? [];
    return { status: 200, json: { asinMetadataSet: asins.slice(tok, tok + this.asinPage).map(a => ({ asin: a, title: 'Pillow ' + a })),
      ...(tok + this.asinPage < asins.length ? { nextPageToken: 't' + (tok + this.asinPage) } : {}) } };
  }
}

/** A listing as Searching Listings Items answers it (summaries, attributes, issues): `parent` makes it a variation child of
 *  that SKU, `big` makes its description and bullets as long as Amazon allows (so a scratch piece fills); `upd`: when it
 *  last changed (12a-5's light pass asks for the ones changed since a time). */
export function lmListing(s: string, a: string, o: { parent?: string; big?: boolean; issues?: J[]; upd?: string } = {}): J {
  const long = (c: string, n: number) => c.repeat(n);
  return {
    sku: s,
    summaries: [{ marketplaceId: 'ATVPDKIKX0DER', asin: a, productType: 'PILLOW', status: ['BUYABLE', 'DISCOVERABLE'], itemName: 'Pillow ' + s,
      createdDate: '2025-01-02T00:00:00Z', lastUpdatedDate: o.upd ?? '2026-12-01T00:00:00Z' }],
    attributes: {
      item_name: [{ value: 'Pillow ' + s, language_tag: 'en_US', marketplace_id: 'ATVPDKIKX0DER' }],
      bullet_point: o.big ? [1, 2, 3, 4, 5].map(i => ({ value: long(String(i), 600) })) : [{ value: 'Soft' }, { value: 'Washable' }],
      product_description: [{ value: o.big ? long('d', 2500) : 'A pillow.' }],
      generic_keyword: [{ value: 'pillow cushion' }],
      title_differentiation: [{ value: 'Square' }],
      color: [{ value: 'Blue', language_tag: 'en_US' }], size: [{ value: '18 x 18' }],
      material: [{ language_tag: 'en_US', marketplace_id: 'ATVPDKIKX0DER' }],                   // tags only: not "filled"
      care_instructions: [{ value: 'Machine wash' }],
      main_product_image_locator: [{ media_location: 'https://m.media-amazon.com/images/I/' + s + '-main.jpg' }],
      other_product_image_locator_1: [{ media_location: 'https://m.media-amazon.com/images/I/' + s + '-1.jpg' }],
      item_type_keyword: [{ value: 'bed-pillows' }],
      ...(o.parent ? { parentage_level: [{ value: 'child' }], child_parent_sku_relationship: [{ parent_sku: o.parent, child_relationship_type: 'variation' }],
        variation_theme: [{ name: 'COLOR' }] } : {}),
    },
    issues: o.issues ?? [{ code: '18027', severity: 'ERROR', message: 'Missing main image', attributeNames: ['main_product_image_locator'],
      enforcements: { actions: [{ action: 'SEARCH_SUPPRESSED' }], exemption: { status: 'NOT_EXEMPT' } } }],
  };
}

/** A catalog entry as Search Catalog Items answers it (summaries, images, relationships, attributes, classifications,
 *  salesRanks). `parents` / `kids`: its variation family. */
export function lmCatalog(a: string, o: { parents?: string[]; kids?: string[]; theme?: string } = {}): J {
  return {
    asin: a,
    summaries: [{ marketplaceId: 'ATVPDKIKX0DER', itemName: 'Pillow ' + a, brand: 'Ridhi', browseClassification: { displayName: 'Bed Pillows', classificationId: '3732341' } }],
    images: [{ marketplaceId: 'ATVPDKIKX0DER', images: [
      { variant: 'MAIN', link: 'https://m.media-amazon.com/images/I/' + a + '-s.jpg', width: 500, height: 500 },
      { variant: 'MAIN', link: 'https://m.media-amazon.com/images/I/' + a + '-l.jpg', width: 1500, height: 1500 },
      { variant: 'PT01', link: 'https://m.media-amazon.com/images/I/' + a + '-1.jpg', width: 1000, height: 800 }] }],
    relationships: [{ marketplaceId: 'ATVPDKIKX0DER', relationships: o.parents || o.kids ? [{ type: 'VARIATION', ...(o.parents ? { parentAsins: o.parents } : {}),
      ...(o.kids ? { childAsins: o.kids } : {}), variationTheme: { attributes: ['color', 'size'], theme: o.theme ?? 'COLOR/SIZE' } }] : [] }],
    attributes: { item_name: [{ value: 'Pillow ' + a }], color: [{ value: 'Blue' }], size: [{ value: '18 x 18' }], pattern: [{ language_tag: 'en_US' }] },
    classifications: [{ marketplaceId: 'ATVPDKIKX0DER', classifications: [{ displayName: 'Bed Pillows', classificationId: '3732341',
      parent: { displayName: 'Bedding', classificationId: '1063252', parent: { displayName: 'Home & Kitchen', classificationId: '1055398' } } }] }],
    salesRanks: [{ marketplaceId: 'ATVPDKIKX0DER',
      classificationRanks: [{ classificationId: '3732341', title: 'Bed Pillows', rank: 42 }, { classificationId: '1063252', title: 'Bedding', rank: 0 }],
      displayGroupRanks: [{ websiteDisplayGroup: 'home_garden_display_on_website', title: 'Home & Kitchen', rank: 1234 }] }],
  };
}

/** The All Listings report (L) for these [SKU, ASIN] rows: every one Active, DEFAULT (merchant) fulfilled. */
export function lmListText(rows: [string, string][]): string {
  return ['seller-sku\tasin1\tstatus\tquantity\tprice\tfulfillment-channel',
    ...rows.map(([s, a], i) => [s, a, 'Active', String(i + 1), '19.99', 'DEFAULT'].join('\t'))].join('\n') + '\n';
}

/** The Suppressed listings report (F) for these [SKU, reason, issue] rows, each changed on 7 Dec. */
export function lmSupText(rows: [string, string, string][]): string {
  return ['sku\treason\tissue description\tstatus change date', ...rows.map(r => [...r, '2026-12-07'].join('\t'))].join('\n') + '\n';
}

/** The FBA stock report (S) for these [SKU, ASIN, units available] rows. */
export function lmStockText(rows: [string, string, number][]): string {
  return ['sku\tfnsku\tasin\tproduct-name\tafn-fulfillable-quantity\tinv-age-0-to-90-days\tinv-age-91-to-180-days\testimated-storage-cost-next-month',
    ...rows.map(([s, a, q]) => [s, 'X' + a.slice(-9), a, 'Pillow ' + s, String(q), String(q), '0', '0.25'].join('\t'))].join('\n') + '\n';
}

/* ============================== the .gs and Sellora side by side ============================== */

/** lmTick's steps both ways, from the same LM_STATE, the same time and the same stand-in Amazon (LmReports: the reports,
 *  LmReads: Listings Items and Catalog): the .gs itself (sandbox) and Sellora's port. Each step runs the .gs first, then
 *  Sellora from the same moment; both must end at the same time (the same waits: 250 ms a Listings page, 600 ms a
 *  Catalog batch, limgSp_'s 429 waits). `same()`: LM_STATE, the scratch (R, K, A and the numbered L / C pieces) and every
 *  call to Amazon the same. `side`: Sellora runs as a side run. `full`: every scratch write fails on both sides.
 *  12a-4: `same()` also compares the caches (every tab of the .gs but its scratch, read through Sellora's naming: a side
 *  run's side_ copy) and the alerts; Sellora may keep a tab the .gs deleted (sellora.cache_doc has no delete), no other.
 *  `full` fails the cache writes too; `failTab(name, side)` fails one cache write, `slow` makes each take that long. */
export class LmBoth {
  readonly clock: Clock;
  readonly g: J;
  readonly tabs = new Map<string, string>();
  readonly gl = new LmReports();
  readonly gr = new LmReads();
  readonly amazon = new Amazon12();
  readonly t: ReturnType<typeof timers12>;
  readonly x: LmCtx;
  readonly gst: J;
  readonly ost: J;
  readonly gsAlerts: string[] = [];
  readonly ourAlerts: string[] = [];
  readonly dropped: string[] = [];
  full = false;
  slow = 0;
  failTab: (name: string, side: 'gs' | 'ours') => boolean = () => false;
  constructor(at: number, plan: LmReports['plan'] = { SP: {}, CPC: {} }, o: { side?: boolean; reads?: (r: LmReads) => void } = {}) {
    this.clock = new Clock(at);
    this.g = gsLm({ now: this.clock.now });
    gsLmAmazon(this.g, this.gl, this.tabs, { reads: this.gr, sleep: ms => { this.clock.t += ms; }, alerts: this.gsAlerts, dropped: this.dropped });
    const put = this.g.lmPut_;
    this.g.lmPut_ = (n: string, v: J) => {
      if (this.full) throw new Error('stand-in: the sheet is full');
      if (!/^lm(Scr|ApScr)_/.test(n)) { if (this.failTab(n, 'gs')) throw new Error('stand-in: could not write ' + n); this.clock.t += this.slow; }
      return put(n, v);
    };
    this.gl.plan = plan;
    this.amazon.lm.plan = this.gl.plan;
    o.reads?.(this.gr);
    o.reads?.(this.amazon.reads);
    this.t = timers12({ clock: this.clock, amazon: this.amazon });
    const scratch = this.t.services.scratch!, append = scratch.append.bind(scratch);
    scratch.append = async (job, name, obj) => { if (this.full) throw new Error('stand-in: the sheet is full'); return append(job, name, obj); };
    const docs = this.t.services.cacheDocs!, write = docs.write.bind(docs);
    docs.write = async (store, name, obj, meta) => {
      if (this.full) throw new Error('stand-in: the sheet is full');
      const n = name.replace(/^side_/, '');
      if (this.failTab(n, 'ours')) throw new Error('stand-in: could not write ' + n);
      this.clock.t += this.slow;
      return write(store, name, obj, meta);
    };
    this.x = lmCtx(this.t.deps(!!o.side));
    const alert = this.x.d.alert;
    this.x.d.alert = async (job, msg) => { this.ourAlerts.push(job + ': ' + msg); return alert(job, msg); };
    this.gst = { run: this.g.lmPlanFull_('') };
    this.ost = JSON.parse(JSON.stringify(this.gst));
  }
  private async step(gs: (left: () => number) => void, ours: (left: () => number) => Promise<void>, budget = LM_BUDGET_MS): Promise<void> {
    const t0 = this.clock.t, left = () => budget - (this.clock.t - t0);
    gs(left);
    const gsEnd = this.clock.t;
    this.clock.t = t0;
    await ours(left);
    assert.equal(this.clock.t - t0, gsEnd - t0, 'the same waits on both sides');
  }
  reports(b: Brand, budget?: number) {
    return this.step(l => { this.g.setBrand_(b); this.g.lmReports_(this.gst, b, this.gst.run.B[b], l); },
      l => lmReports_(this.x, this.ost, b, this.ost.run.B[b], l), budget);
  }
  skuList(b: Brand) {
    return this.step(() => { this.g.setBrand_(b); this.g.lmSkuList_(this.gst, b, this.gst.run.B[b]); }, () => lmSkuList_(this.x, this.ost, b, this.ost.run.B[b]));
  }
  items(b: Brand, budget?: number) {
    return this.step(l => { this.g.setBrand_(b); this.g.lmItems_(this.gst, b, this.gst.run.B[b], l); },
      l => lmItems_(this.x, this.ost, b, this.ost.run.B[b], l), budget);
  }
  catalog(b: Brand, budget?: number) {
    return this.step(l => { this.g.setBrand_(b); this.g.lmCatalogStep_(this.gst, b, this.gst.run.B[b], l); },
      l => lmCatalogStep_(this.x, this.ost, b, this.ost.run.B[b], l), budget);
  }
  /** lmWrite_ of brand b (12a-4). */
  write(b: Brand, budget?: number) {
    return this.step(l => { this.g.setBrand_(b); this.g.lmWrite_(this.gst, b, this.gst.run.B[b], l); },
      l => lmWrite_(this.x, this.ost, b, this.ost.run.B[b], l), budget);
  }
  /** lmFinishFull_ (12a-4). */
  finish() { return this.step(() => this.g.lmFinishFull_(this.gst), () => lmFinishFull_(this.x, this.ost)); }
  /** One tick of the full pass (lmFullStep_): each brand as far as the time allows, then lmFinishFull_ once none is busy. */
  tick(budget?: number) { return this.step(l => this.g.lmFullStep_(this.gst, l), l => lmFullStep_(this.x, this.ost, l), budget); }
  /** A new full pass on both sides, as lmTick_ starts one (the scratch dropped, lmPlanFull_); `plan`: its reports. */
  async again(plan?: LmReports['plan']): Promise<void> {
    if (plan) { this.gl.plan = plan; this.amazon.lm.plan = plan; }
    for (const b of LM_BRANDS) { this.g.lmDropScratch_(b); await lmDropScratch_(this.x, b); }
    this.gst.run = this.g.lmPlanFull_('');
    this.ost.run = JSON.parse(JSON.stringify(this.gst.run));
  }
  /** lmLight_ (12a-5). */
  light(budget?: number) { return this.step(l => this.g.lmLight_(this.gst, l), l => lmLight_(this.x, this.ost, l), budget); }
  /** The A+ read of `today` started on both sides, as lmTick_ starts it (its scratch dropped, lmAplusPlan_). */
  async aplusStart(today: string): Promise<void> {
    for (const b of LM_BRANDS) { this.tabs.delete(lmAplusScr_(b)); await lmDropScr_(this.x, lmAplusScr_(b)); }
    this.gst.ap = this.g.lmAplusPlan_(today);
    this.ost.ap = JSON.parse(JSON.stringify(this.gst.ap));
  }
  /** One tick of the A+ read (lmAplusStep_, 12a-5). */
  aplus(budget?: number) { return this.step(l => this.g.lmAplusStep_(this.gst, l), l => lmAplusStep_(this.x, this.ost, l), budget); }
  /** Amazon's Listings and Catalog, changed the same way for both sides. */
  reads(f: (r: LmReads) => void): void { f(this.gr); f(this.amazon.reads); }
  gsTab(n: string): J { return this.tabs.has(n) ? JSON.parse(this.tabs.get(n)!) : null; }
  /** Sellora's scratch, as the .gs's tabs: { name: value } for R, K, A and each numbered L / C piece of both brands. */
  async ourScratch(): Promise<Record<string, J>> {
    const out: Record<string, J> = {};
    for (const b of ['SP', 'CPC']) {
      for (const k of ['R', 'K', 'A']) { const v = await lmScrGet_(this.x, lmScr_(b, k)); if (v !== null) out[lmScr_(b, k)] = v; }
      for (const k of ['L', 'C']) for (const [n, v] of await lmScrAll_(this.x, lmScr_(b, k))) out[lmScr_(b, k) + '_' + n] = v;
      const ap = await lmScrGet_(this.x, lmAplusScr_(b));
      if (ap !== null) out[lmAplusScr_(b)] = ap;
    }
    return out;
  }
  gsScratch(): Record<string, J> {
    const out: Record<string, J> = {};
    for (const [n, v] of this.tabs) if (n.startsWith('lmScr_') || n.startsWith('lmApScr_')) out[n] = JSON.parse(v);
    return out;
  }
  /** Both sides the same: LM_STATE (as given and as saved), the scratch, Amazon's calls; the caches and the alerts. */
  async same(): Promise<void> {
    same(this.ost, this.gst);
    const saved = (await this.t.services.props!.getProperty(this.x.d.nm.state('LM_STATE'))) ?? null;
    same(saved ? JSON.parse(saved) : null, this.g.props.has('LM_STATE') ? JSON.parse(this.g.props.get('LM_STATE')) : null);
    const sort = (o: Record<string, J>) => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
    same(sort(await this.ourScratch()), sort(this.gsScratch()));
    same(this.amazon.lm.calls, this.gl.calls);
    same(this.amazon.reads.calls, this.gr.calls);
    const names = [...this.tabs.keys()].filter(n => !/^lm(Scr|ApScr)_/.test(n)).sort();
    for (const n of names) same([n, await cacheRead_(this.x.d, n)], [n, this.gsTab(n)]);
    const ours = new Set((await this.t.services.cacheDocs!.list()).map(r => r.name.replace(/^side_/, '')).filter(n => /^lm/.test(n)));
    assert.deepEqual([...ours].filter(n => !names.includes(n) && !this.dropped.includes(n)), [], 'Sellora keeps only the tabs the .gs deleted');
    same(this.ourAlerts, this.gsAlerts);
  }
  xb(b: Brand): J { return this.ost.run.B[b]; }
}
