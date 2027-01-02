/* Batch 13a: the ads timers BY HAND (npm run adsjobs: the side-run gate, --until-done stopped and carried on, status,
 * state:copy, --reset / --redo-ads / --recollect-sessions), the scheduler's live-or-waiting rule, jobAlert_, the read-only
 * list and tools/parity.ts --side. Stand-ins only (test/ads-13-standin.ts): no real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { ADS_KNOWN_READS, ADS_REPORT_TYPES_READ, isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { jobAlert_ } from '../src/core/jobs/alert.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { openSideRun, SIDE_RUN_LEASE } from '../src/core/jobs/side-run.ts';
import { buildServer } from '../src/server.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { adsJobs, NIGHTLY_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { NIGHTLY_HOLDS, nState_, nSaveState_ } from '../src/modules/ads/timers/nightly.ts';
import { weeklyKeys_ } from '../src/modules/ads/weekly.ts';
import { cacheDay, SIDE_BATCHES, SIDE_IGNORE, sideCompare } from '../../tools/parity.ts';
import { order, ordersOf, same } from './ads-standin.ts';
import { Amazon13, asin, MIN, runsOf, T0, timers13, type J } from './ads-13-standin.ts';

const TODAY = '2026-12-08';
const ALL = [...NIGHTLY_TIMER.writes];
const orders = () => ordersOf([order('SP', '2026-11-30', 'o1', asin('SP'), 2, 40), order('CPC', '2026-12-01', 'o3', asin('CPC'), 3, 60)]);

function held(weeks: string[], but: string[] = []): Record<string, number> {
  const have: Record<string, number> = {};
  for (const w of weeks.slice(0, -1)) for (const b of ['SP', 'CPC']) if (!but.includes(b + '|' + w)) have[b + '|' + w] = 2;
  return have;
}

async function setup(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders(), ...(o.env ? { env: o.env } : {}) });
  const weeks = weeklyKeys_(t.deps(true), 26);
  amazon.appsState = { ...amazon.appsState, sessHave: held(weeks) };
  const run = async (args: string[], io: { signal?: AbortSignal; stdin?: string; onLine?: (l: string) => void } = {}) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, {
      out: l => { out.push(l); io.onLine?.(l); }, ...(io.signal ? { signal: io.signal } : {}),
      ...(io.stdin !== undefined ? { stdin: async () => io.stdin! } : {}),
    }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  return { amazon, t, weeks, run };
}

/** The day the ERP builds shopSku itself (the hold lifted), for a test that needs the nightly LIVE. */
async function withErpShopSku<T>(fn: () => Promise<T>): Promise<T> {
  NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = true;
  try { return await fn(); } finally { NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = false; }
}

test('side run gate: refused (no Amazon call) unless Apps Script\'s own pass is done TODAY and no other side run is going; --force skips both', async () => {
  const { amazon, t, run } = await setup();
  const why = ' — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.';
  amazon.appsState = { day: '2026-12-07', phase: 'done' };
  let r = await run(['nightly']);
  assert.equal(r.code, 2);
  assert.equal(r.out.at(-1), 'Refused: Apps Script\'s nightly pass for 2026-12-08 is not done yet (its state: day 2026-12-07, phase done)' + why);
  amazon.appsState = { day: TODAY, phase: 'adsGet' };
  r = await run(['nightly']);
  assert.equal(r.out.at(-1), 'Refused: Apps Script\'s nightly pass for 2026-12-08 is not done yet (its state: day 2026-12-08, phase adsGet)' + why);
  amazon.appsDown = true;
  r = await run(['nightly']);
  assert.equal(r.out.at(-1), 'Refused: could not ask Apps Script: Apps Script\'s answer (503) was not JSON' + why);
  assert.deepEqual([...new Set(amazon.calls.map(c => c.api))], ['apps'], 'only Apps Script was asked (read-only ?cacheState)');
  assert.ok(amazon.calls.every(c => c.path.includes('cacheState=1') && c.path.includes('key=…')));
  assert.equal(runsOf(t.jobLog).length, 0);
  assert.equal(await t.services.props!.getProperty('side_NIGHTLY_STATE'), null);

  amazon.appsDown = false; amazon.appsState = { day: TODAY, phase: 'done', finishedAt: '2026-12-08 05:20' };
  const other = await t.leases.tryLock(SIDE_RUN_LEASE, 15 * MIN);                 // another side run (any job) is going
  r = await run(['nightly']);
  assert.equal(r.code, 2);
  assert.equal(r.out.at(-1), 'Refused: Another side run is going (one at a time, of any job). If one was stopped hard, its slot frees itself within 15 minutes. Or add --force.');
  assert.equal(amazon.calls.filter(c => c.api !== 'apps').length, 0);
  r = await run(['nightly', '--force']);
  assert.equal(r.code, 0, r.out.join('\n'));
  assert.equal(r.out[1], '  --force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going');
  assert.equal(r.out[2], '  --force: another side run holds the slot; running anyway');
  assert.ok(amazon.calls.some(c => c.api === 'ads'));
  await t.leases.release(other!);

  const { run: run2 } = await setup({ env: { APPS_SCRIPT_URL: '' } });
  r = await run2(['nightly']);
  assert.equal(r.code, 2);
  assert.equal(r.out.at(-1), 'A side run first asks Apps Script whether its own pass is done today: not set: APPS_SCRIPT_URL. Or add --force.');
});

