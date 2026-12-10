/* THE ERP CONNECTION (core/erp/sync-docs.ts) against a stand-in endpoint built to the ERP team's spec
 * (test/erp-sync-standin.ts; docs/erp-sync-endpoint-2026-12-10.md) — their real endpoint is not built yet.
 * Normal, paging (notDone), since / unchanged, the list, ok:false, 401, 429, down, broken answers, one request at a time,
 * the pace, and that the token never shows. Stand-ins only; one test starts a tiny local server (and closes it) to prove
 * Node's real fetch decodes a gzip answer with the headers this connection sends. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { erpSyncBase, loadConfig, missingNames } from '../src/core/config/env.ts';
import { ErpSync, ErpSyncError, IDS_PER_CALL, MIN_GAP_MS, erpSyncFrom, retryAfterMs, type ErpFetch } from '../src/core/erp/sync-docs.ts';
import { SYNC_TOKEN, SYNC_URL, erpOrder, erpSyncStandIn, type ErpSyncStandIn } from './erp-sync-standin.ts';

const same = (a: unknown, b: unknown, m?: string) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);

/** A connection on the test's own clock: sleep() does not wait, it moves the clock on. */
function conn(e: ErpSyncStandIn, o: { token?: string; clock?: { t: number } } = {}) {
  const clock = o.clock ?? { t: 1_800_000_000_000 }, sleeps: number[] = [];
  const erp = new ErpSync(SYNC_URL, o.token ?? SYNC_TOKEN, { fetch: e.fetch as ErpFetch, now: () => clock.t, sleep: async ms => { sleeps.push(ms); clock.t += ms; } });
  return { erp, sleeps, clock };
}
const kind = (k: string, re?: RegExp) => (err: unknown) => {
  assert.ok(err instanceof ErpSyncError, 'an ErpSyncError: ' + String(err));
  assert.equal(err.kind, k, err.message);
  if (re) assert.match(err.message, re);
  assert.ok(!err.message.includes(SYNC_TOKEN), 'the token is in the error: ' + err.message);
  return true;
};
function normal() {
  const e = erpSyncStandIn();
  e.orders('SP', { '2026-11': [erpOrder('1', '2026-11-30', 'A', 'B0A0000001')], '2026-12': [1, 2, 3, 4, 5].map(i => erpOrder('2-' + i, '2026-12-0' + i, 'S' + i, 'B0S000000' + i)) });
  e.catalog('SP', [['A', 'B0A0000001']], { A: { color: 'Blue' } });
  return e;
}

test('docs: a GET with the token only in the Authorization header; json arrives as text and is parsed; a missing id is not an error', async () => {
  const e = normal(), { erp } = conn(e);
  const got = await erp.docs(['idx/ord_SP', 'ord/SP_2026-12_0', 'ord/SP_2026-12_9', 'catedit/SP', 'idx/ord_SP']);
  same([...got.docs.keys()], ['idx/ord_SP', 'ord/SP_2026-12_0', 'catedit/SP']);
  same([...got.missing], ['ord/SP_2026-12_9']);
  same((got.docs.get('idx/ord_SP')!.json as { months: unknown }).months, { '2026-11': 1, '2026-12': 5 });
  same((got.docs.get('ord/SP_2026-12_0')!.json as unknown[][]).map(r => r[0]), ['2-1', '2-2', '2-3']);
  same(got.docs.get('catedit/SP')!.json, { A: { color: 'Blue' } });
  const d = got.docs.get('ord/SP_2026-12_0')!;
  same([typeof d.at, d.updateTime, d.bytes > 0, d.path], ['number', e.docs.get('ord/SP_2026-12_0')!.updateTime, true, 'ord/SP_2026-12_0']);
  assert.equal(e.requests.length, 1, 'one call (the repeated id asked once)');
  const r = e.requests[0]!;
  same([r.method, r.url, r.redirect], ['GET', SYNC_URL + '/docs?ids=idx/ord_SP,ord/SP_2026-12_0,ord/SP_2026-12_9,catedit/SP', 'error']);
  same(r.headers, { authorization: 'Bearer ' + SYNC_TOKEN, accept: 'application/json', 'accept-encoding': 'gzip' });
  same(e.refused, []);
  assert.equal(erp.sent, 1);
});

