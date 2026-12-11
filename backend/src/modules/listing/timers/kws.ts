/* kwsTick — THE BESTSELLER KEYWORD SCOUT (batch 12c, Vansh; KeywordScout.gs, translated line for line).
 *
 * Once a week (and when a person presses "Run now" in Sellora → Listing Rules → Winning keywords → 🔎 Bestseller words),
 * for each of OUR product types (tablecloth, napkin, placemat, table runner, pillow cover, and any other product type
 * Sellora finds in our listings) it searches Amazon's catalogue by that product word (Catalog Items searchCatalogItems),
 * keeps the TOP KWS_TOP results by Best Seller Rank that are not ours, reads their titles and bullet points, and counts which
 * words and 2–3 word phrases those bestsellers use.
 *
 * WRITES ONE CACHE, "kwScout" (store main), read by the page through ?cache=kwScout. Its shape:
 *   { v: 1, at: 'yyyy-MM-dd HH:mm', ms, by: 'weekly' | 'run now', top: KWS_TOP, min: KWS_MIN_SHARE,
 *     types: { <type>: { q, pt, at, ms, n, scanned, ours, other, items: [{ a, b, r, t }], words: [{ w, n, r }], err } } }
 * A type whose search fails keeps what the last run found for it (its err says why) — a word is never made up.
 * READ-ONLY ON AMAZON: only GET searchCatalogItems, with Ridhi's login (the catalogue is the same for both brands), on the
 * read-only list (core/amazon/writes.ts). Nothing is ever sent to Amazon.
 * CALLS: per product type up to KWS_PAGES (3) pages of 20, KWS_GAP_MS (700 ms) between calls (Catalog Items allows 2 a
 * second); a 429 (after limgSp_'s own three tries) ends the tick and the run goes on at the next one. A tick works at most
 * KWS_BUDGET_MS (4.5 minutes) and remembers where it stopped (KWS_STATE).
 * WHEN: hourly; a tick starts a run when the last one finished KWS_EVERY_DAYS (7) days ago, or when Sellora asked
 * (kwscout:run → kwsAsk_, batch 12c-2).
 *
 * WHERE APPS SCRIPT KEPT IT → WHERE IT IS HERE (through the timer's naming, core/jobs/live.ts):
 *   Script Properties KWS_STATE, KWS_EXTRA      sellora.job_cursor (side run: side_KWS_STATE, side_KWS_EXTRA)
 *   tab kwScout (the nightly cache spreadsheet)  cache_doc, store main (side run: side_kwScout; its first run starts from
 *                                                the mirror's real kwScout, as Apps Script's starts from its last)
 *   LockService.getScriptLock()                  the runner's lease job:kws (7 minutes)
 * By hand: `sellora adsjobs kws [--until-done] [--reset] [--extra-paste]`; --reset = kwsNow (a run now), --extra-paste =
 * KWS_EXTRA pasted from Apps Script's Script Properties (a JSON list, at most KWS_MAX_TYPES).
 * THE ROUTES (12c-2): kwscout:run (kwsAsk_, "Run now") and kwscout:status (kwsStatus_), answers word for word. They use the
 * REAL names (KWS_STATE, KWS_EXTRA) always, as every route does. kwsKick (a one-off trigger 1 s later) is services.kick:
 * the scheduler runs job kws once, 1 s later, only with TIMERS=1 and kws live; otherwise nothing more happens here (the
 * hourly tick starts the asked run).
 * NOT PORTED: kwsInstall (the trigger: the scheduler), kwsStatusLog (the screen's summary). */
import type { Services } from '../../../core/services.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { NEEDS } from '../../../core/config/env.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { askAppsScript } from '../../../core/jobs/side-run.ts';
import type { AdsTimer } from '../../ads/timers/jobs.ts';
import { cacheRead_, cacheWrite_, stateGet, stateSave, type TimerDeps } from '../../ads/timers/deps.ts';
import type { J } from '../plumbing.ts';

