/* BATCH 12a-1: lmTick's shell (ListingMatch.gs lmTick / lmTick_): the order (a full pass when due or asked; else the daily
 * A+ read; else a light pass 09:00–21:00), LM_STATE, lmPlanFull_, the lease job:lm, the rate (LM_TIMER_MIN 5 / 10), the
 * script minutes (lmUsageAdd_, lmDailyLimit_), its writes, --reset and --aplus-now (live once its names are in MIRROR_SKIP: every part is built since 12a-5). Each piece is checked against the
 * .gs itself (a sandbox: listing-12-standin.ts gsLm) on the same input. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { adsJobs, adsTimerMissing, ADS_TIMERS } from '../src/modules/ads/timers/jobs.ts';
import {
  LM_PART_STEP, LM_PARTS, LM_TIMER, LM_WRITES, lmDailyLimit_, lmFullStep_, lmNeeds, lmPlanFull_, lmTick_, lmUsageAdd_, lmWaiting,
  type LmParts,
} from '../src/modules/listing/timers/lm.ts';
import * as CORE from '../src/modules/listing/timers/lm-core.ts';
import { LM_BUDGET_MS, lmCtx, lmErr_, lmNextRun_, lmNote_, lmSave_ } from '../src/modules/listing/timers/lm-core.ts';
import { same } from './ads-standin.ts';
import { Clock, MIN, runsOf, type J } from './ads-13-standin.ts';
import { IST, gsLm, lmStubs, timers12, withLmParts, type LmEffects } from './listing-12-standin.ts';

const DAY = '2026-12-08';
const ALL_PARTS = Object.keys(LM_PART_STEP) as (keyof LmParts)[];
/** What the timer waits for with one part not built (here lmLight_: every part is built since 12a-5). */
const WAIT = 'parts not built yet: ' + ['lmLight_'].map(k => k + ' (' + LM_PART_STEP[k as keyof LmParts] + ')').join(', ')
  + ' — turning off Apps Script\'s lmTick would stop them';

/** One tick both ways, from the same LM_STATE at the same time: the .gs's lmTick_ (its steps the stand-ins) and Sellora's
 *  (the same stand-ins as its parts) → { st: LM_STATE after, steps: what ran } for each. */
async function both(at: number, state: J, fx: LmEffects = {}) {
  const props = new Map<string, string>([['LM_STATE', JSON.stringify(state)]]);
  const clock = new Clock(at);
  const g = gsLm({ now: clock.now, props });
  const gsIn = g.lmReportsIn_, gl: string[] = [];
  Object.assign(g, lmStubs(gl, fx).gs);
  g.lmTick_();
  const gs = { st: JSON.parse(props.get('LM_STATE')!), steps: gl };
  clock.t = at;
  const t = timers12({ clock });
  await t.services.props!.setProperty('LM_STATE', JSON.stringify(state));
  const ol: string[] = [];
  await withLmParts(lmStubs(ol, fx, gsIn).ours, () => lmTick_(lmCtx(t.deps(false))));
  const ours = { st: JSON.parse((await t.services.props!.getProperty('LM_STATE'))!), steps: ol };
  return { gs, ours, t };
}

/** A full pass as the .gs plans it at `at`. */
const planAt = (at: number, readFrom: string): J => gsLm({ now: () => at }).lmPlanFull_(readFrom);
/** The stand-in steps of a pass that reads straight through: the SKU list, every listing, every ASIN, the reports in. */
const THROUGH: LmEffects = {
  lmReports_: (_st, _b, xb) => { for (const k of ['L', 'F', 'S']) xb.rep[k].st = 'done'; },
  lmSkuList_: (_st, _b, xb) => { xb.kl = 1; xb.ks = 'report'; xb.n = 3; },
  lmItems_: (_st, _b, xb) => { xb.i = 3; xb.ki = 1; xb.kx = 1; xb.kf = 1; },
  lmCatalogStep_: (_st, _b, xb) => { xb.ci = xb.cn = 2; xb.ca = xb.cx = xb.cf = 1; },
  lmWrite_: (_st, _b, xb) => { xb.ph = 'done'; },
  lmFinishFull_: st => { st.run = null; },
};

