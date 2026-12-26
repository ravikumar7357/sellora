/* AMAZON'S AD IDS, READ ONCE A DAY (26 Dec 2026, Vishesh), so that one product ad can be paused through the bulk file: Amazon's sheet takes a
 * product ad only by its Ad ID, and Sellora had it nowhere. Read only at Amazon. New here: Apps Script never kept it, so the mirror never
 * copies it and there is no parity group.
 *
 * THE CALL: POST /sp/productAds/list (read on Amazon's own page, 26 Dec 2026): a list of the Sponsored Products ads, 1,000 a page at most. A login
 * that may only VIEW campaigns is enough. It is no new kind of call: the nightly's ad on/off letters come from the same list (wide.ts adStateOf_), so it
 * was on the read-only list already (core/amazon/writes.ts, batch 13a). Those letters keep no id, and their cache is compared with Apps Script's,
 * so its shape must not change: that is why the ids have a cache of their own.
 *
 * One cache in the main store: adIds = { v, at, err: { brand: why }, d: { SP: pack, CPC: pack } } (at: the last good read), pack =
 *   { at, ad: [[adId, adGroupId, campaignId, sku, 'E' | 'P'], …], n: { on, off, left }, stale? }      E enabled, P paused, as it stands on the ad itself
 *   left     ads Amazon listed that cannot be used here: no SKU, or an id that is not a plain number. They are counted, never guessed
 * Archived ads are not asked for: they cannot be paused or switched on.
 *
 * WHEN: a pass a day, at the first tick at or after 08:00 India time (an hour after ent's 07:00 read), or after --reset. A brand is read whole in one
 * tick or not at all. One that fails is tried again at the next two ticks; then it is given up for the day and KEEPS its last good copy (stale), the
 * reason in err: never written as empty, never half a list (Amazon says how many ads there are: fewer than that is not believed). A login that may not list the ads (401, 403) is asked once. At Amazon's "slow down" the
 * tick ends and the other brand is asked first at the next one. State AD_IDS_STATE, lease job:adids. No mail of its own. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { msgOf, type J } from '../plumbing.ts';
import { DEC_BRANDS, DEC_BUDGET_MS, DEC_PASS_MAX_H, DEC_TRIES } from './dec.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';

export const AID_JOB = 'adids';
export const AID_KEY = 'AD_IDS_STATE';
export const AID_CACHE = 'adIds';
export const AID_START_HOUR = 8;         // script time zone (India)
export const AID_PAGES = 300;            // more is an error, never cut short silently
/** Path, media type (Accept and Content-Type), the key the items come back under: as ent.ts ENT_LIST. */
export const AID_LIST: [string, string, string] = ['/sp/productAds/list', 'application/vnd.spProductAd.v3+json', 'productAds'];

/** [adId, adGroupId, campaignId, sku, 'E' enabled | 'P' paused] */
export type AdRow = [string, string, string, string, 'E' | 'P'];

/** An id as Amazon writes it. A number too long for JavaScript has lost its last digits: that is no id any more. */
const id_ = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : '');

/** Amazon's product ads → the rows kept, each ad once (a list that moves while it is read can name one twice: the later page counts). */
export function aidRows_(ads: J[]): { ad: AdRow[]; left: number } {
  const by = new Map<string, AdRow>();
  let left = 0;
  for (const x of ads) {
    const state = String(x.state || '').toUpperCase(), st = state === 'ENABLED' ? 'E' : state === 'PAUSED' ? 'P' : '';
    if (!st) continue;                                                      // only these two were asked for
    const id = id_(x.adId), ag = id_(x.adGroupId), cid = id_(x.campaignId), sku = String(x.sku ?? '').trim();
    if (![id, ag, cid].every(v => /^\d+$/.test(v)) || !sku) { left++; continue; }
    by.set(id, [id, ag, cid, sku, st]);
  }
  return { ad: [...by.values()], left };
}

const open_ = (j: J) => j.st === 'run';

