/* npm run adsjobs — THE ADS TIMERS BY HAND (batch 13, 8 Dec 2026). Run it ON THE DROPLET (the settings live there).
 *
 *   npm run adsjobs -- status                       each timer: live or side (and the names still missing from
 *                                                   MIRROR_SKIP), its real state and its side state
 *   npm run adsjobs -- nightly                      ONE tick, now
 *   npm run adsjobs -- nightly --until-done         a tick every 10 minutes, in this terminal (foreground), until the pass is
 *                                                   done (at most 12 hours). Ctrl-C or a closed SSH stops it politely; the
 *                                                   same command again carries on from where it got to.
 *   npm run adsjobs -- nightly --reset              (nightlyRunNow) a fresh pass on the next tick, whatever the hour; waits up
 *                                                   to 8 minutes for a running tick to finish first
 *   npm run adsjobs -- nightly --redo-ads           (adsRedo) ask for the ad reports again; nothing else in the pass moves
 *   npm run adsjobs -- nightly --recollect-sessions 8   (sessionsRecollect) ask again for the last 8 finished weeks of sessions
 *   npm run adsjobs -- v2 [--until-done] [--reset]  the second worker (13b), the same way (--reset = v2RunNow)
 *   npm run adsjobs -- match [--until-done] [--reset]   Amazon's own day totals (13c), the same way (--reset = matchRunNow);
 *                                                   since the split (21 Dec 2026) only matchAds
 *   npm run adsjobs -- matchbiz [--until-done] [--reset] [--allow-first-fill]   match's Business Reports part, matchBiz
 *                                                   (its own state MATCH_BIZ_STATE); --allow-first-fill: the two-year
 *                                                   first fill a scheduled pass holds back, once (match.ts matchAllowFill)
 *   npm run adsjobs -- ent                          (entRunNow) one read of the Sponsored Products set-up (13d): adEntities,
 *                                                   and the portfolio names: adPortfolios (UI 5; side_adPortfolios on a side run)
 *   npm run adsjobs -- dec [--until-done] [--reset] search terms / targets / placements, settled and recent (13d; --reset =
 *                                                   decRunNow)
 *   npm run adsjobs -- windows [--until-done] [--reset]   the same three for the last 14 and 60 days (22 Dec 2026; new, no
 *                                                   Apps Script twin): stD14 … plcD60
 *   npm run adsjobs -- periods [--until-done] [--reset]   the same three for last week and this month (29 Dec 2026; new, no
 *                                                   Apps Script twin): stLastWeek … plcMonth
 *   npm run adsjobs -- budgets [--until-done] [--reset]   each campaign's daily budget and spend (23 Dec 2026; new, no
 *                                                   Apps Script twin): adBudgets, adCampDays
 *   npm run adsjobs -- changes [--until-done] [--reset]   Amazon's own record of ad changes, for PPC History (26 Dec 2026; new, no
 *                                                   Apps Script twin): adChanges
 *   npm run adsjobs -- adids [--until-done] [--reset]   Amazon's Ad ID of every product ad, for pausing one in the bulk file (26 Dec 2026;
 *                                                   new, no Apps Script twin): adIds
 *   npm run adsjobs -- adproducts [--until-done] [--reset]   which product an ad was for, the last 7, 14 and 60 days (30 Dec 2026; new, no
 *                                                   Apps Script twin): agD7, agD14, agD60
 *   npm run adsjobs -- today [--reset]              Today's list and the Campaign builder's ready words, with the page's own code (24 Dec
 *                                                   2026; new, no Apps Script twin, no Amazon call): adTodayList, adReadyWords; --reset =
 *                                                   made now, whatever the time of the last one
 *   npm run adsjobs -- weeksave [--reset]           last night's figures into the weekly store, with the page's own code (25 Dec 2026; new, no Apps
 *                                                   Script twin, no Amazon call). A side run does everything but the save; --reset = now,
 *                                                   whatever it did before
 *   npm run adsjobs -- nightlysales [--until-done] [--reset]   the products' sales from Sellora's own orders (2 Jan 2027; no Amazon call):
 *                                                   daily, weekly, dailyAsin, v2_weekly, v2_dailyAsin; --reset = a fresh pass now
 *   npm run adsjobs -- figures [--reset]            Sellora's figures against Amazon's, and how the live feed's last reads went (2 Jan 2027; new,
 *                                                   no Apps Script twin, no Amazon call); --reset = compare now, whatever the hour
 *   npm run adsjobs -- live [--until-done] [--reset]   liveSnapshotJob (batch 11b: modules/sales/timers): ONE run now;
 *                                                   --until-done: a run in each of Apps Script's quiet gaps until today's
 *                                                   months pass is done; --reset: a fresh months pass (Sellora only)
 *   npm run adsjobs -- lm [--until-done] [--reset] [--aplus-now]   lmTick (batch 12a: modules/listing/timers): ONE tick
 *                                                   now; --reset = lmRunNow (a full pass on the next tick), --aplus-now =
 *                                                   lmAplusNow; --until-done: a tick every 5 minutes during a full pass
 *                                                   (else 10) until no pass is under way or asked for
 *   npm run adsjobs -- state:copy MATCH_STATE       SWITCH DAY: the stored value pasted in (JSON, ended by Ctrl-D) is saved
 *                                                   under its REAL name; NIGHTLY_STATE can come from Apps Script itself:
 *                                                   state:copy NIGHTLY_STATE --from-apps-script. Also a timer's other
 *                                                   stored values (the live job's LIVE_ADS_SP …). --side: saved as
 *                                                   side_<NAME>, for a side run to start from (never a real name)
 * LIVE OR SIDE (core/jobs/live.ts): a timer whose caches are all in MIRROR_SKIP runs LIVE (real names). Otherwise this is a
 * SIDE RUN: side_ copies, side state, side scratch — never a real name — and it starts ONLY when Apps Script's same pass is
 * done today and no other side run is going (core/jobs/side-run.ts), unless --force. A timer whose Apps Script twin runs
 * all day (live, every 15 minutes) goes instead only in Apps Script's quiet gap, before EVERY tick (its sideGap): with
 * --until-done it waits for a gap — the first one too — a check a minute, at most 30 minutes each time. A gap check may
 * itself wait (the live job watches two of Apps Script's caches for 2 minutes, 12-0): Ctrl-C cuts that wait short too.
 * Every tick goes through the runner (one job_runs row: "nightly" or "side_nightly", "v2" or "side_v2", "match", "matchbiz", "ent",
 * "dec", "windows", "periods", "budgets", "changes", "adids", "adproducts", "today", "weeksave" or their side_ names; its lease). Amazon: reads only.
 * Exit 0 = ok, 1 = a tick failed, 2 = refused / not set up. */
