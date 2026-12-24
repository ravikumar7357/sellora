/* "APPLY AT AMAZON" IS CHECKED ON THE SERVER (24 Dec 2026): the door refuses POST ads:apply and ads:undo to anyone without the right in
 * their access record, whatever the page showed (core/auth/route-rights.ts, core/db/rights.ts). Stand-ins only: no Amazon, no Supabase. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { MemoryRightsStore, SupabaseRightsStore, type RightsStore } from '../src/core/db/rights.ts';
import { ROUTE_RIGHTS, rightRefusal } from '../src/core/auth/route-rights.ts';
import { Registry } from '../src/core/router/registry.ts';
import { allRoutes } from '../src/modules/index.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'read-key', WRITE_KEY: 'write-key', DATA_PROVIDER: 'memory', ...extra });
/** The token is the person: 'pat' → pat@example.com; anything else is nobody. */
const people = async (t: unknown): Promise<Writer> => (/^\w+$/.test(String(t ?? '')) ? { email: String(t) + '@example.com' } : { why: 'no token sent' });
const NO = (who: string) => ({ ok: false, error: `${who}@example.com does not have the "Apply at Amazon" permission, so nothing was sent to Amazon. An admin can give it on the Access page.` });

async function server(rights: RightsStore | null, o: { registry?: Registry; env?: Record<string, string> } = {}) {
  const config = cfg(o.env), services = { ...createServices(config), rights };
  const app = await buildServer(config, { writerOf: people, services, ...(o.registry ? { registry: o.registry } : {}) });
  const post = async (body: Record<string, unknown>, url = '/exec') =>
    app.inject({ method: 'POST', url, headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'write-key', ...body }) });
  return { app, post };
}
const records = (r: Record<string, unknown>) => { const s = new MemoryRightsStore(); for (const [k, v] of Object.entries(r)) s.records.set(k + '@example.com', v); return s; };

test('without the right: refused, for Apply and Undo, a dry run too, by body or by ?route=', async () => {
  const { app, post } = await server(records({ pat: { tabs: ['st', 'plc'], approve: true }, sam: { adsApply: 'true' }, kim: { adsApply: 1, admin: 'yes' } }));
  for (const who of ['pat', 'sam', 'kim', 'stranger']) {
    assert.deepEqual((await post({ ads: 'apply', idToken: who, calls: [] })).json(), NO(who), who + ': Apply');
    assert.deepEqual((await post({ ads: 'undo', idToken: who, calls: [] })).json(), NO(who), who + ': Undo');
  }
  assert.deepEqual((await post({ ads: 'apply', dryRun: true, idToken: 'pat' })).json(), NO('pat'), 'a dry run');
  assert.deepEqual((await post({ idToken: 'pat' }, '/exec?route=ads:apply')).json(), NO('pat'), '?route=ads:apply');
  assert.deepEqual((await post({ idToken: 'pat' }, '/exec?route=POST%20ads:undo')).json(), NO('pat'), '?route=POST ads:undo');
  await app.close();
});

test('with the right, or as an admin: past the check — and then "not ported yet", because Apply itself is not built', async () => {
  const { app, post } = await server(records({ pat: { adsApply: true }, boss: { admin: true } }));
  for (const who of ['pat', 'boss']) for (const ads of ['apply', 'undo']) {
    const r = await post({ ads, idToken: who, calls: [] });
    assert.equal(r.statusCode, 501, who + ' ' + ads);
    assert.deepEqual(r.json(), { ok: false, error: 'not ported yet' });
  }
  await app.close();
  assert.equal(allRoutes().some(r => ROUTE_RIGHTS.has(r.key)), false, 'no Apply route is built yet: this change switches nothing on');
});

test('nobody signed in: refused, whether REQUIRE_SIGNIN is 1 or not; the key alone is never enough, on GET either', async () => {
  const s = records({ pat: { adsApply: true } });
  const { app, post } = await server(s);
  assert.deepEqual((await post({ ads: 'apply' })).json(), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  const get = await app.inject({ method: 'GET', url: '/exec?key=read-key&route=' + encodeURIComponent('POST ads:apply') });
  assert.deepEqual(get.json(), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  await app.close();
  const strict = await server(s, { env: { REQUIRE_SIGNIN: '1' } });
  assert.match((await strict.post({ ads: 'apply' })).json().error, /^Sign in again before saving/);
  await strict.app.close();
});

test('the check cannot be done (no database, a failed read): refused, saying so', async () => {
  const none = await server(null);
  assert.deepEqual((await none.post({ ads: 'apply', idToken: 'pat' })).json(),
    { ok: false, error: 'Your "Apply at Amazon" permission could not be checked, so nothing was sent to Amazon (SUPABASE_URL, SUPABASE_SERVICE_KEY not set). Try again in a moment.' });
  await none.app.close();
  const down = await server({ has: async () => { throw new Error('access record read: timeout'); } });
  assert.match((await down.post({ ads: 'undo', idToken: 'pat' })).json().error, /could not be checked, so nothing was sent to Amazon \(access record read: timeout\)/);
  await down.app.close();
});

test('once a route is built the check still comes first, and a right taken away counts on the next request', async () => {
  let ran = 0;
  const registry = new Registry([{ key: 'POST ads:apply', module: 'ads', replaces: 'stand-in', handle: async c => { ran++; return { ok: true, by: c.who?.email }; } }]);
  const s = records({ pat: { adsApply: true } }), { app, post } = await server(s, { registry });
  assert.deepEqual((await post({ ads: 'apply', idToken: 'pat' })).json(), { ok: true, by: 'pat@example.com' });
  s.records.set('pat@example.com', { adsApply: false });
  assert.deepEqual((await post({ ads: 'apply', idToken: 'pat' })).json(), NO('pat'));
  assert.equal(ran, 1, 'the route did not run for the refused request');
  await app.close();
});

test('every other route is left alone: the access record is not even read', async () => {
  const never: RightsStore = { has: async () => { throw new Error('should not be asked'); } };
  const { app, post } = await server(never);
  assert.deepEqual((await post({ nope: 1, idToken: 'pat' })).json(), { ok: false, error: 'Unknown POST action.' });
  assert.equal((await post({ shopify: 'fulfil', idToken: 'pat' })).statusCode, 501);
  assert.equal(await rightRefusal('POST lfix:patch', null, never), null);
  await app.close();
});

test('the record is read where the Access page saves it: core.fs_get perms/<email in lower case>, with the server\'s key', async () => {
  const asked: { url: string; profile: string | null; body: unknown }[] = [];
  let answer: () => Response = () => Response.json({ adsApply: true, tabs: [] });
  const db = createDb(cfg({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'service-key' }), { fetch: async (input, init) => {
    const q = new Request(input, init);
    asked.push({ url: new URL(q.url).pathname, profile: q.headers.get('content-profile'), body: await q.json() });
    return answer();
  } })!;
  const store = new SupabaseRightsStore(db);
  assert.equal(await store.has(' Pat@Example.com ', 'adsApply'), true);
  assert.deepEqual(asked, [{ url: '/rest/v1/rpc/fs_get', profile: 'core', body: { p_coll: 'perms', p_id: 'pat@example.com' } }]);
  answer = () => Response.json(null);
  assert.equal(await store.has('gone@example.com', 'adsApply'), false, 'no record');
  answer = () => Response.json({ message: 'fs_get: permission denied' }, { status: 400 });
  await assert.rejects(store.has('pat@example.com', 'adsApply'), /access record read: fs_get: permission denied/);
});
