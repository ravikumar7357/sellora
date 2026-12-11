/* BATCH 12b–12d (Vansh): the stand-ins for apmTick, kwsTick and the house-style learning. Stand-ins only — no network, no
 * real Amazon, no real Claude. My own file (CLAUDE.md rule 16); it borrows the clock, the services and the base Amazon
 * stand-in of Vishesh's ads-13-standin.ts, unchanged.
 *   IST            a time in India (the script's time zone)
 *   Aplus12v       Amazon's getContentDocument, per brand and document: the same plan answers the .gs sandbox and Sellora
 *   Catalog12v     (12c) Amazon's catalogue search by keywords (searchCatalogItems), per search and page; catItem makes a
 *                  result as Amazon gives it
 *   Amazon12v      Amazon13 that also knows those calls (each call may take `latencyMs` on the fake clock), and the old
 *                  Apps Script's ?kwscout=status (12c: `kws` — any other ?kwscout= call fails the test)
 *   timers12v      the services: both brands' SP-API logins, the memory stores, a clock
 *   gsBox          old .gs files in a sandbox: their own clock (Date, Utilities.sleep moves it), Script Properties, the
 *                  Listing cache tabs (lmGet_ / lmPut_) and the main cache tabs (cacheRead_ / cacheWrite_) as maps,
 *                  LockService, ScriptApp's triggers, and limgSp_ (ListingImages.gs's own retry loop) on the same Amazon
 *                  plan: a port is checked against what the .gs gives on the same input */
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate } from '../src/core/gas/utilities.ts';
import { SP_HOSTS } from '../src/core/amazon/types.ts';
import { APPS, Amazon13, Clock, timers13, type J } from './ads-13-standin.ts';
import { AI_URL } from '../src/modules/listing/ai.ts';

/* ============================== a stand-in Claude (12d) ============================== */

