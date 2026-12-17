/* The stand-in Amazon, Apps Script and clock for the ads TIMER tests (batch 13, Vishesh). Not a test file itself. Its own
 * file (CLAUDE.md rule 16): nobody else's stand-in is changed; it borrows only the orders helpers of ads-standin.ts (batch 6,
 * also Vishesh's), unchanged.
 *
 *   Clock            a fake clock: now() and sleep(ms) (sleep moves the clock, it never waits). Starts 8 Dec 2026 05:30 in
 *                    India (00:00 UTC; 7 Dec 16:00 PT).
 *   Amazon13         Ads API v3 reports (create → status → the gzip file; Amazon's 425 "duplicate of : <id>" for the same
 *                    report asked twice), the Sponsored Products LISTS (POST /sp/…/list, two items a page), SP-API Sales &
 *                    Traffic reports (create → status → document → the gzip file: per ASIN for the sessions, BY DATE — the
 *                    Business Report, asinGranularity PARENT — for matchTick, 13c) and the old Apps Script (?cacheState,
 *                    ?cache=). Every request is kept in `calls`; anything it does not know fails the test. No network.
 *   timers13(amazon) a backend on the memory data provider (cache_doc, job_cursor, job_scratch, job_runs, leases in memory, on
 *                    the fake clock), the orders and catalog given, mail never sent (MAIL_OUT = 0; a transport that fails
 *                    the test if it is ever used). */
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices, type Services } from '../src/core/services.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import { ADS_HOSTS } from '../src/core/ads/login.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { MemoryCatalogStore, type CatalogRow } from '../src/core/db/catalog.ts';
import type { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { naming } from '../src/core/jobs/live.ts';
import { timerDeps, type TimerDeps } from '../src/modules/ads/timers/deps.ts';

export const T0 = Date.parse('2026-12-08T00:00:00Z');   // 05:30 in India; 7 Dec 16:00 PT
export const APPS = 'https://script.standin/macros/s/x/exec';
export const MIN = 60_000;
const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
  SP_ADS_CLIENT_ID: 'ads-SP', SP_ADS_CLIENT_SECRET: 's', SP_ADS_REFRESH_TOKEN: 'r',
  CPC_ADS_CLIENT_ID: 'ads-CPC', CPC_ADS_CLIENT_SECRET: 's', CPC_ADS_REFRESH_TOKEN: 'r',
  SP_ADS_PROFILE_ID: '111', CPC_ADS_PROFILE_ID: '222',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

export class Clock {
  t: number;
  constructor(t = T0) { this.t = t; }
  now = (): number => this.t;
  sleep = async (ms: number): Promise<void> => { this.t += Math.max(0, ms); };
  set(iso: string): void { this.t = Date.parse(iso); }
}

export interface Call { api: 'sp' | 'ads' | 'file' | 'apps'; method: string; path: string; brand: string; body?: J; accept?: string }
export interface AdsAsk { brand: string; name: string; type: string; timeUnit: string; start: string; end: string; id: string; columns: string[] }
export interface TrafficAsk { brand: string; start: string; end: string; id: string }
export interface TrafficPlan { status?: 'DONE' | 'FATAL' | 'IN_PROGRESS'; rows?: J[]; createStatus?: number }
export interface BizAsk { brand: string; start: string; end: string; id: string }

/** The brand's own ASIN / SKU / ids, so the two brands never mix. */
export const asin = (b: string, n = 1) => 'B0' + b.padEnd(3, '0') + String(n).padStart(5, '0');
export const sku = (b: string, n = 1) => 'SKU-' + b + '-' + n;

/** The rows a report of this kind holds, by default: one ASIN a day for the PPC reports, two ad groups (G1 running, G2 with a
 *  paused ad) for the ad-group report, two search terms (one too thin to keep), one target, one placement row. */
export function defaultAdsRows(a: AdsAsk): J[] {
  const b = a.brand, n = b === 'SP' ? 1 : 2;   // CPC's numbers are twice SP's
  const camp = { campaignId: b + '-C1', campaignName: b + ' camp 1' };
  const g1 = { ...camp, adGroupId: b + '-G1', adGroupName: b + ' group 1' }, g2 = { ...camp, adGroupId: b + '-G2', adGroupName: b + ' group 2' };
  if (a.type === 'spAdvertisedProduct' && a.timeUnit === 'DAILY') {
    // v2 (13b) asks for one more column, ad units, LAST
    const units = a.columns.includes('unitsSoldClicks30d') ? { unitsSoldClicks30d: 3 * n } : {};
    return [a.start, a.end].map(date => ({ date, advertisedAsin: asin(b), impressions: 100 * n, clicks: 10 * n, cost: 5.25 * n, purchases30d: n, sales30d: 20 * n, ...units }));
  }
  if (a.type === 'spAdvertisedProduct') {
    return [
      { ...g1, advertisedAsin: asin(b), advertisedSku: sku(b), impressions: 50 * n, clicks: 5 * n, cost: 2.5 * n, purchases30d: n, sales30d: 20 * n,
        purchasesSameSku30d: n, attributedSalesSameSku30d: 20 * n },
      { ...g2, advertisedAsin: asin(b, 2), advertisedSku: sku(b, 2), impressions: 10, clicks: 0, cost: 0, purchases30d: 0, sales30d: 0,
        purchasesSameSku30d: 0, attributedSalesSameSku30d: 0 },
    ];
  }
  if (a.type === 'spSearchTerm') {
    return [
      { ...g1, searchTerm: 'soft pillow', keyword: 'pillow', matchType: 'BROAD', impressions: 30, clicks: 4 * n, cost: 3, purchases30d: 1, sales30d: 20 },
      { ...g1, searchTerm: 'thin', keyword: 'pillow', matchType: 'BROAD', impressions: 5, clicks: 1, cost: 0.75, purchases30d: 0, sales30d: 0 },
    ];
  }
  if (a.type === 'spTargeting') return [{ ...g1, keyword: 'pillow', targeting: 'pillow', matchType: 'BROAD', impressions: 30, clicks: 4, cost: 3, purchases30d: 1, sales30d: 20 }];
  if (a.type === 'spCampaigns') {
    return [{ ...camp, date: a.end, placementClassification: 'Top of Search on-Amazon', impressions: 20, clicks: 2 * n, cost: 1.5, purchases30d: 0, sales30d: 0 }];
  }
  return [];
}

/** A Business Report by date (matchTick): one row a day from start to end; CPC's numbers twice SP's. */
export function defaultBizRows(a: Omit<BizAsk, 'id'>): J[] {
  const n = a.brand === 'SP' ? 1 : 2, out: J[] = [];
  for (let t = Date.parse(a.start + 'T00:00:00Z'); t <= Date.parse(a.end + 'T00:00:00Z'); t += 86400000) {
    out.push({ date: new Date(t).toISOString().slice(0, 10),
      salesByDate: { orderedProductSales: { amount: 100.5 * n, currencyCode: 'USD' }, unitsOrdered: 5 * n, totalOrderItems: 4 * n,
        orderedProductSalesB2B: { amount: 10 * n, currencyCode: 'USD' }, unitsOrderedB2B: n, totalOrderItemsB2B: n },
      trafficByDate: { sessions: 50 * n, pageViews: 70 * n } });
  }
  return out;
}

/** The Sponsored Products lists, per brand: G1's ad, group and campaign running; G2's ad paused. entTick's lists (13d:
 *  keywords, targets, the four kinds of negative) are empty unless a test sets them. */
export type Lists = { productAds: J[]; adGroups: J[]; campaigns: J[] } & Partial<Record<'keywords' | 'targets' | 'negativeKeywords'
  | 'campaignNegativeKeywords' | 'negativeTargets' | 'campaignNegativeTargets', J[]>>;
/** The key each list's items come back under (Amazon's own names). */
const LIST_KEY: Record<string, string> = { targets: 'targetingClauses', negativeTargets: 'negativeTargetingClauses',
  campaignNegativeTargets: 'campaignNegativeTargetingClauses' };
export function defaultLists(b: string): Lists {
  return {
    productAds: [{ adGroupId: b + '-G1', sku: sku(b), state: 'ENABLED' }, { adGroupId: b + '-G2', sku: sku(b, 2), state: 'PAUSED' },
      { adGroupId: b + '-G9', sku: 'OLD', state: 'ARCHIVED' }],
    adGroups: [{ adGroupId: b + '-G1', state: 'ENABLED' }, { adGroupId: b + '-G2', state: 'ENABLED' }],
    campaigns: [{ campaignId: b + '-C1', state: 'ENABLED' }],
  };
}

export class Amazon13 {
  readonly calls: Call[] = [];
  readonly adsAsked: AdsAsk[] = [];
  readonly trafficAsked: TrafficAsk[] = [];
  readonly bizAsked: BizAsk[] = [];
  /** An Ads report's status at each check (n = how many times it was checked before): COMPLETED unless this says otherwise. */
  adsStatus: (a: AdsAsk, n: number) => 'COMPLETED' | 'PENDING' | 'PROCESSING' | 'FAILED' = () => 'COMPLETED';
  adsRows: (a: AdsAsk) => J[] = defaultAdsRows;
  /** An Ads report request answered with an error instead (status + JSON), or accepted with no reportId ('noId'). */
  adsCreate: (a: Omit<AdsAsk, 'id'>) => { status: number; json: J } | 'noId' | undefined = () => undefined;
  /** Reports whose download answers 500. */
  downloadFails: (a: AdsAsk) => boolean = () => false;
  lists: Record<string, Lists> = { SP: defaultLists('SP'), CPC: defaultLists('CPC') };
  /** Brands whose lists answer 500. */
  readonly listFails = new Set<string>();
  /** UI 5: each brand's portfolios for POST /portfolios/list (two a page, as the other lists), and brands whose portfolio
   *  list answers 500. A brand not set answers an empty list. */
  portfolios: Record<string, J[]> = {};
  readonly pfFails = new Set<string>();
  /** A Sales & Traffic report: DONE with one row per brand unless this says otherwise. */
  traffic: (a: Omit<TrafficAsk, 'id'>) => TrafficPlan = a => ({ rows: [{ childAsin: asin(a.brand), trafficByAsin: { sessions: 40, pageViews: 50, buyBoxPercentage: 90 } }] });
  /** A Business Report by date (matchTick): DONE with one row a day unless this says otherwise. */
  biz: (a: Omit<BizAsk, 'id'>) => TrafficPlan = a => ({ rows: defaultBizRows(a) });
  /** What the old Apps Script answers to ?cacheState (its NIGHTLY_STATE), and its caches for ?cache=. */
  appsState: J = { day: '2026-12-08', phase: 'done', finishedAt: '2026-12-08 05:20' };
  appsDown = false;
  readonly appsCaches: Record<string, J> = {};

  private readonly ads = new Map<string, { ask: AdsAsk; checks: number }>();
  private readonly byName = new Map<string, string>();
  private readonly sp = new Map<string, { ask: TrafficAsk; plan: TrafficPlan; byDate: boolean }>();
  private n = 0;

  /** The fetch every service uses. */
  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const body = typeof init.body === 'string' ? init.body : '';
    const h = (init.headers ?? {}) as Record<string, string>;
    const method = String(init.method ?? 'GET').toUpperCase();
    const res = (json: J, status = 200) => new Response(JSON.stringify(json), { status });
    if (url === LWA_URL) {
      const id = /client_id=([^&]+)/.exec(body)?.[1] ?? '';
      return res({ access_token: id.startsWith('ads-') ? 'atok-' + id.slice(4) : 'tok-' + id.replace('id-', '') });
    }
    if (url.startsWith(APPS)) {
      const u = new URL(url);
      this.calls.push({ api: 'apps', method, path: u.search.replace(/key=[^&]*/, 'key=…'), brand: '' });
      if (this.appsDown) return new Response('<html>Service unavailable</html>', { status: 503 });
      if (u.searchParams.get('key') !== 'k') return res({ ok: false, error: 'Unauthorized.' });
      if (u.searchParams.get('cacheState')) return res({ ok: true, state: this.appsState });
      const c = u.searchParams.get('cache');
      if (c) return res(this.appsCaches[c] ? { ok: true, name: c, data: this.appsCaches[c] } : { ok: false, error: 'nothing cached for "' + c + '" yet' });
      return res({ ok: false, error: 'unknown' });
    }
    const adsHost = (Object.values(ADS_HOSTS) as string[]).find(x => url.startsWith(x));
    if (adsHost) {
      const path = url.slice(adsHost.length), brand = String(h.Authorization ?? '').replace('Bearer atok-', '');
      const c: Call = { api: 'ads', method, path, brand, ...(body ? { body: JSON.parse(body) } : {}), ...(h.Accept ? { accept: h.Accept } : {}) };
      this.calls.push(c);
      assert.equal(h['Amazon-Advertising-API-Scope'], brand === 'SP' ? '111' : '222', 'the brand\'s own Ads profile');
      const a = this.adsAnswer(c);
      if (!a) throw new Error('the stand-in Amazon does not know ads ' + method + ' ' + path);
      return res(a.json, a.status ?? 200);
    }
    if (url.startsWith(SP_HOSTS.na)) {
      const path = url.slice(SP_HOSTS.na.length), brand = String(h['x-amz-access-token'] ?? '').replace('tok-', '');
      const c: Call = { api: 'sp', method, path, brand, ...(body ? { body: JSON.parse(body) } : {}) };
      this.calls.push(c);
      const a = this.spAnswer(c);
      if (!a) throw new Error('the stand-in Amazon does not know sp ' + method + ' ' + path);
      return res(a.json, a.status ?? 200);
    }
    const m = /^https:\/\/files\.standin\/(ads|sp)\/([^?]+)$/.exec(url);
    if (m) {
      this.calls.push({ api: 'file', method, path: m[1] + '/' + m[2], brand: '' });
      if (m[1] === 'ads' && this.downloadFails(this.ads.get(m[2]!)!.ask)) return new Response('boom', { status: 500 });
      const r = m[1] === 'sp' ? this.sp.get(m[2]!.replace(/^D/, ''))! : null;
      const rows = m[1] === 'ads' ? this.adsRows(this.ads.get(m[2]!)!.ask)
        : r!.byDate ? { salesAndTrafficByDate: r!.plan.rows ?? [] } : { salesAndTrafficByAsin: r!.plan.rows ?? [] };
      return new Response(gzipSync(JSON.stringify(rows)) as BodyInit, { status: 200 });
    }
    throw new Error('no network in tests: ' + url.split('?')[0]);
  };

  private adsAnswer(c: Call): { status?: number; json: J } | undefined {
    if (c.method === 'POST' && c.path === '/reporting/reports') {
      const b = c.body as J, cfg = b.configuration;
      const ask = { brand: c.brand, name: String(b.name), type: String(cfg.reportTypeId), timeUnit: String(cfg.timeUnit), start: String(b.startDate),
        end: String(b.endDate), columns: cfg.columns as string[] };
      const special = this.adsCreate(ask);
      if (special === 'noId') return { json: { status: 'PENDING' } };
      if (special) return special;
      const key = c.brand + ' ' + JSON.stringify(b), had = this.byName.get(key);
      // Amazon refuses an identical request while it still has the report, naming the one it has.
      if (had) return { status: 425, json: { code: '425', detail: 'The Request is a duplicate of : ' + had } };
      const id = '00000000-0000-4000-8000-' + String(++this.n).padStart(12, '0');
      this.byName.set(key, id);
      this.ads.set(id, { ask: { ...ask, id }, checks: 0 });
      this.adsAsked.push({ ...ask, id });
      return { json: { reportId: id, status: 'PENDING' } };
    }
    let m = /^\/reporting\/reports\/([^/?]+)$/.exec(c.path);
    if (c.method === 'GET' && m) {
      const r = this.ads.get(decodeURIComponent(m[1]!));
      if (!r) return { status: 404, json: { code: 'NOT_FOUND', detail: 'no report' } };
      const status = this.adsStatus(r.ask, r.checks++);
      return { json: { reportId: r.ask.id, status, ...(status === 'COMPLETED' ? { url: 'https://files.standin/ads/' + r.ask.id } : {}),
        ...(status === 'FAILED' ? { failureReason: 'stand-in failure' } : {}) } };
    }
    if (c.method === 'POST' && c.path === '/portfolios/list') {
      if (this.pfFails.has(c.brand)) return { status: 500, json: { code: 'INTERNAL_ERROR', details: 'boom' } };
      const all = this.portfolios[c.brand] ?? [], at = Number((c.body as J).nextToken ?? 0);
      return { json: { portfolios: all.slice(at, at + 2), totalResults: all.length, ...(at + 2 < all.length ? { nextToken: String(at + 2) } : {}) } };
    }
    m = /^\/sp\/(productAds|adGroups|campaigns|keywords|targets|negativeKeywords|campaignNegativeKeywords|negativeTargets|campaignNegativeTargets)\/list$/.exec(c.path);
    if (c.method === 'POST' && m) {
      const b = c.body as J, ent = b.includeExtendedDataFields === true;    // entTick (13d) asks per state, with extended data
      if (!ent) assert.deepEqual(b.stateFilter, { include: ['ENABLED', 'PAUSED', 'ARCHIVED'] });   // the nightly's ad letters
      if (this.listFails.has(c.brand)) return { status: 500, json: { code: 'INTERNAL_ERROR', details: 'boom' } };
      const all = (this.lists[c.brand]![m[1] as 'productAds'] ?? []).filter((x: J) => !ent || b.stateFilter.include.includes(x.state));
      const at = Number(b.nextToken ?? 0), key = LIST_KEY[m[1]!] ?? m[1]!;
      return { json: { [key]: all.slice(at, at + 2), ...(at + 2 < all.length ? { nextToken: String(at + 2) } : {}) } };
    }
    return undefined;
  }

  private spAnswer(c: Call): { status?: number; json: J } | undefined {
    if (c.method === 'POST' && c.path === '/reports/2021-06-30/reports') {
      const b = c.body as J;
      assert.equal(b.reportType, 'GET_SALES_AND_TRAFFIC_REPORT');
      const a = { brand: c.brand, start: String(b.dataStartTime).slice(0, 10), end: String(b.dataEndTime).slice(0, 10) };
      const byDate = b.reportOptions?.asinGranularity === 'PARENT';      // matchTick's Business Report by date
      const plan = byDate ? this.biz(a) : this.traffic(a);
      if (plan.createStatus) return { status: plan.createStatus, json: { errors: [{ code: 'QuotaExceeded', message: 'You exceeded your quota for the requested resource.' }] } };
      const id = 'T' + ++this.n;
      this.sp.set(id, { ask: { ...a, id }, plan, byDate });
      (byDate ? this.bizAsked : this.trafficAsked).push({ ...a, id });
      return { status: 202, json: { reportId: id } };
    }
    let m = /^\/reports\/2021-06-30\/reports\/([^/?]+)$/.exec(c.path);
    if (c.method === 'GET' && m) {
      const r = this.sp.get(m[1]!);
      if (!r) return { status: 404, json: { errors: [{ code: 'NotFound', message: 'no report' }] } };
      const st = r.plan.status ?? 'DONE';
      return { json: { reportId: m[1], processingStatus: st, ...(st === 'DONE' ? { reportDocumentId: 'D' + m[1] } : {}) } };
    }
    m = /^\/reports\/2021-06-30\/documents\/(D[^/?]+)$/.exec(c.path);
    if (c.method === 'GET' && m) return { json: { reportDocumentId: m[1], url: 'https://files.standin/sp/' + m[1], compressionAlgorithm: 'GZIP' } };
    return undefined;
  }
}

