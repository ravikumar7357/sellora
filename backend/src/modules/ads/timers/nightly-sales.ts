/* THE PRODUCT SALES, FROM SELLORA'S OWN ORDERS (2 Jan 2027, Vishesh: "data matches Amazon always, for the last day, the last 30 days").
 *
 * The sales half of two of Apps Script's nightly workers, as one timer of its own ("Sales from Amazon", switch 2; docs/fill-listing.md):
 *   Nightly.gs     daily, weekly     → caches `daily`, `weekly`, `dailyAsin`
 *   V2Nightly.gs   orders            → caches `v2_weekly`, `v2_dailyAsin` (the same with an order count per product)
 * It adds up sellora.orders, which Sellora pulls from Amazon itself (core/erp/orders-amazon.ts), by the same code as before: dailySalesChunk_
 * and weeklySalesChunkV2_, the same folds, the same exclusions. So there is NO Amazon call here, and nothing for Apps Script to do twice. The
 * ad parts, the sessions and shopSku stay with Apps Script's workers, and the mirror goes on copying those.
 *
 * WHY. The sheets Apps Script reads are filled by another app with a sign-in of its own. When that sign-in stopped on 31 December, a brand's
 * products had no sales for the day and nothing said so. And one pass a day, at 05:00 in India (15:30 in California), reads a US day that is
 * not over: from US midnight (13:30 in India) to the next morning, every product's "yesterday" was a part of a day.
 *
 * TWO PASSES A DAY, one state (NIGHTLY_SALES_STATE), looked at every 10 minutes, at most 4.5 minutes of work a tick:
 *   morning    the first tick at or after 05:00 (script time zone), as before
 *   US day     once the US day is over AND both brands' orders were pulled after it ended (the pull makes one for that: afterMidnight in
 *              orders-amazon.ts). A brand whose pull does not come is waited for NS_WAIT_MIN minutes, then the pass goes without it.
 * Steps: daily → asins → publish → done. Everything is added up first and looked at; then the five caches are written, one after the other.
 *
 * NOTHING SHORTER IS PUBLISHED (nsHolds). The new totals are held against the ones there: a brand that is missing, history that got shorter, a finished
 * day gone, or the last 30 finished days more than 3% lower → the caches stay as they are, the state says why, and jobAlert_ is told (a mail only
 * with JOB_MAILS or MAIL_OUT). The next pass tries again. New: Apps Script published whatever it had.
 *
 * NOT WHILE THE ORDERS MOVE. A pull that lands during a pass can shift the rows under it, so the pass notes how far the orders reach when it starts; when
 * that has changed by the time it would publish, it adds everything up once more.
 *
 * ITS SWITCH is the five names in MIRROR_SKIP (core/jobs/live.ts). Without all five it never runs on its own; by hand it is a side run. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { ORDERS_DATA_IDS } from '../../../core/data/books.ts';
import { ordersUpTo } from '../../../core/data/orders-upto.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { dayWindowFrom_ } from '../ppc.ts';
import { dailySalesChunk_ } from '../weekly.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { accAppend_, accClear_, accReadAll_, cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';
import { NIGHTLY_BUDGET_MS, NIGHTLY_DAILY_DAYS, NIGHTLY_ROWS, NIGHTLY_START_HOUR, nFoldDaily_, nWeekVsDay_ } from './nightly.ts';
import { V2N_WEEKS, nMergeDayAsinV2_, nMergeWeeklyV2_, weeklySalesChunkV2_ } from './v2.ts';

export const NS_JOB = 'nightlysales';
export const NS_KEY = 'NIGHTLY_SALES_STATE';
export const NS_CACHES = ['daily', 'weekly', 'dailyAsin', 'v2_weekly', 'v2_dailyAsin'] as const;
/** The pass after the US day waits this long for both brands' orders, then goes with what is there. */
export const NS_WAIT_MIN = 240;
/** A pass that fails this often is given up; the next one starts afresh. */
export const NS_TRIES = 6;
/** The last finished US days that are held against the totals already there, and how much lower they may be. */
export const NS_LOOK_DAYS = 30;
export const NS_LOWER = 0.03;
const BRANDS = ['SP', 'CPC'] as const;
const NAME: Record<string, string> = { SP: 'Ridhi', CPC: 'CPC' };
const TABS = ['daily', 'asins', 'asinDays'] as const;