/** The answer to one Messages request (its body): the JSON Claude would send, and its status. */
export type ClaudePlan = (body: J, n: number) => { status?: number; json: J } | undefined;
/** A Claude answer: the object as its text, the usage, the model. */
export const claudeSays = (obj: unknown, o: { model?: string; usage?: J; stop?: string } = {}): { json: J } => ({ json: {
  id: 'msg_1', type: 'message', role: 'assistant', model: o.model ?? 'claude-sonnet-5-5', stop_reason: o.stop ?? 'end_turn',
  usage: o.usage ?? { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  content: [{ type: 'text', text: JSON.stringify(obj) }] } });

const HERE = dirname(fileURLToPath(import.meta.url));
export const GS = (file: string): string => readFileSync(join(HERE, '..', 'apps-script', file), 'utf8');

/** A time in India (the script's time zone): IST('14:00') = 8 Dec 2026 14:00 IST. */
export const IST = (hhmm: string, day = '2026-12-08'): number => Date.parse(day + 'T' + hhmm + ':00+05:30');
export const MARKET = 'ATVPDKIKX0DER';

/** An SP-API answer of the stand-in: a status and its JSON. */
export interface SpReply { status: number; json: J }
/** One SP-API call as both sides record it. */
export const callLine = (brand: string, method: string, path: string) => brand + ' ' + method.toUpperCase() + ' ' + path;

/* ============================== A+ documents (12b) ============================== */

/** An A+ document as getContentDocument holds it. */
export const aplusDoc = (types: (string | null)[], sub = '', ct = 'EBC'): J =>
  ({ contentModuleList: types.map(t => (t == null ? null : { contentModuleType: t })), contentSubType: sub, contentType: ct });

/** What Amazon answers for one document: the document (200), a status (404, 429, 500 …), or nothing (404). `n` = how many
 *  times this brand's document was asked before. */
export type AplusPlan = (brand: string, key: string, n: number) => J | number | undefined;

export class Aplus12v {
  readonly asked = new Map<string, number>();
  readonly plan: AplusPlan;
  constructor(plan: AplusPlan) { this.plan = plan; }
  answer(brand: string, method: string, path: string): SpReply | undefined {
    const m = /^\/aplus\/2020-11-01\/contentDocuments\/([^/?]+)\?marketplaceId=([^&]+)&includedDataSet=CONTENTS$/.exec(path);
    if (!m || method.toUpperCase() !== 'GET') return undefined;
    const key = decodeURIComponent(m[1]!), k = brand + ' ' + key, n = this.asked.get(k) ?? 0;
    this.asked.set(k, n + 1);
    const a = this.plan(brand, key, n);
    if (a == null) return { status: 404, json: { errors: [{ code: 'NOT_FOUND', message: 'no such document' }] } };
    if (typeof a === 'number') return { status: a, json: { errors: [{ code: a === 429 ? 'QuotaExceeded' : 'InternalFailure', message: 'stand-in ' + a }] } };
    return { status: 200, json: { contentRecord: { contentReferenceKey: key, contentDocument: a } } };
  }
}

/* ============================== the catalogue search (12c) ============================== */

/** One search result, as searchCatalogItems gives it (summaries, attributes, salesRanks, productTypes). */
export function catItem(asin: string, o: { brand?: string; title?: string; rank?: number; cls?: number[]; bullets?: string[]; pt?: string; brandKey?: 'brandName' | 'brand' } = {}): J {
  const s: J = { marketplaceId: MARKET, itemName: o.title ?? '' };
  s[o.brandKey ?? 'brandName'] = o.brand ?? '';
  return {
    asin, summaries: [s],
    attributes: o.bullets ? { bullet_point: o.bullets.map(v => ({ value: v, language_tag: 'en_US', marketplace_id: MARKET })) } : {},
    salesRanks: [{ marketplaceId: MARKET, displayGroupRanks: o.rank ? [{ websiteDisplayGroup: 'home_garden_display_on_website', title: 'Home & Kitchen', rank: o.rank }] : [],
      classificationRanks: (o.cls ?? []).map(r => ({ classificationId: '1', title: 'Tablecloths', rank: r })) }],
    productTypes: o.pt ? [{ marketplaceId: MARKET, productType: o.pt }] : [],
  };
}

/** What Amazon answers for one page of a search: the page's results (an array; more pages follow while the search has
 *  them), a status (429, 500 …), or nothing (an empty answer). `n` = how many times this page was asked before. */
export type CatalogPlan = (q: string, page: number, n: number) => J[] | number | undefined;

export class Catalog12v {
  readonly asked = new Map<string, number>();
  readonly plan: CatalogPlan;
  /** Pages per search (a page past the last has no nextToken). */
  readonly pages: (q: string) => number;
  constructor(plan: CatalogPlan, pages: (q: string) => number = () => 1) { this.plan = plan; this.pages = pages; }
  answer(_brand: string, method: string, path: string): SpReply | undefined {
    const m = /^\/catalog\/2022-04-01\/items\?(.*)$/.exec(path);
    if (!m || method.toUpperCase() !== 'GET') return undefined;
    const u = new URLSearchParams(m[1]!), q = u.get('keywords') ?? '', token = u.get('pageToken') ?? '';
    if (!q) return undefined;
    const page = token ? Number(token.replace(/^p/, '')) : 0, k = q + ' ' + page, n = this.asked.get(k) ?? 0;
    this.asked.set(k, n + 1);
    const a = this.plan(q, page, n);
    if (typeof a === 'number') return { status: a, json: { errors: [{ code: a === 429 ? 'QuotaExceeded' : 'InvalidInput', message: 'stand-in ' + a }] } };
    const more = page + 1 < this.pages(q);
    return { status: 200, json: { numberOfResults: 99, items: a ?? [], ...(more ? { pagination: { nextToken: 'p' + (page + 1) } } : {}) } };
  }
}

/* ============================== Amazon and the services ============================== */

export class Amazon12v extends Amazon13 {
  aplus: Aplus12v = new Aplus12v(() => undefined);
  catalog: Catalog12v = new Catalog12v(() => undefined);
  /** What the old Apps Script answers to ?kwscout=status (its kwsStatus_). */
  kwsStatus: J = { ok: true, running: false, asked: 0, last: { ms: 1, at: '2026-12-07 03:10', by: 'weekly', types: 7, fail: 0, calls: 15 }, next: '2026-12-14 03:10', progress: null };
  /** What each SP-API call takes on the fake clock (0 = no time). */
  latencyMs = 0;
  clock: Clock | null = null;
  /** SP-API login broken: every call throws (the network is down). */
  down = false;
  /** 12d: the stand-in Claude (null = a call is an error), what each call takes on the clock, and the bodies sent. */
  claude: ClaudePlan | null = null;
  claudeMs = 0;
  readonly claudeSent: J[] = [];
  /** 12d: what the old Apps Script answers to ?ai=ask&task=style_get (its aiStyleGet_). */
  styleGet: J = { ok: true, style: { guides: {} }, learning: null };
  constructor() {
    super();
    const base13 = this.fetch;
    this.fetch = async (url, init) => {
      if (url.startsWith(SP_HOSTS.na)) {
        const path = url.slice(SP_HOSTS.na.length), h = ((init ?? {}).headers ?? {}) as Record<string, string>;
        const brand = String(h['x-amz-access-token'] ?? '').replace('tok-', ''), method = String((init ?? {}).method ?? 'GET').toUpperCase();
        if (this.down) throw new Error('stand-in: the network is down');
        const a = this.aplus.answer(brand, method, path) ?? this.catalog.answer(brand, method, path);
        if (a) {
          this.calls.push({ api: 'sp', method, path, brand });
          if (this.clock) this.clock.t += this.latencyMs;
          return new Response(JSON.stringify(a.json), { status: a.status });
        }
      }
      if (url === AI_URL) {
        const body = JSON.parse(String((init ?? {}).body));
        this.claudeSent.push(body);
        if (this.clock) this.clock.t += this.claudeMs;
        const r = this.claude?.(body, this.claudeSent.length);
        if (!r) throw new Error('the stand-in Claude has no answer');
        return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
      }
      if (url.startsWith(APPS) && new URL(url).searchParams.get('ai')) {
        const u = new URL(url), task = u.searchParams.get('task');
        this.calls.push({ api: 'apps', method: 'GET', path: u.search.replace(/key=[^&]*/, 'key=…'), brand: '' });
        if (u.searchParams.get('ai') !== 'ask' || task !== 'style_get') throw new Error('Apps Script was asked ?ai=' + u.searchParams.get('ai') + '&task=' + task + ': only style_get may be asked (learn_style would start a paid learning there)');
        if (this.appsDown) return new Response('<html>Service unavailable</html>', { status: 503 });
        return new Response(JSON.stringify(this.styleGet), { status: 200 });
      }
      if (url.startsWith(APPS) && new URL(url).searchParams.get('kwscout')) {
        const u = new URL(url), w = u.searchParams.get('kwscout');
        this.calls.push({ api: 'apps', method: 'GET', path: u.search.replace(/key=[^&]*/, 'key=…'), brand: '' });
        if (w !== 'status') throw new Error('Apps Script was asked ?kwscout=' + w + ': a side run must never start Apps Script\'s scout');
        if (this.appsDown) return new Response('<html>Service unavailable</html>', { status: 503 });
        return new Response(JSON.stringify(this.kwsStatus), { status: 200 });
      }
      return base13(url, init);
    };
  }
  /** The SP-API calls so far, as callLine gives them. */
  spLines(): string[] { return this.calls.filter(c => c.api === 'sp').map(c => callLine(c.brand, c.method, c.path)); }
}

/** The services for my timers: both brands' SP-API logins, the memory stores, a clock (default 8 Dec 2026 14:00 IST). */
export function timers12v(o: { env?: Record<string, string>; clock?: Clock; amazon?: Amazon12v } = {}) {
  const amazon = o.amazon ?? new Amazon12v(), clock = o.clock ?? new Clock(IST('14:00'));
  amazon.clock = clock;
  const t = timers13(amazon, { clock, ...(o.env ? { env: o.env } : {}) });
  return { ...t, amazon };
}

/* ============================== the .gs in a sandbox ============================== */

export interface GsBox {
  ctx: J;
  props: Map<string, string>;
  /** The Listing cache tabs (lmGet_ / lmPut_), as JSON text. */
  lm: Map<string, string>;
  /** The main cache tabs (cacheRead_ / cacheWrite_), as JSON text. */
  main: Map<string, string>;
  /** The SP-API calls it made, as callLine gives them. */
  calls: string[];
  /** ScriptApp's triggers: [handler, 'after 1000' | 'every 15 min' …]. */
  triggers: [string, string][];
  logs: string[];
}

/** Old .gs files in a sandbox, on `clock`. `sp` answers its SP-API calls (limgSp_: ListingImages.gs's own loop — a 429 is
 *  asked again 3 times, 1.5 s × try); each call takes `latencyMs` on the clock. */
export function gsBox(o: { files: string[]; clock: Clock; props?: Map<string, string>; lm?: Map<string, string>; main?: Map<string, string>;
  sp?: (brand: string, method: string, path: string) => SpReply | undefined; latencyMs?: number; tz?: string; down?: boolean;
  /** 12d: the stand-in Claude (UrlFetchApp to AI_URL), what each call takes on the clock, and the settings prop_ gives. */
  claude?: ClaudePlan; claudeMs?: number; env?: Record<string, string> }): GsBox {
  const clock = o.clock, RealDate = Date;
  const props = o.props ?? new Map<string, string>(), lm = o.lm ?? new Map<string, string>(), main = o.main ?? new Map<string, string>();
  const calls: string[] = [], triggers: [string, string][] = [], logs: string[] = [];
  class GsDate extends RealDate {
    constructor(...a: J[]) { super(...((a.length ? a : [clock.now()]) as [])); }
    static override now(): number { return clock.now(); }
  }
  const get = (m: Map<string, string>, name: string): J => { const s = m.get(name); if (s == null) return null; try { return JSON.parse(s); } catch { return null; } };
  const trigger = (fn: string) => {
    const t: J = { timeBased: () => t, everyMinutes: (n: number) => { t.when = 'every ' + n + ' min'; return t; }, everyHours: (n: number) => { t.when = 'every ' + n + ' h'; return t; },
      after: (ms: number) => { t.when = 'after ' + ms; return t; }, create: () => { triggers.push([fn, t.when]); return t; } };
    return t;
  };
  const ctx: J = {
    Date: GsDate, Math, JSON, String, Number, Object, Array, RegExp, isFinite, encodeURIComponent, decodeURIComponent, console,
    Logger: { log: (s: unknown) => { logs.push(String(s)); } },
    Utilities: { formatDate: (d: Date, z: string, f: string) => formatDate(new RealDate(d.getTime()), z, f), sleep: (ms: number) => { clock.t += Math.max(0, ms); } },
    Session: { getScriptTimeZone: () => o.tz ?? 'Asia/Kolkata' },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: unknown) => { props.set(k, String(v)); },
        deleteProperty: (k: string) => { props.delete(k); },
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t[0], __t: t })),
      deleteTrigger: (x: J) => { const i = triggers.indexOf(x.__t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (fn: string) => trigger(fn),
    },
    LM_BRANDS: ['SP', 'CPC'],
    lmGet_: (name: string) => get(lm, name),
    lmPut_: (name: string, obj: unknown) => { lm.set(name, JSON.stringify(obj)); },
    cacheRead_: (name: string) => get(main, name),
    cacheWrite_: (name: string, obj: unknown) => { main.set(name, JSON.stringify(obj)); },
    marketplaceId_: () => MARKET,
    prop_: (k: string) => String((o.env ?? {})[k] ?? props.get(k) ?? '').trim(),
  };
  let claudeN = 0;
  ctx.UrlFetchApp = {
    fetch: (url: string, opt: J) => {
      if (url !== AI_URL || !o.claude) throw new Error('the .gs sandbox has no network: ' + url);
      const r = o.claude(JSON.parse(opt.payload), ++claudeN);
      clock.t += o.claudeMs ?? 0;
      if (!r) throw new Error('the stand-in Claude has no answer');
      return { getResponseCode: () => r.status ?? 200, getContentText: () => JSON.stringify(r.json) };
    },
  };
  ctx.lmNow_ = () => formatDate(new RealDate(clock.now()), o.tz ?? 'Asia/Kolkata', 'yyyy-MM-dd HH:mm');
  ctx.ACTIVE_PREFIX = 'SP';
  ctx.setBrand_ = (b: string) => { ctx.ACTIVE_PREFIX = b; };
  // ListingImages.gs limgSp_, its loop word for word, on the stand-in's answers
  ctx.limgSp_ = (path: string, method?: string) => {
    for (let a = 0; a < 4; a++) {
      if (o.down) throw new Error('Address unavailable: ' + SP_HOSTS.na + path);
      const r = o.sp?.(ctx.ACTIVE_PREFIX, method || 'get', path);
      if (!r) throw new Error('the stand-in Amazon does not know sp ' + (method || 'get') + ' ' + path);
      calls.push(callLine(ctx.ACTIVE_PREFIX, method || 'get', path));
      clock.t += o.latencyMs ?? 0;
      if (r.status === 429 && a < 3) { ctx.Utilities.sleep(1500 * (a + 1)); continue; }
      return { code: r.status, body: JSON.parse(JSON.stringify(r.json)) };
    }
    return undefined;
  };
  vm.createContext(ctx);
  for (const f of o.files) vm.runInContext(GS(f), ctx, { filename: f });
  return { ctx, props, lm, main, calls, triggers, logs };
}

/** A map's JSON value, parsed (null = not there). */
export const tabOf = (m: Map<string, string>, name: string): J => { const s = m.get(name); return s == null ? null : JSON.parse(s); };