/** One 10-minute tick. Nothing to do unless a pass is due or running. */
export async function aidTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), left = () => DEC_BUDGET_MS - (d.now() - t0), today = todayLocal(d);
  let st: J = await aidState_(d);
  if (st.reset || (st.day !== today && hourLocal(d) >= AID_START_HOUR)) {
    st = { day: today, phase: 'running', jobs: DEC_BRANDS.map(b => ({ b, st: 'run', t: 0 })), startedAt: nowStamp_(d), startedMs: d.now(), errors: [] };
    await aidSave_(d, st);
  }
  if (!st.day || st.phase === 'done') return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'adids: nothing to do (' + (st.phase || 'idle') + ').' } };
  const wrote: string[] = [];                                               // brands read, and brands given up: both write the cache
  let slow = '';
  try {
    for (const j of st.jobs.filter(open_)) {
      if (d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) { await aidGive_(d, st, j, 'not finished after ' + DEC_PASS_MAX_H + ' h', wrote); continue; }
      if (left() <= 60000) break;
      try {
        const rows = aidRows_(await aidRead_(d, j.b, left)), on = rows.ad.filter(r => r[4] === 'E').length;
        // an empty list is not believed: with it every ad would look as if it were gone
        if (!rows.ad.length) throw new Error(rows.left ? 'Amazon named its ' + rows.left + ' product ad(s) without a SKU or a number Sellora can use' : 'Amazon listed no product ad');
        const c = await aidCache_(d), n = { on, off: rows.ad.length - on, left: rows.left };
        c.d[j.b] = { at: nowStamp_(d), ad: rows.ad, n };
        delete c.err[j.b];
        c.at = nowStamp_(d);
        await cacheWrite_(d, AID_JOB, AID_CACHE, c);                        // before the state: a tick cut off here is done again
        Object.assign(j, { st: 'done', n, one: rows.ad.find(r => r[4] === 'E') || rows.ad[0] });
        wrote.push(j.b);
        await aidSave_(d, st);
      } catch (e) {
        const m = msgOf(e), code = Number((/^Ads API (\d{3}) on /.exec(m) || [])[1] || 0);
        if (code === 401 || code === 403) { await aidGive_(d, st, j, 'REFUSED: Amazon does not let this login list the product ads (' + m.slice(0, 160) + ')', wrote); continue; }
        if (code === 429 || /quota|throttl|too many/i.test(m)) { aidErr_(d, st, j.b + ': Amazon asked us to slow down — next tick'); slow = j.b; break; }
        j.t++;
        if (j.t >= DEC_TRIES) await aidGive_(d, st, j, m.slice(0, 200), wrote); else aidErr_(d, st, j.b + ': ' + m.slice(0, 200));
      }
    }
    if (slow) st.jobs.sort((p: J, q: J) => Number(p.b === slow) - Number(q.b === slow));
  } finally {
    if (!st.jobs.some(open_)) { st.phase = 'done'; st.endedAt = nowStamp_(d); }
    await aidSave_(d, st);
  }
  const gave = st.phase === 'done' ? st.jobs.filter((j: J) => j.st === 'gave') : [];
  return { rows: st.jobs.filter((j: J) => j.st === 'done' && wrote.includes(j.b)).length, details: { day: st.day, phase: st.phase, left: st.jobs.filter(open_).length, wrote: wrote.length ? [AID_CACHE] : [] },
    ...(gave.length ? { failedParts: gave.map((j: J) => j.b + ': ' + j.m) as string[] } : {}) };
}

/** Every page of one brand's list, whole or an error: an answer without a list, or a list shorter than Amazon itself counts, is no list. */
async function aidRead_(d: TimerDeps, brand: Brand, left: () => number): Promise<J[]> {
  const [path, mime, key] = AID_LIST, profile = await d.ads.adsProfileId_(brand), ads: J[] = [];
  let token = '';
  for (let n = 0; ; n++) {
    if (n && left() <= 0) throw new Error('the list took a whole tick (' + n + ' pages)');
    if (n >= AID_PAGES) throw new Error(path + ' had more than ' + n + ' pages — stopped, so the list is not cut short silently.');
    const r: J = await d.ads.adsCall_<J>(brand, path, 'post', { maxResults: 1000, stateFilter: { include: ['ENABLED', 'PAUSED'] }, ...(token ? { nextToken: token } : {}) }, profile, mime);
    if (!Array.isArray(r?.[key])) throw new Error('Amazon answered page ' + (n + 1) + ' without a list');
    for (const x of r[key]) ads.push(x);
    const next = String(r.nextToken || ''), total = Number(r.totalResults);
    if (!next && total > ads.length) throw new Error('Amazon listed ' + ads.length + ' product ads and counts ' + total);
    if (!next) return ads;
    if (next === token) throw new Error(path + ' gave the same page mark twice — stopped, so the list is not cut short silently.');
    token = next;
  }
}

/** The cache, with its parts there. */
async function aidCache_(d: TimerDeps): Promise<J> {
  const c: J = (await cacheRead_(d, AID_CACHE)) || {};
  return Object.assign(c, { v: 1, d: c.d || {}, err: c.err || {} });
}

/** The brand is given up for today: its last good copy stays, marked, with the reason. */
async function aidGive_(d: TimerDeps, st: J, j: J, why: string, wrote: string[]): Promise<void> {
  Object.assign(j, { st: 'gave', m: why });
  aidErr_(d, st, j.b + ': ' + why);
  const c = await aidCache_(d);
  c.err[j.b] = why.slice(0, 300);
  if (c.d[j.b]) c.d[j.b].stale = true;
  await cacheWrite_(d, AID_JOB, AID_CACHE, c);
  wrote.push(j.b);
}
const aidErr_ = (d: TimerDeps, st: J, m: string) => { st.errors = [...(st.errors || []), '[' + nowStamp_(d) + '] ' + m].slice(-5); };

export const aidState_ = (d: TimerDeps) => stateGet(d, AID_KEY);
const aidSave_ = (d: TimerDeps, st: J): Promise<void> => stateSave(d, AID_KEY, st);

/** --reset: a fresh pass on the next tick, whatever the hour. */
export async function aidReset(d: TimerDeps): Promise<J> {
  const st = await aidState_(d);
  st.reset = true;
  await aidSave_(d, st);
  return aidState_(d);
}

/** The state in one line (adsjobs status). It names one ad of each brand, to lay beside a sheet of Amazon's own before anybody relies on the numbers. */
export function aidSummary(st: J): string {
  const jobs: J[] = st.jobs || [];
  const brand = (j: J) => ' · ' + j.b + (j.st === 'done' ? ' ' + (j.n.on + j.n.off) + ' product ads (' + j.n.on + ' on, ' + j.n.off + ' paused)'
      + (j.n.left ? ', ' + j.n.left + ' left out: no SKU or no usable number' : '')
      + (j.one ? ', for example ' + j.one[3] + ': Ad ID ' + j.one[0] + ', Ad Group ID ' + j.one[1] + ', Campaign ID ' + j.one[2] : '')
    : j.st === 'gave' ? ' GAVE UP: ' + j.m : ' not read yet');
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '') + jobs.map(brand).join('')
    + (st.endedAt ? ' · ended ' + st.endedAt : '') + (!jobs.some(j => j.st === 'gave') && (st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
