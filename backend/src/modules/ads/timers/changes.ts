/* AMAZON'S OWN RECORD OF AD CHANGES, READ EVERY NIGHT (26 Dec 2026, Vishesh), so that PPC History also
 * shows what was changed in Amazon's own screens. Read only at Amazon. New here: Apps Script never built it, so the mirror never copies it
 * and there is no parity group.
 *
 * THE CALL: POST /history, Amazon's "Change history" (read on Amazon's own page, 26 Dec 2026). A login that may only VIEW campaigns is
 * enough. It holds 90 days, Sponsored Products and Sponsored Brands (no Sponsored Display), and never says who made a change.
 * WHY TEN CAMPAIGNS AT A TIME, and not the whole brand in one: Amazon names campaigns by the kind of number it was asked with. Asked for
 * the brand, it answers with ids of its other kind, which Sellora has nowhere, so no change could be given its campaign. Ten is its most.
 * SPONSORED PRODUCTS ONLY, for the same reason: adEntities holds no Sponsored Brands campaign.
 *
 * One cache in the main store: adChanges = { v, at, err: { brand: why }, d: { SP: pack, CPC: pack } }, pack =
 *   { at, till, low, cp: { campaignId: name }, ag: { adGroupId: name }, gone: { campaignId: 1 }, due: { campaignId: since }, e: [row, …], stale? }
 *   till, low   seconds: every campaign was read up to `till`, but those in `due`; the oldest moment ever asked for
 *   due         up to when a campaign was read where that is not `till` (seconds, 0 = never whole): one that failed or was cut off, and all
 *               that a pass read which has not come to its end. The next pass starts there
 *   gone        campaigns that have left Amazon's list (archived): asked about once more after that, then left alone
 *   row         [seconds, what, change, campaignId, adGroupId, id, label, from, to], newest first:
 *     what      cp campaign · ag ad group · ad product ad · kw keyword · nk negative keyword · pt product or automatic target
 *     change    new · st state · bid (an ad group: its default bid) · bud daily budget · plc placement · str bidding strategy · nm name ·
 *               sd, ed start and end day (from, to: seconds)
 *     label     a keyword 'blue napkins|E' (E exact, P phrase, B broad); a target as the reports write it; a placement 'top', 'ros' or 'pp'
 *     new       what was added in one ad group within the same ten minutes is ONE row, its label the list of labels
 * CH_KEEP days are kept: Amazon forgets after 90, Sellora's copy grows to a year.
 * Left out: what is no change by a person (a budget that ran out and came back, budget rules), and what a new thing starts with.
 *
 * WHEN: a pass a day, at the first tick at or after 20:00 India time (an hour after ent's 19:00 read, whose campaigns it asks about), or
 * after --reset. A campaign's first time reads 89 days, then the days since the last finished pass and CH_AGAIN more. A tick works 4.5
 * minutes at most, saves and goes on at the next one; it ends at Amazon's first "slow down", and the other brand is asked first after it.
 * AN ANSWER CUT OFF (slow down, no time left, an error on its third page) is not thrown away: it comes oldest first, so what came is kept and
 * the next question starts there. A request that fails is asked again in halves until the one campaign that fails is alone; after three tries
 * that campaign is left for the next pass (due) and the others go on. Three of those before anything was read, or a login that may not read the
 * history (401, 403), and the brand is given up for the night: it keeps what it has (stale), the reason in err. Nothing is missed. State
 * AD_CHANGES_STATE, lease job:changes. No mail of its own. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { storeOf } from '../../../core/gas/cache-doc.ts';
import { msgOf, type J } from '../plumbing.ts';
import { DEC_BRANDS, DEC_BUDGET_MS, DEC_PASS_MAX_H, DEC_TRIES } from './dec.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';

export const CH_JOB = 'changes';
export const CH_KEY = 'AD_CHANGES_STATE';
export const CH_CACHE = 'adChanges';
export const CH_START_HOUR = 20;         // script time zone (India)
export const CH_ASK = 10;                // campaigns in one request: Amazon's most
export const CH_PAGE = 200;              // changes on one page: Amazon's most
export const CH_PAGES = 300;             // pages of one request: more is an error, never cut short silently
export const CH_BACK = 89;               // days, a campaign's first time: Amazon holds 90 and refuses a start exactly 90 days ago
export const CH_AGAIN = 2;               // days read again every night, for what came in late
export const CH_KEEP = 400;              // days kept (the page shows up to 365)
export const CH_TOGETHER = 600;          // seconds: things added together
export const CH_LOST = 3;                // campaigns that fail one after the other: then it is not the campaign, and nothing is tried three times any more
export const CH_REST = 20;               // …and after so many the rest is left for the next pass
export const CH_DROP = 14;               // days a campaign that has left Amazon's list is still asked about when it cannot be read
export const CH_ROWS = 60000;            // rows kept a brand, the newest: the page loads them all
const DAY = 86400;

export type Row = [number, string, string, string, string, string, string | string[], string | number, string | number];

/** Every change of these campaigns, one request (its answer comes in pages). The campaigns themselves by their ids; what is in them by
 *  their campaign. A campaign's own changes are named, so that "in budget / out of budget" is not sent. */