test('lmTick_ runs ListingMatch.gs\'s order: the .gs\'s own lmTick_, with the same stand-in steps, ends with the same LM_STATE having run the same steps', async () => {
  const cases: [string, number, J, LmEffects, string[]][] = [
    ['12:29: no slot due yet → the A+ check, then a light pass (09:00–21:00, none yet today)', IST('12:29'), {}, {}, ['lmAplusDue_', 'lmLight_']],
    ['12:30: the 13:00 slot is due → a full pass: its reports now, the reading waits for 13:00', IST('12:30'), {}, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['13:05: the pass reads straight through: the SKU list, Listings Items, Catalog, the reports in → the write; both done → finished',
      IST('13:05'), { slots: { [DAY + '|13']: 1 }, run: planAt(IST('12:30'), DAY + ' 13:00') }, THROUGH,
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmItems_ SP', 'lmCatalogStep_ SP', 'lmWrite_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC', 'lmItems_ CPC',
        'lmCatalogStep_ CPC', 'lmWrite_ CPC', 'lmFinishFull_']],
    ['08:00, --reset (lmRunNow): a full pass at once, the reading too', IST('08:00'), { reset: true }, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['18:10, neither slot run today: ONE pass covers both, reading at once', IST('18:10'), {}, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['a pass begun by the older version (v 1): begun again, with a note', IST('15:00'), { slots: { [DAY + '|13']: 1 }, run: { v: 1, kind: 'full' } }, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['slots older than 2 days go when a pass starts', IST('12:30'), { slots: { '2026-12-05|18': 1, '2026-12-06|13': 1, '2026-12-07|18': 1 } }, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['--reset while a pass runs: that pass carries on, the reset waits', IST('13:20'), { reset: true, slots: { [DAY + '|13']: 1 }, run: planAt(IST('12:30'), DAY + ' 13:00') }, {},
      ['lmReports_ SP', 'lmSkuList_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']],
    ['15:00, A+ due: planned, the ask cleared, its first step; no light pass in that tick', IST('15:00'), { slots: { [DAY + '|13']: 1 }, apAsk: true },
      { apDue: () => true }, ['lmAplusDue_', 'lmAplusPlan_', 'lmAplusStep_']],
    ['an A+ read under way: its step only', IST('15:05'), { slots: { [DAY + '|13']: 1 }, ap: { day: DAY, B: {} } }, {}, ['lmAplusDue_', 'lmAplusStep_']],
    ['21:00: no light pass after 21:00 (nothing saved)', IST('21:00'), { slots: { [DAY + '|13']: 1, [DAY + '|18']: 1 } }, {}, ['lmAplusDue_']],
    ['14:00, the last light pass 10 minutes ago: none', IST('14:00'), { slots: { [DAY + '|13']: 1 }, lightAt: IST('13:50') }, {}, ['lmAplusDue_']],
    ['14:05, 15 minutes after it: a light pass', IST('14:05'), { slots: { [DAY + '|13']: 1 }, lightAt: IST('13:50') }, {}, ['lmAplusDue_', 'lmLight_']],
  ];
  for (const [what, at, state, fx, steps] of cases) {
    const r = await both(at, state, fx);
    same([what, r.ours], [what, r.gs]);
    same([what, r.ours.steps], [what, steps]);
  }
  // what the plan says, from the 12:30 case: the reading waits for 13:00; one pass for both slots at 18:10 reads at once
  same((await both(IST('12:30'), {})).ours.st.run.readFrom, DAY + ' 13:00');
  const late = (await both(IST('18:10'), {})).ours.st;
  same([late.slots, late.run.readFrom], [{ [DAY + '|13']: 1, [DAY + '|18']: 1 }, '']);
});

test('a full pass starts clean: every lmScr_<b>_* scratch of a pass cut short is dropped; an A+ read drops lmApScr_<b>', async () => {
  const t = timers12({ clock: new Clock(IST('12:30')) });
  const sc = t.services.scratch!;
  for (const b of ['SP', 'CPC']) for (const k of ['R', 'K', 'A', 'L', 'C']) await sc.append('lm', 'lmScr_' + b + '_' + k, { k: 1, items: { x: 1 } });
  await sc.append('lm', 'lmApScr_SP', { k: 'docs' });
  await withLmParts(lmStubs([]).ours, () => lmTick_(lmCtx(t.deps(false))));
  for (const b of ['SP', 'CPC']) for (const k of ['R', 'K', 'A', 'L', 'C']) same(await sc.readRaw('lm', 'lmScr_' + b + '_' + k), []);
  same((await sc.readRaw('lm', 'lmApScr_SP')).length, 1);                // not an A+ read's start
  t.clock.set('2026-12-08T09:30:00Z');                                     // 15:00 IST, the pass finished
  await t.services.props!.setProperty('LM_STATE', JSON.stringify({ slots: { [DAY + '|13']: 1 } }));
  await withLmParts(lmStubs([], { apDue: () => true }).ours, () => lmTick_(lmCtx(t.deps(false))));
  same(await sc.readRaw('lm', 'lmApScr_SP'), []);
  // a side run: side_lm's scratch only
  await sc.append('lm', 'lmScr_SP_K', { k: 'list' });
  await t.services.props!.setProperty('side_LM_STATE', JSON.stringify({ reset: true }));
  await withLmParts(lmStubs([]).ours, () => lmTick_(lmCtx(t.deps(true))));
  same((await sc.readRaw('lm', 'lmScr_SP_K')).length, 1);
});

test('lmFullStep_ as the .gs: the 30-second rule, Amazon slowing us down (429), any other error cut to 200, a brand that gave up, the finish', async () => {
  const run = async (st0: J, fx: LmEffects, at = IST('13:10')) => {
    const clock = new Clock(at), out: J[] = [];
    for (const side of ['gs', 'ours'] as const) {
      clock.t = at;
      const st = JSON.parse(JSON.stringify(st0)), log: string[] = [];
      const t0 = clock.now(), left = () => LM_BUDGET_MS - (clock.now() - t0);
      const fxc: LmEffects = { ...fx };
      if (fx.lmReports_) fxc.lmReports_ = (s, b, xb) => { fx.lmReports_!(s, b, xb); if ((xb as J).slow) clock.t += 4 * MIN + 1000; };
      if (side === 'gs') {
        const g = gsLm({ now: clock.now });
        Object.assign(g, lmStubs(log, fxc).gs);
        g.lmFullStep_(st, left);
      } else {
        const t = timers12({ clock });
        const g = gsLm({ now: clock.now });
        await withLmParts(lmStubs(log, fxc, g.lmReportsIn_).ours, () => lmFullStep_(lmCtx(t.deps(false)), st, left));
      }
      out.push({ st, log });
    }
    same(out[1], out[0]);
    return out[1] as { st: J; log: string[] };
  };
  const st = () => ({ run: planAt(IST('12:30'), DAY + ' 13:00') });
  // a brand whose step used the time: the other waits for the next tick (left ≤ 30 s)
  const slow = st();
  slow.run.B.SP.slow = 1;
  let r = await run(slow, { lmReports_: () => undefined });
  same(r.log, ['lmReports_ SP', 'lmSkuList_ SP']);
  // 429 → "Amazon asked us to slow down — next tick"; the rest of the tick is skipped
  r = await run(st(), { lmSkuList_: (_s, b) => { if (b === 'SP') throw new Error('Amazon answered 429: QuotaExceeded'); } });
  same([r.log, r.st.errors, r.st.run.errors], [['lmReports_ SP', 'lmSkuList_ SP'], ['[2026-12-08 13:10] Amazon asked us to slow down — next tick'],
    ['[2026-12-08 13:10] Amazon asked us to slow down — next tick']]);
  r = await run(st(), { lmReports_: () => { throw new Error('x'.repeat(300)); } });
  same(r.st.errors, ['[2026-12-08 13:10] ' + 'x'.repeat(180)]);       // lmErr_ keeps 180 of the 200
  // SP gave up (no All Listings report), CPC done → the pass is finished
  const ended = st();
  ended.run.B.SP.ph = 'gave'; ended.run.B.CPC.ph = 'done';
  r = await run(ended, {});
  same(r.log, ['lmFinishFull_']);
  // write phase: only the write
  const writing = st();
  writing.run.B.SP.ph = 'write';
  r = await run(writing, {});
  same(r.log, ['lmWrite_ SP', 'lmReports_ CPC', 'lmSkuList_ CPC']);
});

test('the small pieces, against the .gs: the constants, lmPlanFull_, lmSave_ (8,800 characters), lmErr_ / lmNote_, lmNextRun_, lmDailyLimit_, lmUsageAdd_', async () => {
  const at = IST('12:30'), g = gsLm({ now: () => at });
  for (const k of ['LM_BUDGET_MS', 'LM_FULL_HOURS', 'LM_EARLY_MIN', 'LM_TICK_MIN', 'LM_TICK_FULL_MIN', 'LM_LIGHT_FROM', 'LM_LIGHT_TO', 'LM_LIGHT_EVERY_MIN',
    'LM_BRANDS', 'LM_LABEL', 'LM_REPORTS', 'LM_REPORT_NAME', 'LM_TICK_GAP_MIN'] as const) same([k, (CORE as J)[k]], [k, g[k]]);
  const t = timers12({ clock: new Clock(at) }), x = lmCtx(t.deps(false));
  same(lmPlanFull_(x, DAY + ' 13:00'), g.lmPlanFull_(DAY + ' 13:00'));
  same(lmPlanFull_(x, ''), g.lmPlanFull_(''));

  // lmSave_: past 8,800 characters the oldest errors go, then the run's, then the notes, then the run's
  const big = (): J => ({ errors: Array.from({ length: 8 }, (_, i) => 'e' + i + 'x'.repeat(900)), notes: Array.from({ length: 6 }, (_, i) => 'n' + i + 'y'.repeat(900)),
    run: { v: 2, errors: Array.from({ length: 8 }, (_, i) => 'r' + i + 'z'.repeat(700)), notes: ['rn' + 'w'.repeat(500)] }, slots: {} });
  g.lmSave_(big());
  await lmSave_(x, big());
  const saved = (await t.services.props!.getProperty('LM_STATE'))!;
  same(saved, g.props.get('LM_STATE'));
  assert.ok(saved.length <= 8800 && JSON.parse(saved).errors.length === 0);

  const a: J = { run: { v: 2 } }, b: J = { run: { v: 2 } };
  for (let i = 0; i < 10; i++) { g.lmErr_(a, 'fault ' + i + ' ' + 'q'.repeat(200)); lmErr_(x, b, 'fault ' + i + ' ' + 'q'.repeat(200)); }
  for (let i = 0; i < 8; i++) { g.lmNote_(a, 'note ' + i); lmNote_(x, b, 'note ' + i); }
  same(b, a);
  same([b.errors.length, b.run.errors.length, b.notes.length], [8, 8, 6]);

  for (const [hhmm, st] of [['08:00', {}], ['12:00', {}], ['14:00', { slots: { [DAY + '|13']: 1 }, lightAt: IST('13:50') }], ['19:00', { slots: { [DAY + '|13']: 1, [DAY + '|18']: 1 } }],
    ['22:00', {}], ['13:00', { reset: true }], ['13:00', { run: { kind: 'full' } }]] as [string, J][]) {
    same([hhmm, lmNextRun_(st, IST(hhmm), 'Asia/Kolkata')], [hhmm, gsLm({ now: () => IST(hhmm) }).lmNextRun_(st)]);
  }
  for (const mail of ['team@gmail.com', 'x@GoogleMail.com', 'vishesh@ridhihome.com', '']) same(lmDailyLimit_(mail), gsLm({ now: () => at, mail }).lmDailyLimit_());

  // lmUsageAdd_: the first run of a day, one more, one after a gap of more than 25 minutes, a new day
  const props = new Map<string, string>(), clock = new Clock(IST('09:00'));
  const gu = gsLm({ now: clock.now, props }), tu = timers12({ clock }), xu = lmCtx(tu.deps(false));
  for (const [start, took] of [['09:00', 2], ['09:10', 3], ['10:00', 1], ['10:10', 4]] as [string, number][]) {
    clock.t = IST(start) + took * MIN;
    gu.lmUsageAdd_(IST(start));
    await lmUsageAdd_(xu, IST(start));
    same(JSON.parse((await tu.services.props!.getProperty('LM_USAGE'))!), JSON.parse(props.get('LM_USAGE')!));
  }
  same(JSON.parse((await tu.services.props!.getProperty('LM_USAGE'))!), { day: DAY, ms: 10 * MIN, runs: 4, longest: 4 * MIN, gaps: ['09:13–10:00'], last: IST('10:14') });
  clock.t = IST('00:05', '2026-12-09');
  gu.lmUsageAdd_(IST('00:04', '2026-12-09'));
  await lmUsageAdd_(xu, IST('00:04', '2026-12-09'));
  same(JSON.parse((await tu.services.props!.getProperty('LM_USAGE'))!), JSON.parse(props.get('LM_USAGE')!));
  same(JSON.parse((await tu.services.props!.getProperty('LM_USAGE'))!).runs, 1);
});

test('the rate: scheduled every 5 minutes, a run goes only on LM_TIMER_MIN\'s minutes (10, or 5 while a full pass runs); lmTimer_ sets it; by hand always', async () => {
  const t = timers12({ clock: new Clock(IST('13:05')) });
  t.amazon.lm.plan.SP = { L: { status: ['IN_PROGRESS', 'IN_PROGRESS', 'DONE'] } };   // Ridhi's All Listings report is in at its 3rd check: the pass spans 3 ticks
  const job = adsJobs(t.services, t.log, t.clock.now).find(j => 'name' in j && j.name === 'lm');
  assert.ok(job && 'run' in job);
  same([job.schedule, job.leaseMs, job.writes, job.waiting], [{ everyMinutes: 5 }, 7 * MIN, LM_WRITES, []]);
  const props = t.services.props!;
  let r = await job.run();                                                   // 13:05, LM_TIMER_MIN not set (10): not this minute
  same(r, { details: { note: 'not this minute: lmTick runs every 10 minutes now (LM_TIMER_MIN; every 5 while a full pass runs)' } });
  same(await props.getProperty('LM_STATE'), null);
  t.clock.set('2026-12-08T07:40:00Z');                                       // 13:10: a tick — the 13:00 pass starts
  r = await job.run();
  same(r, { details: { wrote: ['lmListings_CPC_1_0', 'lmCatalog_CPC_1_0', 'lmMeta'] } });   // reading at once (13:10 is past 13:00): CPC read and written; Ridhi waits for its report
  same([JSON.parse((await props.getProperty('LM_STATE'))!).run.startedAt, await props.getProperty('LM_TIMER_MIN')], ['2026-12-08 13:10', '5']);
  t.clock.set('2026-12-08T07:45:00Z');                                       // 13:15: every 5 minutes now
  r = await job.run();
  same(r, { details: { wrote: [] } });                                       // Ridhi's report: not in yet
  same(JSON.parse((await props.getProperty('LM_USAGE'))!).runs, 2);       // the run that did nothing is not a tick
  // 13:20: Ridhi's report is in, Ridhi read and written: the pass finished — back to every 10 minutes
  t.clock.set('2026-12-08T07:50:00Z');
  r = await job.run();
  same(r, { details: { wrote: ['lmListings_SP_1_0', 'lmCatalog_SP_1_0', 'lmMeta'] } });
  same([JSON.parse((await props.getProperty('LM_STATE'))!).run, await props.getProperty('LM_TIMER_MIN')], [null, '10']);
  t.clock.set('2026-12-08T07:55:00Z');                                       // 13:25
  same((await job.run()).details?.note, 'not this minute: lmTick runs every 10 minutes now (LM_TIMER_MIN; every 5 while a full pass runs)');
  // a run by hand goes at any minute (here a side run, --force: past its gate)
  const out: string[] = [];
  const code = await adsByHand(t.services, ['lm', '--force'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  assert.equal(code, 0);
  assert.match(out.at(-1)!, /^tick 1: ok · full pass started 2026-12-08 13:25 · /);   // its own side state: the 13:00 pass is due there
});

test('held until its names are in MIRROR_SKIP: writes lmMeta, lmAplus_SP, lmAplus_CPC (the part tabs follow lmMeta); every part built (12a-5) — WAITING while any part is not, even with every name in MIRROR_SKIP', async () => {
  const built = Object.values(LM_PARTS).filter(Boolean).length;
  same([LM_TIMER.name, LM_TIMER.writes, LM_TIMER.stateKey, LM_TIMER.leaseMs], ['lm', ['lmMeta', 'lmAplus_SP', 'lmAplus_CPC'], 'LM_STATE', 7 * MIN]);
  same(ADS_TIMERS.map(x => x.name), ['nightly', 'v2', 'match', 'matchbiz', 'nightlysales', 'ent', 'dec', 'windows', 'periods', 'budgets', 'changes', 'adids', 'adproducts', 'today', 'weeksave', 'figures', 'admonths', 'live', 'lm', 'apm', 'kws', 'style']);
  same([built, lmWaiting()], [ALL_PARTS.length, []]);
  same(liveCheck(LM_TIMER.writes, [...LM_WRITES], LM_TIMER.waiting([...LM_WRITES])), { live: true, missing: [], waiting: [] });
  await withLmParts({ lmLight_: null }, async () => {
    same(lmWaiting(), [WAIT]);
    same(liveCheck(LM_TIMER.writes, [...LM_WRITES], LM_TIMER.waiting([...LM_WRITES])), { live: false, missing: [], waiting: [WAIT] });
  });
  const every = Object.fromEntries(ALL_PARTS.map(k => [k, async () => undefined])) as J;
  await withLmParts(every, async () => {
    same(lmWaiting(), []);
    same(liveCheck(LM_TIMER.writes, [...LM_WRITES], []).live, true);
    same(liveCheck(LM_TIMER.writes, ['lmMeta'], []), { live: false, missing: ['lmAplus_SP', 'lmAplus_CPC'], waiting: [] });
  });
  same(Object.values(LM_PARTS).filter(Boolean).length, built);            // put back
});

test('settings: lmTick needs both brands\' SP-API logins and the database — no Ads login; left out with the names when one is missing', () => {
  const noAds = timers12({ env: { SP_ADS_CLIENT_ID: '', CPC_ADS_REFRESH_TOKEN: '' } });
  same([lmNeeds(noAds.services), adsTimerMissing(noAds.services)], [[], ['SP_ADS_CLIENT_ID', 'CPC_ADS_REFRESH_TOKEN']]);
  const jobs = adsJobs(noAds.services);
  same(jobs.filter(j => 'skipped' in j).map(j => (j as J).skipped), ['nightly', 'v2', 'match', 'matchbiz', 'ent', 'dec', 'windows', 'periods', 'budgets', 'changes', 'adids', 'adproducts', 'live', 'style']);   // style (12d, Vansh): no CLAUDE_API_KEY here
  assert.ok(jobs.some(j => 'name' in j && j.name === 'lm'));
  const noCpc = timers12({ env: { CPC_REFRESH_TOKEN: '' } });
  same(adsJobs(noCpc.services).find(j => 'skipped' in j && j.skipped === 'lm'), { skipped: 'lm', missing: ['CPC_REFRESH_TOKEN'] });
});

test('by hand: a side run waits for Apps Script\'s latest due pass (refused unless --force); --reset (lmRunNow), --aplus-now (lmAplusNow); side_ names only; both brands; state:copy LM_STATE', async () => {
  const t = timers12({ clock: new Clock(IST('13:10')) });
  const run = async (args: string[], stdin?: string) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l), ...(stdin ? { stdin: async () => stdin } : {}) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  const SIDE = 'lm: SIDE RUN — writes side_ copies only (side_lm, side_LM_STATE), never a real name. Not live: not in MIRROR_SKIP: lmMeta, lmAplus_SP, lmAplus_CPC.';
  let r = await run(['lm']);
  same([r.code, r.out], [2, [SIDE, 'Refused: Apps Script\'s full pass due 2026-12-08 12:30 has not finished yet (its lmMeta: nothing cached for "lmMeta" yet)'
    + ' — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']]);
  r = await run(['lm', '--reset', '--force']);
  same([r.code, r.out.slice(1)], [0, ['  --force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going',
    'Reset — the next tick starts a fresh pass.',
    'tick 1: ok · no pass running · next full pass at 18:00 (its reports asked at 17:30) · light pass from 2026-12-08 13:25'
      + ' · script time today 0 min in 1 run(s) (Apps Script allows 360 a day: a Google Workspace account)'
      + ' · wrote side_lmListings_SP_1_0, side_lmCatalog_SP_1_0, side_lmMeta, side_lmListings_CPC_1_0, side_lmCatalog_CPC_1_0']]);
  // the whole pass in one tick (12a-4): its own side state and side_ caches; Apps Script's names untouched
  const side = JSON.parse((await t.services.props!.getProperty('side_LM_STATE'))!);
  // lightAt: when it finished (after each brand's Listings and Catalog waits, 250 + 600 ms); lightFrom: when it started
  same([side.run, side.reset, side.lightAt, side.lightFrom], [null, false, IST('13:10') + 2 * (250 + 600), { SP: IST('13:10'), CPC: IST('13:10') }]);
  same([await t.services.props!.getProperty('LM_STATE'), await t.services.props!.getProperty('side_LM_TIMER_MIN')], [null, null]);
  same([await t.services.cacheDocs!.read('lm', 'lmMeta'), (await t.services.cacheDocs!.read('main', 'side_lmMeta') as J).lastFull.brands], [null, ['SP', 'CPC']]);
  same(runsOf(t.jobLog).map(x => [x.job, x.status]), [['side_lm', 'ok']]);
  r = await run(['lm', '--aplus-now', '--force']);
  assert.equal(r.out[2], 'A+ is read on the next tick that no full pass is using.');
  // the tick after it reads A+ at once (12a-5): apAsk is used up, apDay set, side_lmAplus_<b> written
  assert.match(r.out[3]!, / · wrote side_lmAplus_SP, side_lmMeta, side_lmAplus_CPC$/);
  const sideAp = JSON.parse((await t.services.props!.getProperty('side_LM_STATE'))!);
  same([sideAp.apAsk, sideAp.apDay, sideAp.ap], [false, DAY, null]);
  assert.ok(await t.services.cacheDocs!.read('main', 'side_lmAplus_SP'));
  // switch day: Apps Script's LM_STATE, pasted, under its real name
  r = await run(['state:copy', 'LM_STATE'], JSON.stringify({ slots: { [DAY + '|13']: 1 }, lightAt: IST('13:00') }));
  assert.equal(r.code, 0);
  assert.match(r.out[0]!, /^Saved LM_STATE \(\d+ characters\): no pass running · next full pass at 18:00 \(its reports asked at 17:30\) · light pass from 2026-12-08 13:15 · script time today 0 min in 0 run\(s\) /);
  same(JSON.parse((await t.services.props!.getProperty('LM_STATE'))!), { slots: { [DAY + '|13']: 1 }, lightAt: IST('13:00') });
  // the side run asked Amazon for its reports (12a-2), read its listings and catalog (12a-3) and wrote its caches (12a-4): Amazon reads only
  assert.ok(t.amazon.calls.filter(c => c.api !== 'apps').every(c => c.method === 'GET' || c.path === '/reports/2021-06-30/reports'), 'reads only');
});