test('docs: empty — nothing asked sends nothing; a document with no json reads as null (as invGet_)', async () => {
  const e = erpSyncStandIn(), { erp } = conn(e);
  same([...(await erp.docs([])).docs.keys()], []);
  assert.equal(e.requests.length, 0);
  e.docs.set('idx/cat_CPC', { json: '', at: 1, updateTime: '2026-12-07T09:00:00.000Z' });
  const got = await erp.docs(['idx/cat_CPC', 'idx/inv_CPC']);
  same([got.docs.get('idx/cat_CPC')!.json, [...got.missing]], [null, ['idx/inv_CPC']]);
});

test(`docs: at most ${IDS_PER_CALL} ids a call`, async () => {
  const e = erpSyncStandIn(), { erp } = conn(e);
  for (let i = 0; i < 25; i++) e.put('cat/SP_' + i, [[i]]);
  const got = await erp.docs(Array.from({ length: 25 }, (_, i) => 'cat/SP_' + i));
  assert.equal(got.docs.size, 25);
  same(e.requests.map(r => new URL(r.url).searchParams.get('ids')!.split(',').length), [10, 10, 5]);
});

test('notDone paging: an answer that is full names the rest; exactly those are asked again until none is left', async () => {
  const e = erpSyncStandIn(), { erp } = conn(e);
  for (let i = 0; i < 5; i++) e.put('inv/SP_' + i, [['x'.repeat(400), i]]);
  e.setCap(900);                                   // two documents fit, the third would cross the cap
  const ids = [0, 1, 2, 3, 4].map(i => 'inv/SP_' + i);
  const got = await erp.docs([...ids, 'inv/SP_7']);
  same([...got.docs.keys()], ids);
  same([...got.missing], ['inv/SP_7']);
  same(e.calls(), ['docs inv/SP_0,inv/SP_1,inv/SP_2,inv/SP_3,inv/SP_4,inv/SP_7', 'docs inv/SP_2,inv/SP_3,inv/SP_4', 'docs inv/SP_4']);   // the missing one was settled in the first answer
  // one document alone over the cap is still sent whole
  e.setCap(10);
  same([...(await erp.docs(['inv/SP_0'])).docs.keys()], ['inv/SP_0']);
});

test('since: a document that did not move comes back unchanged, with its update time and no body', async () => {
  const e = normal(), { erp } = conn(e);
  const t = e.docs.get('catedit/SP')!.updateTime;
  const got = await erp.docs(['catedit/SP', 'catedit/CPC'], { since: t });
  same([[...got.docs.keys()], [...got.unchanged], [...got.missing]], [[], [['catedit/SP', t]], ['catedit/CPC']]);
  assert.match(e.requests[0]!.url, /\/docs\?ids=catedit\/SP,catedit\/CPC&since=2026-12-07T09%3A/);
  e.put('catedit/SP', { A: { color: 'Teal' } });
  const moved = await erp.docs(['catedit/SP'], { since: t });
  same(moved.docs.get('catedit/SP')!.json, { A: { color: 'Teal' } });
});

test('list: one small call per set per brand — the index and every chunk with its update time, no rows; both brands; a set that is not there', async () => {
  const e = normal(), { erp } = conn(e);
  e.orders('CPC', { '2026-12': [erpOrder('9', '2026-12-01', 'C', 'B0C0000001')] });
  const sp = await erp.list('ord', 'SP');
  same(sp.index, { id: 'ord_SP', updateTime: e.docs.get('idx/ord_SP')!.updateTime });
  same(sp.docs.map(d => d.id), ['SP_2026-11_0', 'SP_2026-12_0', 'SP_2026-12_1']);
  same(sp.docs[1], { id: 'SP_2026-12_0', bytes: e.docs.get('ord/SP_2026-12_0')!.json.length, updateTime: e.docs.get('ord/SP_2026-12_0')!.updateTime });
  same((await erp.list('ord', 'CPC')).docs.map(d => d.id), ['CPC_2026-12_0']);
  same((await erp.list('cat', 'SP')).docs.map(d => d.id), ['SP_0']);
  same(await erp.list('inv', 'CPC'), { index: null, docs: [] });
  same(e.calls(), ['list ord SP', 'list ord CPC', 'list cat SP', 'list inv CPC']);
  same(e.requests[0]!.url, SYNC_URL + '/list?set=ord&brand=SP');
});

test('only what Sellora reads can be asked: ship, meta, config, a bad id, another set or brand are refused BEFORE anything is sent', async () => {
  const e = normal(), { erp } = conn(e);
  for (const id of ['ship/SP_0', 'idx/ship_SP/x', 'meta/status', 'config/keys', 'users/a', 'ord/SP 1', 'ord/../x', 'cat/', 'ord/SP_2026-12_0?x=1', 'ord/a,b']) {
    await assert.rejects(erp.docs(['idx/ord_SP', id]), kind('refused', /not an ERP document Sellora reads/), id);
  }
  await assert.rejects(erp.list('ship' as never, 'SP'), kind('refused', /not a set/));
  await assert.rejects(erp.list('ord', 'XX' as never), kind('refused', /not a brand/));
  assert.equal(e.requests.length, 0);
});