export const chBody_ = (ids: string[], from: number, till: number, token?: string): J => {
  const inside = { parents: ids.map(campaignId => ({ campaignId })) };
  return {
    fromDate: from * 1000, toDate: till * 1000, count: CH_PAGE, sort: { key: 'DATE', direction: 'ASC' },
    eventTypes: {
      CAMPAIGN: { eventTypeIds: ids, filters: ['BUDGET_AMOUNT', 'STATUS', 'PLACEMENT_GROUP', 'SMART_BIDDING_STRATEGY', 'NAME', 'START_DATE', 'END_DATE'] },
      AD_GROUP: inside, AD: inside, KEYWORD: inside, NEGATIVE_KEYWORD: inside, PRODUCT_TARGETING: inside,
    },
    ...(token ? { nextToken: token } : {}),
  };
};

/* ---------- Amazon's answer → rows (pure) ---------- */
const WHAT: Record<string, string> = { CAMPAIGN: 'cp', AD_GROUP: 'ag', AD: 'ad', KEYWORD: 'kw', NEGATIVE_KEYWORD: 'nk', PRODUCT_TARGETING: 'pt' };
const CHANGE: Record<string, string> = { STATUS: 'st', CREATED: 'st', BID_AMOUNT: 'bid', DEFAULT_BID_AMOUNT: 'bid', BUDGET_AMOUNT: 'bud', PLACEMENT_GROUP: 'plc',
  SMART_BIDDING_STRATEGY: 'str', NAME: 'nm', START_DATE: 'sd', END_DATE: 'ed' };
const S = (v: unknown) => String(v == null ? '' : v).trim();
const secs_ = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n > 1e11 ? n / 1000 : n) : 0; };   // "unix time": seconds or thousandths
const num_ = (v: unknown): number | '' => { const n = Number(S(v).replace(/[$,%\s]/g, '')); return S(v) !== '' && Number.isFinite(n) ? Math.round(n * 100) / 100 : ''; };

