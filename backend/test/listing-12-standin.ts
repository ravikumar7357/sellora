/* BATCH 12a (Vishesh): the stand-ins for lmTick (ListingMatch.gs). Stand-ins only — no network, no real Amazon:
 *   timers12      the services (the clock, stores, runner and Amazon stand-in of my batch-13 file ads-13-standin.ts)
 *   gsLm          the old ListingMatch.gs itself (read-only copy) in a sandbox, with its own clock, Script Properties, time
 *                 zone and account: a port is checked against what the .gs gives on the same input
 *   lmStubs       the same stand-in steps for the .gs and for Sellora's parts (they record what ran, and do the same thing)
 *   withLmParts   lmTick's parts switched for a test (a part not built yet is null in LM_PARTS)
 *   LmReports     (12a-2) Amazon's three listing reports per brand, the same for the .gs sandbox (gsLmAmazon) and for
 *                 Sellora (Amazon12, my batch-13 Amazon13 that also knows them) */
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate } from '../src/core/gas/utilities.ts';
import { SP_HOSTS } from '../src/core/amazon/types.ts';
import { LM_PARTS, type LmParts } from '../src/modules/listing/timers/lm.ts';
import { Amazon13, Clock, asin, sku, timers13, type J } from './ads-13-standin.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LM_GS = readFileSync(join(HERE, '..', 'apps-script', 'ListingMatch.gs'), 'utf8');
/** InventoryAge.gs: ageCreate_ / agePoll_ (the FBA stock report), parseTsv_, pick_ — the .gs's lmAsk_ / lmCollect_ call them. */
export const INV_GS = readFileSync(join(HERE, '..', 'apps-script', 'InventoryAge.gs'), 'utf8');
/** SpApi.gs's num_ (agePoll_ uses it): the one line, as the .gs has it. */
const NUM_GS = /^function num_\(v\) \{.*\}$/m.exec(readFileSync(join(HERE, '..', 'apps-script', 'SpApi.gs'), 'utf8'))![0];

/** A time in India (the script's time zone): IST('12:30') = 8 Dec 2026 12:30 IST. */
export const IST = (hhmm: string, day = '2026-12-08'): number => Date.parse(day + 'T' + hhmm + ':00+05:30');

/** The services for lmTick: both brands' SP-API logins, the memory stores, a clock (default 8 Dec 2026 12:00 IST). */
export function timers12(o: { env?: Record<string, string>; clock?: Clock; amazon?: Amazon12 } = {}) {
  const amazon = o.amazon ?? new Amazon12();
  const t = timers13(amazon, { clock: o.clock ?? new Clock(IST('12:00')), ...(o.env ? { env: o.env } : {}) });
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

/** Amazon13 (my batch-13 stand-in) that also knows lmTick's reports (12a-2). */
export class Amazon12 extends Amazon13 {
  readonly lm = new LmReports();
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
      const a = this.lm.answer(brand, method, path, body);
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
 *  setBrand_'s ACTIVE_PREFIX; lmGet_ / lmPut_ on `tabs` (the cache book and its scratch tabs). */
export function gsLmAmazon(ctx: J, lm: LmReports, tabs: Map<string, string>): void {
  vm.runInContext(INV_GS, ctx);
  vm.runInContext(NUM_GS, ctx);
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
  ctx.UrlFetchApp = { fetch: (url: string) => {
    const f = lm.file(url);
    if (!f) throw new Error('no network in tests: ' + url);
    return { getResponseCode: () => f.code, getBlob: () => blob(f.bytes), getContentText: () => f.bytes.toString('utf8') };
  } };
  ctx.Utilities.ungzip = (b: J) => blob(gunzipSync(b.bytes));
  ctx.lmGet_ = (n: string) => (tabs.has(n) ? JSON.parse(tabs.get(n)!) : null);
  ctx.lmPut_ = (n: string, o: J) => { tabs.set(n, JSON.stringify(o)); };
  ctx.lmDropTab_ = (n: string) => { tabs.delete(n); };
  ctx.lmDropScratch_ = (b: string) => { for (const n of [...tabs.keys()]) if (n.indexOf('lmScr_' + b + '_') === 0) tabs.delete(n); };
}