test('--until-done stopped mid-pass (Ctrl-C / SSH closed): stops politely, frees the slot; the same command again carries on from the side state', async () => {
  const { amazon, t, weeks, run } = await setup();
  amazon.appsState.sessHave = held(weeks, ['SP|' + weeks[24]]);                  // one more week to collect: 4 ticks
  const ac = new AbortController();
  const r1 = await run(['nightly', '--until-done'], { signal: ac.signal, onLine: l => { if (l.startsWith('tick 1:')) ac.abort(); } });
  assert.equal(r1.code, 0);
  assert.deepEqual(r1.out.filter(l => l.startsWith('tick ')).length, 1);
  assert.equal(r1.out.at(-1), 'Stopped. Run the same command again to carry on from where it got to.');
  assert.equal(t.leases.held.has(SIDE_RUN_LEASE), false, 'the slot is given back at once');
  const st1 = await nState_(t.deps(true));
  assert.equal(st1.day, TODAY); assert.equal(st1.phase, 'sess');
  const asked = amazon.adsAsked.length;

  const r2 = await run(['nightly', '--until-done']);
  assert.equal(r2.code, 0, r2.out.join('\n'));
  assert.ok(!r2.out.some(l => l.includes('copied sessHave')), 'the side state already has it');
  assert.match(r2.out.find(l => l.startsWith('tick 1:'))!, /^tick 1: ok · day 2026-12-08 · phase sess /);
  assert.equal(r2.out.at(-1), 'The pass is done.');
  assert.equal(amazon.adsAsked.length, asked, 'no ad report asked again');
  assert.equal(t.logs.filter(l => l.msg === 'nightly: starting a FRESH pass').length, 1, 'carried on, no fresh pass');
  assert.equal((await nState_(t.deps(true))).sessHave['SP|' + weeks[24]], 1);
  assert.deepEqual(runsOf(t.jobLog).map(x => x.job + ' ' + x.status), ['side_nightly ok', 'side_nightly ok', 'side_nightly ok', 'side_nightly ok']);
});

test('a side run killed hard (no goodbye) holds the slot for at most 15 minutes', async () => {
  const { t, run } = await setup();
  const gate = await openSideRun({ leases: t.leases, appsScriptDone: async () => ({ done: true, why: 'done' }) });   // never released
  assert.equal(gate.ok, true);
  let r = await run(['nightly']);
  assert.match(r.out.at(-1)!, /^Refused: Another side run is going/);
  t.clock.t += 14 * MIN;
  r = await run(['nightly']);
  assert.equal(r.code, 2);
  t.clock.t += 1 * MIN + 1000;
  r = await run(['nightly']);
  assert.equal(r.code, 0, r.out.join('\n'));
});

