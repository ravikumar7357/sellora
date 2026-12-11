/* BATCH 12c-2 (Vansh): the keyword scout's routes — kwscout:run (kwsAsk_, "Run now") and kwscout:status (kwsStatus_) —
 * and kwsKick (services.kick → the scheduler runs job kws once, 1 s later, only with TIMERS=1 and kws live). The answers
 * and the stored values are checked against the OLD .gs (KeywordScout.gs in a sandbox), then through the server's door
 * (both brands, a missing parameter, an error), then the whole path with a real scheduler on an injected timer. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { loadConfig } from '../src/core/config/env.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { mirrorSkipOf } from '../src/core/jobs/live.ts';
import { adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { kwsAsk_, kwsStatus_, kwsTypes_, KWS_MAX_TYPES } from '../src/modules/listing/timers/kws.ts';
import { routes } from '../src/modules/listing/index.ts';
import { Clock, MIN, runsOf, type J } from './ads-13-standin.ts';
import { Amazon12v, Catalog12v, IST, catItem, gsBox, timers12v } from './listing-12v-standin.ts';

const same = (actual: unknown, expected: unknown, msg?: string) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
const T = IST('11:20');
const RUN = { by: 'weekly', started: T - 3 * MIN, types: kwsTypes_([]), i: 2, calls: 6, fail: 1, tries: 1, note: 'placemat: search failed (500) — trying again at the next tick' };
const LAST = { ms: T - 8 * 24 * 60 * MIN, at: '2026-11-30 11:20', by: 'run now', types: 7, fail: 0, calls: 21 };

interface Step { route: 'run' | 'status'; types?: string }
/** Both sides from the same KWS_STATE / KWS_EXTRA, the same clock and the same asks: each answer, the stored values after
 *  it, and the one-off trigger (.gs) / kick (here) must be the same. */
async function both(o: { state?: J; extra?: J }, steps: Step[]) {
  const clock = new Clock(T);
  const box = gsBox({ files: ['KeywordScout.gs'], clock });
  const t = timers12v({ clock });
  const props = t.services.props!;
  for (const [k, v] of [['KWS_STATE', o.state], ['KWS_EXTRA', o.extra]] as [string, J][]) {
    if (v === undefined) continue;
    box.props.set(k, JSON.stringify(v));
    await props.setProperty(k, JSON.stringify(v));
  }
  const kicks: [string, number][] = [];
  const kick = (job: string, ms: number) => { kicks.push([job, ms]); return false; };
  for (const s of steps) {
    clock.t += MIN;
    const old = s.route === 'run' ? box.ctx.kwsAsk_(s.types) : box.ctx.kwsStatus_();
    const ours = s.route === 'run' ? await kwsAsk_(t.deps(false), s.types, kick) : await kwsStatus_(t.deps(false));
    same(ours, old, s.route + ' ' + (s.types ?? ''));
    same([await props.getProperty('KWS_STATE'), await props.getProperty('KWS_EXTRA')], [box.props.get('KWS_STATE') ?? null, box.props.get('KWS_EXTRA') ?? null], 'stored values after ' + s.route);
    if (s.route === 'run') {
      // the .gs: the old kwsKick trigger deleted, one new one 1 s on; here: one kick of job kws, 1 s on (it replaces a waiting one)
      same(box.triggers, [['kwsKick', 'after 1000']]);
      same(kicks.at(-1), ['kws', 1000]);
    }
  }
  same(kicks.length, steps.filter(x => x.route === 'run').length, 'one kick per ask');
  return { t, kicks, box };
}

test('kwscout:status answers exactly as the .gs: never run; a run under way (progress); a finished run (last, next = 7 days on); asked', async () => {
  await both({}, [{ route: 'status' }]);
  await both({ state: { run: RUN, last: LAST } }, [{ route: 'status' }]);
  await both({ state: { last: LAST, ask: T - MIN } }, [{ route: 'status' }]);
  await both({ state: 'not an object' as unknown as J }, [{ route: 'status' }]);
  const { t } = await both({ state: { last: LAST } }, [{ route: 'status' }]);
  const a = await kwsStatus_(t.deps(false));
  same(a, { ok: true, running: false, asked: 0, last: LAST, next: '2026-12-07 11:20', progress: null });
});

test('kwscout:run answers exactly as the .gs: asks for a run (asked = now), saves KWS_EXTRA from types (cleaned at the run, at most 15 here), a run under way is not asked again; no types / bad entries leave KWS_EXTRA as it was', async () => {
  const many = Array.from({ length: 18 }, (_, i) => 't' + i + '~search ' + i + '~PT' + i).join(',');
  const { kicks } = await both({ state: { last: LAST }, extra: [['old', 'old one', '']] }, [
    { route: 'run', types: 'chair pad~chair pads~CHAIR_PAD,rug~rug pads' },
    { route: 'status' },
    { route: 'run' },                                      // no types: KWS_EXTRA kept
    { route: 'run', types: 'x,,~' },                       // nothing with a ~: kept
    { route: 'run', types: many },                         // 18 → 15 saved
  ]);
  same(kicks, [['kws', 1000], ['kws', 1000], ['kws', 1000], ['kws', 1000]]);
  await both({ state: { run: RUN } }, [{ route: 'run', types: 'chair pad~chair pads' }, { route: 'status' }]);
  await both({}, [{ route: 'run', types: '' }]);
  const { t } = await both({}, [{ route: 'run', types: many }]);
  same(JSON.parse((await t.services.props!.getProperty('KWS_EXTRA'))!).length, KWS_MAX_TYPES);
});

