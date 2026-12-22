/* THE CHANGE LOG (NEW, 21 Dec 2026, Vansh) — core/db/change-log.ts (the store: memory and Supabase) and the chlog:* routes
 * (modules/changelog), through the real door. Stand-ins only: the memory store and test/supabase-standin.ts; no real Supabase,
 * Amazon or Firebase. Normal, empty, error, missing parameter, both brands, and "not set up yet" (0012 not run). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryChangeLogStore, SupabaseChangeLogStore, type ChangeLogStore } from '../src/core/db/change-log.ts';
import { CHLOG_NOT_SET_UP, chlogCheck_ } from '../src/modules/changelog/index.ts';
import { supabaseStandIn } from './supabase-standin.ts';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function server(store: ChangeLogStore | null, who = 'pat@example.com') {
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', WRITE_KEY: 'w' });
  const services = createServices(config, { overrides: { changeLog: store } as never });
  const app = await buildServer(config, { writerOf: async () => ({ email: who }), services });
  const get = async (q: string): Promise<J> => { const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q }); assert.equal(r.statusCode, 200, r.payload); return r.json(); };
  const post = async (route: string, body: J): Promise<J> => {
    const r = await app.inject({ method: 'POST', url: '/exec?route=' + route, headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'w', ...body }) });
    assert.equal(r.statusCode, 200, r.payload); return r.json();
  };
  return { app, get, post, close: () => app.close() };
}

const CH = (o: J = {}): J => ({ brand: 'SP', asin: 'B0TABLE001', parent_asin: 'B0PARENT01', change_date: '2026-12-01', change_type: 'Title', what: 'Added "farmhouse" to the title',
  why: 'More farmhouse searches', status: 'Done', notes: '', ...o });

/* ============================== the checks on a change ============================== */
test('chlogCheck_: a whole change; brand, ASIN, date, type, status, lengths; an edit takes only what is given', () => {
  const ok = chlogCheck_(CH({ brand: 'cpc', asin: 'b0table001', notes: '  ' }), true);
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.c, { brand: 'CPC', asin: 'B0TABLE001', parent_asin: 'B0PARENT01', change_date: '2026-12-01', change_type: 'Title', what: 'Added "farmhouse" to the title',
    why: 'More farmhouse searches', notes: null, status: 'Done' });
  const bare = chlogCheck_({ brand: 'SP', asin: 'B0TABLE001', change_date: '2026-12-01', change_type: 'Price', what: 'x' }, true);
  assert.ok(bare.ok && bare.c.status === 'Planned' && bare.c.parent_asin === null && bare.c.why === null, 'status Planned by default; the rest empty');
  const err = (raw: unknown, whole = true) => { const r = chlogCheck_(raw, whole); return r.ok ? '' : r.error; };
  assert.equal(err(undefined), 'Missing parameter: change.');
  assert.equal(err(CH({ brand: '' })), 'Missing parameter: brand.');
  assert.match(err(CH({ brand: 'SHOP' })), /^Brand must be SP \(Ridhi\) or CPC/);
  assert.equal(err(CH({ asin: undefined })), 'Missing parameter: asin.');
  assert.match(err(CH({ asin: 'nope' })), /^That is not an ASIN/);
  assert.match(err(CH({ parent_asin: 'x' })), /^The parent is not an ASIN/);
  assert.equal(err(CH({ change_date: '' })), 'Missing parameter: change_date.');
  assert.match(err(CH({ change_date: '2026-02-30' })), /real day/);
  assert.match(err(CH({ change_date: '01/12/2026' })), /real day/);
  assert.match(err(CH({ change_type: 'Colour' })), /^Change type must be one of: A\+ content, Title, Bullets, Keywords, Images, Price, Coupon-Deal, Other\.$/);
  assert.match(err(CH({ status: 'Maybe' })), /^Status must be one of: Planned, Done, Reverted\.$/);
  assert.match(err(CH({ what: ' ' })), /^Missing parameter: what/);
  assert.match(err(CH({ what: 'x'.repeat(2001) })), /too long \(2001 characters, at most 2000\)/);
  const edit = chlogCheck_({ status: 'Reverted', notes: 'CVR fell' }, false);
  assert.deepEqual(edit.ok && edit.c, { status: 'Reverted', notes: 'CVR fell' });
  assert.equal(err({}, false), 'Nothing to change.');
});

/* ============================== the store, on both providers ============================== */
for (const [name, make] of [['memory', () => new MemoryChangeLogStore()], ['supabase', () => new SupabaseChangeLogStore(supabaseStandIn().db)]] as const) {
  test(`[${name}] store: add, list (newest change date first, one brand), edit, delete; an unknown id`, async () => {
    const s = make();
    assert.deepEqual(await s.list(), [], 'empty at first');
    const a = await s.add(CH() as never, 'pat@example.com');
    const b = await s.add(CH({ brand: 'CPC', asin: 'B0PILLOW01', change_date: '2026-12-10', change_type: 'Images' }) as never, 'sam@example.com');
    const c = await s.add(CH({ change_date: '2026-11-20', change_type: 'Price', status: 'Planned' }) as never, null);
    assert.match(a.id, /^[0-9a-f-]{36}$/);
    assert.equal(a.created_by, 'pat@example.com');
    assert.equal(a.change_date, '2026-12-01');
    assert.deepEqual((await s.list()).map(r => r.id), [b.id, a.id, c.id], 'newest change date first');
    assert.deepEqual((await s.list({ brand: 'SP' })).map(r => r.id), [a.id, c.id], 'Ridhi only');
    assert.deepEqual((await s.list({ brand: 'CPC' })).map(r => r.id), [b.id], 'CPC only');
    const e = await s.edit(a.id, { status: 'Reverted', notes: 'CVR fell' }, 'sam@example.com');
    assert.equal(e!.status, 'Reverted');
    assert.equal(e!.notes, 'CVR fell');
    assert.equal(e!.what, a.what, 'the other fields stay');
    assert.equal(await s.edit('00000000-0000-0000-0000-000000000000', { status: 'Done' }, null), null);
    assert.equal(await s.drop(c.id), true);
    assert.equal(await s.drop(c.id), false, 'already gone');
    assert.deepEqual((await s.list()).map(r => r.id), [b.id, a.id]);
    assert.equal(s.where, name === 'memory' ? 'memory' : 'database');
  });
}