import type { Services } from '../../../core/services.ts';
import { liveCheck, mirrorSkipOf, naming } from '../../../core/jobs/live.ts';
import { askAppsScript, openSideRun, type AppsScriptAsk, type SideSlot } from '../../../core/jobs/side-run.ts';
import { msgOf, type J } from '../plumbing.ts';
import { stateGet, timerDeps, todayLocal, type TimerDeps, type TimerLog } from './deps.ts';
import { ADS_TIMERS, adsTimerMissing, timerMissing, type AdsTimer, type GapCheck } from './jobs.ts';
import { nightlyRecollectSessions, nightlyRedoAds } from './nightly.ts';

export interface HandIo {
  out(line: string): void;
  /** Ctrl-C / a closed SSH (SIGINT, SIGHUP, SIGTERM). */
  signal?: AbortSignal;
  /** What was pasted in (state:copy). */
  stdin?: () => Promise<string>;
}
export interface HandOpts {
  log?: TimerLog;
  now?: () => number;
  /** The gap between ticks with --until-done (10 minutes, as the trigger). */
  tickGapMs?: number;
  maxTicks?: number;
  /** A sideGap timer (live) with --until-done: how often to look for Apps Script's next quiet gap, and for how long. */
  gapPollMs?: number;
  gapWaitMs?: number;
}

