/* WHAT AMAZON ITSELF SAYS ABOUT A NEW CAMPAIGN (31 Dec 2026, Vishesh), for the Campaign builder's Full way. NEW routes (no Apps Script ones). Two questions, asked only
 * when a person presses a button; nothing at Amazon changes, nothing is stored but the answer, in this server's memory for ASK_KEEP_S.
 *
 *   POST ?route=ads:bids   { brand, asins: [the products the ad group advertises], strat, list: [{ k: 'broad' | 'phrase' | 'exact', t }, { k: 'close' | 'loose' | 'subs' | 'comp' }] }
 *     → { ok, bids: [{ k, t, lo, mid, hi }], none: how many got no bid, at }             (lo, mid, hi: Amazon's three suggestions, in dollars)
 *
 *   POST ?route=ads:cats   { brand, asins }
 *     → { ok, cats: [{ id, t: its name, path: the names above it, n: how many products it has }], at }     (categories Amazon suggests for these products, to target)
 *
 * AT AMAZON: POST /sp/targets/bid/recommendations ("theme-based bid recommendations", Sponsored Products v3), for an ad group that does not exist yet
 * (BIDS_FOR_NEW_AD_GROUP): up to 50 products and 100 targets a question, keywords and automatic groups never in one question; and POST /sp/targets/categories/recommendations. Both are POSTs
 * that only ask, named in core/amazon/writes.ts. Their words come from public descriptions of the API (the python-amazon-ad-api library's, SellerSheet's, withone.ai's), read on 31 Dec 2026;
 * Amazon's own pages could not be opened, and the answers' form is NOT PROVEN with a real call. So nothing is guessed from an answer in another form: it says so, with the names of what came.
 *
 * Only for a signed-in person, as POST ai:plan: it asks Amazon in the account's name, never through the key alone. */
import { createHash } from 'node:crypto';
import type { Writer } from '../../core/auth/writer-of.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { AdsApi } from '../../core/ads/login.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';

// Amazon's JSON, read with care: every step of it may be missing.
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export interface AskDeps { ads: Pick<AdsApi, 'adsCall_' | 'adsProfileId_'>; cache: Pick<ScriptCache, 'get' | 'put'>; now: () => number }
export type BidKind = 'broad' | 'phrase' | 'exact' | 'close' | 'loose' | 'subs' | 'comp';
export interface AmazonBid { k: BidKind; t: string; lo: number; mid: number; hi: number }
export interface AmazonCat { id: string; t: string; path: string; n: number }
type No = { ok: false; error: string };

export const ASK_KEEP_S = 6 * 3600;
export const BID_PATH = '/sp/targets/bid/recommendations';
export const BID_MIME = 'application/vnd.spthemebasedbidrecommendation.v3+json';
export const BID_ASINS = 50, BID_TARGETS = 100, BID_ASK_MAX = 500;
export const CAT_PATH = '/sp/targets/categories/recommendations';
export const CAT_MIME = 'application/vnd.spproducttargeting.v3+json', CAT_ANSWER = 'application/vnd.spproducttargetingresponse.v3+json';
export const CAT_MAX = 80;
/** Sellora's names for what is bid on → Amazon's. */
export const BID_TYPES: Record<BidKind, string> = {
  broad: 'KEYWORD_BROAD_MATCH', phrase: 'KEYWORD_PHRASE_MATCH', exact: 'KEYWORD_EXACT_MATCH',
  close: 'CLOSE_MATCH', loose: 'LOOSE_MATCH', subs: 'SUBSTITUTES', comp: 'COMPLEMENTS',
};
const KINDS = Object.keys(BID_TYPES) as BidKind[];
const isAuto = (k: BidKind) => k === 'close' || k === 'loose' || k === 'subs' || k === 'comp';
const STRATEGIES = ['LEGACY_FOR_SALES', 'AUTO_FOR_SALES', 'MANUAL'];

/** The brand and the products of a question, or why there is none. */
export function askOf(p: Obj, who: Writer | null): { brand: Brand; asins: string[] } | No {
  if (!who?.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + (who?.why ?? 'no token sent') + ').' };
  const brand = str(p.brand).toUpperCase();
  if (brand !== 'SP' && brand !== 'CPC') return { ok: false, error: 'brand must be SP or CPC' };
  const asins = [...new Set(arr(p.asins).map(a => str(a).toUpperCase()).filter(a => /^B0[A-Z0-9]{8}$/.test(a)))].slice(0, BID_ASINS);
  if (!asins.length) return { ok: false, error: 'Add a product first: Amazon answers for the products the ad group advertises.' };
  return { brand, asins };
}

/** An error of Amazon's, in words for the page. */
export function askWhy(e: unknown): string {
  const m = String(e instanceof Error ? e.message : e), code = Number(/^Ads API (\d{3}) on /.exec(m)?.[1] ?? 0);
  if (code === 401 || code === 403) return 'Amazon does not let Sellora\'s login ask this (' + code + ').';
  if (code === 429) return 'Amazon asked us to slow down. Try again in a minute.';
  if (code === 400 || code === 422) return 'Amazon has no answer for these products and words (' + code + '): ' + m.replace(/^.*? :: /s, '').slice(0, 160);
  return 'Amazon did not answer: ' + m.slice(0, 200);
}

const askForm = (r: unknown): string => 'Amazon answered in a form Sellora does not know yet (' + (Object.keys(obj(r)).slice(0, 6).join(', ') || 'empty') + ').';

