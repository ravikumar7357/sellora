/* SearchTerms.gs — the nightly's "wide" ad reports and the ad on/off letters, translated line for line (batch 13, 8 Dec 2026).
 *
 *   adsWideCreate_(kind)   asks for one 30-day Sponsored Products report: st = spSearchTerm (what shoppers typed), tgt =
 *                          spTargeting (our keywords / targets), ag = spAdvertisedProduct by campaign + ad group, plc =
 *                          spCampaigns with campaignPlacement (where the ad was shown, DAILY). Asking = a READ
 *                          (core/amazon/writes.ts ADS_REPORT_TYPES_READ).
 *   adsWideRows_(id)       downloads a finished one (the link is Amazon's own storage, fetched plain, as Apps Script does)
 *   adsWideFold*_          one row per (ad group, term) / (ad group, target) / (ad group, ASIN, SKU) / placement
 *   adStateAll_()          IS THIS PRODUCT'S AD RUNNING? Reads the product-ad, ad-group and campaign LISTS (POST …/list: reads,
 *                          ADS_KNOWN_READS) and writes one letter on each adGroup-cache row (`st`). READ ONLY at Amazon.
 * The routes that used these by hand (agNow:ask, agNow:get, adState:build) were retired in batch 6; the nightly calls them. */
import { urlFetch } from '../../../core/gas/url-fetch.ts';
import { ungzip } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { catalogParents_ } from '../../inventory/age.ts';
import { adsAsk_, ppcStatus_ } from '../ppc.ts';
import { msgOf, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, nowStamp_, type TimerDeps } from './deps.ts';

export const ADS_WIDE_CFG: Record<string, { reportTypeId: string; groupBy: string[]; columns: string[]; timeUnit?: string }> = {
  st: {
    reportTypeId: 'spSearchTerm', groupBy: ['searchTerm'],
    columns: ['searchTerm', 'keyword', 'matchType', 'campaignId', 'campaignName',
      'adGroupId', 'adGroupName', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
  },
  tgt: {
    reportTypeId: 'spTargeting', groupBy: ['targeting'],
    columns: ['keyword', 'targeting', 'matchType', 'campaignId', 'campaignName',
      'adGroupId', 'adGroupName', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
  },
  ag: {
    reportTypeId: 'spAdvertisedProduct', groupBy: ['advertiser'],
    columns: ['advertisedAsin', 'advertisedSku', 'campaignId', 'campaignName',
      'adGroupId', 'adGroupName', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d',
      'purchasesSameSku30d', 'attributedSalesSameSku30d'],
  },
  // Placement is the CAMPAIGN report with campaignPlacement in groupBy (spCampaignPlacement does not exist).
  plc: {
    reportTypeId: 'spCampaigns', groupBy: ['campaign', 'campaignPlacement'],
    columns: ['date', 'campaignId', 'campaignName', 'placementClassification',
      'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
    timeUnit: 'DAILY',
  },
};

/** Ask for one of them. SUMMARY (one row per term / target over the window) unless the report needs a day on every row. */
export async function adsWideCreate_(d: TimerDeps, brand: Brand, kind: string, startDate: unknown, endDate: unknown): Promise<J> {
  const cfg = ADS_WIDE_CFG[kind];
  if (!cfg) return { ok: false, error: 'Unknown report kind "' + kind + '".' };
  const s = String(startDate || '').slice(0, 10), e = String(endDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) {
    return { ok: false, error: 'start and end must be yyyy-MM-dd.' };
  }
  const days = Math.round((new Date(e + 'T00:00:00Z').getTime() - new Date(s + 'T00:00:00Z').getTime()) / 86400000) + 1;
  if (days > 31) return { ok: false, error: 'Range is ' + days + ' days; the Ads API allows at most 31.' };
  const body = {
    name: kind + '-' + brand + '-' + s + '-to-' + e,
    startDate: s, endDate: e,
    configuration: {
      adProduct: 'SPONSORED_PRODUCTS',
      groupBy: cfg.groupBy, columns: cfg.columns, reportTypeId: cfg.reportTypeId,
      timeUnit: cfg.timeUnit || 'SUMMARY', format: 'GZIP_JSON',
    },
  };
  return adsAsk_(d, brand, body, { brand, kind, start: s, end: e });
}

/** Download a finished report and hand back its raw rows. */
export async function adsWideRows_(d: TimerDeps, brand: Brand, id: unknown): Promise<J[]> {
  const s = await ppcStatus_(d, brand, id);
  if (!s.ok || !s.ready || !s.url) throw new Error('Report is not ready (' + (s.status || '?') + ').');
  const resp = await urlFetch(s.url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  let text: string;
  try { text = ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString(); }
  catch { text = resp.getContentText(); }
  return JSON.parse(text || '[]') || [];
}

export const wNum_ = (v: unknown) => Number(v) || 0;
export const wStr_ = (v: unknown) => String(v == null ? '' : v).trim();
export const wMoney_ = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

/** Clicks a term needs before "it did not convert" means anything. */
export const ST_MIN_CLICKS = 3;

/** Search terms, one row per (ad group, term). Terms with no order and fewer than ST_MIN_CLICKS clicks are DROPPED (counted). */
export function adsWideFoldSt_(rows: J[]): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  let dropped = 0;
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const term = wStr_(x.searchTerm); if (!term) continue;
    const ag = wStr_(x.adGroupId), cid = wStr_(x.campaignId);
    if (ag && !names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + term.toLowerCase();
    const b = out[k] || (out[k] = { t: term, ag: ag, cid: cid,
      kw: wStr_(x.keyword), mt: wStr_(x.matchType), i: 0, c: 0, sp: 0, o: 0, s: 0 });
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases30d); b.s += wNum_(x.sales30d);
  }
  const list: J[] = [];
  let dropSpend = 0;
  Object.keys(out).forEach(k => {
    const b = out[k];
    if (!(b.o > 0) && b.c < ST_MIN_CLICKS) { dropped++; dropSpend += b.sp; return; }
    b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); list.push(b);
  });
  return { rows: list, dropped: dropped, dropSpend: wMoney_(dropSpend), minClicks: ST_MIN_CLICKS, names: names };
}

/** The targets we added, one row per (ad group, target, match type). Kept even at zero clicks. */
export function adsWideFoldTgt_(rows: J[]): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const target = wStr_(x.keyword) || wStr_(x.targeting); if (!target) continue;
    const ag = wStr_(x.adGroupId), cid = wStr_(x.campaignId);
    if (ag && !names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + target.toLowerCase() + '|' + wStr_(x.matchType).toLowerCase();
    const b = out[k] || (out[k] = { t: target, ag: ag, cid: cid,
      mt: wStr_(x.matchType), i: 0, c: 0, sp: 0, o: 0, s: 0 });
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases30d); b.s += wNum_(x.sales30d);
  }
  const list: J[] = [];
  Object.keys(out).forEach(k => { const b = out[k]; b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); list.push(b); });
  return { rows: list, names: names };
}

