/* AdsEntities.gs entTick — AMAZON'S OWN RECORD OF THE SPONSORED PRODUCTS SET-UP, read only (batch 13d, 8 Dec 2026),
 * translated line for line.
 *
 * Twice a day (07:00 and 19:00, script time zone) it reads, per brand, eight Ads lists — keywords, targets, the four kinds
 * of negative, campaigns, ad groups — into one cache, `adEntities` (the Ads store, "Sellora Ads Cache"):
 *   { v, at, err: { brand: message }, d: { SP: {…}, CPC: {…} } }, each brand { at, kw, tg, neg, cp, ag, n } (AdsEntities.gs
 *   header). Search Term Analysis needs the ids, bids and negatives the reports do not carry.
 * A brand that fails KEEPS its last good copy (marked stale: true), its error in err — never written as empty.
 * Every call is a POST to a /sp/…/list endpoint, which only reads. Its own lease ENT_LEASE (6 minutes) is the runner's lease
 * `job:ent`. It keeps no stored value: each run reads everything. No mail.
 *
 * PORTFOLIOS (UI 5, the Campaigns page, 17 Dec 2026 — Sellora's own, no Apps Script twin): adEntities does not keep a
 * campaign's portfolioId, and its shape must NOT change (parity compares it with Apps Script's). So the same run writes a
 * small cache of its own beside it, `adPortfolios` (the main store, as ?cache= reads it):
 *   { v, at, err: { brand: message }, d: { SP: { at, pf: { portfolioId: name }, cp: { campaignId: portfolioId }, end: { campaignId: 'YYYY-MM-DD' | '' } }, CPC: … } }
 * cp comes from the campaigns list adEntities already reads (a campaign with no portfolio is left out of cp); end from the same list
 * (26 Dec 2026): EVERY campaign on it with its end date, '' for none. The bulk file needs both for a campaign's own row, or Amazon takes
 * the campaign out of its portfolio, or its end date away (frontend/src/app/ads/search-terms.js, staCampRow). pf comes from ONE more
 * list a brand, POST /portfolios/list (Amazon Ads API v3, application/vnd.spPortfolio.v3+json, a read). A brand whose
 * campaigns or portfolio names fail keeps its last good copy (stale: true), its error in err — like adEntities, never
 * written empty. A portfolio failure never touches adEntities. Live run: `adPortfolios`; side run: `side_adPortfolios`
 * (the page reads either). Not in the timer's `writes`: the cache mirror never copies it (Apps Script has none). */
import type { JobResult } from '../../../core/jobs/runner.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { msgOf, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, nowStamp_, type TimerDeps } from './deps.ts';