test('status and state:copy (switch day): live or waiting with the names missing; NIGHTLY_STATE from Apps Script or pasted; refused when unsafe', async () => {
  const { amazon, t, run } = await setup();
  let r = await run(['status']);
  assert.equal(r.code, 0);
  same(r.out.slice(0, 3), [
    'nightly: WAITING (side runs by hand only) · not in MIRROR_SKIP: ' + ALL.join(', ') + ' · the ERP does not build shopSku / shopSkuCPC itself yet: turning off Apps Script\'s nightly would stop them (NIGHTLY_ERP_BUILDS_SHOPSKU = false; docs/runbook.md, the blocker)',
    '  real NIGHTLY_STATE: day — · phase idle · queued 0 ad report(s)',
    '  side side_NIGHTLY_STATE: day — · phase idle · queued 0 ad report(s)',
  ]);
  assert.match(r.out[3]!, /^v2: WAITING /);                                       // batch 13b (ads-13b-v2.test.ts)
  r = await run(['state:copy', 'NIGHTLY_STATE', '--from-apps-script']);
  assert.equal(r.code, 0);
  assert.match(r.out[0]!, /^Saved NIGHTLY_STATE \(\d+ characters\): day 2026-12-08 · phase done · queued 0 ad report\(s\) · finished 2026-12-08 05:20$/);
  same(JSON.parse((await t.services.props!.getProperty('NIGHTLY_STATE'))!), amazon.appsState);
  r = await run(['state:copy', 'NIGHTLY_STATE'], { stdin: ' {"day":"2026-12-08","phase":"sess","pending":[1]}\n' });
  assert.equal(r.out[0], 'Saved NIGHTLY_STATE (49 characters): day 2026-12-08 · phase sess · queued 1 ad report(s)');
  r = await run(['state:copy', 'NIGHTLY_STATE'], { stdin: 'not json' });
  same([r.code, r.out], [2, ['That is not JSON; nothing saved.']]);
  r = await run(['state:copy', 'NIGHTLY_STATE'], { stdin: '[1]' });
  same([r.code, r.out], [2, ['That is not a JSON object; nothing saved.']]);
  r = await run(['state:copy', 'NO_SUCH_STATE']);
  same([r.code, r.out], [2, ['Which stored value? NIGHTLY_STATE, V2N_STATE, MATCH_STATE, MATCH_BIZ_STATE, NIGHTLY_SALES_STATE, DEC_STATE, WINDOWS_STATE, PERIODS_STATE, BUDGETS_STATE, AD_CHANGES_STATE, AD_IDS_STATE, AD_PRODUCTS_STATE, TODAY_LIST_STATE, WEEK_SAVE_STATE, FIGURES_STATE, AD_MONTHS_STATE, LIVE_ADS_SP, LIVE_ADS_CPC, LIVE_ADSB_SP, LIVE_ADSB_CPC, LM_STATE, APM_STATE, KWS_STATE, AI_STYLE_STATE']]);
  r = await run(['nothing']);
  same([r.code, r.out], [2, ['Which one? status · state:copy <NAME> · nightly · v2 · match · matchbiz · nightlysales · ent · dec · windows · periods · budgets · changes · adids · adproducts · today · weeksave · figures · admonths · live · lm · apm · kws · style']]);
  assert.equal(amazon.calls.filter(c => c.api !== 'apps').length, 0);

  // once LIVE (every name in MIRROR_SKIP and the ERP hold lifted), its own ticks write NIGHTLY_STATE: copying is refused
  await withErpShopSku(async () => {
    const live = await setup({ env: { MIRROR_SKIP: ALL.join(',') } });
    const x = await live.run(['state:copy', 'NIGHTLY_STATE', '--from-apps-script']);
    same([x.code, x.out], [2, ['nightly is already LIVE here, so its own ticks write NIGHTLY_STATE: copy it BEFORE its names go into MIRROR_SKIP (or add --force).']]);
    const s = await live.run(['status']);
    assert.equal(s.out[0], 'nightly: LIVE');
  });
});

