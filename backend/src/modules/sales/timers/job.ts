/* liveSnapshotJob — THE LIVE JOB (batch 11b, Vishesh; SalesLive.gs, every 15 minutes), the sales module's timer. It runs
 * through the ads timers' runner, live-or-side rule and by-hand command (modules/ads/timers/jobs.ts: `sellora adsjobs live`).
 *
 * THE PARTS, IN APPS SCRIPT'S ORDER, EACH IN ITS OWN TRY (a part that fails never stops the others):
 *   liveSnapshot_     for SP, then CPC: liveAdsTick_ · liveAdsBackTick_ · liveYoy_ · liveRange_ (15 Nov – 1 Dec)
 *                     then liveShopCpcTick_ · liveRecentTick_ · liveHist_ → the snapshot JSON (monthsGid '' here)
 *   liveMonthsTick_   month by product, a slice of the orders a run (monthWip → monthAsin)
 *   liveAmzTick_      live.html's MSI data (amzPage, amzWip)
 *   the months copy   liveMonthsPublish_'s data (LIVE_MONTHS_STAMP: copied only when it changed)
 * A part not built yet is null in LIVE_PARTS: skipped, named in the run's note, and the job stays WAITING. Every part is in:
 * the ad parts (11b-2, ads.ts), the snapshot's parts (11b-3, snapshot.ts: Vansh's liveYoy_ / liveRange_ / liveHist_ as they
 * are, liveShopCpcTick_, liveRecentTick_), the months report and its copy (11b-4, months.ts) and MSI (11b-4, amz.ts; its
 * inventory figures are not in Sellora yet: amzPage.<b>.inv keeps its last copy). The snapshot is written only once every
 * part in it is here (never a half-made snapshot).
 * A SIDE RUN starts from Apps Script's own LIVE_ADS_<b> / LIVE_ADSB_<b>, copied into its side state first (no Apps Script
 * route shows them: they are pasted from its Script properties, `sellora adsjobs state:copy LIVE_ADS_SP --side`). Without
 * them it is refused unless --force: it would start every type empty and ask Amazon for the whole archive again.
 * A side run NEVER OVERLAPS an Apps Script run (they share Amazon's limits and report quotas): each run goes only in Apps
 * Script's quiet gap, when its run wrote cache recent 4 to 8 minutes ago AND its caches amzWip and monthWip (written after
 * recent) have not changed for 2 minutes (liveAppsGap, 12-0) — one side run per Apps Script run.
 * `sellora adsjobs live --until-done` waits for each gap until today's months pass is done; --reset starts a fresh months
 * pass (in a side run its side copy: else it sees Apps Script's finished pass of today, mirrored, and reads nothing).
 *
 * WHERE IT WRITES: the caches in `writes` (through the naming: side_ copies for a side run), the stored values LIVE_ADS_<b>,
 * LIVE_ADSB_<b>, LIVE_MONTHS_STAMP (side_<NAME> for a side run), and the live page's two rows: sellora.live_snapshot when
 * LIVE, the cache documents side_liveSnapshot / side_liveMonths for a side run.
 * NOT HERE (decision 8a): the Google Sheet itself — liveSnapshotSheet_, liveSnapshotWrite_, liveMonthsPublish_'s tab, the
 * published CSV, liveSnapshotSetup, LIVE_SHEET_ID, LIVE_MONTHS_GID. Apps Script keeps writing it until the page reads Sellora.
 *
 * THE HOLD: LIVE_PAGE_READS_SELLORA = false. live.html, channels.html and Sellora-Backend's backfill read the published
 * sheet, which only Apps Script's run writes. So the job never goes LIVE — even with every name in MIRROR_SKIP — until the
 * commit that moves the page to Sellora (after the freeze) sets it to true. Until then: side runs by hand only.
 * Apps Script only logs a failed part (console.error): no mail here either. */
