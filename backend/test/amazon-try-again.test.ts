/* TRYING AGAIN (core/amazon/try-again.ts): one SP-API call is tried at most 4 times in all, with growing, slightly random
 * waits, or as long as Amazon asks. Stand-ins only: a fake Amazon, and a sleep that only writes down how long it was asked
 * for. The page's half (Listing Health asks each batch once) is frontend/tests/sellora-health-refresh-test.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { AmazonCalls } from '../src/core/amazon/calls.ts';
import { SpApi } from '../src/core/amazon/client.ts';
import { TRIES } from '../src/core/amazon/try-again.ts';
import { LWA_URL } from '../src/core/amazon/types.ts';
import { AmazonWritesOffError } from '../src/core/amazon/writes.ts';
import { MemoryAmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import { lhContent_ } from '../src/modules/listing/health.ts';
import type { ListingDeps } from '../src/modules/listing/plumbing.ts';

const CREDS = { SP_CLIENT_ID: 'i', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r' };
const CATALOG = '/catalog/2022-04-01/items/B0X429429';   // "429" in the address must not count as a busy answer
type Answer = { status: number; body?: string; headers?: Record<string, string> } | 'no answer';

/** `answers`: one after the other, the last one for ever. */
function world(answers: Answer[], o: { random?: () => number; login?: 'down' } = {}) {
  let sent = 0;
  const f = async (url: string) => {
    if (url === LWA_URL) {
      if (o.login === 'down') { sent++; throw new TypeError('fetch failed'); }
      return new Response('{"access_token":"tok"}', { status: 200 });
    }
    const a = answers[Math.min(sent++, answers.length - 1)]!;
    if (a === 'no answer') throw new TypeError('fetch failed');
    return new Response(a.body ?? '{"ok":1}', { status: a.status, headers: a.headers ?? {} });
  };
  const waits: number[] = [], store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const sp = new SpApi({ config: loadConfig({ LOG_LEVEL: 'silent', ...CREDS }), fetch: f, calls, sleep: async ms => { waits.push(ms); }, ...(o.random ? { random: o.random } : {}) });
  return { sp, waits, sent: () => sent, tries: async () => { await calls.close(); return store.rows.map(r => [r.status, r.try_no]); } };
}
const mid = () => 0.5;
const BUSY: Answer = { status: 429, body: '{"errors":[{"code":"QuotaExceeded"}]}' };

test('always busy: 4 tries and no more, each noted with its number; the answers are the ones of before', async () => {
  const a = world([BUSY], { random: mid });
  await assert.rejects(a.sp.spRetry_('SP', CATALOG), { message: `SP-API 429 on ${CATALOG} :: {"errors":[{"code":"QuotaExceeded"}]}` });
  assert.deepEqual([a.sent(), a.waits, TRIES], [4, [2000, 4000, 8000], 4]);
  assert.deepEqual(await a.tries(), [[429, 1], [429, 2], [429, 3], [429, 4]]);
  const b = world([BUSY], { random: mid });
  assert.deepEqual(await b.sp.limgSp_('SP', CATALOG), { code: 429, body: { errors: [{ code: 'QuotaExceeded' }] } });
  assert.deepEqual([b.sent(), await b.tries()], [4, [[429, 1], [429, 2], [429, 3], [429, 4]]]);
});

test('Listing Health\'s route with a busy Amazon: one ask of the page = 4 tries at most, and the old error', async () => {
  const w = world([BUSY], { random: mid });
  const r = await lhContent_({ sp: w.sp } as ListingDeps, 'SP', 'B0AAAAAAA1,B0AAAAAAA2');
  assert.equal(r.ok, false);
  assert.match(String(r.error), /^SP-API 429 on \/catalog\/2022-04-01\/items\?/);
  assert.equal(w.sent(), 4);
});

test('the waits grow and are never quite the same: about 2 s, 4 s, 8 s, ± 20 %', async () => {
  const seen = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const w = world([{ status: 503 }]);          // the real Math.random
    await w.sp.limgSp_('SP', CATALOG);
    assert.equal(w.waits.length, 3);
    [2000, 4000, 8000].forEach((ms, n) => assert.ok(w.waits[n]! >= ms * 0.8 && w.waits[n]! <= ms * 1.2, `${w.waits[n]} is not within 20 % of ${ms}`));
    assert.ok(w.waits[0]! < w.waits[1]! && w.waits[1]! < w.waits[2]!);
    seen.add(w.waits[0]!);
  }
  assert.ok(seen.size > 5, 'by chance, not fixed');
  for (const [n, want] of [[0, [1600, 3200, 6400]], [0.999999, [2400, 4800, 9600]]] as const) {
    const w = world([BUSY], { random: () => n });
    await w.sp.limgSp_('SP', CATALOG);
    assert.deepEqual(w.waits, want);
  }
});