export const KWS_JOB = 'kws';
export const KWS_TAB = 'kwScout';
export const KWS_STATE = 'KWS_STATE';
export const KWS_EXTRA = 'KWS_EXTRA';
export const KWS_TOP = 25;                    // bestsellers counted per product type (the top 20–30 by Best Seller Rank)
export const KWS_MIN_SHARE = 0.3;             // a word is kept when at least 30 % of them use it
export const KWS_PAGES = 3;                   // search pages per type (20 results each)
export const KWS_GAP_MS = 700;                // Catalog Items: 2 requests a second
export const KWS_BUDGET_MS = 4.5 * 60000;     // work per tick
export const KWS_EVERY_DAYS = 7;              // once a week
export const KWS_MAX_TYPES = 15;              // product types per run at most
export const KWS_MAX_WORDS = 200;             // words / phrases kept per type (most used first)
export const KWS_OURS = ['ridhi', 'whimsical corner', 'cpc', 'cotton print club'];
// Our product types, always scouted: [type, the search, Amazon's product type]
export const KWS_TYPES: [string, string, string][] = [['tablecloth', 'tablecloth', 'TABLECLOTH'], ['napkin', 'cloth napkins', 'NAPKIN'], ['placemat', 'placemats', 'PLACEMAT'],
  ['runner', 'table runner', 'TABLE_RUNNER'], ['pillow', 'pillow cover', 'PILLOW']];
export const KWS_STOP = ['a', 'an', 'and', 'the', 'for', 'with', 'of', 'to', 'in', 'on', 'by', 'from', 'your', 'our', 'this', 'that', 'these', 'those', 'is', 'are',
  'it', 'its', 'as', 'at', 'or', 'be', 'will', 'can', 'you', 'we', 'all', 'any', 'more', 'not', 'no', 'so', 'very', 'also', 'up', 'out', 'into', 'each', 'per',
  'x', 'than', 'but', 'if', 'has', 'have', 'was', 'been', 'their', 'they', 'them', 'my', 'us', 'which', 'when', 'what', 'while', 'about', 'over', 'under',
  'other', 'such', 'only', 'just', 'one', 'two', 'three', 'four', 'six', 'both', 'every', 'most', 'many', 'much', 'how', 'well', 'even', 'too', 'yet'];
export const KWS_LOW = ['perfect', 'great', 'ideal', 'best', 'quality', 'high', 'premium', 'new', 'nice', 'beautiful', 'beautifully', 'gift', 'gifts', 'idea', 'ideas',
  'make', 'makes', 'made', 'making', 'add', 'adds', 'adding', 'set', 'sets', 'pack', 'piece', 'pieces', 'pcs', 'pc', 'inch', 'inches', 'cm', 'size', 'sizes',
  'item', 'items', 'product', 'products', 'package', 'include', 'includes', 'included', 'brand', 'amazon', 'buy', 'order', 'satisfaction', 'guarantee',
  'guaranteed', 'customer', 'customers', 'service', 'look', 'looks', 'looking', 'feel', 'feels', 'use', 'uses', 'used', 'using', 'get', 'need', 'needs',
  'want', 'like', 'just', 'way', 'time', 'day', 'days', 'year', 'years', 'lot', 'lots', 'thing', 'things', 'any', 'other'];

const MIN = 60_000;
const DAY_MS = 864e5;

export const kwsState_ = (d: TimerDeps): Promise<J> => stateGet(d, KWS_STATE);
export const kwsSave_ = (d: TimerDeps, st: J) => stateSave(d, KWS_STATE, st);
export const kwsStamp_ = (d: Pick<TimerDeps, 'now' | 'tz'>, ms?: number): string => formatDate(new Date(ms || d.now()), d.tz, 'yyyy-MM-dd HH:mm');
/** KWS_EXTRA: the product types Sellora sent ([type, search, PT]); [] when not set or not JSON. */
export async function kwsExtra_(d: TimerDeps): Promise<J[]> {
  try { return JSON.parse((await d.props.getProperty(d.nm.state(KWS_EXTRA))) || '[]'); } catch { return []; }
}