test('[supabase] store: a table that is not there (0012 not run) is ChangeLogMissing; another failure is said as it is', async () => {
  const sb = supabaseStandIn();
  const missing = new SupabaseChangeLogStore({ from: () => ({ select: () => ({ order: () => ({ order: async () => ({ data: null, error: { code: 'PGRST205', message: "Could not find the table 'sellora.change_log' in the schema cache" } }) }) }) }) } as never);
  await assert.rejects(missing.list(), { name: 'ChangeLogMissing' });
  const broken = new SupabaseChangeLogStore({ from: () => ({ select: () => ({ order: () => ({ order: async () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } }) }) }) }) } as never);
  await assert.rejects(broken.list(), /^Error: change_log read: canceling statement/);
  assert.ok(sb.db, 'the stand-in is there');
});

/* ============================== the routes, through the door ============================== */
test('routes: add → list → edit → delete, both brands; created_by is the signed-in person', async t => {
  const store = new MemoryChangeLogStore(), s = await server(store);
  t.after(() => s.close());
  assert.deepEqual(await s.get('route=chlog:list'), { ok: true, rows: [] }, 'empty');
  const a = await s.post('chlog:add', { change: CH() });
  assert.equal(a.ok, true);
  assert.equal(a.row.created_by, 'pat@example.com');
  const b = await s.post('chlog:add', { change: CH({ brand: 'CPC', asin: 'B0PILLOW01', change_date: '2026-12-12' }) });
  assert.deepEqual((await s.get('route=chlog:list')).rows.map((r: J) => r.id), [b.row.id, a.row.id]);
  assert.deepEqual((await s.get('route=chlog:list&brand=SP')).rows.map((r: J) => r.id), [a.row.id]);
  assert.deepEqual((await s.get('route=chlog:list&brand=CPC')).rows.map((r: J) => r.id), [b.row.id]);
  assert.equal((await s.get('route=chlog:list&brand=ALL')).rows.length, 2);
  const e = await s.post('chlog:edit', { id: a.row.id, change: { status: 'Reverted', notes: 'sessions fell' } });
  assert.equal(e.row.status, 'Reverted');
  assert.deepEqual(await s.post('chlog:delete', { id: b.row.id }), { ok: true, id: b.row.id });
  assert.deepEqual((await s.get('route=chlog:list')).rows.map((r: J) => r.id), [a.row.id]);
});

test('routes: missing parameters and bad values are said plainly; an unknown id; a bad brand on list', async t => {
  const s = await server(new MemoryChangeLogStore());
  t.after(() => s.close());
  assert.deepEqual(await s.post('chlog:add', {}), { ok: false, error: 'Missing parameter: change.' });
  assert.deepEqual(await s.post('chlog:add', { change: CH({ asin: '' }) }), { ok: false, error: 'Missing parameter: asin.' });
  assert.deepEqual(await s.post('chlog:edit', { change: { status: 'Done' } }), { ok: false, error: 'Missing parameter: id.' });
  assert.deepEqual(await s.post('chlog:edit', { id: 'x' }), { ok: false, error: 'Missing parameter: change.' });
  assert.deepEqual(await s.post('chlog:edit', { id: 'x', change: { status: 'Done' } }), { ok: false, error: 'No change with that id (it may have been deleted).' });
  assert.deepEqual(await s.post('chlog:delete', {}), { ok: false, error: 'Missing parameter: id.' });
  assert.deepEqual(await s.post('chlog:delete', { id: 'x' }), { ok: false, error: 'No change with that id (it may have been deleted).' });
  assert.match((await s.get('route=chlog:list&brand=SHOP')).error, /^Brand must be SP \(Ridhi\), CPC or ALL/);
});

test('routes: not set up yet (0012 not run, or no database) → setup:false and the plain sentence, never an error', async t => {
  const store = new MemoryChangeLogStore();
  store.missing = true;
  const s = await server(store), none = await server(null);
  t.after(() => { void s.close(); void none.close(); });
  const want = { ok: false, setup: false, error: CHLOG_NOT_SET_UP };
  assert.deepEqual(await s.get('route=chlog:list'), want);
  assert.deepEqual(await s.post('chlog:add', { change: CH() }), want);
  assert.deepEqual(await s.post('chlog:delete', { id: 'x' }), want);
  assert.deepEqual(await none.get('route=chlog:list'), want);
  assert.deepEqual(await none.post('chlog:edit', { id: 'x', change: { status: 'Done' } }), want);
  assert.match(CHLOG_NOT_SET_UP, /^Change log not set up yet/);
});

test('routes: a store that fails another way answers the failure in words', async t => {
  const store = new MemoryChangeLogStore();
  store.list = async () => { throw new Error('change_log read: network down'); };
  const s = await server(store);
  t.after(() => s.close());
  assert.deepEqual(await s.get('route=chlog:list'), { ok: false, error: 'Could not reach the change log: change_log read: network down' });
});