import type { Brand } from '../../../core/amazon/types.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { askAppsScript, type AppsScriptAsk } from '../../../core/jobs/side-run.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { AdsTimer, GapCheck } from '../../ads/timers/jobs.ts';
import { cacheRead_, stopWait_, type TimerDeps } from '../../ads/timers/deps.ts';
import { LIVE_TZ } from '../live.ts';
import { msgOf } from '../plumbing.ts';
import { LIVE_JOB, LIVE_SIDE_DOCS, liveCtx, livePut_, type J, type LiveCtx, type LivePartFn } from './deps.ts';
import { LIVE_COPY_KEYS, liveAdsBackTick_, liveAdsCopySummary, liveAdsTick_ } from './ads.ts';
import { liveHistPart, liveRangePart, liveRecentTick_, liveShopCpcTick_, liveYoyPart } from './snapshot.ts';
import { LIVE_MONTHS_V, liveMonthsPublish_, liveMonthsReset, liveMonthsTick_ } from './months.ts';
import { liveAmzTick_ } from './amz.ts';

const MIN = 60_000;

export type LivePart = 'ads' | 'adsBack' | 'yoy' | 'range' | 'shopCpc' | 'recent' | 'hist' | 'months' | 'amz' | 'monthsCopy';

/** Each part: Apps Script's function, and the step of batch 11b that brings it here. In run order. */
export const LIVE_PART_INFO: Record<LivePart, { gs: string; step: string }> = {
  ads: { gs: 'liveAdsTick_', step: '11b-2' },
  adsBack: { gs: 'liveAdsBackTick_', step: '11b-2' },
  yoy: { gs: 'liveYoy_', step: '11b-3' },
  range: { gs: 'liveRange_', step: '11b-3' },
  shopCpc: { gs: 'liveShopCpcTick_', step: '11b-3' },
  recent: { gs: 'liveRecentTick_', step: '11b-3' },
  hist: { gs: 'liveHist_', step: '11b-3' },
  months: { gs: 'liveMonthsTick_', step: '11b-4' },
  amz: { gs: 'liveAmzTick_', step: '11b-4' },
  monthsCopy: { gs: 'liveMonthsPublish_ (the months copy)', step: '11b-4' },
};
export const LIVE_ORDER = Object.keys(LIVE_PART_INFO) as LivePart[];

/** The code of each part; null = not in Sellora yet. */
export const LIVE_PARTS: Record<LivePart, LivePartFn | null> = {
  ads: liveAdsTick_, adsBack: liveAdsBackTick_, yoy: liveYoyPart, range: liveRangePart, shopCpc: liveShopCpcTick_, recent: liveRecentTick_,
  hist: liveHistPart, months: liveMonthsTick_, amz: liveAmzTick_, monthsCopy: liveMonthsPublish_,
};

/** What goes into the snapshot JSON: it is written only when every one of these is here. */
export const LIVE_SNAP_PARTS: readonly LivePart[] = ['yoy', 'range', 'shopCpc', 'recent', 'hist'];
/** After the snapshot, each in its own try, with Apps Script's log label. */
const LIVE_AFTER: readonly [LivePart, string][] = [['months', 'live months'], ['amz', 'live amazon'], ['monthsCopy', 'live months publish']];
export const LIVE_BRANDS: readonly Brand[] = ['SP', 'CPC'];

/** The mirrored caches it writes (core/jobs/live.ts): LIVE only when every one is in MIRROR_SKIP and nothing waits. */
export const LIVE_WRITES = ['adsDay', 'shopCPC', 'recent', 'monthAsin', 'monthWip', 'amzPage', 'amzWip'] as const;
export { LIVE_SIDE_DOCS, livePut_ };

export const LIVE_HOLDS = { LIVE_PAGE_READS_SELLORA: false };

