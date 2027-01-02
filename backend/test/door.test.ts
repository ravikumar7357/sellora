/* The server: /health, the same door as Code.gs, the core routes, 501 for every route not ported, CORS. Driven with
 * app.inject() — no port, no database (the core routes then say which settings are missing). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { Registry } from '../src/core/router/registry.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'read-key', WRITE_KEY: 'write-key', ...extra });
const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });
const someone = async (t: unknown): Promise<Writer> => (t === 'good' ? { email: 'a@b.c' } : { why: 'token not accepted (400)' });

test('GET /health answers', async () => {
  const app = await buildServer(cfg(), { writerOf: nobody });
  const r = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(r.statusCode, 200);
  const b = r.json();
  assert.equal(b.ok, true);
  assert.equal(b.service, 'sellora-backend');
  assert.equal(b.routesPorted, 94, 'the core routes (cache, ping, cacheState) + batch 7a (11 listing reads) + batch 7b (7) + batch 7c (10 GET + POST listing:review) + batch 3 (asin, children, research, dd) + batch 4 (age:create, age:poll) + batch 5 (9 sales reads) + batch 6 (13 ads reads) + batch 8 (POST ai:plan) + batch 9 (POST lads:put, lads:drop, ai:sales_insight) + batch 10 (POST limg:patch, lfix:patch, lcreate:put, lfeed:send, limg:upload) + NEW Create Listing · DataDive (lcreate:ddNiches, POST lcreate:ddPlan, ddWrite, ddScore) + batch 12c-2 (kwscout:run, kwscout:status) + NEW Variation Insights (POST ai:variation_insight) + NEW new Sellora\'s own stock and Dayparting data (stock:get, daypart:get, POST daypart:hourly, daypart:sched) + NEW search terms from DataDive (st:status, st:index, POST st:terms, st:check, st:pick) + NEW Live vs Last Year through the backend (live:page) + NEW the change log (chlog:list, POST chlog:add, chlog:edit, chlog:delete) + NEW what Amazon would bid and the categories it suggests, for the Campaign builder (POST ads:bids, ads:cats) + NEW Dashboard › Overview (hov:months)');
  assert.deepEqual(b.switches, { AMAZON_WRITES: '0', MAIL_OUT: '0', TIMERS: '0' });
  assert.ok(b.missing['the database (cache, state, job log)'].includes('SUPABASE_URL'));
  assert.deepEqual(b.modules, ['listing', 'sales', 'research', 'ads', 'reimbursement', 'inventory', 'changelog']);
  assert.equal(b.database, 'not configured');
  assert.ok(!JSON.stringify(b).includes('read-key'));
  await app.close();
});

test('GET: the key gate answers exactly like Code.gs', async () => {
  const app = await buildServer(cfg(), { writerOf: nobody });
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json();
  assert.deepEqual(await get('/exec?lh=poll'), { ok: false, error: 'Unauthorized. (no key sent)' });
  assert.deepEqual(await get('/exec?key=nope&lh=poll'), { ok: false, error: 'Unauthorized.' });
  assert.deepEqual(await get('/?key=%20read-key%0A&lh=aplus'), { ok: false, error: 'not ported yet' }, 'the key is trimmed, as Code.gs does');
  await app.close();
  const bare = await buildServer(loadConfig({ LOG_LEVEL: 'silent' }), { writerOf: nobody });
  assert.deepEqual((await bare.inject({ method: 'GET', url: '/exec?key=x' })).json(), { ok: false, error: 'API_KEY is not set on the backend.' });
  await bare.close();
});

test('GET: every route not ported answers 501 {ok:false, error:"not ported yet"}', async () => {
  const app = await buildServer(cfg(), { writerOf: nobody });
  // (children, asin — the default, also with no route at all — are ported in batch 3; live=yoy in batch 5; ba=check is retired;
  // imgs, parents and ads=… are ported in batch 6, whose retired agNow / adState routes stand in for them here)
  for (const q of ['lh=aplus&brand=CPC', 'agNow=ask&brand=SP', 'agNow=get&id=R1', 'adState=build', 'ba=check', 'route=lh:aplus', 'listing=audit']) {
    const r = await app.inject({ method: 'GET', url: '/exec?key=read-key&' + q });
    assert.equal(r.statusCode, 501, q);
    assert.deepEqual(r.json(), { ok: false, error: 'not ported yet' }, q);
    assert.ok(r.headers['x-sellora-route'], q);
  }
  await app.close();
});

test('GET: a core route whose settings are missing answers {ok:false} naming them (no value), status 200', async () => {
  const app = await buildServer(cfg(), { writerOf: nobody });
  const r = await app.inject({ method: 'GET', url: '/exec?key=read-key&cache=daily' });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json(), { ok: false, error: 'The cache is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/exec?key=read-key&cacheState=1' })).json(),
    { ok: false, error: 'The job state is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/exec?key=read-key&ping=1' })).json(),
    { ok: false, error: 'SP credentials missing in Script Properties.' });
  await app.close();
});

test('GET: diagnostic routes are off unless DEBUG_ROUTES=1', async () => {
  const app = await buildServer(cfg(), { writerOf: nobody });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/exec?key=read-key&propnames=1' })).json(),
    { ok: false, error: 'Diagnostic routes are switched off (Script Property DEBUG_ROUTES).' });
  await app.close();
});

test('a ported route answers through its module, and a throw becomes {ok:false}', async () => {
  const registry = new Registry([
    { key: 'weekly:keys', module: 'ads', replaces: 'weeklyKeys_', handle: async ctx => ({ ok: true, weeks: Number(ctx.query.weeks ?? 0) }) },
    { key: 'cache=lm*', module: 'listing', replaces: 'lmCacheRead_', handle: async ctx => ({ ok: true, name: ctx.route }) },
    { key: 'POST lfix:patch', module: 'listing', replaces: 'lfixPatch_', handle: async ctx => ({ ok: true, by: ctx.who?.email ?? null, hasToken: 'idToken' in ctx.body }) },
    { key: 'lh:poll', module: 'listing', replaces: 'lhPoll_', handle: async () => { throw new Error('x'.repeat(500)); } },
  ]);
  const app = await buildServer(cfg(), { writerOf: someone, registry });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/exec?key=read-key&weekly=keys&weeks=3' })).json(), { ok: true, weeks: 3 });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/exec?key=read-key&cache=lmMeta' })).json(), { ok: true, name: 'cache=lmMeta' });
  const thrown = await app.inject({ method: 'GET', url: '/exec?key=read-key&lh=poll' });
  assert.equal(thrown.statusCode, 200);
  assert.equal(thrown.json().error.length, 300);
  const p = await app.inject({ method: 'POST', url: '/exec', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'write-key', lfix: 'patch', idToken: 'good' }) });
  assert.deepEqual(p.json(), { ok: true, by: 'a@b.c', hasToken: false }, 'idToken is removed before the module sees the body');
  assert.equal((await app.inject({ method: 'GET', url: '/health' })).json().routesPorted, 4);
  await app.close();
});

test('POST: the door answers exactly like Code.gs', async () => {
  const app = await buildServer(cfg(), { writerOf: someone });
  const post = async (payload: string, url = '/exec', type = 'text/plain') =>
    app.inject({ method: 'POST', url, headers: { 'content-type': type }, payload });
  assert.deepEqual((await post('{nope')).json(), { ok: false, error: 'Body was not JSON.' });
  assert.deepEqual((await post(JSON.stringify({ key: 'read-key', shopify: 'fulfil' }))).json(), { ok: false, error: 'Unauthorized.' }, 'WRITE_KEY set → only it opens a POST');
  assert.deepEqual((await post(JSON.stringify({ key: 'write-key', nope: 1 }))).json(), { ok: false, error: 'Unknown POST action.' });
  const np = await post(JSON.stringify({ key: 'write-key', shopify: 'fulfil' }), '/exec', 'application/json');
  assert.equal(np.statusCode, 501);
  assert.deepEqual(np.json(), { ok: false, error: 'not ported yet' });
  const creator = await post(JSON.stringify({ secret: 'theirs' }), '/exec?creator=order');
  assert.equal(creator.statusCode, 501, '?creator=order is answered before any key check');
  await app.close();
});

test('POST: WRITE_KEY falls back to API_KEY; REQUIRE_SIGNIN=1 refuses a write with no signed-in person', async () => {
  const a = await buildServer(loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'read-key' }), { writerOf: someone });
  const r1 = await a.inject({ method: 'POST', url: '/exec', payload: JSON.stringify({ key: 'read-key', shopify: 'fulfil' }), headers: { 'content-type': 'text/plain' } });
  assert.equal(r1.statusCode, 501);
  await a.close();
  const b = await buildServer(cfg({ REQUIRE_SIGNIN: '1' }), { writerOf: someone });
  const r2 = await b.inject({ method: 'POST', url: '/exec', payload: JSON.stringify({ key: 'write-key', shopify: 'fulfil', idToken: 'bad' }), headers: { 'content-type': 'text/plain' } });
  assert.deepEqual(r2.json(), { ok: false, error: 'Sign in again before saving — the backend could not confirm who you are (token not accepted (400)).' });
  const r3 = await b.inject({ method: 'POST', url: '/exec', payload: JSON.stringify({ key: 'write-key', shopify: 'fulfil', idToken: 'good' }), headers: { 'content-type': 'text/plain' } });
  assert.equal(r3.statusCode, 501);
  await b.close();
  const c = await buildServer(loadConfig({ LOG_LEVEL: 'silent' }), { writerOf: someone });
  assert.deepEqual((await c.inject({ method: 'POST', url: '/exec', payload: '{}', headers: { 'content-type': 'text/plain' } })).json(),
    { ok: false, error: 'WRITE_KEY / API_KEY is not set on the backend.' });
  await c.close();
});

test('CORS: only the listed origins can read the answer', async () => {
  const app = await buildServer(cfg({ CORS_ORIGINS: 'http://localhost:8081' }), { writerOf: nobody });
  const ok = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:8081' } });
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:8081');
  const no = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
  assert.equal(no.headers['access-control-allow-origin'], undefined);
  const pre = await app.inject({ method: 'OPTIONS', url: '/exec', headers: { origin: 'http://localhost:8081', 'access-control-request-method': 'POST' } });
  assert.equal(pre.statusCode, 204);
  await app.close();
});
