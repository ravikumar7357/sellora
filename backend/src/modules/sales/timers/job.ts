/* liveSnapshotJob — THE LIVE JOB (batch 11b, Vishesh; SalesLive.gs, every 15 minutes), the sales module's timer. It runs
 * through the ads timers' runner, live-or-side rule and by-hand command (modules/ads/timers/jobs.ts: `sellora adsjobs live`).
 *
 * THE PARTS, IN APPS SCRIPT'S ORDER, EACH IN ITS OWN TRY (a part that fails never stops the others):
 *   liveSnapshot_     for SP, then CPC: liveAdsTick_ · liveAdsBackTick_ · liveYoy_ · liveRange_ (15 Nov – 1 Dec)
 *                     then liveShopCpcTick_ · liveRecentTick_ · liveHist_ → the snapshot JSON (monthsGid '' here)
 *   liveMonthsTick_   month by product, a slice of the orders a run (monthWip → monthAsin)
 *   liveAmzTick_      live.html's MSI data (amzPage, amzWip)
 *   the months copy   liveMonthsPublish_'s data (LIVE_MONTHS_STAMP: copied only when it changed)
 * A part not built yet is null in LIVE_PARTS: skipped, named in the run's note, and the job stays WAITING. In: the ad parts
 * (11b-2, ads.ts) and the snapshot's parts (11b-3, snapshot.ts: Vansh's liveYoy_ / liveRange_ / liveHist_ as they are,
 * liveShopCpcTick_, liveRecentTick_). To come: months, MSI and the months copy (11b-4). The snapshot is written only once
 * every part in it is here (never a half-made snapshot).
 * A SIDE RUN starts from Apps Script's own LIVE_ADS_<b> / LIVE_ADSB_<b>, copied into its side state first (no Apps Script
 * route shows them: they are pasted from its Script properties, `sellora adsjobs state:copy LIVE_ADS_SP --side`). Without
 * them it is refused unless --force: it would start every type empty and ask Amazon for the whole archive again.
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
import type { LiveSnapshotId } from '../../../core/db/live-snapshot.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { writeCache } from '../../../core/jobs/live.ts';
import type { AdsTimer } from '../../ads/timers/jobs.ts';
import { cacheRead_, type TimerDeps } from '../../ads/timers/deps.ts';
import { msgOf } from '../plumbing.ts';
import { LIVE_JOB, liveCtx, type J, type LiveCtx, type LivePartFn } from './deps.ts';
import { LIVE_COPY_KEYS, liveAdsBackTick_, liveAdsCopySummary, liveAdsTick_ } from './ads.ts';
import { liveHistPart, liveRangePart, liveRecentTick_, liveShopCpcTick_, liveYoyPart } from './snapshot.ts';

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
  hist: liveHistPart, months: null, amz: null, monthsCopy: null,
};

/** What goes into the snapshot JSON: it is written only when every one of these is here. */
export const LIVE_SNAP_PARTS: readonly LivePart[] = ['yoy', 'range', 'shopCpc', 'recent', 'hist'];
/** After the snapshot, each in its own try, with Apps Script's log label. */
const LIVE_AFTER: readonly [LivePart, string][] = [['months', 'live months'], ['amz', 'live amazon'], ['monthsCopy', 'live months publish']];
export const LIVE_BRANDS: readonly Brand[] = ['SP', 'CPC'];

/** The mirrored caches it writes (core/jobs/live.ts): LIVE only when every one is in MIRROR_SKIP and nothing waits. */
export const LIVE_WRITES = ['adsDay', 'shopCPC', 'recent', 'monthAsin', 'monthWip', 'amzPage', 'amzWip'] as const;
/** A side run's copies of the live page's two rows (cache documents, never the table). */
export const LIVE_SIDE_DOCS: Record<LiveSnapshotId, string> = { snapshot: 'liveSnapshot', months: 'liveMonths' };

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

/** Where liveSnapshotWrite_ / liveMonthsPublish_ wrote the sheet. LIVE: the row of sellora.live_snapshot. SIDE: the cache
 *  document side_liveSnapshot / side_liveMonths — a side run never writes the table. */
export async function livePut_(x: LiveCtx, id: LiveSnapshotId, data: J): Promise<void> {
  const d = x.d;
  if (d.nm.side) {
    await writeCache(d.docs, d.nm, LIVE_SIDE_DOCS[id], data, LIVE_JOB);
    x.wrote.push(LIVE_SIDE_DOCS[id]);
    return;
  }
  if (!d.liveSnapshot) throw new Error('The live page table (sellora.live_snapshot) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).');
  await d.liveSnapshot.write(id, data, new Date(d.now()));
  x.wrote.push('live_snapshot.' + id);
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

/** The last snapshot made (live: the table's row; side: side_liveSnapshot), for the screen. */
async function liveState(d: TimerDeps): Promise<J> {
  let snap: J = null;
  if (d.nm.side) snap = await cacheRead_(d, LIVE_SIDE_DOCS.snapshot);
  else if (d.liveSnapshot) snap = (await d.liveSnapshot.read('snapshot'))?.data ?? null;
  return { snapshot: snap ? { day: snap.day, asOf: snap.asOf } : null };
}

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
  async appsScriptDone() {
    return { done: false, why: 'the live job\'s side-run gate (Apps Script\'s quiet gap between its 15-minute runs) is not built yet (batch 11b-5): '
      + 'with --force, run it only just after Apps Script\'s run' };
  },
  passDone: () => true,                                      // every run is a whole run (the months pass: 11b-4 / 11b-5)
  summary: st => 'snapshot ' + (st.snapshot ? 'of ' + (st.snapshot.day || '—') + ', made ' + (st.snapshot.asOf || '?') : 'never made'),
};