export const TICK_GAP_MS = 10 * 60_000;
export const MAX_TICKS = 72;                       // 12 hours of 10-minute ticks
const RESET_WAIT_MS = 8 * 60_000;
export const GAP_POLL_MS = 60_000;
export const GAP_WAIT_MS = 30 * 60_000;

const appsScriptAsk = (s: Services): AppsScriptAsk | null =>
  (s.config.APPS_SCRIPT_URL && s.config.API_KEY ? { url: s.config.APPS_SCRIPT_URL, apiKey: s.config.API_KEY, fetch: s.fetch } : null);

/** What the timer's summary and passDone look at: its stored value, or (ent) what readState gives. */
const stateOf = (t: AdsTimer, d: TimerDeps): Promise<J> => (t.readState ? t.readState(d) : stateGet(d, t.stateKey!));
/** Where that comes from, for the screen: the stored value's name, or the cache it reads. */
const stateLabel = (t: AdsTimer, d: TimerDeps) => (t.stateLabel ? t.stateLabel(d.nm) : t.stateKey ? d.nm.state(t.stateKey) : d.nm.cache(t.writes[0]!));

const word = (args: string[]) => args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--recollect-sessions');

export async function adsByHand(s: Services, args: string[], io: HandIo, o: HandOpts = {}): Promise<number> {
  const words = word(args);
  const cmd = words[0] ?? '';
  if (cmd === 'status') return status(s, io, o);
  if (cmd === 'state:copy') return stateCopy(s, words[1] ?? '', args, io, o);
  const t = ADS_TIMERS.find(x => x.name === cmd);
  if (!t) { io.out('Which one? ' + ['status', 'state:copy <NAME>', ...ADS_TIMERS.map(x => x.name)].join(' · ')); return 2; }
  return runTimer(s, t, args, io, o);
}