test('200 + ok:false: that call fails with their sentence (kind refused)', async () => {
  const e = normal(), { erp } = conn(e);
  e.refuse('we could not read the store (ref 7f3a)');
  await assert.rejects(erp.docs(['idx/ord_SP']), kind('refused', /the ERP endpoint said no \(docs idx\/ord_SP\): we could not read the store \(ref 7f3a\)/));
  await assert.rejects(erp.list('cat', 'SP'), kind('refused', /list cat SP/));
});

test('401: a clear error naming ERP_SYNC_TOKEN — never its value', async () => {
  const e = normal(), { erp } = conn(e, { token: 'a-wrong-token-value' });
  await assert.rejects(erp.docs(['idx/ord_SP']), (err: unknown) => {
    kind('token', /refused the token \(401\): check ERP_SYNC_TOKEN/)(err);
    assert.ok(!(err as Error).message.includes('a-wrong-token-value'));
    return true;
  });
  e.fail(403);
  await assert.rejects(conn(e).erp.list('ord', 'SP'), kind('token', /\(403\)/));
});

test('429: Retry-After is waited with core\'s sleep, then asked again; 60 s when it says nothing; never over 120 s; a bounded number of tries', async () => {
  const e = normal();
  let c = conn(e);
  e.busy(1, '7');
  same([...(await c.erp.docs(['idx/ord_SP'])).docs.keys()], ['idx/ord_SP']);
  same([c.sleeps, e.requests.length], [[7000], 2]);
  c = conn(e); e.busy(2, null);
  await c.erp.list('ord', 'SP');
  same(c.sleeps, [60000, 60000], 'no Retry-After = 60 s; the second wait is already past the 1.2 s gap');
  c = conn(e); e.busy(1, '600');
  await c.erp.list('ord', 'SP');
  same(c.sleeps, [120000]);
  // still busy after 3 tries: that call fails
  c = conn(e); e.busy(99, '1'); e.requests.length = 0;
  await assert.rejects(c.erp.docs(['idx/ord_SP']), kind('busy', /slow down \(429\)/));
  same([e.requests.length, c.sleeps.filter(s => s === 1000).length], [3, 2]);
  // … and no more than 6 waits in one run, whatever is asked
  await assert.rejects(c.erp.docs(['idx/ord_SP']), kind('busy'));
  await assert.rejects(c.erp.docs(['idx/ord_SP']), kind('busy'));
  await assert.rejects(c.erp.docs(['idx/ord_SP']), kind('busy'));
  same(c.sleeps.filter(s => s === 1000).length, 6);
  same(e.requests.length, 3 + 3 + 3 + 1, 'the 6 waits are used up: the last call gives up at once');
  same([retryAfterMs('0', 0), retryAfterMs('abc', 0), retryAfterMs(new Date(30_000).toUTCString(), 0)], [1000, 60000, 30000]);
});

test('the endpoint down, a 500, a 404: that call fails (kind down) — the token never in the error, even when the other side echoes it', async () => {
  const e = normal(), { erp } = conn(e);
  e.down();
  await assert.rejects(erp.docs(['idx/ord_SP']), kind('down', /did not answer \(docs idx\/ord_SP\): fetch failed \(connect ECONNREFUSED, token \[hidden\]\)/));
  e.down(false); e.fail(500);
  await assert.rejects(erp.list('inv', 'SP'), kind('down', /answered 500 \(list inv SP\): .*token \[hidden\]/));
  e.fail(404);
  await assert.rejects(erp.list('inv', 'SP'), kind('down', /answered 404 .* is ERP_SYNC_URL the base ending in \/erp-sync\?/));
  e.fail(null);
  same((await erp.list('cat', 'SP')).docs.length, 1, 'and it works again');
  // a time-out counts as no answer
  const slow = new ErpSync(SYNC_URL, SYNC_TOKEN, { timeoutMs: 5, fetch: (_u, init) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new Error('This operation was aborted')))) });
  await assert.rejects(slow.docs(['idx/ord_SP']), kind('down', /did not answer/));
});