export const ENT_JOB = 'ent';
export const ENT_HOURS = [7, 19];          // script time zone (India): after the nightly run, and again in the evening
export const ENT_BRANDS: Brand[] = ['SP', 'CPC'];
export const ENT_LIVE = ['ENABLED', 'PAUSED'];   // archived keywords and targets cannot be changed, so they are not kept
export const ENT_MAX_PAGES = 300;
// Each list: [path, media type (Accept and Content-Type), the key the items come back under].
export const ENT_LIST: Record<string, [string, string, string]> = {
  kw: ['/sp/keywords/list', 'application/vnd.spKeyword.v3+json', 'keywords'],
  tg: ['/sp/targets/list', 'application/vnd.spTargetingClause.v3+json', 'targetingClauses'],
  nk: ['/sp/negativeKeywords/list', 'application/vnd.spNegativeKeyword.v3+json', 'negativeKeywords'],
  cnk: ['/sp/campaignNegativeKeywords/list', 'application/vnd.spCampaignNegativeKeyword.v3+json', 'campaignNegativeKeywords'],
  nt: ['/sp/negativeTargets/list', 'application/vnd.spNegativeTargetingClause.v3+json', 'negativeTargetingClauses'],
  cnt: ['/sp/campaignNegativeTargets/list', 'application/vnd.spCampaignNegativeTargetingClause.v3+json', 'campaignNegativeTargetingClauses'],
  cp: ['/sp/campaigns/list', 'application/vnd.spCampaign.v3+json', 'campaigns'],
  ag: ['/sp/adGroups/list', 'application/vnd.spAdGroup.v3+json', 'adGroups'],
};
// The portfolio names (UI 5): Amazon Ads API v3 ListPortfolios. Not a Sponsored Products list (portfolios hold SP, SB and SD
// campaigns): no maxResults or state filter in its request (Amazon documents neither as needed), pages by nextToken.
export const PF_LIST: [string, string, string] = ['/portfolios/list', 'application/vnd.spPortfolio.v3+json', 'portfolios'];
export const PF_CACHE = 'adPortfolios';
// Auto targeting, as Amazon's list names it → as the reports (and Sellora) write it.
const ENT_AUTO: Record<string, string> = {
  QUERY_HIGH_REL_MATCHES: 'close-match', QUERY_BROAD_REL_MATCHES: 'loose-match',
  ASIN_SUBSTITUTE_RELATED: 'substitutes', ASIN_ACCESSORY_RELATED: 'complements',
};
// Manual targeting predicates → the word the reports use before ="…".
const ENT_PRED: Record<string, string> = {
  ASIN_SAME_AS: 'asin', ASIN_EXPANDED_FROM: 'asin-expanded', ASIN_CATEGORY_SAME_AS: 'category', ASIN_BRAND_SAME_AS: 'brand',
  ASIN_PRICE_LESS_THAN: 'price<', ASIN_PRICE_GREATER_THAN: 'price>', ASIN_PRICE_BETWEEN: 'price',
  ASIN_REVIEW_RATING_LESS_THAN: 'rating<', ASIN_REVIEW_RATING_GREATER_THAN: 'rating>', ASIN_REVIEW_RATING_BETWEEN: 'rating',
  ASIN_IS_PRIME_SHIPPING_ELIGIBLE: 'prime-shipping-eligible', ASIN_AGE_RANGE_SAME_AS: 'age-range', ASIN_GENRE_SAME_AS: 'genre',
};

/** One read of both brands (entTick → entRun_). Never two at once: the runner's lease (job:ent) is ENT_LEASE. */
export async function entTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const old: J = (await cacheRead_(d, 'adEntities')) || {};
  const out: J = { v: 1, at: nowStamp_(d), d: old.d || {}, err: {} };
  const oldPf: J = (await cacheRead_(d, PF_CACHE)) || {};
  const pf: J = { v: 1, at: out.at, d: oldPf.d || {}, err: {} };
  for (const b of ENT_BRANDS) {
    const cpPf: Record<string, string> = {}, cpEnd: Record<string, string> = {};
    let cpOk = false;
    try {
      out.d[b] = await entReadBrand_(d, b, cpPf, cpEnd);
      cpOk = true;
    } catch (e) {
      out.err[b] = msgOf(e).slice(0, 300);
      if (out.d[b]) out.d[b].stale = true;
    }
    // The portfolios: only with this run's campaigns (never names over an old campaign list); a failure keeps the last copy.
    try {
      if (!cpOk) throw new Error('campaigns not read: ' + out.err[b]);
      pf.d[b] = { at: out.at, pf: await pfNames_(d, b), cp: cpPf, end: cpEnd };
    } catch (e) {
      pf.err[b] = msgOf(e).slice(0, 300);
      if (pf.d[b]) pf.d[b].stale = true;
    }
  }
  await cacheWrite_(d, ENT_JOB, 'adEntities', out);
  await cacheWrite_(d, ENT_JOB, PF_CACHE, pf);
  const sum: J = { at: out.at, secs: Math.round((d.now() - t0) / 1000) };
  ENT_BRANDS.forEach(b => { sum[b] = out.err[b] ? 'FAILED: ' + out.err[b] : (out.d[b] || {}).n; });
  sum.portfolios = Object.fromEntries(ENT_BRANDS.map(b => [b, pf.err[b] ? 'FAILED: ' + pf.err[b] : pfCount_(pf.d[b])]));
  d.log.info({ side: d.nm.side, ...sum }, 'entTick: adEntities and adPortfolios written');
  const failedParts = ENT_BRANDS.flatMap(b => (out.err[b] ? [b + ' campaigns: ' + out.err[b]] : pf.err[b] ? [b + ' portfolios: ' + pf.err[b]] : []));
  return { rows: 1, details: { ...sum, wrote: ['adEntities', PF_CACHE] }, ...(failedParts.length ? { failedParts } : {}) };
}