async function runTimer(s: Services, t: AdsTimer, args: string[], io: HandIo, o: HandOpts): Promise<number> {
  const missing = timerMissing(t, s);
  if (missing.length) { io.out(t.name + ' cannot run: not set: ' + missing.join(', ') + ' (they live in the droplet\'s environment).'); return 2; }
  const force = args.includes('--force'), untilDone = args.includes('--until-done');
  const skip = mirrorSkipOf(s.config);
  const lc = liveCheck(t.writes, skip, t.waiting(skip));
  const nm = naming(!lc.live);
  const d = timerDeps(s, nm, { ...(o.log ? { log: o.log } : {}), ...(o.now ? { now: o.now } : {}), ...(io.signal ? { stop: io.signal } : {}) });
  if (lc.live) io.out(t.name + ': LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.');
  else {
    io.out(t.name + ': SIDE RUN — writes side_ copies only (' + nm.job(t.name) + ', ' + stateLabel(t, d) + '), never a real name. Not live: '
      + [...(lc.missing.length ? ['not in MIRROR_SKIP: ' + lc.missing.join(', ')] : []), ...lc.waiting].join('; ') + '.');
  }

  let slot: SideSlot | null = null, ask: AppsScriptAsk | null = null, mark = '';
  const gapOf = t.sideGap;
  let found: GapCheck | null = null;                  // --until-done's first gap: the gate takes it as it is (no second check)
  if (nm.side) {
    ask = appsScriptAsk(s);
    if (!ask && !force) {
      io.out('A side run first asks Apps Script whether its own pass is done today: not set: '
        + ['APPS_SCRIPT_URL', 'API_KEY'].filter(n => !s.config[n as 'API_KEY']).join(', ') + '. Or add --force.');
      return 2;
    }
    if (t.sideNeeds) {
      const miss = await t.sideNeeds(d);
      if (miss.length && !force) {
        io.out('Refused: a side run of ' + t.name + ' starts from Apps Script\'s own stored values, copied into its side state first. Not copied yet: '
          + miss.join(', ') + '. Paste each from Apps Script\'s Script properties (Project Settings): '
          + miss.map(m => 'sellora adsjobs state:copy ' + m.replace(/^side_/, '') + ' --side').join(' · ') + ' (the value, then Ctrl-D). Or add --force.');
        return 2;
      }
      if (miss.length) io.out('  --force: ' + miss.join(', ') + ' not copied: the side run starts them empty');
    }
    if (gapOf && ask && !force && untilDone) {
      // --until-done waits for the first quiet gap too (no slot held while waiting)
      const w = await waitForGap(s, gapOf, ask, d, '', io, null, o, true);
      if (!w.ok) { io.out(w.why === STOPPED ? w.why : 'Refused: ' + w.why); return 2; }
      found = w.gap;
    }
    const gate = await openSideRun({ leases: s.leases, force, noAmazon: !!t.noAmazon,
      appsScriptDone: async () => {
        if (!ask) return { done: false, why: 'Apps Script not asked' };
        if (!gapOf) return t.appsScriptDone(ask, d);
        const g = found ?? await gapOf(ask, d);
        mark = g.mark;
        return g;
      } });
    if (!gate.ok) { io.out(io.signal?.aborted ? STOPPED : 'Refused: ' + gate.why); return 2; }
    gate.notes.forEach(n => io.out('  ' + n));
    slot = gate.slot;
    if (t.seedSide) {
      try { const note = await t.seedSide(ask, d); if (note) io.out('  ' + note); }
      catch (e) { io.out('  could not copy from Apps Script: ' + msgOf(e)); }
    }
  }

  let code = 0;
  try {
    if (io.signal?.aborted) { io.out(STOPPED); return 2; }   // Ctrl-C during the gate's check: no tick
    if (args.includes('--reset') && !t.reset) io.out(t.name + ' has no pass to reset: every run reads everything.');
    else if (args.includes('--reset') && t.reset) {
      const reset = t.reset;
      const r = await withTickLease(d, 'job:' + nm.job(t.name), () => reset(d));
      if (!r.ok) { io.out('A tick held the lease for the whole wait (8 minutes), so the reset was NOT done. Try again.'); return 1; }
      io.out(r.value?.reset ? 'Reset — the next tick starts a fresh pass.' : 'The reset did NOT stick: ' + JSON.stringify(r.value).slice(0, 200));
    }
    for (const [flag, act] of Object.entries(t.actions ?? {})) {
      if (!args.includes(flag)) continue;
      const r = await withTickLease(d, 'job:' + nm.job(t.name), () => act(d));
      if (!r.ok) { io.out('A tick held the lease for the whole wait (8 minutes), so ' + flag + ' was NOT done. Try again.'); return 1; }
      io.out(r.value);
    }
    if (t.name === 'nightly' && args.includes('--redo-ads')) io.out(await nightlyRedoAds(d));
    const ri = args.indexOf('--recollect-sessions');
    if (t.name === 'nightly' && ri >= 0) io.out(await nightlyRecollectSessions(d, args[ri + 1]));

    const max = o.maxTicks ?? MAX_TICKS;
    for (let n = 1; ; n++) {
      const run = await s.runner.runJob(nm.job(t.name), () => t.tick(d), { leaseMs: t.leaseMs });
      const st = await stateOf(t, d);
      io.out('tick ' + n + ': ' + run.status + (run.error ? ' (' + run.error + ')' : '') + ' · ' + t.summary(st)
        + (run.details?.wrote && (run.details.wrote as string[]).length ? ' · wrote ' + (run.details.wrote as string[]).map(nm.cache).join(', ') : '')
        + (run.details?.note ? ' · ' + String(run.details.note) : ''));
      if (run.status === 'failed') code = 1;
      if (!untilDone) break;
      if (t.passDone(st, todayLocal(d))) { io.out('The pass is done.'); break; }
      if (n >= max) { io.out('Stopped after ' + n + ' ticks; run the same command again to carry on.'); break; }
      if (slot && gapOf && ask && !force) {
        const w = await waitForGap(s, gapOf, ask, d, mark, io, slot, o, false);
        if (!w.ok) { io.out(w.why); break; }
        mark = w.gap.mark;
        io.out('  ' + w.gap.why);
        continue;
      }
      if (await waitOrStop(s, io.signal, o.tickGapMs ?? (t.tickGapMs ? t.tickGapMs(st) : TICK_GAP_MS))) {
        io.out(STOPPED);
        break;
      }
      if (slot && !(await slot.renew())) { io.out(SLOT_LOST); break; }
    }
  } finally {
    await slot?.release();
  }
  return code;
}