/** A mail transport that fails the test: with MAIL_OUT = 0 nothing may ever be sent. */
export const noMail = async (): Promise<void> => { throw new Error('a mail was SENT with MAIL_OUT=0'); };

export function timers13(amazon: Amazon13, o: { env?: Record<string, string>; clock?: Clock; orders?: MemoryOrdersStore | null;
  catalog?: CatalogRow[]; overrides?: Partial<Services> } = {}) {
  const clock = o.clock ?? new Clock();
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', DATA_PROVIDER: 'memory', APPS_SCRIPT_URL: APPS, MAIL_FROM: 'jobs@standin.test',
    ...CREDS, ...(o.env ?? {}) });
  const leases = new MemoryLeaseStore(clock.now);
  const jobLog = new MemoryJobRunLog();
  const logs: { o: J; msg: string }[] = [];
  const log = { info: (x: object, msg: string) => { logs.push({ o: x, msg }); }, warn: (x: object, msg: string) => { logs.push({ o: x, msg }); } };
  const services = createServices(config, {
    fetch: amazon.fetch, logger: { ...log, error: log.warn } as never, mailTransport: noMail,
    overrides: {
      sleep: clock.sleep, leases, jobLog,
      runner: new JobRunner({ log: jobLog, leases, now: () => new Date(clock.now()) }),
      catalog: new MemoryCatalogStore((o.catalog ?? []).map(r => ({ ...r }))),
      ...(o.orders !== undefined ? { orders: o.orders } : {}),
      ...(o.overrides ?? {}),
    },
  });
  const deps = (side: boolean): TimerDeps => timerDeps(services, naming(side), { log, now: clock.now });
  return { services, config, clock, leases, jobLog, logs, log, deps };
}

/** Every job_runs row, oldest first. */
export const runsOf = (jobLog: MemoryJobRunLog) => [...jobLog.runs.values()];