/* ============================== through the door ============================== */

async function door(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon12v();
  amazon.catalog = new Catalog12v(q => [catItem('B0' + q.length + 'AAAAAAA', { brand: 'Other', title: q + ' bestseller', rank: 10 })]);
  const t = timers12v({ clock: new Clock(T), amazon, ...(o.env ? { env: o.env } : {}) });
  const app = await buildServer(t.config, { services: t.services, writerOf: async () => ({ why: 'x' }) });
  const get = async (q: string) => (await app.inject({ method: 'GET', url: '/exec?key=k&' + q })).json();
  return { t, app, get, amazon };
}

test('the door: ?kwscout=status and ?kwscout=run are ported (the listing module); brand= is ignored (Ridhi and CPC answer the same); run with no types (the missing parameter) still asks', async () => {
  const keys = routes.map(r => r.key);
  assert.ok(keys.includes('kwscout:run') && keys.includes('kwscout:status'));
  const { t, app, get } = await door();
  same(await get('kwscout=status'), { ok: true, running: false, asked: 0, last: null, next: '', progress: null });
  same(await get('kwscout=status&brand=SP'), await get('kwscout=status&brand=CPC'));
  const a = await get('kwscout=run&brand=CPC');
  assert.ok(a.asked > 0);
  same([a.ok, a.running, a.last, a.next, a.progress], [true, false, null, '', null]);
  same(await t.services.props!.getProperty('KWS_EXTRA'), null, 'no types: KWS_EXTRA not written');
  await get('kwscout=run&brand=SP&types=' + encodeURIComponent('chair pad~chair pads~CHAIR_PAD'));
  same(JSON.parse((await t.services.props!.getProperty('KWS_EXTRA'))!), [['chair pad', 'chair pads', 'CHAIR_PAD']]);
  same(await t.services.props!.getProperty('side_KWS_STATE'), null, 'a route uses the real names only');
  same(runsOf(t.jobLog), [], 'TIMERS = 0 here: nothing runs (the kick is not connected)');
  await app.close();
});

test('the door: an error — no database — answers { ok: false } naming the settings, never a value', async () => {
  const app = await buildServer(loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k' }), { writerOf: async () => ({ why: 'x' }) });
  for (const q of ['kwscout=status', 'kwscout=run&types=a~b']) {
    const r = (await app.inject({ method: 'GET', url: '/exec?key=k&' + q })).json();
    same(r.ok, false, q);
    assert.match(r.error, /is not set up on this backend \(not set: .*SUPABASE_URL/, q);
  }
  await app.close();
});

/* ============================== the kick, with a real scheduler ============================== */

function scheduled(t: ReturnType<typeof timers12v>, timersOn: boolean) {
  const set: { fn: () => void; ms: number }[] = [];
  const jobs = adsJobs(t.services, t.log, t.clock.now).filter((j): j is JobDef => 'run' in j);
  const s = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn, mirrorSkip: mirrorSkipOf(t.config), now: () => new Date(t.clock.now()),
    setTimer: (fn, ms) => { set.push({ fn, ms }); return set.length; }, clearTimer: () => undefined });
  s.start(jobs);
  t.services.kick = (job, ms) => s.kick(job, ms);         // as src/index.ts connects it
  return { s, set };
}

test('Run now with TIMERS = 1 and kws LIVE (kwScout in MIRROR_SKIP): the kws job runs once, 1 s later, through the runner (job_runs row via kick) — the scan is done, kwScout written', async () => {
  const { t, app, get, amazon } = await door({ env: { TIMERS: '1', MIRROR_SKIP: 'kwScout' } });
  const { s, set } = scheduled(t, true);
  const before = set.length;
  await get('kwscout=run');
  same(set.length, before + 1);
  same(set.at(-1)!.ms, 1000);
  set.at(-1)!.fn();
  for (let i = 0; i < 50 && !runsOf(t.jobLog).some(r => r.status !== 'running'); i++) await new Promise(r => setImmediate(r));
  const runs = runsOf(t.jobLog);
  same(runs.map(r => [r.job, r.status, (r.details as J)?.via]), [['kws', 'ok', 'kick']]);
  assert.ok(amazon.spLines().length >= 5, 'the scan ran');
  same(((await t.services.cacheDocs!.read('main', 'kwScout')) as J).by, 'run now');
  same((await get('kwscout=status')).last.by, 'run now');
  s.stop();
  await app.close();
});

test('Run now while kws is NOT live (TIMERS = 1, kwScout not in MIRROR_SKIP) or TIMERS = 0: the ask is saved, nothing runs (the hourly tick starts it once live)', async () => {
  for (const env of [{ TIMERS: '1' }, { TIMERS: '0', MIRROR_SKIP: 'kwScout' }] as Record<string, string>[]) {
    const { t, app, get, amazon } = await door({ env });
    const { s, set } = scheduled(t, env.TIMERS === '1');
    const before = set.length;
    assert.ok((await get('kwscout=run')).asked > 0, JSON.stringify(env));
    same(set.length, before, 'no kick: ' + JSON.stringify(env));
    same([runsOf(t.jobLog), amazon.spLines()], [[], []]);
    s.stop();
    await app.close();
  }
});