/** What holds the job back, besides MIRROR_SKIP. */
export function liveWaiting(): string[] {
  const out: string[] = [];
  const miss = LIVE_ORDER.filter(p => !LIVE_PARTS[p]);
  if (miss.length) out.push('parts ' + miss.map(p => LIVE_PART_INFO[p].gs).join(', ') + ' are not in Sellora yet: turning off Apps Script\'s liveSnapshotJob would stop them');
  if (!LIVE_HOLDS.LIVE_PAGE_READS_SELLORA) {
    out.push('live.html, channels.html and Sellora-Backend\'s backfill still read Apps Script\'s published live sheet, which only its liveSnapshotJob writes '
      + '(LIVE_PAGE_READS_SELLORA = false; decision 8a: set to true in the commit that moves the page to Sellora, after the freeze)');
  }
  return out;
}

const cut = (e: unknown) => msgOf(e).slice(0, 200);

/** liveSnapshot_: the snapshot JSON, in Apps Script's field order. `quiet` hears the ad parts' failures, which Apps Script
 *  swallows (their own stored values keep the error). */
export async function liveSnapshot_(x: LiveCtx, quiet: (label: string, e: unknown) => void): Promise<J> {
  const P = LIVE_PARTS, brands: J = {};
  for (const b of LIVE_BRANDS) {
    const o: J = {};
    if (P.ads) { try { await P.ads(x, b); } catch (e) { quiet('live ads ' + b, e); } }              // the sales figures still go out
    if (P.adsBack) { try { await P.adsBack(x, b); } catch (e) { quiet('live ads archive ' + b, e); } } // it catches up on a later run
    if (P.yoy) { try { o.yoy = await P.yoy(x, b); } catch (e) { o.yoyErr = cut(e); } }
    if (P.range) { try { o.range = await P.range(x, b); } catch (e) { o.rangeErr = cut(e); } }
    brands[b] = o;
  }
  const out: J = { asOf: new Date(x.d.now()).toISOString(), day: x.day, ly: x.ly, lw: x.lw, from: x.from, to: x.to, brands };
  if (P.shopCpc) { try { await P.shopCpc(x); } catch (e) { out.shopCpcErr = cut(e); } }
  if (P.recent) { try { await P.recent(x); } catch (e) { out.recentErr = cut(e); } }
  if (P.hist) { try { out.hist = await P.hist(x); } catch (e) { out.histErr = cut(e); } }
  return out;
}

/** liveSnapshotJob: one run. */
export async function liveTick(d: TimerDeps): Promise<JobResult> {
  const x = liveCtx(d);
  d.log.info({ day: x.day, side: d.nm.side }, 'live run');
  const errors: string[] = [];
  const logErr = (label: string, e: unknown) => {
    const m = (label + ': ' + msgOf(e)).slice(0, 300);
    errors.push(m);
    d.log.info({ side: d.nm.side }, m);                      // Apps Script: console.error — no mail
  };
  let made = '';
  try {
    const snap = await liveSnapshot_(x, logErr);
    snap.monthsGid = '';                                     // LIVE_MONTHS_GID is the sheet's tab: Apps Script's (Sellora has no sheet)
    if (LIVE_SNAP_PARTS.every(p => LIVE_PARTS[p])) { await livePut_(x, 'snapshot', snap); made = snap.asOf; }
  } catch (e) { logErr('live snapshot', e); }
  for (const [p, label] of LIVE_AFTER) {
    const fn = LIVE_PARTS[p];
    if (!fn) continue;
    try { await fn(x); } catch (e) { logErr(label, e); }
  }
  const notHere = LIVE_ORDER.filter(p => !LIVE_PARTS[p]);
  return { rows: x.wrote.length, details: { day: x.day, wrote: x.wrote, ...(made ? { snapshot: made } : {}), ...(errors.length ? { errors } : {}),
    ...(notHere.length ? { note: 'not in Sellora yet: ' + notHere.map(p => LIVE_PART_INFO[p].gs).join(', ') } : {}) } };
}