/** adGroupId → the ASINs advertised in it, an ASIN → parent lookup (the brand's catalog), and one row per (ad group, ASIN,
 *  SKU) with its figures. A row never shown in the window (no impressions, no spend) is left out. */
export async function adsWideFoldAg_(d: TimerDeps, brand: Brand, rows: J[]): Promise<J> {
  let parents: Record<string, string> = {};
  try { parents = (await catalogParents_(d, brand)) || {}; } catch { parents = {}; }   // no catalog → blank
  const groups: Record<string, J> = {}, parentOf: Record<string, string> = {}, out: Record<string, J> = {}, names: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i], ag = wStr_(x.adGroupId), a = wStr_(x.advertisedAsin).toUpperCase();
    if (!ag || !a) continue;
    const e = groups[ag] || (groups[ag] = { n: wStr_(x.adGroupName), cn: wStr_(x.campaignName), a: [] });
    if (e.a.indexOf(a) < 0) e.a.push(a);
    const sku = wStr_(x.advertisedSku);
    if (sku && parents[sku] && !parentOf[a]) parentOf[a] = parents[sku]!;
    const cid = wStr_(x.campaignId);
    if (!names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + a + '|' + sku;
    const b = out[k] || (out[k] = { ag: ag, cid: cid, a: a, sku: sku, i: 0, c: 0, sp: 0, o: 0, s: 0, oo: 0, os: 0 });
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases30d); b.s += wNum_(x.sales30d);
    // OWN sales: what was bought of THIS SKU after the click.
    b.oo += wNum_(x.purchasesSameSku30d); b.os += wNum_(x.attributedSalesSameSku30d);
  }
  const list: J[] = [];
  Object.keys(out).forEach(k => {
    const b = out[k];
    if (!(b.i > 0) && !(b.sp > 0)) return;
    b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); b.os = wMoney_(b.os); list.push(b);
  });
  return { groups: groups, parent: parentOf, rows: list, names: names };
}

/** Placement: per day and per placement [impr, clicks, cost, orders, sales]; "misallocation" = the spend of a campaign ×
 *  placement that took clicks and returned no order over the whole window; the 300 worst. */
export function adsWideFoldPlc_(rows: J[]): J {
  const byDate: Record<string, Record<string, number[]>> = {}, byPlace: Record<string, number[]> = {}, cell: Record<string, J> = {};
  const blank = () => [0, 0, 0, 0, 0];
  const add = (t: number[], x: J) => {
    t[0]! += wNum_(x.impressions); t[1]! += wNum_(x.clicks); t[2]! += wNum_(x.cost);
    t[3]! += wNum_(x.purchases30d); t[4]! += wNum_(x.sales30d);
  };
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const p = wStr_(x.placementClassification) || 'Unknown';
    const day = wStr_(x.date).slice(0, 10);
    if (day) {
      const dd = byDate[day] || (byDate[day] = {});
      add(dd[p] || (dd[p] = blank()), x);
    }
    add(byPlace[p] || (byPlace[p] = blank()), x);
    const ck = wStr_(x.campaignId) + '|' + p;
    const c = cell[ck] || (cell[ck] = { cn: wStr_(x.campaignName), p: p, t: blank() });
    add(c.t, x);
  }
  const mis: Record<string, number> = {}, worst: J[] = [];
  Object.keys(cell).forEach(k => {
    const c = cell[k], t = c.t;
    if (!(t[1] > 0) || t[3] > 0) return;
    mis[c.p] = wMoney_((mis[c.p] || 0) + t[2]);
    worst.push({ cn: c.cn, p: c.p, c: t[1], sp: wMoney_(t[2]) });
  });
  worst.sort((a, b) => b.sp - a.sp);
  const round = (m: Record<string, number[]>) => { Object.keys(m).forEach(k => {
    m[k]![2] = wMoney_(m[k]![2]); m[k]![4] = wMoney_(m[k]![4]); }); };
  round(byPlace);
  Object.keys(byDate).forEach(dd => { round(byDate[dd]!); });
  return { byDate: byDate, byPlace: byPlace, mis: mis, worst: worst.slice(0, 300) };
}

