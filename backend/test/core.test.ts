/* The rest of core: settings, logs that never carry a secret, writerOf, the SP-API gateway, the Ads stub, jobs, diff. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { loadConfig, describeConfig, ENV_SCHEMA, SECRET_NAMES, ConfigError } from '../src/core/config/env.ts';
import { safeUrl, hideSecrets, loggerOptions } from '../src/core/lib/logger.ts';
import { NotPortedError, errorBody, statusOf } from '../src/core/lib/errors.ts';
import { createWriterOf } from '../src/core/auth/writer-of.ts';
import { SpApiGateway } from '../src/core/amazon/gateway.ts';
import { TokenBucket } from '../src/core/amazon/token-bucket.ts';
import { createSpApiGateway, StubLwaTokens } from '../src/core/amazon/client.ts';
import { brandOf, type SpApiRequest, type SpApiResponse } from '../src/core/amazon/types.ts';
import { StubAdsLogin } from '../src/core/ads/login.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { JobRunner, MemoryJobRunLog, keepOldIfEmpty } from '../src/core/jobs/runner.ts';
import { diffJson } from '../src/core/lib/diff.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

test('settings: defaults, empty = not set, a bad value names the setting only', () => {
  const c = loadConfig({ PORT: '', API_KEY: '  ' });
  assert.equal(c.PORT, 3000);
  assert.equal(c.API_KEY, undefined);
  assert.equal(c.REQUIRE_SIGNIN, '0');
  assert.equal(c.FIREBASE_PROJECT_ID, 'price-research-48ff3');
  try { loadConfig({ PORT: 'abc', REQUIRE_SIGNIN: 'yes-secret-value' }); assert.fail('should throw'); } catch (e) {
    assert.ok(e instanceof ConfigError);
    assert.match(e.message, /PORT/);
    assert.match(e.message, /REQUIRE_SIGNIN/);
    assert.ok(!e.message.includes('yes-secret-value'), 'never the value');
  }
});

test('settings: describeConfig shows names, never values', () => {
  const d = describeConfig(loadConfig({ API_KEY: 'super-secret', SP_CLIENT_ID: 'amzn1.x' }));
  assert.equal(d.API_KEY, 'set');
  assert.equal(d.WRITE_KEY, 'not set');
  assert.ok(!JSON.stringify(d).includes('super-secret'));
});

test('.env.example lists every setting by NAME, with no secret value', () => {
  const ex = readFileSync(join(HERE, '..', '..', '.env.example'), 'utf8');
  const names = new Map<string, string>();
  for (const ln of ex.split(/\r?\n/)) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(ln); if (m) names.set(m[1]!, m[2]!); }
  for (const k of Object.keys(ENV_SCHEMA.shape)) assert.ok(names.has(k), `.env.example is missing ${k}`);
  for (const k of SECRET_NAMES) assert.equal(names.get(k), '', `${k} must be empty in .env.example`);
});

test('logs: query values and secret fields never reach a log line', () => {
  assert.equal(safeUrl('/exec?key=abc&lh=poll&idToken=eyJ'), '/exec?key&lh&idToken');
  assert.equal(safeUrl('/health'), '/health');
  assert.deepEqual(hideSecrets({ a: 1, key: 'k', nested: { idToken: 't', list: [{ client_secret: 's' }] } }),
    { a: 1, key: '[hidden]', nested: { idToken: '[hidden]', list: [{ client_secret: '[hidden]' }] } });
  const lines: string[] = [];
  const sink = new Writable({ write(chunk, _e, cb) { lines.push(String(chunk)); cb(); } });
  const log = pino(loggerOptions('info'), sink);
  log.info({ key: 'the-key', body: { idToken: 'the-token' }, req: { method: 'GET', url: '/exec?key=the-key&lh=poll' } }, 'x');
  const out = lines.join('');
  assert.ok(!out.includes('the-key') && !out.includes('the-token'), out);
});

test('logs: a badly formed address never throws; the bad name becomes (unreadable), good names stay', () => {
  assert.equal(safeUrl('/exec?%=1'), '/exec?(unreadable)');
  assert.equal(safeUrl('/exec?key=the-key&%zz=the-value&lh=poll'), '/exec?key&(unreadable)&lh');
  assert.equal(safeUrl('/exec?%E0%A4%A=1&%ff'), '/exec?(unreadable)&(unreadable)');
  assert.equal(safeUrl('/exec?key=%zz&lh=%'), '/exec?key&lh', 'a value is never read, good or bad');
  assert.equal(safeUrl('/%zz'), '/%zz');
  assert.equal(safeUrl('/exec?a%20b=1&%E0%A4%A8=2'), '/exec?a b&\u0928', 'good % codes as before');
});

test('errors: not ported = 501 and the exact body', () => {
  const e = new NotPortedError();
  assert.equal(statusOf(e), 501);
  assert.deepEqual(errorBody(e), { ok: false, error: 'not ported yet' });
  assert.equal(statusOf(new Error('x')), 200);
});

function fakeFetch(answers: Record<string, { status: number; json?: unknown }>) {
  const calls: string[] = [];
  const f = (async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    const a = Object.entries(answers).find(([k]) => u.includes(k))?.[1] ?? { status: 404 };
    return { status: a.status, json: async () => a.json ?? {} } as Response;
  }) as unknown as typeof fetch;
  return { f, calls };
}

test('writerOf: the same checks and answers as Code.gs writerOf_', async () => {
  const none = createWriterOf({ webKey: undefined, projectId: 'p' });
  assert.deepEqual(await none(''), { why: 'no token sent' });
  assert.deepEqual(await none('t'), { why: 'FIREBASE_WEB_KEY not set' });

  const good = fakeFetch({ 'accounts:lookup': { status: 200, json: { users: [{ email: 'Vansh@Example.com' }] } }, '/perms/vansh%40example.com': { status: 200 } });
  const w = createWriterOf({ webKey: 'web', projectId: 'p', fetch: good.f });
  assert.deepEqual(await w('tok'), { email: 'vansh@example.com' });
  assert.deepEqual(await w('tok'), { email: 'vansh@example.com' });
  assert.equal(good.calls.length, 2, 'the second check comes from the 10-minute cache');

  const noPerms = fakeFetch({ 'accounts:lookup': { status: 200, json: { users: [{ email: 'x@y.z' }] } }, '/perms/': { status: 403 } });
  assert.deepEqual(await createWriterOf({ webKey: 'web', projectId: 'p', fetch: noPerms.f })('t'), { why: 'x@y.z has no rights on record (403)' });
  assert.deepEqual(await createWriterOf({ webKey: 'web', projectId: 'p', fetch: noPerms.f, alwaysAllow: ['X@y.z'] })('t'), { email: 'x@y.z' });

  const bad = fakeFetch({ 'accounts:lookup': { status: 400 } });
  assert.deepEqual(await createWriterOf({ webKey: 'web', projectId: 'p', fetch: bad.f })('t'), { why: 'token not accepted (400)' });

  const boom = createWriterOf({ webKey: 'web', projectId: 'p', fetch: (async () => { throw new Error('network down'); }) as unknown as typeof fetch });
  assert.deepEqual(await boom('t'), { why: 'check failed: network down' });
});

test('token bucket: burst at once, then one per 1/rate seconds', () => {
  let t = 0;
  const b = new TokenBucket(2, 2, () => t);
  assert.equal(b.reserve(), 0);
  assert.equal(b.reserve(), 0);
  assert.equal(b.reserve(), 500);
  assert.equal(b.reserve(), 1000);
  t = 5000;
  assert.equal(b.reserve(), 0);
});

function fakeTransport(statuses: number[]) {
  const sent: SpApiRequest[] = [];
  return {
    sent,
    transport: { async send(req: SpApiRequest): Promise<SpApiResponse> { sent.push(req); return { status: statuses.shift() ?? 200, headers: {}, body: {} }; } },
  };
}
const REQ: SpApiRequest = { brand: 'SP', operation: 'getCatalogItem', method: 'GET', path: '/catalog/2022-04-01/items/B0X' };

test('gateway: waits its turn per brand + operation', async () => {
  let t = 0;
  const waits: number[] = [];
  const { transport, sent } = fakeTransport([]);
  const g = new SpApiGateway({ transport, now: () => t, sleep: async ms => { waits.push(ms); t += ms; } });
  for (let i = 0; i < 4; i++) await g.call(REQ);
  await g.call({ ...REQ, brand: 'CPC' });
  assert.equal(sent.length, 5);
  assert.deepEqual(waits, [500, 500], 'getCatalogItem: 2 at once, then 2 a second; CPC has its own bucket');
});

test('gateway: retries 429 and 5xx with growing waits, not other 4xx', async () => {
  const waits: number[] = [];
  const a = fakeTransport([429, 503, 200]);
  const g = new SpApiGateway({ transport: a.transport, sleep: async ms => { waits.push(ms); }, random: () => 0, limitOf: () => ({ rate: 1000, burst: 1000 }) });
  assert.equal((await g.call(REQ)).status, 200);
  assert.equal(a.sent.length, 3);
  assert.deepEqual(waits, [1000, 2000]);

  const b = fakeTransport([400, 200]);
  const g2 = new SpApiGateway({ transport: b.transport, sleep: async () => undefined, limitOf: () => ({ rate: 1000, burst: 1000 }) });
  assert.equal((await g2.call(REQ)).status, 400);
  assert.equal(b.sent.length, 1);

  const c = fakeTransport([429, 429, 429, 429, 429]);
  const g3 = new SpApiGateway({ transport: c.transport, sleep: async () => undefined, maxRetries: 3, limitOf: () => ({ rate: 1000, burst: 1000 }) });
  assert.equal((await g3.call(REQ)).status, 429);
  assert.equal(c.sent.length, 4, 'one try + 3 retries, then Amazon\'s answer is returned');
});

test('the stubs (for tests) make no real Amazon call: the SP-API, LWA and Ads stubs refuse', async () => {
  await assert.rejects(createSpApiGateway().call(REQ), (e: unknown) => e instanceof NotPortedError && /no request was sent/.test(e.message));
  await assert.rejects(new StubLwaTokens().accessToken('SP'), NotPortedError);
  await assert.rejects(new StubAdsLogin().session('CPC'), NotPortedError);
  assert.equal(brandOf('cpc'), 'CPC');
  assert.equal(brandOf(undefined), 'SP');
});

test('database: no settings → no client (the backend still starts)', () => {
  assert.equal(createDb({ SUPABASE_URL: undefined, SUPABASE_SERVICE_KEY: undefined }), null);
  assert.ok(createDb({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k' }));
});

test('jobs: one row per run (a skipped run too), failures recorded not thrown, no two copies at once', async () => {
  const log = new MemoryJobRunLog();
  const r = new JobRunner({ log });
  assert.equal((await r.runJob('a', async () => ({ rows: 3 }))).status, 'ok');
  assert.equal((await r.runJob('b', async () => { throw new Error('amazon said no'); })).status, 'failed');
  assert.equal((await r.runJob('c', async () => ({ rows: 5, keptOld: true }))).status, 'kept_old');
  let release!: () => void;
  const slow = r.runJob('d', () => new Promise(res => { release = () => res({ rows: 1 }); }));
  assert.equal((await r.runJob('d', async () => ({ rows: 9 }))).status, 'skipped');
  release();
  assert.equal((await slow).status, 'ok');
  const runs = [...log.runs.values()];
  assert.deepEqual(runs.map(x => [x.job, x.status, x.rows ?? null, x.error ?? null]),
    [['a', 'ok', 3, null], ['b', 'failed', null, 'amazon said no'], ['c', 'kept_old', 5, null], ['d', 'ok', 1, null], ['d', 'skipped', null, null]]);
  assert.deepEqual(runs[4]!.details, { why: 'already running in this process' });
});

test('keepOldIfEmpty: an empty answer never wipes a good copy', () => {
  assert.deepEqual(keepOldIfEmpty([1, 2], [9]), { rows: [1, 2], keptOld: false });
  assert.deepEqual(keepOldIfEmpty([], [9]), { rows: [9], keptOld: true });
  assert.deepEqual(keepOldIfEmpty(null, [9]), { rows: [9], keptOld: true });
  assert.deepEqual(keepOldIfEmpty([], []), { rows: [], keptOld: false });
});

test('diff: same answer, differences named, ignore + tolerance', () => {
  assert.deepEqual(diffJson({ ok: true, a: [1, 2] }, { ok: true, a: [1, 2] }), []);
  const d = diffJson({ ok: true, n: 100, at: 1, x: 'a' }, { ok: true, n: 100.2, at: 2, y: 1 }, { ignore: ['at'], tolerance: 0.005 });
  assert.deepEqual(d.map(x => `${x.path} ${x.why}`), ['$.x missing in new', '$.y extra in new']);
  assert.deepEqual(diffJson([1], [1, 2]).map(x => x.why), ['length']);
});