/** What a keyword, a negative or a target is called, as the reports and adEntities write it. */
export function chLabel_(what: string, m: J): string {
  const type = (/_(EXACT|PHRASE|BROAD)$/.exec(S(what === 'nk' ? m.negativeTargetingType : m.keywordType)) || [])[1];
  if (what === 'kw' || (what === 'nk' && S(m.keyword))) return S(m.keyword) ? S(m.keyword).replace(/\|/g, ' ') + (type ? '|' + type[0] : '') : '';
  if (what === 'pt' || what === 'nk') return S(m.predefinedTarget) ? S(m.predefinedTarget).toLowerCase().replace(/_/g, '-') : S(m.targetingExpression).replace(/\b(asin(?:-expanded)?\s*=\s*"?)([a-z0-9]{10})\b/gi, (_x, a: string, b: string) => a.toLowerCase() + b.toUpperCase());
  const at = what === 'cp' ? S(m.placementGroupPosition) : '';
  return /TOP/i.test(at) ? 'top' : /REST|OTHER/i.test(at) ? 'ros' : /DETAIL|PRODUCT/i.test(at) ? 'pp' : at.toLowerCase();
}

/** One request's changes as rows. ids: the campaigns asked for; campOf: an ad group's campaign, for a change that names only the ad group.
 *  lost: how many changes named no campaign of these: they cannot be shown. other: a campaign's own change among them, so Amazon answered
 *  with its other kind of id. */
export function chRows_(events: J[], ids: string[], campOf: (ag: string) => string = () => ''): { rows: Row[]; lost: number; other: number } {
  const mine = new Set(ids), one: Row[] = [], born = new Map<string, number>();
  let lost = 0, other = 0;
  for (const e of events) {
    const kind = WHAT[S(e.entityType).toUpperCase()], change = CHANGE[S(e.changeType).toUpperCase()], m: J = e.metadata || {}, t = secs_(e.timestamp);
    if (!kind || !change || !t) continue;
    const what = kind === 'pt' && S(m.negativeTargetingType) ? 'nk' : kind;      // a product that is blocked
    const id = S(e.entityId), ag = what === 'cp' ? '' : what === 'ag' ? id || S(m.adGroupId) : S(m.adGroupId);
    const cid = what === 'cp' ? id || S(m.campaignId) : S(m.campaignId) || campOf(ag);
    if (!mine.has(cid)) { lost++; if (what === 'cp') other++; continue; }
    const row = (c: string, from: string | number, to: string | number): Row => [t, what, c, cid, ag, id, chLabel_(what, m), from, to];
    if (change === 'st') {
      const from = S(e.previousValue).toUpperCase(), to = S(e.newValue).toUpperCase();
      if (to === 'CREATED' || S(e.changeType).toUpperCase() === 'CREATED' || (!from && to)) {
        // it had no state before: new, whatever it starts as (a launch starts paused); told twice, it is still one
        if (id && born.has(what + id)) continue;
        if (id) born.set(what + id, t);
        one.push(row('new', '', ''));
      } else if (to && to !== from) one.push(row('st', from, to));
    } else if (change === 'bid' || change === 'bud' || change === 'plc') {
      const from = num_(e.previousValue), to = num_(e.newValue);
      if (to !== '' && to !== from) one.push(row(change, from, to));
    } else if (change === 'sd' || change === 'ed') {
      const from = secs_(e.previousValue) || '', to = secs_(e.newValue) || '';
      if (to !== from) one.push(row(change, from, to));
    } else if (S(e.newValue) !== S(e.previousValue)) one.push(row(change, S(e.previousValue), S(e.newValue)));
  }
  // what a new thing starts with (its first bid, budget, name; "created" turning into "enabled") is no change of its own
  const start = (r: Row) => { const t = r[5] ? born.get(r[1] + r[5]) : undefined; return t !== undefined && Math.abs(r[0] - t) <= CH_TOGETHER && (r[7] === '' || r[7] === 'CREATED'); };
  const rows: Row[] = [], together = new Map<string, Row>();
  for (const r of one) {
    if (r[2] !== 'new') { if (!start(r)) rows.push(r); continue; }
    if (r[1] === 'cp' || r[1] === 'ag') { rows.push(r); continue; }
    const k = [r[1], r[3], r[4], Math.floor(r[0] / CH_TOGETHER)].join(), g = together.get(k);
    if (g) { g[0] = Math.max(g[0], r[0]); (g[6] as string[]).push(r[6] as string); } else { const n: Row = [r[0], r[1], 'new', r[3], r[4], '', [r[6] as string], '', '']; together.set(k, n); rows.push(n); }
  }
  return { rows, lost, other };
}

/** These campaigns' rows of from…upto (not itself), laid over the pack: read again they replace, they are never added twice. What the pack
 *  holds after `upto` stays: an answer that was cut off says nothing about it. */
export function chFold_(pack: J, ids: string[], from: number, upto: number, rows: Row[], oldest: number): void {
  const mine = new Set(ids);
  pack.e = (pack.e as Row[]).filter(r => r[0] >= oldest && !(mine.has(r[3]) && r[0] >= from && r[0] < upto)).concat(rows).sort((a, b) => b[0] - a[0]);
}

/* ---------- the timer ---------- */
const open_ = (j: J) => j.st === 'run';
/** One request whose pages took the whole tick. */
class NoTime extends Error {}

/** One 10-minute tick. Nothing to do unless a pass is due or running. */
export async function chTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), left = () => DEC_BUDGET_MS - (d.now() - t0), today = todayLocal(d);
  let st: J = await chState_(d);
  const due = st.reset || (st.day !== today && hourLocal(d) >= CH_START_HOUR);
  if (!due && (!st.day || st.phase === 'done')) return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'changes: nothing to do (' + (st.phase || 'idle') + ').' } };
  // the real lists, a side run too: they are read, not its own
  const real = async (name: string): Promise<J> => ((await d.docs.read(storeOf(name), name)) as J) || {};
  const c: J = (await cacheRead_(d, CH_CACHE)) || {}, ent: J = (await real('adEntities')).d || {}, bud: J = (await real('adBudgets')).d || {};
  c.v = 1; c.d = c.d || {}; c.err = c.err || {};
  if (due) {
    st = chPlan_(d, st, c, ent, bud, today);
    await chSave_(d, st);
    d.log.info({ side: d.nm.side }, 'chTick: fresh pass, ' + st.jobs.map((j: J) => j.b + ' ' + j.n + ' campaigns').join(', '));
  }
  const touched = new Set<string>();
  if (due) for (const j of st.jobs) if (j.st === 'gave') { chMark_(c, j.b, j.m); touched.add(j.b); }   // no list of campaigns: the page says so
  let slow = '';
  try {
    for (const j of st.jobs) {
      if (!open_(j)) continue;                                              // (its brand may have been given up a moment ago)
      if (d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) { chGive_(d, st, c, j, 'not finished after ' + DEC_PASS_MAX_H + ' h'); touched.add(j.b); continue; }
      const mine: J = ent[j.b] || {}, pack: J = c.d[j.b] || (c.d[j.b] = { cp: {}, ag: {}, gone: {}, e: [] }), due_: J = pack.due || (pack.due = {});
      while (!slow && open_(j) && j.ids.length && left() > 30000) {
        // j.on: a request that was cut off, how many campaigns it asks about and up to when it is read
        const ids: string[] = j.ids.slice(0, j.on?.n || j.size || CH_ASK), from: number = j.on?.at || j.from;
        // (asked from ten minutes before: what something starts with belongs to its making, also when that was a moment before `from`)
        const a = await chAsk_(d, j.b, ids, from - CH_TOGETHER, j.till, left);
        const got = chRows_(a.events, ids, ag => S((mine.ag || {})[ag]?.[0])), whole = !a.e, upto = whole ? j.till + 1 : a.upto;
        const wrong = whole && got.other && !got.rows.length ? new Error('Amazon named ' + got.other + ' change(s) by ids that are not the ones asked for') : null;
        const m = a.e ? msgOf(a.e) : wrong ? wrong.message : '', code = Number((/^Ads API (\d{3}) on /.exec(m) || [])[1] || 0);
        if (code === 401 || code === 403) { chGive_(d, st, c, j, 'REFUSED: Amazon does not let this login read the change history (' + m.slice(0, 160) + ')'); touched.add(j.b); break; }
        if (!wrong && upto > from) {
          const rows = got.rows.filter(r => r[0] >= from && r[0] < upto);
          chFold_(pack, ids, from, upto, rows, j.till - CH_KEEP * DAY);
          for (const id of ids) {
            if (whole) due_[id] = j.till; else due_[id] ??= id in pack.cp ? pack.till || 0 : 0;
            // the names the page shows; a campaign that has left the list keeps the one it had
            pack.cp[id] = S((mine.cp || {})[id]?.[0]) || pack.cp[id] || S(((bud[j.b] || {}).cp || {})[id]?.[0]);
          }
          for (const r of rows) if (r[4]) pack.ag[r[4]] = S((mine.ag || {})[r[4]]?.[1]) || pack.ag[r[4]] || '';
          pack.low = Math.min(pack.low || j.from, j.from);
          if (pack.e.length > CH_ROWS) { pack.e.length = CH_ROWS; pack.low = pack.e[CH_ROWS - 1][0]; }
          Object.assign(j, { got: j.got + rows.reduce((n, r) => n + (Array.isArray(r[6]) ? r[6].length : 1), 0), lost: j.lost + (whole ? got.lost : 0), t: 0 });
          touched.add(j.b);
          if (whole) { Object.assign(j, { done: j.done + ids.length, skips: 0, on: null, size: Math.min(CH_ASK, (j.size || CH_ASK) * 2) }); j.ids.splice(0, ids.length); }
          else j.on = { n: ids.length, at: upto };
        }
        if (whole && !wrong) continue;
        if (code === 429) { chErr_(d, st, j.b + ': Amazon asked us to slow down — next tick'); slow = j.b; }
        else if (!(a.e instanceof NoTime)) chErr_(d, st, j.b + ': ' + m.slice(0, 200));
        if (upto > from && !wrong) { if (a.e instanceof NoTime) break; continue; }                       // it got further: from there
        if (code === 429 && !a.pages) break;                                // the first page already: nothing about this request
        if (ids.length > 1) { const n = Math.floor(ids.length / 2); j.size = n; if (j.on) j.on.n = n; if (a.e instanceof NoTime) break; continue; }
        // one campaign alone: again at the next tick, the other brand now; the third time it waits for the next pass
        j.t++;
        if (j.t < DEC_TRIES && j.skips < CH_LOST && !wrong) break;
        const rest = j.ids.splice(0, j.skips + 1 >= CH_REST ? j.ids.length : 1);
        for (const id of rest) due_[id] ??= id in pack.cp ? pack.till || 0 : 0;
        Object.assign(j, { t: 0, on: null, skips: j.skips + 1, bad: j.bad + rest.length, m: m.slice(0, 200) });
        touched.add(j.b);
        if (j.skips >= CH_LOST && !st.jobs.some((x: J) => x.b === j.b && x.done)) chGive_(d, st, c, j, m.slice(0, 200));
      }
      if (open_(j) && !j.ids.length) {
        j.st = 'done';
        if (!st.jobs.some((x: J) => x.b === j.b && x.st !== 'done')) chWhole_(d, c, j, mine, st.jobs.filter((x: J) => x.b === j.b && x.bad));
        touched.add(j.b);
      }
    }
    if (slow) st.jobs.sort((p: J, q: J) => Number(p.b === slow) - Number(q.b === slow));                 // the other brand first, next time
  } finally {
    if (touched.size) { c.at = nowStamp_(d); await cacheWrite_(d, CH_JOB, CH_CACHE, c); }     // before the state: a tick cut off here is done again
    if (!st.jobs.some(open_)) { st.phase = 'done'; st.endedAt = nowStamp_(d); }
    await chSave_(d, st);
  }
  const gave = st.phase === 'done' ? st.jobs.filter((j: J) => j.st === 'gave' || j.bad) : [];
  return { rows: touched.size, details: { day: st.day, phase: st.phase, left: st.jobs.reduce((n: number, j: J) => n + j.ids.length, 0), wrote: touched.size ? [CH_CACHE] : [] },
    ...(gave.length ? { failedParts: [...new Set(gave.map((j: J) => j.b + ': ' + (j.st === 'gave' ? j.m : chSome_(j))))] as string[] } : {}) };
}