/* ---------------- is the ad running? (read-only) ---------------- */

const LIST_STATES = ['ENABLED', 'PAUSED', 'ARCHIVED'];

/** Every item of one Sponsored Products list (POST …/list, 1,000 a page, at most 200 pages). */
export async function adsListAll_(d: TimerDeps, brand: Brand, path: string, mime: string, key: string): Promise<J[]> {
  let out: J[] = [], token: string | null = null, guard = 0;
  do {
    const body: J = { maxResults: 1000, stateFilter: { include: LIST_STATES } };
    if (token) body.nextToken = token;
    const r: J = await d.ads.adsCall_<J>(brand, path, 'post', body, await d.ads.adsProfileId_(brand), mime);
    out = out.concat(r[key] || []);
    token = r.nextToken || null;
  } while (token && ++guard < 200);
  return out;
}

/** One brand's product ads ('adGroupId|sku'), ad groups and campaigns, each E / P / A (enabled, paused, archived). */
export async function adStateOf_(d: TimerDeps, brand: Brand): Promise<J> {
  const S = (v: unknown) => { const x = String(v || '').toUpperCase(); return x === 'ENABLED' ? 'E' : x === 'PAUSED' ? 'P' : x === 'ARCHIVED' ? 'A' : '?'; };
  const ad: Record<string, string> = {}, ag: Record<string, string> = {}, cp: Record<string, string> = {};
  (await adsListAll_(d, brand, '/sp/productAds/list', 'application/vnd.spProductAd.v3+json', 'productAds')).forEach(x => {
    const k = wStr_(x.adGroupId) + '|' + wStr_(x.sku);
    // The same SKU twice in one ad group: running if either copy runs.
    if (ad[k] !== 'E') ad[k] = S(x.state);
  });
  (await adsListAll_(d, brand, '/sp/adGroups/list', 'application/vnd.spAdGroup.v3+json', 'adGroups')).forEach(x => { ag[wStr_(x.adGroupId)] = S(x.state); });
  (await adsListAll_(d, brand, '/sp/campaigns/list', 'application/vnd.spCampaign.v3+json', 'campaigns')).forEach(x => { cp[wStr_(x.campaignId)] = S(x.state); });
  return { ad: ad, ag: ag, cp: cp, at: nowStamp_(d) };
}

/** Both brands' states, written as one letter (`st`) on each row of the adGroup cache: E running · a ad paused · g ad group
 *  paused · c campaign paused · A archived · ? not in Amazon's lists. A brand whose lists fail keeps the letters it had. */
export async function adStateAll_(d: TimerDeps, job: string): Promise<J> {
  const st: Record<string, J> = {}, out: Record<string, J> = {};
  for (const b of ['SP', 'CPC'] as Brand[]) {
    try {
      st[b] = await adStateOf_(d, b);
      out[b] = { ads: Object.keys(st[b].ad).length, adGroups: Object.keys(st[b].ag).length, campaigns: Object.keys(st[b].cp).length };
    } catch (e) { out[b] = { error: msgOf(e).slice(0, 300) }; }
  }
  const c = await cacheRead_(d, 'adGroup');
  if (!c || !c.d) return { ok: false, error: 'no adGroup cache to mark', brands: out };
  Object.keys(st).forEach(b => {
    const pack = c.d[b]; if (!pack || !pack.rows) return;
    const n: Record<string, number> = { E: 0, a: 0, g: 0, c: 0, A: 0, '?': 0 };
    pack.rows.forEach((r: J) => { r.st = adStateLetter_(st[b], r); n[r.st]!++; });
    pack.stAt = st[b].at;
    out[b].marked = n;
  });
  await cacheWrite_(d, job, 'adGroup', c);
  return { ok: true, brands: out };
}

export function adStateLetter_(s: J, r: J): string {
  const ad = s.ad[r.ag + '|' + r.sku], ag = s.ag[r.ag], cp = s.cp[r.cid];
  if (!ad || !ag || !cp) return '?';
  if (ad === 'A' || ag === 'A' || cp === 'A') return 'A';
  if (cp === 'P') return 'c';
  if (ag === 'P') return 'g';
  if (ad === 'P') return 'a';
  return ad === 'E' && ag === 'E' && cp === 'E' ? 'E' : '?';
}