test('a broken answer is never used: an id in two lists, in none, one never asked for, json that is not text or not JSON, nothing done', async () => {
  const cases: [string, (b: Record<string, unknown>) => Record<string, unknown> | void, RegExp][] = [
    ['in two lists', b => { (b.missing as string[]).push('idx/ord_SP'); }, /idx\/ord_SP is in both "docs" and "missing"/],
    ['in none', b => { (b.docs as unknown[]).pop(); }, /ord\/SP_2026-12_0 came back in none of docs \/ missing \/ unchanged \/ notDone/],
    ['never asked for', b => { (b.notDone as string[]).push('ord/SP_2026-12_1'); }, /"notDone" names ord\/SP_2026-12_1, which was not asked for/],
    ['json not text', b => { (b.docs as Record<string, unknown>[])[0]!.json = { months: {} }; }, /idx\/ord_SP: "json" is not text/],
    ['json not JSON', b => { (b.docs as Record<string, unknown>[])[1]!.json = '[["cut off'; }, /ord\/SP_2026-12_0: "json" is not JSON/],
    ['twice in docs', b => { (b.docs as unknown[]).push((b.docs as unknown[])[0]); }, /idx\/ord_SP is in both "docs" and "docs"/],
    ['not a list', b => { b.missing = 'none'; }, /"missing" is not a list/],
    ['no coll', b => { delete (b.docs as Record<string, unknown>[])[0]!.coll; }, /an entry of "docs" has no coll \/ id/],
    ['nothing done', () => ({ ok: true, docs: [], missing: [], unchanged: [], notDone: ['idx/ord_SP', 'ord/SP_2026-12_0'], more: true }), /nothing was answered: every id came back notDone/],
    ['not an object', () => [] as never, /it is not an object/],
  ];
  for (const [name, change, re] of cases) {
    const e = normal(), { erp } = conn(e);
    e.tamper(change);
    await assert.rejects(erp.docs(['idx/ord_SP', 'ord/SP_2026-12_0']), kind('broken', re), name);
    await assert.rejects(erp.docs(['idx/ord_SP', 'ord/SP_2026-12_0']).then(() => { throw new ErpSyncError('broken', 'tell the ERP team'); }), /tell the ERP team/);
  }
  const e = normal(), { erp } = conn(e);
  e.tamper(b => { b.brand = 'CPC'; });
  await assert.rejects(erp.list('ord', 'SP'), kind('broken', /another set or brand/));
  e.tamper(b => { (b.docs as Record<string, unknown>[])[0]!.id = 'CPC_2026-11_0'; });
  await assert.rejects(erp.list('ord', 'SP'), kind('broken', /names CPC_2026-11_0, which is not a chunk of this set/));
  e.tamper(b => { (b.docs as unknown[]).push((b.docs as unknown[])[0]); });
  await assert.rejects(erp.list('ord', 'SP'), kind('broken', /listed twice/));
  e.tamper(b => { b.index = { id: 'cat_SP', updateTime: 'x' }; });
  await assert.rejects(erp.list('ord', 'SP'), kind('broken', /its index is not ord_SP/));
  // an answer that is not JSON at all
  const html = new ErpSync(SYNC_URL, SYNC_TOKEN, { fetch: async () => new Response('<html>502 Bad Gateway</html>', { status: 200 }) });
  await assert.rejects(html.docs(['idx/ord_SP']), kind('broken', /it is not JSON/));
});

test('one request at a time, at least 1.2 s apart, never more than 50 a minute — even when many are asked at once (a first full load)', async () => {
  const clock = { t: 1_800_000_000_000 };
  const e = erpSyncStandIn({ now: () => clock.t });
  for (let i = 0; i < 130; i++) e.put('ord/SP_2026-12_' + i, [[i]]);
  const { erp } = conn(e, { clock });
  // 13 calls of 10 ids, a list and two more, all started together
  const all = await Promise.all([
    erp.docs(Array.from({ length: 130 }, (_, i) => 'ord/SP_2026-12_' + i)),
    erp.list('ord', 'SP'), erp.docs(['idx/ord_SP']), erp.list('cat', 'CPC'),
    ...Array.from({ length: 60 }, (_, i) => erp.docs(['cat/SP_' + i])),
  ]);
  same((all[0] as { docs: Map<string, unknown> }).docs.size, 130);
  assert.equal(e.atOnce, 1, 'never two requests in flight');
  const at = e.requests.map(r => r.at);
  assert.equal(at.length, 13 + 3 + 60);
  for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! >= MIN_GAP_MS, `request ${i} came ${at[i]! - at[i - 1]!} ms after the one before`);
  for (let i = 0; i < at.length; i++) assert.ok(at.filter(t => t >= at[i]! && t < at[i]! + 60_000).length <= 50, 'more than 50 in a minute from request ' + i);
  // a failing call does not jam the queue
  e.down();
  await assert.rejects(erp.list('ord', 'SP'), kind('down'));
  e.down(false);
  same((await erp.list('ord', 'SP')).docs.length, 0);
});