const STOPPED = 'Stopped. Run the same command again to carry on from where it got to.';
const SLOT_LOST = 'Another side run took the slot; stopping. Run this again once it is done.';

/** A sideGap timer (live): look for Apps Script's quiet gap that follows a newer run than `last` (the gap of the last
 *  tick), now (`now`) and then a check a minute, for at most 30 minutes; the side-run slot is taken again each minute.
 *  The first wait of --until-done holds no slot yet (`slot` null) and says once what it waits for. */
async function waitForGap(s: Services, gapOf: NonNullable<AdsTimer['sideGap']>, ask: AppsScriptAsk, d: TimerDeps, last: string,
  io: HandIo, slot: SideSlot | null, o: HandOpts, now: boolean): Promise<{ ok: true; gap: GapCheck } | { ok: false; why: string }> {
  const waitMs = o.gapWaitMs ?? GAP_WAIT_MS, until = d.now() + waitMs;
  for (let n = 0; ; n++) {
    if (n > 0 || !now) {
      if (await waitOrStop(s, io.signal, o.gapPollMs ?? GAP_POLL_MS)) return { ok: false, why: STOPPED };
      if (slot && !(await slot.renew())) return { ok: false, why: SLOT_LOST };
    }
    let g: GapCheck;
    try { g = await gapOf(ask, d); } catch (e) { g = { done: false, why: 'could not ask Apps Script: ' + msgOf(e), mark: last }; }
    if (io.signal?.aborted) return { ok: false, why: STOPPED };
    if (g.done && g.mark !== last) return { ok: true, gap: g };
    if (n === 0 && !slot) io.out('Waiting for Apps Script\'s quiet gap (a check a minute, at most ' + Math.round(waitMs / 60_000) + ' minutes): ' + g.why);
    if (d.now() >= until) {
      return { ok: false, why: 'No new quiet gap of Apps Script\'s within ' + Math.round(waitMs / 60_000) + ' minutes (' + g.why + '). Run the same command again to carry on.' };
    }
  }
}

/** Wait between ticks; true = stopped (Ctrl-C, SSH closed). */
async function waitOrStop(s: Services, signal: AbortSignal | undefined, ms: number): Promise<boolean> {
  if (signal?.aborted) return true;
  if (!signal) { await s.sleep(ms); return false; }
  await Promise.race([s.sleep(ms), new Promise<void>(res => signal.addEventListener('abort', () => res(), { once: true }))]);
  return signal.aborted;
}

/** Hold the timer's own lease while `fn` runs (nightlyRunNow waited up to 8 minutes for a running tick). */
async function withTickLease<T>(d: TimerDeps, name: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  if (!d.leases) return { ok: true, value: await fn() };
  const until = d.now() + RESET_WAIT_MS;
  for (;;) {
    const lease = await d.leases.tryLock(name, 60_000);
    if (lease) {
      try { return { ok: true, value: await fn() }; } finally { await d.leases.release(lease).catch(() => undefined); }
    }
    if (d.now() >= until) return { ok: false };
    await d.sleep(5000);
  }
}

