/* TAKING TURNS AT AMAZON'S SP-API (core/amazon/gateway.ts SpApiLimiter + token-bucket.ts, in client.ts fetchRaw; the setting
 * AMAZON_LIMITER; the column wait_ms, migration 0014). Stand-ins only: a fake Amazon, the test's own clock, nothing really waits. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ConfigError, loadConfig } from '../src/core/config/env.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { AdsApi } from '../src/core/ads/login.ts';
import { AmazonCalls, askedBy } from '../src/core/amazon/calls.ts';
import { SpApi } from '../src/core/amazon/client.ts';
import { HOLD_MAX_MS, SpApiLimiter, type LimiterMode } from '../src/core/amazon/gateway.ts';
import { SP_LIMITS } from '../src/core/amazon/limits.ts';
import { TokenBucket } from '../src/core/amazon/token-bucket.ts';
import { LWA_URL, type Brand } from '../src/core/amazon/types.ts';
import { MemoryAmazonCallsStore, SupabaseAmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const CREDS = { SP_CLIENT_ID: 'a', SP_CLIENT_SECRET: 'b', SP_REFRESH_TOKEN: 'c', CPC_CLIENT_ID: 'd', CPC_CLIENT_SECRET: 'e', CPC_REFRESH_TOKEN: 'f',
  SP_ADS_CLIENT_ID: 'g', SP_ADS_CLIENT_SECRET: 'h', SP_ADS_REFRESH_TOKEN: 'i' };
const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', ...CREDS, ...extra });
const START = Date.parse('2026-12-25T10:00:00Z');
const clock = (t: TestContext) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };
/** The test's clock goes on, in steps, everything due in between being done. */
const pass = async (t: TestContext, ms: number, step: number) => { for (let i = 0; i < ms; i += step) { t.mock.timers.tick(step); await settle(); } };

const OFFERS = (n: number | string) => `/products/pricing/v0/items/B0${n}/offers?MarketplaceId=M`;      // getItemOffers: 0.5 a second, 1 at once
const CATALOG = '/catalog/2022-04-01/items/B0X';                                                       // getCatalogItem: 2 a second, 2 at once
function world(mode: string | undefined, statuses: number[] = []) {
  const sent: { at: number; url: string }[] = [], store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store }), warned: object[] = [];
  const f = async (url: string) => {
    if (url === LWA_URL) return new Response('{"access_token":"tok"}', { status: 200 });
    sent.push({ at: Date.now() - START, url: url.replace(/^https:\/\/[^/]+/, '') });
    const s = statuses.shift() ?? 200;
    return new Response(s === 200 ? '{"ok":1}' : 'no', { status: s });
  };
  const waits: number[] = [];
  const sp = new SpApi({ config: cfg(mode === undefined ? {} : { AMAZON_LIMITER: mode }), fetch: f, calls, sleep: async ms => { waits.push(ms); }, random: () => 0.5, log: { warn: o => { warned.push(o); } } });
  return { sp, sent, store, calls, warned, waits };
}

test('the setting: not set = measure; off, measure, on; anything else stops the start, naming it; the name is in both lists, with no value', () => {
  assert.equal(cfg().AMAZON_LIMITER, 'measure');
  assert.equal(cfg({ AMAZON_LIMITER: '  ' }).AMAZON_LIMITER, 'measure');
  for (const m of ['off', 'measure', 'on', ' On ']) assert.equal(cfg({ AMAZON_LIMITER: m }).AMAZON_LIMITER, m.trim().toLowerCase());
  assert.throws(() => cfg({ AMAZON_LIMITER: 'yes' }), (e: unknown) => e instanceof ConfigError && /AMAZON_LIMITER/.test(e.message));
  for (const f of ['../../.env.example', '../../infra/server/.env.example']) assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /^AMAZON_LIMITER=\r?$/m, f);
});