test('the settings: https and ending in /erp-sync, a token a header can carry — else no connection (the copy is left out, the backend still starts)', () => {
  same([erpSyncBase(SYNC_URL), erpSyncBase(SYNC_URL + '///'), erpSyncBase('https://erp.example/erp-sync')], [SYNC_URL, SYNC_URL, 'https://erp.example/erp-sync']);
  for (const bad of [undefined, '', 'erp-sync', 'http://erp.example/erp-sync', 'https://erp.example/', 'https://erp.example/erp-sync/docs', 'https://erp.example/erp-sync?key=1',
    'https://user:pw@erp.example/erp-sync', 'https://erp.example/erp-sync#x', 'https://erp.example/erp-syncs']) {
    assert.equal(erpSyncBase(bad), null, String(bad));
    assert.equal(erpSyncFrom({ ERP_SYNC_URL: bad, ERP_SYNC_TOKEN: SYNC_TOKEN }), null, String(bad));
    assert.throws(() => new ErpSync(bad, SYNC_TOKEN), kind('settings', /needs ERP_SYNC_URL \(https, ending in \/erp-sync\) and ERP_SYNC_TOKEN/));
  }
  for (const bad of [undefined, '', 'two words', 'line\nbreak', 'tøken']) assert.equal(erpSyncFrom({ ERP_SYNC_URL: SYNC_URL, ERP_SYNC_TOKEN: bad }), null, String(bad));
  assert.ok(erpSyncFrom({ ERP_SYNC_URL: SYNC_URL, ERP_SYNC_TOKEN: SYNC_TOKEN }));
  // a bad value is not a start-up error: it is listed as missing for the ERP copy only, by NAME with why — never the value
  const cfg = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ERP_SYNC_URL: 'http://erp.example/erp-sync', ERP_SYNC_TOKEN: 'two words' });
  same(missingNames(cfg)['the orders, catalog + stock copy (reads the ERP)'], [
    'ERP_SYNC_URL (set, but not usable: it must be https and end in /erp-sync)',
    'ERP_SYNC_TOKEN (set, but not usable: a space or a character a header cannot carry)']);
  assert.ok(!JSON.stringify(missingNames(cfg)).includes('erp.example') && !JSON.stringify(missingNames(cfg)).includes('two words'));
  same(missingNames(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory' }))['the orders, catalog + stock copy (reads the ERP)'], ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN']);
  assert.equal(missingNames(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' }))['the orders, catalog + stock copy (reads the ERP)'], undefined);
});

test('Node\'s real fetch, with the headers this connection sends: a gzip answer is decoded; a redirect is refused, not followed', async () => {
  const seen: { url: string; enc: string | undefined; auth: string | undefined }[] = [];
  const body = { ok: true, set: 'cat', brand: 'SP', index: { id: 'cat_SP', updateTime: '2026-12-10T05:32:11.004Z' }, docs: [{ id: 'SP_0', bytes: 5000, updateTime: '2026-12-10T05:32:10.880Z' }], pad: 'x'.repeat(5000) };
  const server = createServer((req, res) => {
    seen.push({ url: req.url ?? '', enc: req.headers['accept-encoding'] as string | undefined, auth: req.headers.authorization });
    if ((req.url ?? '').includes('brand=CPC')) { res.writeHead(302, { location: 'http://127.0.0.1:1/elsewhere' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
    res.end(gzipSync(JSON.stringify(body)));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  try {
    const local = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/erp-sync';
    // the connection itself only speaks https: the test sends its real request to the local server instead
    const erp = new ErpSync(SYNC_URL, SYNC_TOKEN, { fetch: (url, init) => fetch(url.replace(SYNC_URL, local), init), sleep: async () => undefined });
    same(await erp.list('cat', 'SP'), { index: body.index, docs: body.docs });
    same(seen[0], { url: '/erp-sync/list?set=cat&brand=SP', enc: 'gzip', auth: 'Bearer ' + SYNC_TOKEN });
    await assert.rejects(erp.list('cat', 'CPC'), kind('down', /did not answer \(list cat CPC\)/));
    assert.equal(seen.length, 2, 'the redirect was not followed');
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});