/** One brand's portfolio names, { portfolioId: name }, every page. More than 300 pages: an error (never cut short). */
export async function pfNames_(d: TimerDeps, brand: Brand): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  let token: string | null = null, guard = 0;
  do {
    const body: J = token ? { nextToken: token } : {};
    const r: J = await d.ads.adsCall_<J>(brand, PF_LIST[0], 'post', body, await d.ads.adsProfileId_(brand), PF_LIST[1]);
    (r[PF_LIST[2]] || []).forEach((x: J) => { if (x && x.portfolioId != null && x.portfolioId !== '') out[String(x.portfolioId)] = String(x.name == null ? '' : x.name); });
    token = r.nextToken || null;
  } while (token && ++guard < ENT_MAX_PAGES);
  if (token) throw new Error(PF_LIST[0] + ' had more than ' + guard + ' pages — stopped, so the list is not cut short silently.');
  return out;
}

/** { pf: names, cp: campaigns in a portfolio, end: campaigns with an end date } of one brand's adPortfolios, for the run's summary. */
const pfCount_ = (x: J) => ({ pf: Object.keys((x || {}).pf || {}).length, cp: Object.keys((x || {}).cp || {}).length, end: Object.values((x || {}).end || {}).filter(Boolean).length });

/** Every page of one list for this brand. More than 300 pages: an error, so the list is never cut short silently. */
export async function entList_(d: TimerDeps, brand: Brand, k: string, states: string[]): Promise<J[]> {
  const L = ENT_LIST[k]!;
  let out: J[] = [], token: string | null = null, guard = 0;
  do {
    const body: J = { maxResults: 1000, stateFilter: { include: states }, includeExtendedDataFields: true };
    if (token) body.nextToken = token;
    const r: J = await d.ads.adsCall_<J>(brand, L[0], 'post', body, await d.ads.adsProfileId_(brand), L[1]);
    out = out.concat(r[L[2]] || []);
    token = r.nextToken || null;
  } while (token && ++guard < ENT_MAX_PAGES);
  if (token) throw new Error(L[0] + ' had more than ' + guard + ' pages — stopped, so the list is not cut short silently.');
  return out;
}

/** A target's expression written the way the reports write it. */
export function entExpr_(t: J): string {
  const ex: J[] = (t.resolvedExpression && t.resolvedExpression.length) ? t.resolvedExpression : (t.expression || []);
  return ex.map(p => {
    const type = String(p.type || '');
    if (ENT_AUTO[type]) return ENT_AUTO[type];
    const w = ENT_PRED[type] || type.toLowerCase();
    if (p.value == null || p.value === '') return w;
    let v = String(p.value);
    if (type === 'ASIN_SAME_AS' || type === 'ASIN_EXPANDED_FROM') v = v.toUpperCase();
    return /[<>]$/.test(w) ? w + v : w + '="' + v + '"';
  }).join(' ');
}

/** Apps Script's Date.parse: a date-time with no zone is read in the script's time zone (where its V8 runs); one with a
 *  zone, or a plain date (UTC), the same everywhere. 0 when it cannot be read (NaN || 0). */
export function scriptTimeMs_(s: string, tz: string): number {
  const t = String(s || '');
  if (!t) return 0;
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/);
  if (!m) return Date.parse(t) || 0;
  const asUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] || 0), +(m[7] || '0').padEnd(3, '0'));
  if (Number.isNaN(asUtc)) return 0;
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(asUtc));
  const g = (k: string) => Number(p.find(x => x.type === k)!.value);
  const offset = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(asUtc / 1000) * 1000;
  return asUtc - offset;
}

/** One brand: keywords, targets, the four kinds of negative, campaigns and ad groups. cpPf (UI 5), when given, is filled
 *  with each campaign's portfolioId from the same campaigns list ({ campaignId: portfolioId }, campaigns with one only): the
 *  answer itself stays exactly as Apps Script's. */