/** Tonight's work, a brand: its campaigns that were read before (since the last whole pass), those left over from another night (from where they
 *  stopped), then those never read whole (89 days), the ones that failed before at the very end. So what cannot be read holds up nobody.
 *  ent, bud: the brands' adEntities and adBudgets (which still names a campaign archived lately). */
export function chPlan_(d: Pick<TimerDeps, 'now' | 'tz'>, old: J, c: J, ent: J, bud: J, today: string): J {
  const till = Math.floor(d.now() / 1000), jobs: J[] = [];
  const at = (t: number) => Math.floor(t / CH_TOGETHER) * CH_TOGETHER;        // things added together are never cut in two
  for (const b of DEC_BRANDS) {
    const held: J = (c.d || {})[b] || {}, now: J = (ent[b] || {}).cp || {}, seen: J = held.cp || {}, gone: J = held.gone || {}, left: J = held.due || {};
    const back = at(till - CH_BACK * DAY), from = (t: number) => (t ? Math.max(back, at(t - CH_AGAIN * DAY)) : back);
    const job = (ids: string[], from: number): J => ({ b, from, till, ids, n: ids.length, done: 0, got: 0, lost: 0, bad: 0, skips: 0, t: 0, st: 'run' });
    if (!Object.keys(now).length) { jobs.push({ ...job([], back), st: 'gave', m: 'no campaign list yet (adEntities)' }); continue; }
    const all = [...new Set([...Object.keys(now), ...Object.keys((bud[b] || {}).cp || {}), ...Object.keys(seen)])].filter(x => now[x] || !gone[x] || x in left).sort();
    const isNew = (x: string) => !(x in seen) || left[x] === 0 || (now[x] && gone[x]);                 // (gone, and back on the list: what came between is not known)
    const fresh = all.filter(isNew).sort((x, y) => Number(x in left) - Number(y in left)), late = all.filter(x => !isNew(x) && left[x]), known = all.filter(x => !isNew(x) && !left[x]);
    if (known.length) jobs.push(job(known, from(held.till || 0)));
    if (late.length) jobs.push(job(late, from(Math.min(...late.map(x => left[x])))));
    if (fresh.length) jobs.push(job(fresh, back));
  }
  return { day: today, phase: 'running', jobs, startedAt: nowStamp_(d), startedMs: d.now(), errors: (old.errors || []).slice(-3) };
}