test('measure (the default): nothing waits; each row says how long the call would have waited, per brand and operation, a click before the jobs', async t => {
  clock(t);
  const w = world(undefined);
  await askedBy('job:lm', async () => { for (let i = 0; i < 4; i++) await w.sp.sp_('SP', OFFERS(i)); });
  await askedBy('route:offers', () => w.sp.sp_('SP', OFFERS('click')));
  await askedBy('job:lm', () => w.sp.sp_('SP', OFFERS(5)));
  await askedBy('job:lm', () => w.sp.sp_('CPC', OFFERS(6)));
  await w.sp.sp_('SP', CATALOG);
  assert.deepEqual(w.sent.map(s => s.at), Array(8).fill(0), 'all sent at once: the clock did not move, no timer was needed');
  t.mock.timers.tick(1000);
  await w.sp.sp_('SP', OFFERS(7));
  t.mock.timers.tick(100_000);
  await w.sp.sp_('SP', OFFERS(8));
  await w.calls.close();
  assert.deepEqual(w.store.rows.map(r => [r.brand, r.operation, r.asked_by, r.wait_ms]), [
    ['SP', 'getItemOffers', 'job:lm', 0], ['SP', 'getItemOffers', 'job:lm', 2000], ['SP', 'getItemOffers', 'job:lm', 4000], ['SP', 'getItemOffers', 'job:lm', 6000],
    ['SP', 'getItemOffers', 'route:offers', 2000], ['SP', 'getItemOffers', 'job:lm', 10_000],
    ['CPC', 'getItemOffers', 'job:lm', 0], ['SP', 'getCatalogItem', null, 0],
    ['SP', 'getItemOffers', null, 11_000], ['SP', 'getItemOffers', null, 0]]);
  assert.deepEqual([w.waits, w.warned], [[], []]);
});

test('measure: more than a minute is shown as a minute, and a long storm does not make the later answers wrong', () => {
  let now = 0;
  const b = new TokenBucket(0.5, 1, () => now);
  const said = Array.from({ length: 100 }, () => b.reserve());
  assert.equal(Math.max(...said), HOLD_MAX_MS);
  assert.deepEqual(said.slice(28, 32), [56_000, 58_000, 60_000, 60_000]);
  now += 200_000;
  assert.deepEqual([b.reserve(), b.reserve()], [0, 2000]);
});

test('on: every call waits its turn and is sent once, in order; the row says how long it waited', async t => {
  clock(t);
  const w = world('on');
  const all = Promise.all([0, 1, 2, 3].map(i => askedBy('job:lm', () => w.sp.sp_('SP', OFFERS(i)))));
  await settle();
  assert.equal(w.sent.length, 1);
  await pass(t, 6000, 100);
  assert.deepEqual(await all, Array(4).fill({ ok: 1 }));
  assert.deepEqual(w.sent, [0, 1, 2, 3].map(i => ({ at: i * 2000, url: OFFERS(i) })));
  const c = w.calls.close(); await settle(); await c;
  assert.deepEqual(w.store.rows.map(r => [r.asked_by, r.wait_ms, r.ms]), [0, 2000, 4000, 6000].map(ms => ['job:lm', ms, 0]), 'ms is Amazon\'s own time, without the wait');
});

/** A clock with its own waiting list: goes from one sleeper to the next, so minutes take no time. */
function virtual() {
  let now = 0;
  const line: { at: number; go: () => void }[] = [];
  return {
    now: () => now,
    sleep: (ms: number) => new Promise<void>(go => { line.push({ at: now + ms, go }); }),
    async until(end: number) {
      for (;;) {
        await settle();
        const next = line.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) { now = end; return; }
        line.splice(line.indexOf(next), 1);
        now = next.at; next.go();
      }
    },
  };
}

test('on: each of the operations stays within its rate and burst, both brands at the same time', async () => {
  const v = virtual(), lim = new SpApiLimiter({ mode: 'on', now: v.now, sleep: v.sleep });
  const gone = new Map<string, number[]>(), ops = Object.keys(SP_LIMITS);
  assert.equal(ops.length, 29);
  for (const brand of ['SP', 'CPC'] as Brand[]) for (const op of ops) {
    const at: number[] = [];
    gone.set(brand + ' ' + op, at);
    for (let i = 0; i < SP_LIMITS[op]!.burst + 8; i++) void Promise.resolve(lim.take(brand, op, i % 3 ? 'job:x' : 'route:y')).then(ms => { if (ms! < HOLD_MAX_MS) at.push(v.now()); });
  }
  await v.until(300_000);
  for (const [k, at] of gone) {
    const { rate, burst } = SP_LIMITS[k.split(' ')[1]!]!;
    assert.equal(at.filter(x => x === 0).length, burst, k + ': the burst goes at once');
    for (let i = 0; i < at.length; i++) for (let j = i; j < at.length; j++)
      assert.ok(j - i + 1 <= burst + (at[j]! - at[i]!) / 1000 * rate + 1e-3, `${k}: ${j - i + 1} calls in ${at[j]! - at[i]!} ms`);
    if (rate >= 0.5) assert.equal(at.length, burst + 8, k + ': and all of them went, none held longer than needed');
    if (rate >= 0.5) assert.ok(Math.abs(at.at(-1)! - 8000 / rate) <= 8, k + ': the last one after ' + at.at(-1) + ' ms');
  }
});