export async function entReadBrand_(d: TimerDeps, brand: Brand, cpPf?: Record<string, string>, cpEnd?: Record<string, string>): Promise<J> {
  const S = (v: unknown) => String(v == null ? '' : v);
  const N = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.round(x * 100) / 100 : null; };
  // When it was made: extendedData.creationDateTime (ISO), else a start date 'YYYY-MM-DD' / 'YYYYMMDD'; 0 when neither.
  const made = (x: J, start?: unknown) => {
    let t = scriptTimeMs_(((x || {}).extendedData || {}).creationDateTime || '', d.tz);
    if (!t && start) { const s = String(start).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'); t = Date.parse(s + 'T00:00:00Z') || 0; }
    return t;
  };
  const kw = (await entList_(d, brand, 'kw', ENT_LIVE)).map(x =>
    [S(x.keywordId), S(x.adGroupId), S(x.campaignId), S(x.keywordText), S(x.matchType), N(x.bid), S(x.state), made(x)]);
  const tg = (await entList_(d, brand, 'tg', ENT_LIVE)).map(x =>
    [S(x.targetId), S(x.adGroupId), S(x.campaignId), entExpr_(x), N(x.bid), S(x.state), made(x)]);
  const neg: J[] = [];
  (await entList_(d, brand, 'nk', ['ENABLED'])).forEach(x => { neg.push(['ag', S(x.keywordId), S(x.campaignId), S(x.adGroupId), S(x.keywordText), S(x.matchType)]); });
  (await entList_(d, brand, 'cnk', ['ENABLED'])).forEach(x => { neg.push(['cp', S(x.keywordId), S(x.campaignId), '', S(x.keywordText), S(x.matchType)]); });
  (await entList_(d, brand, 'nt', ['ENABLED'])).forEach(x => { neg.push(['ag', S(x.targetId), S(x.campaignId), S(x.adGroupId), entExpr_(x), 'ASIN']); });
  (await entList_(d, brand, 'cnt', ['ENABLED'])).forEach(x => { neg.push(['cp', S(x.targetId), S(x.campaignId), '', entExpr_(x), 'ASIN']); });
  const cp: J = {};
  (await entList_(d, brand, 'cp', ENT_LIVE)).forEach(x => {
    const db = x.dynamicBidding || {}, pct: Record<string, number> = { PLACEMENT_TOP: 0, PLACEMENT_REST_OF_SEARCH: 0, PLACEMENT_PRODUCT_PAGE: 0 };
    (db.placementBidding || []).forEach((p: J) => { if (p && p.placement in pct) pct[p.placement] = Number(p.percentage) || 0; });
    cp[S(x.campaignId)] = [S(x.name), S(x.state), N((x.budget || {}).budget), S(db.strategy),
      pct.PLACEMENT_TOP, pct.PLACEMENT_REST_OF_SEARCH, pct.PLACEMENT_PRODUCT_PAGE, S(x.targetingType), made(x, x.startDate)];
    if (cpPf && x.portfolioId != null && x.portfolioId !== '') cpPf[S(x.campaignId)] = S(x.portfolioId);
    if (cpEnd) cpEnd[S(x.campaignId)] = S(x.endDate).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  });
  const ag: J = {};
  (await entList_(d, brand, 'ag', ENT_LIVE)).forEach(x => { ag[S(x.adGroupId)] = [S(x.campaignId), S(x.name), N(x.defaultBid), S(x.state)]; });
  return { at: nowStamp_(d), kw, tg, neg, cp, ag,
    n: { kw: kw.length, tg: tg.length, neg: neg.length, cp: Object.keys(cp).length, ag: Object.keys(ag).length } };
}

/** entStatus, in one line, from the cache. */
export function entSummary(c: J): string {
  if (!c || !c.at) return 'no adEntities yet';
  return 'adEntities written ' + c.at + ' · ' + ENT_BRANDS.map(b => {
    const x = (c.d || {})[b];
    return b + ' ' + (x ? JSON.stringify(x.n) + ' read ' + x.at + (x.stale ? ' STALE' : '') : 'none') + ((c.err || {})[b] ? ' error: ' + c.err[b] : '');
  }).join(' · ');
}