export const nsState_ = (d: TimerDeps): Promise<J> => stateGet(d, NS_KEY);
const save = (d: TimerDeps, st: J) => stateSave(d, NS_KEY, st);
const pt = (ms: number, f: string) => formatDate(new Date(ms), ORDERS_PT, f);
const shift = (day: string, n: number) => formatDate(new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000), 'UTC', 'yyyy-MM-dd');

/** Which pass is due now: { am: today } and / or { us: the US day that has just begun }, or null. `why`: for the log. */
export async function nsDue_(d: TimerDeps, st: J): Promise<{ am?: string; us?: string; why: string } | null> {
  const today = todayLocal(d), usDay = pt(d.now(), 'yyyy-MM-dd');
  const out: { am?: string; us?: string; why: string } = { why: '' };
  if (st.am !== today && hourLocal(d) >= NIGHTLY_START_HOUR) { out.am = today; out.why = 'the morning pass'; }
  if (st.us !== usDay) {
    const min = Number(pt(d.now(), 'H')) * 60 + Number(pt(d.now(), 'm'));
    const upTo = await ordersUpTo(d.props);
    const late = BRANDS.filter(b => !upTo[b] || pt(upTo[b], 'yyyy-MM-dd') !== usDay);
    if (!late.length || min >= NS_WAIT_MIN) {
      out.us = usDay;
      out.why = (out.why ? out.why + ', and ' : '') + 'the US day ' + shift(usDay, -1) + ' is over' + (late.length ? ' (no orders pulled since for ' + late.map(b => NAME[b]).join(' and ') + ')' : '');
    }
  }
  return out.am || out.us ? out : st.reset ? { why: 'asked for by hand' } : null;
}

/** One wake-up. Never two at once: the runner's lease (job:nightlysales). Never throws: a failure is kept in the state and told (jobAlert_). */
export async function nightlySalesTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), left = () => NIGHTLY_BUDGET_MS - (d.now() - t0);
  const wrote: string[] = [];
  let st: J = await nsState_(d);
  if (st.reset || !st.phase || st.phase === 'done') {
    const due = await nsDue_(d, st);
    if (!due) return { rows: 0, details: { am: st.am || '', us: st.us || '', phase: st.phase || 'idle', note: 'nothing to do' } };
    d.log.info({ side: d.nm.side, why: due.why }, 'nightlysales: a fresh pass');
    st = { am: due.am ?? st.am, us: due.us ?? st.us, phase: 'daily', book: 0, row: 2, fails: 0, orders: await ordersUpTo(d.props), startedAt: nowStamp_(d), ...(st.finishedAt ? { finishedAt: st.finishedAt } : {}) };
    for (const t of TABS) await accClear_(d, NS_JOB, t);
    await save(d, st);
  }
  const before = st.lastErrorAt;
  try {
    while (left() > 20000 && st.phase !== 'done') {
      if (st.phase === 'daily' || st.phase === 'asins') await nsScan_(d, st);
      else if (st.phase === 'publish') await nsPublish_(d, st, wrote);
      else throw new Error('a step this code does not know: ' + String(st.phase).slice(0, 40));
      await save(d, st);
    }
  } catch (e) {
    st.lastErrorAt = nowStamp_(d); st.lastError = msgOf(e).slice(0, 300); st.fails = (st.fails || 0) + 1;
    if (st.fails >= NS_TRIES) { st.phase = 'done'; st.gaveUp = nowStamp_(d); }
    d.alert('Product sales (' + NS_JOB + ')', st.lastError + (st.phase === 'done' ? ' Given up until the next pass; the figures there stay.' : ''));
    await save(d, st);
  }
  return { rows: wrote.length, details: { am: st.am || '', us: st.us || '', phase: st.phase, wrote, ...(st.lastErrorAt !== before ? { lastError: st.lastError } : {}) } };
}