/** Every page of one request. e: why it stopped before its end; then `events` is what came, `upto` the moment (seconds) before which it is whole
 *  (0: nothing is), and `pages` how many pages that was. */
async function chAsk_(d: TimerDeps, brand: Brand, ids: string[], from: number, till: number, left: () => number): Promise<{ events: J[]; pages: number; upto: number; e?: unknown }> {
  const events: J[] = [];
  let token = '', empty = 0, n = 0;
  try {
    const profile = await d.ads.adsProfileId_(brand);
    for (; ; n++) {
      if (n && left() <= 0) throw new NoTime('one request took a whole tick');
      if (n >= CH_PAGES) throw new Error('/history had more than ' + n + ' pages — stopped, so the list is not cut short silently.');
      const r: J = await d.ads.adsCall_<J>(brand, '/history', 'post', chBody_(ids, from, till, token), profile), next = S(r.nextToken);
      for (const e of r.events || []) events.push(e);
      empty = (r.events || []).length ? 0 : empty + 1;
      if (!next || next === token || empty > 5) return { events, pages: n + 1, upto: 0 };
      token = next;
    }
  } catch (e) {
    // oldest first, as asked: whole up to the last change that came, less the ten minutes it stands in. In any other order nothing can be said
    const ts = events.map(x => secs_(x.timestamp)), sorted = ts.every((t, i) => !i || t >= ts[i - 1]!), last = sorted && ts.length ? ts[ts.length - 1]! : 0;
    return { events, pages: n, upto: Math.floor(last / CH_TOGETHER) * CH_TOGETHER, e };
  }
}