/* ============================== word mining (pure) ============================== */
export function kwsNorm_(s: unknown): string {
  return String(s == null ? '' : s).toLowerCase().replace(/[‘’']/g, '').replace(/&/g, ' and ');
}
// A text → its parts (a phrase never crosses one) → each part's words.
export function kwsParts_(s: unknown): string[][] {
  return kwsNorm_(s).split(/[,.;:!?|()[\]{}/\\"–—•·]+|\s-\s|\s+-|-\s+/).map(p => p.split(/[^a-z0-9%]+/).filter(w => w)).filter(ws => ws.length);
}
// The brand names to take out, as word lists: the results' brands and ours.
export function kwsBrandLists_(brands: unknown[]): string[][] {
  const seen: Record<string, number> = {}, out: string[][] = [];
  (KWS_OURS as unknown[]).concat(brands || []).forEach(b => {
    const ws = kwsParts_(b).reduce((a: string[], p) => a.concat(p), []);
    const k = ws.join(' ');
    if (ws.length && !seen[k]) { seen[k] = 1; out.push(ws); }
  });
  return out;
}
/** items: [{ b: brand, t: title, bl: [bullets], r }] → [{ w, n, r }] — the words and 2–3 word phrases at least `min` (a
 *  share) of them use, most used first. Brand names (each brand of the items, ours), ASINs, numbers, joining and low-value
 *  words are never counted (a phrase holds no joining word and never begins or ends with a low-value one). */
export function kwsMine_(items: J[], opts?: J): J[] {
  opts = opts || {};
  const min = opts.min == null ? KWS_MIN_SHARE : opts.min;
  const stop: Record<string, number> = {}, low: Record<string, number> = {};
  KWS_STOP.forEach(w => { stop[w] = 1; });
  KWS_LOW.forEach(w => { low[w] = 1; });
  const brands = kwsBrandLists_((items || []).map(it => it.b).concat(opts.brands || []));
  const brandWord: Record<string, number> = {};
  brands.forEach(ws => { if (ws.length === 1 && ws[0]!.length >= 3) brandWord[ws[0]!] = 1; });
  const count: Record<string, number> = {}, best: Record<string, number> = {};
  (items || []).forEach(it => {
    const mine: Record<string, number> = {};
    const text = [it.t || ''].concat(it.bl || []);
    text.forEach((s: unknown) => {
      kwsParts_(s).forEach(ws => {
        // brand names out: a brand's words in a row (a one-word brand anywhere) end the run of words there
        const out = ws.map(() => false);
        brands.forEach(bw => {
          for (let i = 0; i + bw.length <= ws.length; i++) {
            let hit = true;
            for (let j = 0; j < bw.length; j++) if (ws[i + j] !== bw[j]) { hit = false; break; }
            if (hit) for (let j2 = 0; j2 < bw.length; j2++) out[i + j2] = true;
          }
        });
        const bad = ws.map((w, i) => out[i] || !!brandWord[w] || /\d/.test(w) || /^b0[a-z0-9]{8}$/.test(w) || w.length < 2);
        for (let i = 0; i < ws.length; i++) {
          for (let n = 1; n <= 3 && i + n <= ws.length; n++) {
            const g = ws.slice(i, i + n);
            let stopAt = false;
            for (let k = i; k < i + n; k++) if (bad[k]) { stopAt = true; break; }
            if (stopAt) break;
            if (g.some(w => stop[w]) || low[g[0]!] || low[g[n - 1]!]) continue;   // no joining word in it; never begins or ends with a low-value word
            if (n === 1 && (low[g[0]!] || g[0]!.length < 3)) continue;
            if (n > 1 && g.every(w => low[w] || stop[w])) continue;
            mine[g.join(' ')] = 1;
          }
        }
      });
    });
    Object.keys(mine).forEach(k => {
      count[k] = (count[k] || 0) + 1;
      if (it.r > 0 && (!best[k] || it.r < best[k]!)) best[k] = it.r;
    });
  });
  const total = (items || []).length;
  const need = Math.max(1, Math.ceil(min * total - 1e-9));
  return Object.keys(count).filter(k => count[k]! >= need)
    .sort((a, b) => count[b]! - count[a]! || a.split(' ').length - b.split(' ').length || (best[a] || 9e9) - (best[b] || 9e9) || (a < b ? -1 : 1))
    .slice(0, KWS_MAX_WORDS)
    .map(k => ({ w: k, n: count[k], r: best[k] || 0 }));
}

/* ============================== reading Amazon (GET only) ============================== */
// The rank that compares across results: the website display group's, else the best category rank. 0 = none.
export function kwsRankOf_(it: J): number {
  const sr = (it.salesRanks && it.salesRanks[0]) || {};
  let best = 0;
  (sr.displayGroupRanks || []).forEach((r: J) => { const n = Number(r.rank) || 0; if (n > 0 && (!best || n < best)) best = n; });
  if (best) return best;
  (sr.classificationRanks || []).forEach((r: J) => { const n = Number(r.rank) || 0; if (n > 0 && (!best || n < best)) best = n; });
  return best;
}
export function kwsBullets_(it: J): string[] {
  const a = it.attributes || {};
  return (a.bullet_point || []).map((b: J) => String((b && b.value) || '').slice(0, 500)).filter((s: string) => s).slice(0, 8);
}
export function kwsIsOurs_(brand: unknown, title: unknown): boolean {
  const b = ' ' + kwsParts_(brand || '').map(p => p.join(' ')).join(' ') + ' ';
  const t = ' ' + kwsParts_(String(title || '').split(/\s+/).slice(0, 4).join(' ')).map(p => p.join(' ')).join(' ') + ' ';
  return KWS_OURS.some(o => b.indexOf(' ' + o + ' ') >= 0 || t.indexOf(' ' + o + ' ') >= 0);
}
/** The search's path: page 1, then each nextToken. */
export const kwsPath_ = (d: Pick<TimerDeps, 'sp'>, q: string, token: string): string =>
  '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_('SP') + '&keywords=' + encodeURIComponent(q) + '&pageSize=20'
  + '&includedData=summaries,attributes,salesRanks,productTypes' + (token ? '&pageToken=' + encodeURIComponent(token) : '');

/** One product type: search, keep the top KWS_TOP by rank that are not ours (of its product type when enough are), mine
 *  their words. → { ok, calls, rec } or { ok: false, wait (429), err }. */
export async function kwsScoutType_(d: TimerDeps, _type: string, q: string, pt: string): Promise<J> {
  const items: J[] = [];
  let token = '', calls = 0;
  for (let page = 0; page < KWS_PAGES; page++) {
    const path = kwsPath_(d, q, token);
    if (calls) await d.sleep(KWS_GAP_MS);
    const r = await d.sp.limgSp_<J>('SP', path, 'get');
    calls++;
    if (r.code === 429) return { ok: false, wait: true, err: 'Amazon asked us to slow down' };
    if (r.code >= 300) {
      if (items.length) break;                           // keep the pages already read
      const e = (r.body && r.body.errors && r.body.errors[0]) || {};
      return { ok: false, err: 'search failed (' + r.code + (e.message ? ': ' + String(e.message).slice(0, 160) : '') + ')' };
    }
    (r.body.items || []).forEach((it: J) => { items.push(it); });
    token = (r.body.pagination && r.body.pagination.nextToken) || '';
    if (!token) break;
  }
  const scanned = items.length;
  let ours = 0;
  let rows: J[] = [];
  const seen: Record<string, number> = {};
  items.forEach(it => {
    if (!it.asin || seen[it.asin]) return;
    seen[it.asin] = 1;
    const s = (it.summaries && it.summaries[0]) || {};
    const brand = s.brandName || s.brand || '';
    const title = s.itemName || '';
    if (kwsIsOurs_(brand, title)) { ours++; return; }
    const rank = kwsRankOf_(it);
    if (!rank || !title) return;
    const types = (it.productTypes || []).map((x: J) => String((x && x.productType) || ''));
    rows.push({ a: it.asin, b: String(brand).slice(0, 60), r: rank, t: title, bl: kwsBullets_(it), pt: types[0] || '' });
  });
  // the same product type as ours when at least 10 are (a "napkin" search also finds napkin rings)
  const same = pt ? rows.filter(x => x.pt === pt) : [];
  let other = 0;
  if (same.length >= 10) { other = rows.length - same.length; rows = same; }
  rows.sort((a, b) => a.r - b.r);
  rows = rows.slice(0, KWS_TOP);
  const words = kwsMine_(rows);
  return { ok: true, calls: calls, rec: {
    q: q, pt: pt || '', at: kwsStamp_(d), ms: d.now(), n: rows.length, scanned: scanned, ours: ours, other: other,
    items: rows.map(x => ({ a: x.a, b: x.b, r: x.r, t: String(x.t).slice(0, 140) })), words: words, err: '' } };
}

/* ============================== the run ============================== */
// The product types of a run: ours always, then the ones Sellora sent ("type~search~PT"), at most KWS_MAX_TYPES.
export function kwsTypes_(extra: J[]): [string, string, string][] {
  const out: [string, string, string][] = [], seen: Record<string, number> = {};
  const add = (t: unknown, q: unknown, pt: unknown) => {
    const tt = String(t || '').toLowerCase().replace(/[^a-z0-9_ ]+/g, '').trim().slice(0, 40);
    const qq = String(q || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const pp = String(pt || '').toUpperCase().replace(/[^A-Z0-9_]+/g, '').slice(0, 60);
    if (!tt || !qq || seen[tt] || out.length >= KWS_MAX_TYPES) return;
    seen[tt] = 1; out.push([tt, qq, pp]);
  };
  KWS_TYPES.forEach(x => add(x[0], x[1], x[2]));
  (extra || []).forEach(x => add(x[0], x[1], x[2]));
  return out;
}
export function kwsParseTypes_(s: unknown): string[][] {
  return String(s || '').split(',').map(x => x.split('~')).filter(x => x.length >= 2);
}

/** kwsTick → kwsTickLocked_ (the script lock is the runner's lease job:kws). */
export async function kwsTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), left = () => KWS_BUDGET_MS - (d.now() - t0);
  const st = await kwsState_(d);
  if (!st.run) {
    const due = !st.last || !st.last.ms || d.now() - st.last.ms >= KWS_EVERY_DAYS * DAY_MS;
    if (!st.ask && !due) return { details: { note: 'nothing to do: the last run finished ' + (st.last && st.last.at) + ', the next is due ' + kwsNext_(d, st) } };
    const extra = await kwsExtra_(d);
    st.run = { by: st.ask ? 'run now' : 'weekly', started: d.now(), types: kwsTypes_(extra), i: 0, calls: 0, fail: 0, tries: 0 };
    st.ask = 0;
    await kwsSave_(d, st);
  }
  const run = st.run;
  // setBrand_('SP'): the catalogue is the same for both brands — Ridhi's credentials read it (kwsScoutType_ asks as 'SP')
  const cache: J = (await cacheRead_(d, KWS_TAB)) || {};
  cache.types = cache.types || {};
  let changed = false;
  while (run.i < run.types.length && left() > 45000) {
    const x = run.types[run.i];
    const res = await kwsScoutType_(d, x[0], x[1], x[2]);
    run.calls += res.calls || 1;
    if (res.wait) { run.note = 'Amazon asked us to slow down — going on at the next tick'; break; }
    if (!res.ok) {
      run.tries++;
      if (run.tries < 3) { run.note = x[0] + ': ' + res.err + ' — trying again at the next tick'; break; }
      const old = cache.types[x[0]] || { q: x[1], pt: x[2], items: [], words: [], n: 0 };
      old.err = res.err + ' (' + kwsStamp_(d) + ') — the last run\'s words kept';
      cache.types[x[0]] = old;                            // never invented: what the last run found stays
      run.fail++;
    } else cache.types[x[0]] = res.rec;
    changed = true;
    run.tries = 0; run.note = '';
    run.i++;
    await d.sleep(KWS_GAP_MS);
  }
  const done = run.i >= run.types.length;
  const wrote: string[] = [];
  if (changed || done) {
    if (done) {
      const keep: Record<string, number> = {};
      run.types.forEach((t: J) => { keep[t[0]] = 1; });
      Object.keys(cache.types).forEach(k => { if (!keep[k]) delete cache.types[k]; });   // a type no longer in our listings
      cache.v = 1; cache.at = kwsStamp_(d); cache.ms = d.now(); cache.by = run.by; cache.top = KWS_TOP; cache.min = KWS_MIN_SHARE;
      cache.partial = false;
    } else cache.partial = true;
    await cacheWrite_(d, KWS_JOB, KWS_TAB, cache);
    wrote.push(KWS_TAB);
  }
  const progress = { by: run.by, done: run.i, of: run.types.length, calls: run.calls, fail: run.fail, note: run.note || '' };
  if (done) {
    st.last = { ms: d.now(), at: kwsStamp_(d), by: run.by, types: run.types.length, fail: run.fail, calls: run.calls };
    st.run = null;
  }
  await kwsSave_(d, st);
  d.log.info({ side: d.nm.side, ...progress, finished: done }, 'kwsTick: ' + (done ? 'the scout run is finished' : 'the scout run goes on at the next tick'));
  return { rows: wrote.length, details: { wrote, ...progress, finished: done } };
}

/** When the next weekly run is due (kwsStatus_'s `next`): '' before the first run. */
export const kwsNext_ = (d: Pick<TimerDeps, 'now' | 'tz'>, st: J): string => (st.last && st.last.ms ? kwsStamp_(d, st.last.ms + KWS_EVERY_DAYS * DAY_MS) : '');

/* ============================== the routes (12c-2) ============================== */

/** ?kwscout=run — Sellora's "Run now": ask for a run (the product types it found in our listings with it); it starts
 *  within seconds. KWS_EXTRA is replaced only when the list has at least one entry ("type~search[~PT]", comma separated).
 *  kick = services.kick: Apps Script's kwsKick trigger 1 s on (a waiting one replaced); false = the hourly tick starts it. */
export async function kwsAsk_(d: TimerDeps, typesCsv: unknown, kick: (job: string, ms: number) => boolean): Promise<J> {
  const st = await kwsState_(d);
  const extra = kwsParseTypes_(typesCsv);
  if (extra.length) await d.props.setProperty(d.nm.state(KWS_EXTRA), JSON.stringify(extra.slice(0, KWS_MAX_TYPES)));
  if (!st.run) { st.ask = d.now(); await kwsSave_(d, st); }
  try { kick(KWS_JOB, 1000); } catch { /* the hourly tick starts it then */ }
  return kwsStatus_(d);
}

/** ?kwscout=status — where the scout is: { ok, running, asked, last, next, progress }. */
export async function kwsStatus_(d: TimerDeps): Promise<J> {
  const st = await kwsState_(d);
  const run = st.run || null;
  return { ok: true, running: !!run, asked: st.ask || 0, last: st.last || null,
    next: st.last && st.last.ms ? kwsStamp_(d, st.last.ms + KWS_EVERY_DAYS * DAY_MS) : '',
    progress: run ? { done: run.i, of: run.types.length, by: run.by, started: run.started, note: run.note || '' } : null };
}

/** kwsNow: a run now (the by-hand --reset; the tick follows it). A run already under way carries on (no reset). */
export async function kwsNow(d: TimerDeps): Promise<J> {
  const st = await kwsState_(d);
  if (st.run) return { reset: false, why: 'a run is under way (' + st.run.i + ' of ' + st.run.types.length + ' product types): it carries on' };
  st.ask = d.now();
  await kwsSave_(d, st);
  return { reset: true };
}

/** The input a by-hand --extra-paste reads (the pasted text, ended by Ctrl-D). Tests replace `read`. */
export const kwsPasteIn = {
  async read(): Promise<string> {
    let s = '';
    for await (const chunk of process.stdin) s += String(chunk);
    return s;
  },
};

/** --extra-paste (switch day): Apps Script's KWS_EXTRA, pasted from its Script Properties — a JSON list of
 *  [type, search, PT], at most KWS_MAX_TYPES — saved as it is (the real name live, side_KWS_EXTRA on a side run). The
 *  runbook prefers this to the copy made from the kwScout cache before a side run. */
export async function kwsExtraPaste(d: TimerDeps): Promise<string> {
  const text = (await kwsPasteIn.read()).trim(), name = d.nm.state(KWS_EXTRA);
  let v: J;
  try { v = JSON.parse(text); } catch { return '--extra-paste: that is not JSON; ' + name + ' NOT saved (paste the value of KWS_EXTRA, then Ctrl-D).'; }
  if (!Array.isArray(v)) return '--extra-paste: KWS_EXTRA is a JSON list ([["type","search","PT"], …]); ' + name + ' NOT saved.';
  if (v.length > KWS_MAX_TYPES) return '--extra-paste: ' + v.length + ' product types, at most ' + KWS_MAX_TYPES + '; ' + name + ' NOT saved.';
  if (!v.every(x => Array.isArray(x) && x.length >= 2 && x.every((y: unknown) => typeof y === 'string'))) {
    return '--extra-paste: each entry must be ["type","search","PT"] (text); ' + name + ' NOT saved.';
  }
  await d.props.setProperty(name, JSON.stringify(v));
  return 'Saved ' + name + ': ' + v.length + ' product type(s) — ' + v.map(x => x[0]).join(', ');
}

/** Before a side run: side_KWS_EXTRA from the kwScout cache when it is not set — every type in it beyond our own five, with
 *  its search and product type, in the cache's order (what Apps Script's last run used, as far as its cache shows). */
export async function kwsSeedSide(d: TimerDeps): Promise<string | null> {
  const name = d.nm.state(KWS_EXTRA);
  if (await d.props.getProperty(name)) return null;
  const cache: J = (await cacheRead_(d, KWS_TAB)) || {};
  const ours = new Set(KWS_TYPES.map(x => x[0]));
  const extra = Object.keys(cache.types || {}).filter(k => !ours.has(k)).map(k => [k, String(cache.types[k].q || ''), String(cache.types[k].pt || '')])
    .filter(x => x[1]).slice(0, KWS_MAX_TYPES);
  await d.props.setProperty(name, JSON.stringify(extra));
  return 'copied ' + name + ' from the kwScout cache: ' + (extra.length ? extra.length + ' product type(s) beyond our five — ' + extra.map(x => x[0]).join(', ')
    : 'none beyond our five') + ' (Apps Script\'s own KWS_EXTRA may differ: paste it with --extra-paste)';
}

/** One line about KWS_STATE (kwsStatusLog's first line, in words). */
export function kwsSummary(st: J): string {
  st = st || {};
  const run = st.run, last = st.last;
  return (run ? 'running (' + run.by + '): ' + run.i + ' of ' + run.types.length + ' product types, ' + run.calls + ' calls' + (run.fail ? ', ' + run.fail + ' failed' : '') + (run.note ? ' · ' + run.note : '')
    : 'not running') + (st.ask ? ' · asked to run' : '')
    + (last ? ' · last run ' + last.at + ' (' + last.by + ', ' + last.types + ' types, ' + last.calls + ' calls' + (last.fail ? ', ' + last.fail + ' failed' : '') + ')' : ' · never run');
}

/** The setting names kwsTick needs that are not set: Ridhi's SP-API login (the catalogue search) and the database. */
export function kwsNeeds(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && (!s.cacheDocs || !s.props)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

export const KWS_TIMER: AdsTimer = {
  name: KWS_JOB,
  replaces: 'kwsTick (KeywordScout.gs, hourly): the bestseller keyword scout — a run every 7 days, or when asked (kwScout)',
  schedule: { everyHours: 1 },
  leaseMs: 7 * MIN,                                   // job:kws, in place of the script lock: a tick works 4.5 minutes at most
  stateKey: KWS_STATE,
  writes: [KWS_TAB],
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  needs: kwsNeeds,
  tick: kwsTick,
  /** A side run only while Apps Script's scout is NOT running and not asked to (its ?kwscout=status, read-only). A side
   *  run never asks Apps Script for a run (?kwscout=run). */
  async appsScriptDone(ask) {
    const a = await askAppsScript(ask, { kwscout: 'status' });
    if (!a.ok) return { done: false, why: 'Apps Script\'s ?kwscout=status did not answer (' + String(a.error || 'no answer').slice(0, 120) + ')' };
    const last = (a.last || {}) as J, p = (a.progress || {}) as J;
    if (a.running) return { done: false, why: 'Apps Script\'s keyword scout is running (' + (p.done ?? '?') + ' of ' + (p.of ?? '?') + ' product types, ' + (p.by || '') + ')' };
    if (a.asked) return { done: false, why: 'Apps Script\'s keyword scout was asked to run (Run now) and starts within the hour' };
    return { done: true, why: 'Apps Script\'s keyword scout is not running (its last run: ' + (last.at || 'never') + (last.by ? ', ' + last.by : '') + ')' };
  },
  seedSide: async (_ask, d) => kwsSeedSide(d),
  passDone: st => !st.run && !st.ask,
  reset: kwsNow,
  actions: { '--extra-paste': kwsExtraPaste },
  summary: kwsSummary,
};