/** One slice of one brand's orders into the scratch, then on to the next slice, the next brand, the next step. */
async function nsScan_(d: TimerDeps, st: J): Promise<void> {
  const daily = st.phase === 'daily';
  const r: J = daily ? await dailySalesChunk_(d, st.book, st.row, NIGHTLY_ROWS, NIGHTLY_DAILY_DAYS)
    : await weeklySalesChunkV2_(d, st.book, st.row, NIGHTLY_ROWS, V2N_WEEKS, true);
  if (!r.ok) throw new Error('the orders could not be read: ' + r.error);         // never a part of them: the same slice is tried again
  // Keyed by exactly which rows this is: a slice read twice counts once (core/gas/scratch.ts readAll).
  const brand = BRANDS[st.book]!, k = st.phase + '|' + st.book + '|' + st.row;
  await accAppend_(d, NS_JOB, daily ? 'daily' : 'asins', { k, brand, d: (daily ? r.dates : r.asins) || {} });
  if (!daily && r.asinDays && Object.keys(r.asinDays).length) await accAppend_(d, NS_JOB, 'asinDays', { k, brand, d: r.asinDays });
  if (!r.done && r.next) { st.row = r.next; return; }
  st.book++; st.row = 2;
  if (st.book < ORDERS_DATA_IDS.length) return;
  st.book = 0; st.phase = daily ? 'asins' : 'publish';
}

/** Why the new daily totals may not take the place of the ones there ('' = they may). Shopify's days (an old copy may hold them) are not looked at. */
export function nsHolds(now: J, old: J, usDay: string): string {
  for (const b of BRANDS) {
    const a: J = now[b] || {}, was: J = (old || {})[b] || {}, n = Object.keys(a).length, o = Object.keys(was).length;
    if (!n) return NAME[b] + ': no orders at all';
    if (!o) continue;                                                               // nothing there to compare with
    if (n < o - 5) return `${NAME[b]}: ${n} days of history, ${o} are there now`;
    // finished days, the newest two left out: the sheets and the orders may have been read hours apart
    const look = Array.from({ length: NS_LOOK_DAYS }, (_, i) => shift(usDay, -(i + 3))).filter(x => was[x]);
    const gone = look.filter(x => !a[x]);
    if (gone.length) return `${NAME[b]}: no orders for ${gone.slice(0, 3).join(', ')}${gone.length > 3 ? ' and ' + (gone.length - 3) + ' more days' : ''}, which the figures there have`;
    const sum = (m: J) => look.reduce((t, x) => t + (Number(m[x][0]) || 0), 0), s0 = sum(was), s1 = sum(a);
    if (s0 > 0 && s1 < s0 * (1 - NS_LOWER)) return `${NAME[b]}: the last ${look.length} finished days come to ${Math.round((1 - s1 / s0) * 1000) / 10}% less than the figures there`;
  }
  return '';
}

/** How far each brand's new sales are from the ones there over the same finished days, in % (null: nothing to compare). For the screen. */
export function nsAgainst(now: J, old: J, usDay: string): Record<string, number | null> {
  return Object.fromEntries(BRANDS.map(b => {
    const a: J = now[b] || {}, was: J = (old || {})[b] || {};
    const look = Array.from({ length: NS_LOOK_DAYS }, (_, i) => shift(usDay, -(i + 3))).filter(x => was[x] && a[x]);
    const s0 = look.reduce((t, x) => t + (Number(was[x][0]) || 0), 0), s1 = look.reduce((t, x) => t + (Number(a[x][0]) || 0), 0);
    return [b, s0 > 0 ? Math.round((s1 / s0 - 1) * 10000) / 100 : null];
  }));
}

const two = (rows: J): J => Object.fromEntries(Object.entries(rows as Record<string, J>).map(([b, as]) => [b,
  Object.fromEntries(Object.entries(as as Record<string, J>).map(([a, ks]) => [a, Object.fromEntries(Object.entries(ks as Record<string, number[]>).map(([k, v]) => [k, [v[0], v[1]]]))]))]));