/** Every campaign of the brand was read, or is in `due`: the next pass starts from here. some: the jobs that left a campaign out. */
function chWhole_(d: TimerDeps, c: J, j: J, ent: J, some: J[]): void {
  const p: J = c.d[j.b], now: J = ent.cp || {}, e = p.e as Row[], camps = new Set(e.map(r => r[3])), groups = new Set(e.map(r => r[4]));
  p.till = j.till;
  p.at = nowStamp_(d);
  delete p.stale;
  if (some.length) c.err[j.b] = some.map(chSome_).join('; ').slice(0, 300); else delete c.err[j.b];
  p.gone = Object.fromEntries([...Object.keys(p.gone || {}), ...Object.keys(p.cp)].filter(id => !now[id]).map(id => [id, 1]));
  for (const id of Object.keys(p.due || {})) if (p.due[id] >= j.till || !(now[id] || p.due[id] > j.till - CH_DROP * DAY)) delete p.due[id];
  for (const id of Object.keys(p.cp)) if (!now[id] && !camps.has(id) && !(id in (p.due || {}))) delete p.cp[id];
  for (const id of Object.keys(p.ag)) if (!groups.has(id)) delete p.ag[id];
}

/** The brand is given up for tonight: what it holds stays, marked, with the reason. */
function chGive_(d: TimerDeps, st: J, c: J, j: J, why: string): void {
  for (const x of st.jobs) if (x.b === j.b && open_(x)) Object.assign(x, { st: 'gave', m: why, ids: [] });
  chErr_(d, st, j.b + ': ' + why);
  chMark_(c, j.b, why);
}
function chMark_(c: J, b: string, why: string): void {
  c.err[b] = why.slice(0, 300);
  if (c.d[b]) c.d[b].stale = true;
}