test('Retry-After is kept to: in seconds or as a date, never asked sooner; more than a minute = not asked again', async () => {
  const run = async (value: string, status = 429, random = () => 0) => {
    const w = world([{ status, headers: { 'Retry-After': value, 'x-amzn-RateLimit-Limit': '0.1' } }, { status: 200 }], { random });
    return { code: (await w.sp.limgSp_('SP', CATALOG)).code, waits: w.waits };
  };
  assert.deepEqual(await run('30'), { code: 200, waits: [30_000] });
  assert.deepEqual(await run('30', 429, () => 0.999999), { code: 200, waits: [36_000] });
  assert.deepEqual(await run('1', 503), { code: 200, waits: [1000] });
  const date = await run(new Date(Date.now() + 20_000).toUTCString());
  assert.ok(date.waits.length === 1 && date.waits[0]! > 15_000 && date.waits[0]! <= 20_000, String(date.waits));
  assert.deepEqual(await run('60'), { code: 200, waits: [60_000] });
  assert.deepEqual(await run('3600'), { code: 429, waits: [] });
  for (const odd of ['0', 'soon', new Date(Date.now() - 60_000).toUTCString()]) assert.deepEqual(await run(odd, 503), { code: 200, waits: [1600] }, odd);
});

test('the rate header of a 429: waited for when longer than our own wait, a minute at most', async () => {
  const run = async (rate: string, status = 429) => {
    const w = world([{ status, headers: { 'x-amzn-RateLimit-Limit': rate } }, { status: 200 }], { random: () => 0 });
    await w.sp.limgSp_('SP', CATALOG);
    return w.waits;
  };
  assert.deepEqual(await run('0.1'), [10_000]);
  assert.deepEqual(await run('5'), [1600]);
  assert.deepEqual(await run('0.0083'), [60_000]);
  assert.deepEqual(await run('odd'), [1600]);
  assert.deepEqual(await run('0.1', 500), [1600], 'a 5xx is not about the rate');
});

test('a 400 and every other 4xx is asked once, whatever its text says', async () => {
  for (const status of [400, 401, 403, 404, 413, 422]) {
    const a = world([{ status, body: 'quota 429' }]);
    await assert.rejects(a.sp.spRetry_('SP', CATALOG), { message: `SP-API ${status} on ${CATALOG} :: quota 429` });
    assert.deepEqual([a.sent(), a.waits], [1, []]);
    const b = world([{ status, body: '{"errors":[]}' }]);
    assert.deepEqual(await b.sp.limgSp_('SP', CATALOG), { code: status, body: { errors: [] } });
    assert.deepEqual([b.sent(), b.waits], [1, []]);
  }
});

test('good on try 2 (busy, 5xx or no answer before it): the same answer as good at once', async () => {
  const good: Answer = { status: 200, body: '{"items":[{"asin":"B0"}]}' };
  const first = world([good]);
  const want = [await first.sp.spRetry_('SP', CATALOG), await first.sp.limgSp_('SP', CATALOG)];
  for (const [bad, noted] of [[BUSY, 429], [{ status: 500 }, 500], ['no answer', null]] as [Answer, number | null][]) {
    const a = world([bad, good]), b = world([bad, good]);
    assert.deepEqual([await a.sp.spRetry_('SP', CATALOG), await b.sp.limgSp_('SP', CATALOG)], want);
    assert.deepEqual([a.sent(), a.waits.length, await a.tries()], [2, 1, [[noted, 1], [200, 2]]]);
  }
});

test('no answer at all: 4 tries, then the old error; sp_ alone asks once', async () => {
  const a = world(['no answer']), b = world(['no answer']), c = world([BUSY]);
  const old = { message: `Address unavailable: https://sellingpartnerapi-na.amazon.com${CATALOG}` };
  await assert.rejects(a.sp.spRetry_('SP', CATALOG), old);
  await assert.rejects(b.sp.limgSp_('SP', CATALOG), old);
  await assert.rejects(c.sp.sp_('SP', CATALOG), /SP-API 429/);
  assert.deepEqual([a.sent(), b.sent(), c.sent(), c.waits], [4, 4, 1, []]);
});

test('what never reached Amazon is not tried again: a refused change, missing keys, a login that does not answer', async () => {
  const w = world([{ status: 200 }]);
  await assert.rejects(w.sp.limgSp_('SP', '/listings/2021-08-01/items/S/x?marketplaceIds=M', 'patch', {}), AmazonWritesOffError);
  await assert.rejects(w.sp.limgSp_('CPC', CATALOG), { message: 'CPC credentials missing in Script Properties.' });
  const l = world([], { login: 'down' });
  await assert.rejects(l.sp.spRetry_('SP', CATALOG), { message: 'Address unavailable: ' + LWA_URL });
  assert.deepEqual([w.sent(), w.waits, l.sent(), l.waits], [0, [], 1, []]);
});