test('by hand: --reset (waits for a running tick, at most 8 minutes), --redo-ads, --recollect-sessions N', async () => {
  const { amazon, t, weeks, run } = await setup();
  let r = await run(['nightly', '--redo-ads']);
  const line = (x: { out: string[] }, start: string) => x.out.find(l => l.startsWith(start));
  assert.equal(line(r, 'No pass'), 'No pass in progress — run it with --reset instead.');
  r = await run(['nightly', '--until-done']);
  assert.equal(r.out.at(-1), 'The pass is done.');
  const d = t.deps(true);
  const st = await nState_(d);
  st.sessHave['SP|' + weeks[24]] = 1; st.sessHave['CPC|' + weeks[23]] = 1;
  await nSaveState_(d, st);
  r = await run(['nightly', '--recollect-sessions', '2']);
  assert.equal(line(r, 'Sessions:'), 'Sessions: 4 brand-week(s) will be asked for again, newest first, keeping Buy Box.');
  assert.match(line(r, 'tick 1:')!, /^tick 1: ok · day 2026-12-08 · phase sess /);

  const n = amazon.adsAsked.length, posts = amazon.calls.filter(c => c.path === '/reporting/reports').length;
  r = await run(['nightly', '--redo-ads']);
  assert.equal(line(r, 'Ad steps'), 'Ad steps reset: every ad scratch is cleared and the reports will be asked for again.');
  assert.equal(amazon.calls.filter(c => c.path === '/reporting/reports').length, posts + 14);
  assert.equal(amazon.adsAsked.length, n, 'Amazon\'s 425: the same reports handed back');

  const tick = await t.leases.tryLock('job:side_nightly', 60 * MIN);                // a tick that does not end
  const t0 = t.clock.now();
  r = await run(['nightly', '--reset']);
  same([r.code, r.out.at(-1)], [1, 'A tick held the lease for the whole wait (8 minutes), so the reset was NOT done. Try again.']);
  assert.ok(t.clock.now() - t0 >= 8 * MIN);
  await t.leases.release(tick!);
  r = await run(['nightly', '--reset']);
  assert.equal(line(r, 'Reset'), 'Reset — the next tick starts a fresh pass.');
  assert.match(line(r, 'tick 1:')!, /^tick 1: ok · day 2026-12-08 · phase sess /);
  assert.equal(t.logs.filter(l => l.msg === 'nightly: starting a FRESH pass' && l.o.reset === true).length, 1);
});

test('settings missing: the timer is left out with the names; by hand it refuses with them', async () => {
  const { t, run } = await setup({ env: { CPC_ADS_REFRESH_TOKEN: '', SP_ADS_PROFILE_ID: '' } });
  same(adsJobs(t.services).filter(j => 'skipped' in j), [...['nightly', 'v2', 'match', 'matchbiz', 'ent', 'dec', 'windows', 'periods', 'budgets', 'changes', 'adids', 'adproducts', 'live'].map(skipped => ({ skipped, missing: ['CPC_ADS_REFRESH_TOKEN'] })),
    { skipped: 'style', missing: ['CLAUDE_API_KEY'] }]);   // 12d (Vansh): style needs Claude's key, not set here
  same(moduleJobs(t.services).left.filter(l => l.job === 'nightly'), [{ job: 'nightly', missing: ['CPC_ADS_REFRESH_TOKEN'] }]);
  const r = await run(['nightly']);
  same([r.code, r.out], [2, ['nightly cannot run: not set: CPC_ADS_REFRESH_TOKEN (they live in the droplet\'s environment).']]);
});