const chSome_ = (j: J) => j.bad + ' campaign(s) could not be read, they are asked for again: ' + j.m;
const chErr_ = (d: TimerDeps, st: J, m: string) => { st.errors = [...(st.errors || []), '[' + nowStamp_(d) + '] ' + m].slice(-5); };
export const chState_ = (d: TimerDeps) => stateGet(d, CH_KEY);
const chSave_ = (d: TimerDeps, st: J): Promise<void> => stateSave(d, CH_KEY, st);

/** --reset: a fresh pass on the next tick, whatever the hour. */
export async function chReset(d: TimerDeps): Promise<J> {
  const st = await chState_(d);
  st.reset = true;
  await chSave_(d, st);
  return chState_(d);
}

/** The state in one line (adsjobs status). */
export function chSummary(st: J): string {
  const jobs: J[] = st.jobs || [];
  const brand = (b: string) => {
    const l = jobs.filter(j => j.b === b), n = (k: string) => l.reduce((a, j) => a + (j[k] || 0), 0), gave = l.find(j => j.st === 'gave');
    return !l.length ? '' : ' · ' + b + ' ' + n('done') + ' of ' + n('n') + ' campaigns read, ' + n('got') + ' changes since ' + new Date(Math.min(...l.map(j => j.from)) * 1000).toISOString().slice(0, 10)
      + (n('lost') ? ', ' + n('lost') + ' without a campaign Sellora knows' : '') + (n('bad') ? ', ' + n('bad') + ' left for the next pass: ' + S(l.find(j => j.bad)?.m) : '') + (gave ? ' · ' + b + ' GAVE UP: ' + gave.m : '');
  };
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '') + DEC_BRANDS.map(brand).join('')
    + (st.endedAt ? ' · ended ' + st.endedAt : '') + (!jobs.some(j => j.st === 'gave') && (st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