/** The last snapshot made (live: the table's row; side: side_liveSnapshot) and where the months pass is, for the screen
 *  and --until-done: `months.day` is the last finished pass's (Pacific) day, `building` the pass under way, `today` Pacific. */
export async function liveState(d: TimerDeps): Promise<J> {
  let snap: J = null;
  if (d.nm.side) snap = await cacheRead_(d, LIVE_SIDE_DOCS.snapshot);
  else if (d.liveSnapshot) snap = (await d.liveSnapshot.read('snapshot'))?.data ?? null;
  const wip: J = (await cacheRead_(d, 'monthWip')) || {}, done: J = (await cacheRead_(d, 'monthAsin')) || {};
  const months: J = { today: formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd'), day: done.v === LIVE_MONTHS_V ? done.day || '' : '' };
  if (wip.day && wip.v === LIVE_MONTHS_V) months.building = { day: wip.day, book: wip.book, row: wip.row };
  return { snapshot: snap ? { day: snap.day, asOf: snap.asOf } : null, months };
}

/** The quiet gap: Apps Script's live run wrote cache recent between 4 and 8 minutes ago. recent is written part-way through
 *  its run; the steps after it (months, MSI, the months copy) take under 4 minutes, and the next run starts 15 minutes after
 *  this one did: so that run is over and the next one is at least 7 minutes away. */
export const LIVE_GAP_FROM_MS = 4 * MIN, LIVE_GAP_TO_MS = 8 * MIN;
/** 12-0: Apps Script's run writes these AFTER recent (liveSnapshotJob: liveMonthsTick_ → monthWip, then liveAmzTick_ →
 *  amzWip; SalesLive.gs:417-418). The gap opens only once neither has changed for LIVE_QUIET_MS: that run is really over. */
export const LIVE_QUIET_CACHES = ['amzWip', 'monthWip'] as const;
export const LIVE_QUIET_MS = 2 * MIN;
const QUIET_NAMES = LIVE_QUIET_CACHES.join(' and ');

/** recent's time, and whether it is 4 to 8 minutes ago. Asks ?cache=recent, read-only. */
async function liveRecentLook(ask: AppsScriptAsk, d: TimerDeps): Promise<GapCheck & { said?: string }> {
  const a = await askAppsScript(ask, { cache: 'recent' });
  if (!a.ok) return { done: false, why: 'Apps Script has no cache recent (' + String(a.error || '?').slice(0, 120) + '): cannot tell when its live run was', mark: '' };
  const at = String(((a.data || {}) as J).at || ''), ms = Date.parse(at);
  if (!at || isNaN(ms)) return { done: false, why: 'Apps Script\'s cache recent has no time (' + (at || 'none') + '): cannot tell when its live run was', mark: '' };
  const ago = d.now() - ms, said = 'Apps Script\'s live run wrote recent at ' + at + ' (' + (ago / MIN).toFixed(1) + ' minutes ago)';
  if (ago >= LIVE_GAP_FROM_MS && ago <= LIVE_GAP_TO_MS) return { done: true, why: '', mark: at, said };
  return { done: false, why: 'Not in Apps Script\'s quiet gap: ' + said + '; a side run goes only 4 to 8 minutes after it', mark: at };
}

/** Apps Script's answers for amzWip and monthWip, as text (read-only ?cache=; "nothing cached yet" is an answer too). */
async function liveQuietLook(ask: AppsScriptAsk): Promise<string[]> {
  const out: string[] = [];
  for (const c of LIVE_QUIET_CACHES) out.push(JSON.stringify(await askAppsScript(ask, { cache: c })));
  return out;
}

/** Is now Apps Script's quiet gap? Its run wrote recent 4 to 8 minutes ago, and (12-0) amzWip and monthWip, which it writes
 *  after recent, have not changed for 2 minutes: read, wait 2 minutes, read again — and it is STILL 4 to 8 minutes after
 *  that same recent. All read-only (?cache=). `mark` = that run's recent `at`. Ctrl-C on a by-hand run (d.stop) ends the
 *  wait at once: not a gap. */
export async function liveAppsGap(ask: AppsScriptAsk, d: TimerDeps): Promise<GapCheck> {
  const first = await liveRecentLook(ask, d);
  if (!first.done) return { done: false, why: first.why, mark: first.mark };
  const from = d.now(), before = await liveQuietLook(ask);
  if ((await stopWait_(d, LIVE_QUIET_MS)) || d.now() - from < LIVE_QUIET_MS) {
    return { done: false, why: 'Stopped while watching Apps Script\'s ' + QUIET_NAMES + ' for 2 minutes', mark: first.mark };
  }
  const after = await liveQuietLook(ask), second = await liveRecentLook(ask, d);
  if (!second.done) return { done: false, why: second.why, mark: second.mark };
  if (second.mark !== first.mark) {
    return { done: false, why: 'Not in Apps Script\'s quiet gap: its live run wrote recent again (at ' + second.mark + ', before at ' + first.mark
      + ') while ' + QUIET_NAMES + ' were watched', mark: second.mark };
  }
  const changed = LIVE_QUIET_CACHES.filter((_, i) => before[i] !== after[i]);
  if (changed.length) {
    return { done: false, why: 'Not in Apps Script\'s quiet gap: ' + second.said + ', but its run is still writing: ' + changed.join(' and ')
      + ' changed within 2 minutes (it writes ' + QUIET_NAMES + ' after recent)', mark: first.mark };
  }
  return { done: true, why: 'In Apps Script\'s quiet gap: ' + second.said + ', and ' + QUIET_NAMES + ' have not changed for 2 minutes; '
    + 'its next run is at least 7 minutes away', mark: first.mark };
}

/** One line about the months pass, for the screen. */
const monthsLine = (m: J): string => {
  if (!m) return '';
  const b = m.building;
  return ' · months ' + (b ? 'pass of ' + b.day + ' at ' + (b.book === 1 ? 'CPC' : 'SP') + ' row ' + b.row : 'done for ' + (m.day || '—'));
};

export const LIVE_TIMER: AdsTimer = {
  name: LIVE_JOB,
  replaces: 'liveSnapshotJob (SalesLive.gs, every 15 min): the live page\'s snapshot and months (live_snapshot), its ad figures (LIVE_ADS_<b>), '
    + 'the daily ad archive (adsDay), CPC\'s Shopify days (shopCPC), the last days whole (recent), month by product (monthWip, monthAsin), '
    + 'MSI (amzPage, amzWip). The live sheet itself stays in Apps Script until the page reads Sellora',
  schedule: { everyMinutes: 15 },
  leaseMs: 7 * MIN,                                          // job:live: another run within 7 minutes is skipped
  stateKey: null,
  readState: liveState,
  stateLabel: nm => (nm.side ? nm.cache(LIVE_SIDE_DOCS.snapshot) : 'live_snapshot'),
  copyKeys: LIVE_COPY_KEYS,
  copySummary: liveAdsCopySummary,
  async sideNeeds(d) {
    const miss: string[] = [];
    for (const k of LIVE_COPY_KEYS) if (!(await d.props.getProperty(d.nm.state(k)))) miss.push(d.nm.state(k));
    return miss;
  },
  writes: LIVE_WRITES,
  waiting: () => liveWaiting(),
  tick: liveTick,
  appsScriptDone: liveAppsGap,
  sideGap: liveAppsGap,
  // --until-done: today's months pass (Pacific) is done and none is under way
  passDone: st => !!st.months && !st.months.building && !!st.months.day && st.months.day === st.months.today,
  reset: liveMonthsReset,
  summary: st => 'snapshot ' + (st.snapshot ? 'of ' + (st.snapshot.day || '—') + ', made ' + (st.snapshot.asOf || '?') : 'never made') + monthsLine(st.months),
};
