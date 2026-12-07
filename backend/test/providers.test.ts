/* PROVIDERS — the database and the sign-in are chosen in .env (DATA_PROVIDER, AUTH_PROVIDER; docs/providers.md).
 * Stand-ins only: a fake Supabase Auth (fetch), memory perms. The stores themselves: test/stores.contract.test.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, missingNames, ConfigError } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { createSupabaseWhoIs, createWhoIs, SAVING_OFF } from '../src/core/auth/who-is.ts';
import { MemoryPermsStore } from '../src/core/db/perms.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { SupabaseCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';

const SB = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'service-key' };

test('settings: DATA_PROVIDER supabase and AUTH_PROVIDER firebase unless set; a blank is the default; a wrong value names the setting', () => {
  const d = loadConfig({});
  assert.deepEqual([d.DATA_PROVIDER, d.AUTH_PROVIDER], ['supabase', 'firebase']);
  const blank = loadConfig({ DATA_PROVIDER: ' ', AUTH_PROVIDER: '' });
  assert.deepEqual([blank.DATA_PROVIDER, blank.AUTH_PROVIDER], ['supabase', 'firebase']);
  assert.deepEqual([loadConfig({ DATA_PROVIDER: 'memory', AUTH_PROVIDER: 'none' }).DATA_PROVIDER, loadConfig({ AUTH_PROVIDER: 'supabase' }).AUTH_PROVIDER], ['memory', 'supabase']);
  assert.throws(() => loadConfig({ DATA_PROVIDER: 'mysql' }), (e: Error) => e instanceof ConfigError && /DATA_PROVIDER/.test(e.message));
  assert.throws(() => loadConfig({ AUTH_PROVIDER: 'google' }), (e: Error) => e instanceof ConfigError && /AUTH_PROVIDER/.test(e.message));
  assert.throws(() => loadConfig({ DATA_PROVIDER: 'memory', NODE_ENV: 'production' }), /DATA_PROVIDER: memory keeps nothing after a restart/);
});

test('missing names follow the providers: Supabase settings only when a Supabase provider is chosen', () => {
  const m = (env: Record<string, string>) => missingNames(loadConfig(env));
  assert.deepEqual(m({})['who is writing (POST sign-in check)'], ['FIREBASE_WEB_KEY']);
  assert.deepEqual(m({ AUTH_PROVIDER: 'supabase' })['who is writing (POST sign-in check)'], ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
  assert.equal(m({ AUTH_PROVIDER: 'none' })['who is writing (POST sign-in check)'], undefined);
  assert.deepEqual(m({})['the database (cache, state, job log)'], ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
  assert.equal(m({ DATA_PROVIDER: 'memory' })['the database (cache, state, job log)'], undefined);
});

test('ONE PLACE CHOOSES: services build every store from DATA_PROVIDER (memory never opens Supabase, even with its settings)', () => {
  const mem = createServices(loadConfig({ DATA_PROVIDER: 'memory', ...SB }));
  assert.equal(mem.db, null);
  for (const k of ['cacheDocs', 'props', 'leases', 'files', 'listingChanges', 'catalog', 'perms'] as const) assert.ok(mem[k], k);
  const sb = createServices(loadConfig(SB));
  assert.ok(sb.db);
  assert.ok(sb.catalog && sb.perms && sb.leases && sb.files);
  const none = createServices(loadConfig({}));
  assert.deepEqual([none.db, none.cacheDocs, none.props, none.catalog, none.perms], [null, null, null, null, null], 'no settings: as before providers');
  const over = createServices(loadConfig({ DATA_PROVIDER: 'memory' }), { overrides: { catalog: new MemoryCatalogStore([{ brand: 'SP', sku: 'X' }]) } });
  assert.ok(over.catalog instanceof MemoryCatalogStore && over.catalog.rows.length === 1, 'tests can still hand in their own store');
  assert.ok(!(createServices(loadConfig(SB), { overrides: { cacheDocs: new MemoryCacheDocStore() } }).cacheDocs instanceof SupabaseCacheDocStore));
});

test('DATA_PROVIDER=memory: the routes answer as with Supabase (a cache read through the door); /health says memory and the providers', async () => {
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', DATA_PROVIDER: 'memory', AUTH_PROVIDER: 'none' });
  const services = createServices(config);
  const app = await buildServer(config, { services });
  same((await app.inject({ method: 'GET', url: '/exec?key=k&cache=daily' })).json(), { ok: false, error: 'nothing cached for "daily" yet' });
  await services.cacheDocs!.write('main', 'daily', { d: 1 });
  same((await app.inject({ method: 'GET', url: '/exec?key=k&cache=daily' })).json(), { ok: true, name: 'daily', data: { d: 1 } });
  const h = (await app.inject({ method: 'GET', url: '/health' })).json();
  assert.equal(h.database, 'memory (DATA_PROVIDER=memory: nothing is kept after a restart)');
  same(h.providers, { DATA_PROVIDER: 'memory', AUTH_PROVIDER: 'none' });
  assert.equal(h.missing['the database (cache, state, job log)'], undefined);
  await app.close();
  const def = await buildServer(loadConfig({ LOG_LEVEL: 'silent' }));
  same((await def.inject({ method: 'GET', url: '/health' })).json().providers, { DATA_PROVIDER: 'supabase', AUTH_PROVIDER: 'firebase' });
  await def.close();
});

test('AUTH_PROVIDER=none: every POST is refused with a clear message (any key, any route); GETs and /events work', async () => {
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', AUTH_PROVIDER: 'none', DATA_PROVIDER: 'memory' });
  const app = await buildServer(config);
  for (const [url, body] of [['/exec', '{"key":"k","action":"lfix:patch"}'], ['/exec?creator=order', '{}'], ['/', 'not json']] as const) {
    const r = await app.inject({ method: 'POST', url, payload: body, headers: { 'content-type': 'text/plain' } });
    assert.equal(r.statusCode, 200);
    same(r.json(), { ok: false, error: SAVING_OFF });
  }
  assert.equal(SAVING_OFF, 'Saving is switched off on this backend (AUTH_PROVIDER=none).');
  same((await app.inject({ method: 'GET', url: '/exec?key=k&cacheState=1' })).json(), { ok: true, state: {} });
  same((await app.inject({ method: 'GET', url: '/changes?key=k&since=2026-12-07T00:00:00Z' })).json().ok, true);
  same(await createWhoIs(config, { perms: null })('any-token'), { why: 'sign-in is switched off (AUTH_PROVIDER=none)' });
  await app.close();
});

test('AUTH_PROVIDER=firebase: the whoIs is today\'s writerOf_ port, unchanged', async () => {
  const w = createWhoIs(loadConfig({}), { perms: null });
  same(await w(''), { why: 'no token sent' });
  same(await w('t'), { why: 'FIREBASE_WEB_KEY not set' });
  const calls: string[] = [];
  const f = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u); calls.push(url.split('?')[0]!);
    return url.includes('accounts:lookup') ? new Response(JSON.stringify({ users: [{ email: 'Pat@Example.com' }] })) : new Response('{}', { status: 200 });
  }) as typeof fetch;
  same(await createWhoIs(loadConfig({ FIREBASE_WEB_KEY: 'web' }), { perms: null, fetch: f })('tok'), { email: 'pat@example.com' });
  same(calls, ['https://identitytoolkit.googleapis.com/v1/accounts:lookup', 'https://firestore.googleapis.com/v1/projects/price-research-48ff3/databases/(default)/documents/perms/pat%40example.com']);
});

test('AUTH_PROVIDER=supabase: Supabase Auth says whose token, sellora.perms says who may save — the same answers and texts as Firebase', async () => {
  const asked: { url: string; apikey: string | null; auth: string | null }[] = [];
  let status = 200, email = 'Pat@Example.com', boom = false;
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const req = u instanceof Request ? u : new Request(String(u), init);
    asked.push({ url: req.url, apikey: req.headers.get('apikey'), auth: req.headers.get('authorization') });
    if (boom) throw new Error('network down');
    return new Response(JSON.stringify(status === 200 ? { id: 'u1', email } : { msg: 'invalid JWT' }), { status });
  }) as typeof fetch;
  const perms = new MemoryPermsStore(['pat@example.com']);
  const mk = (o: Partial<Parameters<typeof createSupabaseWhoIs>[0]> = {}) => createSupabaseWhoIs({ url: 'https://proj.supabase.co/', apiKey: 'service-key', perms, fetch: f, ...o });

  const w = mk();
  same(await w(undefined), { why: 'no token sent' });
  same(await mk({ url: undefined })('t'), { why: 'SUPABASE_URL not set' });
  same(await mk({ apiKey: undefined })('t'), { why: 'SUPABASE_SERVICE_KEY not set' });
  same(await w('good'), { email: 'pat@example.com' });
  same(asked[0], { url: 'https://proj.supabase.co/auth/v1/user', apikey: 'service-key', auth: 'Bearer good' });
  same(await w('good'), { email: 'pat@example.com' });
  assert.equal(asked.length, 1, 'kept 10 minutes per token');
  email = 'sam@example.com';
  same(await w('other'), { why: 'sam@example.com has no rights on record (404)' });
  same(await mk({ alwaysAllow: ['SAM@example.com'] })('other2'), { email: 'sam@example.com' });
  status = 401;
  same(await w('expired'), { why: 'token not accepted (401)' });
  status = 200; email = '';
  same(await w('no-email'), { why: 'token not accepted (200)' });
  boom = true;
  same(await w('down'), { why: 'check failed: network down' });
  boom = false; email = 'pat@example.com';
  const failing = { hasRights: async () => { throw new Error('perms read: relation "sellora.perms" does not exist'); } };
  same(await mk({ perms: failing })('t2'), { why: 'check failed: perms read: relation "sellora.perms" does not exist' });
  same(await mk({ perms: null })('t3'), { why: 'pat@example.com has no rights on record (SUPABASE_URL, SUPABASE_SERVICE_KEY not set)' });

  const viaSettings = createWhoIs(loadConfig({ AUTH_PROVIDER: 'supabase', ...SB }), { perms, fetch: f });
  same(await viaSettings('t4'), { email: 'pat@example.com' });
});

test('AUTH_PROVIDER=supabase through the door: a POST is logged and refused exactly as with Firebase', async () => {
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', AUTH_PROVIDER: 'supabase', DATA_PROVIDER: 'memory', REQUIRE_SIGNIN: '1', ...SB });
  const app = await buildServer(config);
  const r = await app.inject({ method: 'POST', url: '/exec', payload: '{"key":"k","action":"lfix:patch"}', headers: { 'content-type': 'text/plain' } });
  same(r.json(), { ok: false, error: 'Sign in again before saving — the backend could not confirm who you are (no token sent).' });
  await app.close();
});

function same(a: unknown, b: unknown) { assert.equal(JSON.stringify(a), JSON.stringify(b)); }