/** Add the slices up, hold them against what is there, write the five caches. */
async function nsPublish_(d: TimerDeps, st: J, wrote: string[]): Promise<void> {
  const upTo = await ordersUpTo(d.props);
  if (BRANDS.some(b => upTo[b] !== ((st.orders || {})[b] || 0)) && !st.again) {
    for (const t of TABS) await accClear_(d, NS_JOB, t);
    Object.assign(st, { phase: 'daily', book: 0, row: 2, orders: upTo, again: true });
    d.log.info({ side: d.nm.side }, 'nightlysales: new orders came in meanwhile, adding up once more');
    return;
  }
  const daily = nFoldDaily_(await accReadAll_(d, NS_JOB, 'daily'));
  const rows = nMergeWeeklyV2_(await accReadAll_(d, NS_JOB, 'asins'));
  const days = nMergeDayAsinV2_(await accReadAll_(d, NS_JOB, 'asinDays'));
  const old: J = await cacheRead_(d, 'daily');
  const check: J = { ...(await nWeekVsDay_(d, rows, daily)), at: nowStamp_(d) };
  const why = nsHolds(daily, (old && old.d) || {}, pt(d.now(), 'yyyy-MM-dd'))
    || (check.bad.length > 3 ? `${check.bad.length} finished week(s) of the products do not add up to the days (${check.bad[0].brand} ${check.bad[0].wk})` : '');
  st.against = nsAgainst(daily, (old && old.d) || {}, pt(d.now(), 'yyyy-MM-dd'));
  st.upTo = Object.fromEntries(BRANDS.map(b => [b, Object.keys(daily[b] || {}).sort().pop() || '']));
  const end = async () => { for (const t of TABS) await accClear_(d, NS_JOB, t); st.phase = 'done'; };
  if (why) {
    st.held = { at: nowStamp_(d), why }; st.lastErrorAt = nowStamp_(d); st.lastError = 'NOT published: ' + why;
    d.alert('Product sales (' + NS_JOB + ')', 'The new product sales were not published, the ones there stay. ' + why + '.');
    return end();
  }
  const at = nowStamp_(d), from = dayWindowFrom_(d);
  const put = async (name: string, o: J) => { await cacheWrite_(d, NS_JOB, name, o); wrote.push(name); };
  await put('daily', { at, d: daily });
  await put('weekly', { at, rows: two(rows), check });
  await put('dailyAsin', { at, from, d: two(days) });
  await put('v2_weekly', { at, rows, check });
  await put('v2_dailyAsin', { at, from, d: days });
  delete st.held; delete st.again; delete st.lastError; delete st.lastErrorAt;
  st.finishedAt = at;
  return end();
}

/** `sellora adsjobs nightlysales --reset`: a fresh pass at the next tick, whatever the hour. */
export async function nsReset(d: TimerDeps): Promise<J> {
  const st = await nsState_(d); st.reset = true; await save(d, st);
  return nsState_(d);
}

export const nsSummary = (st: J): string => 'phase ' + (st.phase || 'idle')
  + (st.phase === 'daily' || st.phase === 'asins' ? ' · ' + (NAME[BRANDS[st.book] ?? ''] ?? 'book ' + st.book) + ', row ' + st.row : '')
  + ' · morning pass ' + (st.am || '—') + ' · after the US day ' + (st.us || '—')
  + (st.finishedAt ? ' · published ' + st.finishedAt : '')
  + (st.upTo ? ' · orders to ' + BRANDS.map(b => NAME[b] + ' ' + (st.upTo[b] || 'none')).join(', ') : '')
  + (st.against ? ' · last ' + NS_LOOK_DAYS + ' finished days against the figures there: '
    + BRANDS.map(b => NAME[b] + ' ' + (st.against[b] == null ? 'nothing to compare' : (st.against[b] > 0 ? '+' : '') + st.against[b] + '%')).join(', ') : '') + (st.held ? ' · HELD ' + st.held.at + ': ' + st.held.why : '')
  + (st.lastError && !st.held ? ' · last error [' + (st.lastErrorAt || '?') + '] ' + st.lastError : '');