test('on: clicks go before jobs, also when they come later; each line in its own order; no name = like a job', async t => {
  clock(t);
  const w = world('on');
  const ask = (who: string | null, n: string) => (who ? askedBy(who, () => w.sp.sp_('SP', OFFERS(n))) : w.sp.sp_('SP', OFFERS(n)));
  const all = [ask('job:lm', 'first'), ask('job:lm', 'job1'), ask(null, 'hand'), ask('job:kws', 'job2')];
  await settle();
  await pass(t, 500, 100);
  all.push(ask('route:offers', 'click1'), ask('route:research', 'click2'));
  await pass(t, 10_000, 100);
  await Promise.all(all);
  assert.deepEqual(w.sent, ['first', 'click1', 'click2', 'job1', 'hand', 'job2'].map((n, i) => ({ at: i * 2000, url: OFFERS(n) })));
  const c = w.calls.close(); await settle(); await c;
  assert.deepEqual(w.store.rows.map(r => r.asked_by), ['job:lm', 'route:offers', 'route:research', 'job:lm', null, 'job:kws'], 'each row keeps its own asker');
});

test('on: one brand or one operation never holds up another; a check of a change and the change share one limit', async t => {
  clock(t);
  const w = world('on');
  void w.sp.sp_('SP', OFFERS(1)); void w.sp.sp_('SP', OFFERS(2)); void w.sp.sp_('SP', OFFERS(3));
  await settle();
  await w.sp.sp_('CPC', OFFERS(4));
  await w.sp.sp_('SP', CATALOG);
  assert.deepEqual(w.sent.map(s => s.at), [0, 0, 0]);
  await pass(t, 4000, 500);
  const lim = new SpApiLimiter({ mode: 'measure' });
  for (let i = 0; i < 5; i++) assert.equal(lim.take('SP', 'patchListingsItem (mode=VALIDATION_PREVIEW)', null), 0);
  assert.ok((lim.take('SP', 'patchListingsItem', null) as number) > 0);
});

test('on: nobody waits longer than a minute: then the call is sent anyway, the row and the log say so', async t => {
  clock(t);
  const w = world('on');
  const jobs = Array.from({ length: 40 }, (_, i) => askedBy('job:lm', () => w.sp.sp_('SP', OFFERS(i))));
  let clicking = true;
  await settle();
  // clicks keep coming, one every 2 seconds: they take every free place
  for (let s = 0; s < 60 && clicking; s += 2) { void askedBy('route:x', () => w.sp.sp_('SP', OFFERS('c' + s))); await pass(t, 2000, 500); }
  clicking = false;
  assert.deepEqual(await Promise.all(jobs), Array(40).fill({ ok: 1 }));
  assert.equal(Math.max(...w.sent.map(s => s.at)), HOLD_MAX_MS);
  await pass(t, 2000, 500);
  const c = w.calls.close(); await settle(); await c;
  const held = w.store.rows.filter(r => r.asked_by === 'job:lm' && r.wait_ms! >= HOLD_MAX_MS);
  assert.ok(held.length > 30 && held.every(r => r.wait_ms === HOLD_MAX_MS), String(held.length));
  assert.ok(w.store.rows.filter(r => r.asked_by === 'route:x').every(r => r.wait_ms! <= 2000), 'the clicks did not wait behind the 40');
  assert.equal(w.warned.length, held.length);
  assert.deepEqual(w.warned[0], { brand: 'SP', operation: 'getItemOffers', askedBy: 'job:lm', waitedMs: HOLD_MAX_MS });
});