async function status(s: Services, io: HandIo, o: HandOpts): Promise<number> {
  const missing = adsTimerMissing(s);
  if (missing.length) { io.out('Not set: ' + missing.join(', ') + ' (they live in the droplet\'s environment).'); return 2; }
  const skip = mirrorSkipOf(s.config);
  for (const t of ADS_TIMERS) {
    const lc = liveCheck(t.writes, skip, t.waiting(skip));
    io.out(t.name + ': ' + (lc.live ? 'LIVE' : 'WAITING (side runs by hand only)')
      + (lc.missing.length ? ' · not in MIRROR_SKIP: ' + lc.missing.join(', ') : '') + (lc.waiting.length ? ' · ' + lc.waiting.join('; ') : ''));
    for (const side of [false, true]) {
      const d = timerDeps(s, naming(side), o.now ? { now: o.now } : {});
      io.out('  ' + (side ? 'side' : 'real') + ' ' + stateLabel(t, d) + ': ' + t.summary(await stateOf(t, d)));
    }
  }
  return 0;
}

/** SWITCH DAY: Apps Script's stored value, saved under its REAL name (port-map 3c: MATCH_STATE, LM_STATE …). */
async function stateCopy(s: Services, key: string, args: string[], io: HandIo, o: HandOpts): Promise<number> {
  const t = ADS_TIMERS.find(x => (x.stateKey && x.stateKey === key) || x.copyKeys?.includes(key));
  if (!t) { io.out('Which stored value? ' + ADS_TIMERS.flatMap(x => [x.stateKey, ...(x.copyKeys ?? [])]).filter(Boolean).join(', ')); return 2; }
  const side = args.includes('--side');
  if (!s.props) { io.out('Not set: SUPABASE_URL, SUPABASE_SERVICE_KEY (the stored values live in the database).'); return 2; }
  const skip = mirrorSkipOf(s.config);
  const lc = liveCheck(t.writes, skip, t.waiting(skip));
  if (!side && lc.live && !args.includes('--force')) {
    io.out(t.name + ' is already LIVE here, so its own ticks write ' + key + ': copy it BEFORE its names go into MIRROR_SKIP (or add --force).');
    return 2;
  }
  let text = '';
  if (args.includes('--from-apps-script')) {
    if (key !== 'NIGHTLY_STATE') { io.out('Only NIGHTLY_STATE can be read from Apps Script (?cacheState); paste the others from its Script properties.'); return 2; }
    const ask = appsScriptAsk(s);
    if (!ask) { io.out('Not set: APPS_SCRIPT_URL, API_KEY.'); return 2; }
    const a = await askAppsScript(ask, { cacheState: '1' });
    if (!a.ok || !a.state) { io.out('Apps Script did not answer its state: ' + JSON.stringify(a).slice(0, 200)); return 2; }
    text = JSON.stringify(a.state);
  } else {
    if (!io.stdin) { io.out('Paste the value (JSON), then Ctrl-D.'); return 2; }
    text = (await io.stdin()).trim();
  }
  let v: J;
  try { v = JSON.parse(text); } catch { io.out('That is not JSON; nothing saved.'); return 2; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) { io.out('That is not a JSON object; nothing saved.'); return 2; }
  const d = timerDeps(s, naming(side), o.now ? { now: o.now } : {});
  const name = d.nm.state(key);
  await s.props.setProperty(name, JSON.stringify(v));
  io.out('Saved ' + name + ' (' + JSON.stringify(v).length + ' characters): '
    + (t.stateKey === key ? t.summary(await stateOf(t, d)) : t.copySummary ? t.copySummary(key, v) : 'ok'));
  return 0;
}