test('scheduler: a waiting job is never planned (logged with the names missing from MIRROR_SKIP); live once every name is skipped and nothing waits', async () => {
  const plan = (env: Record<string, string>, timersOn: boolean) => async () => {
    const { t } = await setup({ env });
    const logs: { o: J; m: string }[] = [];
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn, mirrorSkip: String(env.MIRROR_SKIP ?? '').split(',').filter(Boolean),
      logger: { info: (o, m) => { logs.push({ o, m }); } }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    const n = sch.start(moduleJobs(t.services).jobs);
    return { n, logs, planned: sch.planned };
  };
  let x = await plan({ MIRROR_SKIP: 'weekly,ads' }, true)();
  assert.equal(x.planned.has('nightly'), false);
  same(x.logs.find(l => l.o.job === 'nightly')!, { o: { job: 'nightly', notInMirrorSkip: ALL.filter(n => n !== 'weekly' && n !== 'ads'),
    waiting: ['the ERP does not build shopSku / shopSkuCPC itself yet: turning off Apps Script\'s nightly would stop them (NIGHTLY_ERP_BUILDS_SHOPSKU = false; docs/runbook.md, the blocker)'] },
  m: 'job is WAITING (not live): its timer does not run here; a run by hand writes side_ copies' });

  await withErpShopSku(async () => {
    x = await plan({ MIRROR_SKIP: ALL.join(',') }, true)();
    same(x.logs.find(l => l.o.job === 'nightly'), { o: { job: 'nightly' }, m: 'job is LIVE: every cache it writes is in MIRROR_SKIP' });
    assert.equal(x.planned.get('nightly')!.toISOString(), '2026-12-08T00:10:00.000Z', 'every 10 minutes: 05:40 India time');
    x = await plan({ MIRROR_SKIP: ALL.join(',') }, false)();
    assert.equal(x.n, 0);
    assert.ok(x.logs.some(l => l.m === 'TIMERS is not 1: no job runs on its own (run them by hand)'));
  });
});

test('jobAlert_: ALERT_TO (else MAIL_FROM) gets "New Sellora: job failed: <job>",'
  + ' at most once in 6 hours per job + problem; never throws', async () => {
  let clock = T0;
  const sent: { to: string; subject: string; body: string }[] = [];
  const warn: string[] = [];
  const d = { config: { ALERT_TO: 'ops@standin.test' }, scriptCache: new ScriptCache(() => clock), session: { effectiveUserEmail: () => 'jobs@standin.test' },
    mail: { sendEmail: async (to: unknown, subject?: string, body?: string) => { sent.push({ to: String(to), subject: String(subject), body: String(body) }); } },
    log: { warn: (_o: object, m: string) => { warn.push(m); } }, now: () => new Date(clock) };
  await jobAlert_(d, 'Pricing-API nightly (weekly)', 'boom');
  await jobAlert_(d, 'Pricing-API nightly (weekly)', 'boom');
  same(sent, [{ to: 'ops@standin.test', subject: 'New Sellora: job failed: Pricing-API nightly (weekly)', body: 'Pricing-API nightly (weekly) failed at 2026-12-08T00:00:00.000Z\n\nboom'
    + '\n\nThis mail repeats at most once every 6 hours for the same problem. The server\'s log and sellora.job_runs have the full story.' }]);
  await jobAlert_(d, 'Pricing-API nightly (weekly)', 'another problem');
  await jobAlert_(d, 'AmazonMatch', 'boom');
  assert.equal(sent.length, 3);
  clock += 6 * 3600_000 + 1000;
  await jobAlert_(d, 'Pricing-API nightly (weekly)', 'boom');
  assert.equal(sent.length, 4, 'again after 6 hours');
  await jobAlert_({ ...d, config: {} }, 'x', 'y');
  assert.equal(sent.at(-1)!.to, 'jobs@standin.test');
  await jobAlert_({ ...d, mail: { sendEmail: async () => { throw new Error('smtp down'); } } }, 'z', 'y');
  same(warn, ['jobAlert_ could not send']);
});

test('read-only list (batch 13a): the three Sponsored Products list reads and the nightly\'s report types; creating or changing is still a write', () => {
  const named = (n: string) => ADS_KNOWN_READS.find(r => r.name === n)!;
  for (const [n, p] of [['listSponsoredProductsProductAds', '/sp/productAds/list'], ['listSponsoredProductsAdGroups', '/sp/adGroups/list'],
    ['listSponsoredProductsCampaigns', '/sp/campaigns/list']] as const) {
    assert.equal(named(n).method, 'POST');
    assert.equal(knownAdsRead('POST', p), n);
    assert.equal(knownAdsRead('GET', p), null);
    assert.equal(isAdsWrite('POST', p), false);
    assert.equal(isAdsWrite('POST', p.replace('/list', '')), true, 'creating one is a write');
    assert.equal(isAdsWrite('PUT', p.replace('/list', '')), true, 'changing one is a write');
    assert.equal(isAdsWrite('POST', p.replace('/list', '/delete')), true, 'deleting one is a write');
  }
  same(ADS_REPORT_TYPES_READ.map(r => r.type), ['spAdvertisedProduct', 'spSearchTerm', 'spTargeting', 'spCampaigns', 'sbCampaigns', 'sdCampaigns']);
  for (const r of ADS_REPORT_TYPES_READ.slice(1, 4)) assert.match(r.by, /the nightly adsAsk step: [^;]* \(batch 13a\)/);
});