test('off: no turn is taken, the row has no wait; and in all three modes the same requests, answers, errors and retries', async t => {
  clock(t);
  const seen = new Map<LimiterMode, unknown>();
  for (const mode of ['off', 'measure', 'on'] as LimiterMode[]) {
    const w = world(mode, [200, 429, 429, 200, 404, 429, 200, 200]);
    const run = (async () => [
      await w.sp.sp_('SP', CATALOG), await w.sp.limgSp_('SP', CATALOG), await w.sp.sp_('CPC', OFFERS(1)).catch(e => String(e)),
      await w.sp.spRetry_('CPC', '/reports/2021-06-30/reports', 'post', { reportType: 'X' }), await w.sp.sp_('SP', '/listings/2021-08-01/items/S/K', 'patch', {}).catch(e => String(e)),
      await w.sp.sp_('SP', '/sales/v1/orderMetrics')])();
    await pass(t, 5000, 250);
    const got = await run, c = w.calls.close(); await settle(); await c;
    seen.set(mode, { got, urls: w.sent.map(s => s.url), waits: w.waits, rows: w.store.rows.map(r => [r.operation, r.status, r.try_no]) });
    assert.deepEqual([...new Set(w.store.rows.map(r => 'wait_ms' in r))], [mode !== 'off'], mode);
    if (mode === 'off') assert.deepEqual(Object.keys(w.store.rows[0]!), ['id', 'at', 'api', 'brand', 'operation', 'report_type', 'status', 'ms', 'rate_limit', 'asked_by', 'try_no']);
  }
  assert.deepEqual(seen.get('measure'), seen.get('off'));
  assert.deepEqual(seen.get('on'), seen.get('off'));
  assert.match(JSON.stringify(seen.get('off')), /SP-API 404.*Amazon writes are off/);
  const lim = new SpApiLimiter({ mode: 'off', limitOf: () => { throw new Error('not even looked at'); } });
  assert.equal(lim.take('SP', 'getItemOffers', null), undefined);
});

test('it never makes a call fail or hang: a broken limits table, a broken timer, a clock set back or forward', async () => {
  for (const mode of ['measure', 'on'] as LimiterMode[]) assert.equal(await new SpApiLimiter({ mode, limitOf: () => { throw new Error('broken'); } }).take('SP', 'x', null), undefined);
  for (const mode of ['measure', 'on'] as LimiterMode[]) assert.equal(await new SpApiLimiter({ mode, limitOf: () => ({ rate: 0, burst: 0 }) }).take('SP', 'x', null), undefined);
  const lim = new SpApiLimiter({ mode: 'on', sleep: async () => { throw new Error('no timer'); } });
  assert.deepEqual([await lim.take('SP', 'getItemOffers', null), await lim.take('SP', 'getItemOffers', null)], [0, HOLD_MAX_MS]);
  // an hour back while a call waits: it still goes after its 2 seconds, not after an hour
  let now = 10_000_000, slept = 0;
  const b = new TokenBucket(0.5, 1, () => now, async ms => { slept += ms; now += ms; if (slept === ms) now -= 3_600_000; });
  await b.turn();
  assert.equal((await b.turn()).forced, false);
  assert.ok(slept <= 4000, String(slept));
  now += 3_600_000;
  assert.deepEqual(await b.turn(), { waitedMs: 0, forced: false });
});

test('0013 and 0014 run or not, in any order: the rows always go in, with the columns that are there; the Ads rows with them', async () => {
  for (const have of [[], ['try_no'], ['wait_ms'], ['try_no', 'wait_ms']]) for (const say of [
    (c: string) => ({ code: 'PGRST204', message: `Could not find the '${c}' column of 'amazon_calls' in the schema cache` }),
    () => ({ code: '42703', message: 'column does not exist' })]) {
    const sb = supabaseStandIn();
    const db = createDb({ SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }, { fetch: (async (u: string | URL, i?: RequestInit) => {
      const asked = new URL(String(u)).searchParams.get('columns') ?? '', no = ['try_no', 'wait_ms'].find(c => asked.includes(c) && !have.includes(c));
      return no ? new Response(JSON.stringify(say(no)), { status: 400, headers: { 'content-type': 'application/json' } }) : sb.fetch(u as string, i);
    }) as typeof fetch })!;
    const calls = new AmazonCalls({ store: new SupabaseAmazonCallsStore(db) }), f = async (url: string) => new Response(url === LWA_URL ? '{"access_token":"t"}' : '{"ok":1}', { status: 200 });
    assert.deepEqual(await new AdsApi({ config: cfg(), fetch: f, calls }).adsCall_('SP', '/v2/profiles'), { ok: 1 });
    assert.deepEqual(await new SpApi({ config: cfg(), fetch: f, calls }).sp_('SP', CATALOG), { ok: 1 });
    await calls.close();
    const rows = sb.tables.amazon_calls!;
    assert.deepEqual(rows.map(r => r.operation), ['listProfiles', 'getCatalogItem']);
    const named = say('x').code === 'PGRST204' || have.length !== 1;   // not told which one: both are left out
    assert.deepEqual(['try_no', 'wait_ms'].filter(c => c in rows[1]!), named ? have : [], have.join());
    assert.ok(!('try_no' in rows[0]!) && !('wait_ms' in rows[0]!), 'an Ads row is as before');
  }
});