/** Amazon's answer → its bids, keyed type|text. Of several themes the one meant for sales counts (CONVERSION_OPPORTUNITIES), else the first. null: no answer in the form we know. */
export function bidsOf(r: unknown): Map<string, [number, number, number]> | null {
  const themes = arr(obj(r).bidRecommendations).map(obj);
  if (!Array.isArray(obj(r).bidRecommendations)) return null;
  const T = themes.find(t => str(t.theme) === 'CONVERSION_OPPORTUNITIES') ?? themes[0], out = new Map<string, [number, number, number]>();
  for (const x of arr(T?.bidRecommendationsForTargetingExpressions).map(obj)) {
    const e = obj(x.targetingExpression), v = arr(x.bidValues).map(b => Number(obj(b).suggestedBid)).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
    const mid = v[Math.floor((v.length - 1) / 2)], lo = v[0], hi = v[v.length - 1];
    if (str(e.type) && mid !== undefined && lo !== undefined && hi !== undefined) out.set(str(e.type) + '|' + str(e.value).toLowerCase(), [lo, mid, hi]);
  }
  return out;
}

/** Amazon's answer → its categories that can be targeted, in its order. null: no answer in the form we know. (Amazon names the same things in two ways: path / categoryPath.) */
export function catsOf(r: unknown): AmazonCat[] | null {
  const l = obj(r).categories, seen = new Set<string>();
  if (!Array.isArray(l)) return null;
  return l.map(obj).flatMap(c => {
    const id = str(c.id), t = str(c.name), path = str(c.path) || str(c.categoryPath), n = Number(c.asinCounts);
    if (!/^\d{1,20}$/.test(id) || !t || c.canBeTargeted === false || seen.has(id)) return [];
    seen.add(id);
    return [{ id, t: t.slice(0, 120), path: path.slice(0, 300), n: Number.isFinite(n) && n > 0 ? n : 0 }];
  }).slice(0, CAT_MAX);
}

export async function adsCats(d: AskDeps, p: Obj, who: Writer | null): Promise<{ ok: true; cats: AmazonCat[]; at: number } | No> {
  const q = askOf(p, who);
  if ('ok' in q) return q;
  const ck = 'adscats:' + createHash('sha256').update([q.brand, q.asins.join()].join(':')).digest('hex'), had = d.cache.get(ck);
  if (had) return { ok: true, cats: JSON.parse(had) as AmazonCat[], at: d.now() };
  try {
    const r = await d.ads.adsCall_(q.brand, CAT_PATH, 'post', { asins: q.asins, includeAncestor: true }, await d.ads.adsProfileId_(q.brand), CAT_ANSWER, CAT_MIME), cats = catsOf(r);
    if (!cats) return { ok: false, error: askForm(r) };
    try { d.cache.put(ck, JSON.stringify(cats), ASK_KEEP_S); } catch { /* too long to keep: asked again next time */ }
    return { ok: true, cats, at: d.now() };
  } catch (e) { return { ok: false, error: askWhy(e) }; }
}

export async function adsBids(d: AskDeps, p: Obj, who: Writer | null): Promise<{ ok: true; bids: AmazonBid[]; none: number; at: number } | No> {
  const q = askOf(p, who);
  if ('ok' in q) return q;
  const strat = STRATEGIES.includes(str(p.strat)) ? str(p.strat) : 'LEGACY_FOR_SALES', seen = new Set<string>(), list: { k: BidKind; t: string }[] = [];
  for (const x of arr(p.list).map(obj)) {
    const k = KINDS.find(y => y === x.k), t = k && !isAuto(k) ? str(x.t).toLowerCase().slice(0, 80) : '';
    if (!k || (!isAuto(k) && !t) || seen.has(k + '|' + t)) continue;
    seen.add(k + '|' + t);
    list.push({ k, t });
  }
  if (!list.length) return { ok: false, error: 'There is nothing to ask a bid for yet.' };
  if (list.length > BID_ASK_MAX) return { ok: false, error: 'Amazon is asked for ' + BID_ASK_MAX + ' bids at a time, and these are ' + list.length + '.' };
  const ck = 'adsbids:' + createHash('sha256').update([q.brand, strat, q.asins.join()].join(':')).digest('hex'), had = JSON.parse(d.cache.get(ck) ?? '{}') as Record<string, [number, number, number] | null>;
  const open = list.filter(x => !(x.k + '|' + x.t in had)), asks = [open.filter(x => isAuto(x.k)), open.filter(x => !isAuto(x.k))].flatMap(l => Array.from({ length: Math.ceil(l.length / BID_TARGETS) }, (_, i) => l.slice(i * BID_TARGETS, (i + 1) * BID_TARGETS)));
  try {
    const profile = asks.length ? await d.ads.adsProfileId_(q.brand) : '';
    for (const part of asks) {
      const r = await d.ads.adsCall_(q.brand, BID_PATH, 'post', { recommendationType: 'BIDS_FOR_NEW_AD_GROUP', asins: q.asins, bidding: { strategy: strat },
        targetingExpressions: part.map(x => ({ type: BID_TYPES[x.k], ...(x.t ? { value: x.t } : {}) })) }, profile, BID_MIME);
      const m = bidsOf(r);
      if (!m) return { ok: false, error: askForm(r) };
      for (const x of part) had[x.k + '|' + x.t] = m.get(BID_TYPES[x.k] + '|' + x.t) ?? (isAuto(x.k) ? [...m].find(([key]) => key.startsWith(BID_TYPES[x.k] + '|'))?.[1] : null) ?? null;
    }
  } catch (e) { return { ok: false, error: askWhy(e) }; }
  try { if (asks.length) d.cache.put(ck, JSON.stringify(had), ASK_KEEP_S); } catch { /* too long to keep: asked again next time */ }
  const bids = list.flatMap(x => { const v = had[x.k + '|' + x.t]; return v ? [{ k: x.k, t: x.t, lo: v[0], mid: v[1], hi: v[2] }] : []; });
  return { ok: true, bids, none: list.length - bids.length, at: d.now() };
}