/* ---------------- tools/parity.ts --side ---------------- */

const listen = (s: Server) => new Promise<number>(res => s.listen(0, '127.0.0.1', () => res((s.address() as { port: number }).port)));

test('parity --side: batch-13a = what the nightly writes here (not daily); Apps Script\'s <name> against Sellora\'s side_<name>, the same day only', async () => {
  same(SIDE_BATCHES['batch-13a'], ALL.filter(n => n !== 'daily'));
  assert.ok(SIDE_IGNORE.includes('at') && SIDE_IGNORE.includes('stAt'));
  assert.equal(cacheDay({ ok: true, data: { at: '2026-12-08 05:30' } }), TODAY);
  assert.equal(cacheDay({ ok: true, data: { d: {} } }), null);

  const weekly = (at: string, units = 3) => ({ at, rows: { SP: { [asin('SP')]: { '2026-11-29': [units, 60] } } }, check: { checked: 0, bad: [], at } });
  const old: Record<string, J> = { weekly: weekly('2026-12-08 05:12'), ads: { at: '2026-12-08 05:12', d: {} } };
  const fakeAppsScript = createServer((req, res) => {
    const c = new URL(req.url ?? '/', 'http://x').searchParams.get('cache') ?? '';
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(old[c] ? { ok: true, name: c, data: old[c] } : { ok: false, error: 'nothing cached for "' + c + '" yet' }));
  });
  const { t } = await setup();
  const app = await buildServer(t.config, { services: t.services, writerOf: async () => ({ why: 'x' }) });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const env = { APPS_SCRIPT_URL: `http://127.0.0.1:${await listen(fakeAppsScript)}/exec`, PARITY_NEW_URL: `http://127.0.0.1:${(app.server.address() as { port: number }).port}/exec`, API_KEY: 'k' };
  const said: string[] = [], log = console.log;
  console.log = (...a: unknown[]) => { said.push(a.join(' ')); };
  try {
    const docs = t.services.cacheDocs!;
    assert.equal(await sideCompare('weekly', env), 2);
    assert.match(said.at(-1)!, /^Sellora has no side_weekly yet\. Run the timer by hand on the droplet first/);
    await docs.write('main', 'side_weekly', weekly('2026-12-08 06:05'));
    assert.equal(await sideCompare('weekly', env), 0);
    assert.equal(said.at(-1), 'Same answer.');
    await docs.write('main', 'side_weekly', weekly('2026-12-08 06:05', 4));
    assert.equal(await sideCompare('weekly', env), 1);
    assert.match(said.at(-1)!, /^1 difference\(s\):/);
    await docs.write('main', 'side_weekly', weekly('2026-12-09 05:40'));
    assert.equal(await sideCompare('weekly', env), 2);
    assert.equal(said.at(-1), 'Not the same day: Apps Script\'s weekly is from 2026-12-08, the side copy from 2026-12-09. Run the side copy again after Apps Script\'s pass of the same day, then compare.');
    assert.equal(await sideCompare('srchTerm', env), 2);
    assert.match(said.at(-1)!, /^Apps Script has no srchTerm cache: /);
    // the real name (the mirror's) is never what --side reads
    await docs.write('ads', 'ads', { at: '2026-12-08 05:12', d: {} });
    assert.equal(await sideCompare('ads', env), 2);
    assert.match(said.at(-1)!, /^Sellora has no side_ads yet/);
  } finally {
    console.log = log;
    await app.close();
    fakeAppsScript.close();
  }
});
