/* LIVE UPDATES — change signals, /events, /changes, /version, fast cached answers. Stand-ins only: memory stores, a
 * stand-in Realtime, a stand-in PostgREST; /events is read over a real local port (an event stream never ends, so
 * app.inject cannot read it). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryCacheDocStore, type CacheStoreName } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryListingChanges } from '../src/core/db/listing-changes.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { ChangeHub, MemoryChangeStore, SupabaseChangeStore, brandOfName, type Change, type ChangeStore } from '../src/core/live/changes.ts';
import { listenAcrossProcesses, type ChannelLike, type RealtimeLike } from '../src/core/live/realtime.ts';
import { parseSince } from '../src/core/live/routes.ts';
import { buildInfo } from '../src/core/live/version.ts';
import { chooseEncoding, etagMatches } from '../src/core/http/fast.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const KEY = 'read-key-123', TOKEN = 'id-token-abc';
const writerOf = async (t: unknown): Promise<Writer> => (t === TOKEN ? { email: 'pat@example.com' } : { why: t ? 'token not accepted (400)' : 'no token sent' });

class CountingDocs extends MemoryCacheDocStore {
  reads = 0;
  override async read(store: CacheStoreName, name: string) { this.reads++; return super.read(store, name); }
}

async function live(opts: { env?: Record<string, string>; store?: ChangeStore; now?: () => Date; heartbeatMs?: number } = {}) {
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: KEY, ...(opts.env ?? {}) });
  const lines: string[] = [];
  const warns: string[] = [];
  const hub = new ChangeHub(opts.store ?? new MemoryChangeStore(), {
    ...(opts.now ? { now: opts.now } : {}), log: { info: () => undefined, warn: (_o, m) => { warns.push(m); } },
  });
  const docs = new CountingDocs(), props = new MemoryPropertyStore(), changes = new MemoryListingChanges();
  const services = createServices(config, { overrides: { db: null, cacheDocs: docs, props, listingChanges: changes, live: hub } });
  const app = await buildServer(config, {
    services, writerOf, logStream: { write: l => { lines.push(l); } }, heartbeatMs: opts.heartbeatMs ?? 60_000,
    build: () => ({ version: 'v', commit: 'abc123', builtAt: '2026-12-07T09:00:00Z', startedAt: '2026-12-07T09:01:00Z' }),
  });
  return { app, services, hub, docs, lines, warns };
}

type Ev = { event?: string; id?: string; data?: string; retry?: string };

/** Read an event stream from a real port. */
async function openEvents(base: string, qs: string, headers: Record<string, string> = {}) {
  const ac = new AbortController();
  const r = await fetch(base + '/events?' + qs, { signal: ac.signal, headers });
  const reader = r.body!.getReader(), dec = new TextDecoder();
  let buf = '', pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  const queue: Ev[] = [];
  const TIMEOUT = Symbol('timeout');
  const next = async (pred: (e: Ev) => boolean = () => true, ms = 3000): Promise<Ev> => {
    const until = Date.now() + ms;
    for (;;) {
      const i = queue.findIndex(pred);
      if (i >= 0) return queue.splice(i, 1)[0]!;
      pending ??= reader.read();
      let timer: NodeJS.Timeout | undefined;
      const res = await Promise.race([pending, new Promise<typeof TIMEOUT>(ok => { timer = setTimeout(() => ok(TIMEOUT), Math.max(1, until - Date.now())); })]);
      clearTimeout(timer);
      if (res === TIMEOUT) throw new Error('no such event within ' + ms + ' ms; have: ' + JSON.stringify(queue));
      pending = null;
      if (res.done) throw new Error('the stream ended');
      buf += dec.decode(res.value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, k); buf = buf.slice(k + 2);
        const e: Ev = {};
        for (const line of block.split('\n')) { const c = line.indexOf(':'); if (c > 0) (e as Record<string, string>)[line.slice(0, c)] = line.slice(c + 1).trim(); }
        if (Object.keys(e).length) queue.push(e);
      }
    }
  };
  return { r, next, close: () => ac.abort() };
}

async function listening(app: Awaited<ReturnType<typeof live>>['app']) {
  await app.listen({ host: '127.0.0.1', port: 0 });
  return `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
}

const waitFor = async (ok: () => boolean, ms = 2000) => {
  const until = Date.now() + ms;
  while (!ok()) { if (Date.now() > until) throw new Error('timed out'); await new Promise(r => setTimeout(r, 10)); }
};

/* ================================ 1. change signals ================================ */

test('publishChange: every cache_doc write, stored value, listing change and job_runs finish signals its topic + brand', async () => {
  const store = new MemoryChangeStore();
  const { services, app } = await live({ store });
  await services.cacheDocs!.write('lm', 'lmListings_SP_4_0', { a: 1 });
  await services.cacheDocs!.write('main', 'daily', { b: 2 });
  await services.cacheDocs!.write('lm', 'lmAplus_CPC', []);
  await services.props!.setProperty('NIGHTLY_STATE', '{}');
  await services.listingChanges!.append({ log: 'LFEED_SENT', kind: 'feed', row: [], brand: 'CPC' });
  await services.runner.runJob('cacheMirror', async () => ({ rows: 1 }));
  await services.runner.runJob('nightly', async () => { throw new Error('Amazon away'); });
  let release!: () => void;
  const slow = services.runner.runJob('slow', () => new Promise(ok => { release = () => ok({}); }));
  await services.runner.runJob('slow', async () => ({}));                 // skipped: already running
  release(); await slow;
  assert.deepEqual(store.rows.map(r => [r.topic, r.brand]), [
    ['cache:lmListings_SP_4_0', 'SP'], ['cache:daily', null], ['cache:lmAplus_CPC', 'CPC'],
    ['table:job_cursor', null], ['table:listing_changes', 'CPC'],
    ['job:cacheMirror', null], ['job:nightly', null], ['job:slow', null], ['job:slow', null],
  ]);
  assert.ok(store.rows.every(r => !isNaN(Date.parse(r.at)) && r.id));
  assert.deepEqual(['daily', 'lmCatalog_SP_1_2', 'shop_CPC', 'SPX', 'v2_adsAsin'].map(brandOfName), [null, 'SP', 'CPC', null, null]);
  await app.close();
});

test('a signal never breaks the write: the store fails → the write still succeeds, this process still hears it, one warning', async () => {
  const failing: ChangeStore = { append: async () => { throw new Error('relation "sellora.live_changes" does not exist'); }, since: async () => [], trim: async () => undefined };
  const { services, hub, warns, app } = await live({ store: failing });
  const heard: Change[] = [];
  hub.subscribe(c => heard.push(c));
  assert.equal(await services.cacheDocs!.write('main', 'weekly', { w: 1 }), 1);
  await services.cacheDocs!.write('main', 'weekly', { w: 2 });
  assert.deepEqual(heard.map(c => c.topic), ['cache:weekly', 'cache:weekly']);
  assert.deepEqual(await services.cacheDocs!.read('main', 'weekly'), { w: 2 });
  assert.deepEqual(warns, ['a change signal was not stored (has migration 0003 been run?)'], 'warned once, not per write');
  await app.close();
});

test('kept 7 days: older changes are trimmed, at most once an hour', async () => {
  let t = Date.parse('2026-12-01T00:00:00Z');
  const store = new MemoryChangeStore();
  const hub = new ChangeHub(store, { now: () => new Date(t) });
  await hub.publishChange('cache:a');                 // trims (nothing old yet)
  t += 8 * 24 * 3600_000;
  await hub.publishChange('cache:b');                 // trims: a is 8 days old
  await new Promise(r => setImmediate(r));
  assert.deepEqual(store.rows.map(r => r.topic), ['cache:b']);
  t += 7 * 24 * 3600_000 + 60_000;
  await hub.publishChange('cache:c');
  t += 60_000;
  await hub.publishChange('cache:d');                 // within the hour: no trim
  await new Promise(r => setImmediate(r));
  assert.deepEqual(store.rows.map(r => r.topic), ['cache:c', 'cache:d']);
});

test('across processes: another process\'s row reaches this one; this process\'s own row is not handed out twice; Realtime starts with the first connection only', async () => {
  let onRow: ((p: { new: Record<string, unknown> }) => void) | null = null;
  let subscribed = 0, removed = 0;
  const statuses: string[] = [];
  const ch: ChannelLike = {
    on: (_t, filter, cb) => { assert.deepEqual(filter, { event: 'INSERT', schema: 'sellora', table: 'live_changes' }); onRow = cb; return ch; },
    subscribe: cb => { subscribed++; cb?.('SUBSCRIBED'); cb?.('SUBSCRIBED'); cb?.('CHANNEL_ERROR', new Error('socket closed')); return ch; },
  };
  const rt: RealtimeLike = { channel: () => ch, removeChannel: async () => { removed++; } };
  const store = new MemoryChangeStore();
  const hub = new ChangeHub(store);
  hub.listenAcrossProcesses(() => listenAcrossProcesses(rt, hub, { info: (_o, m) => statuses.push(m), warn: (_o, m) => statuses.push(m) }));
  assert.equal(subscribed, 0, 'nobody listening yet: no Realtime connection');
  const heard: Change[] = [];
  const stop = hub.subscribe(c => heard.push(c));
  assert.equal(subscribed, 1);
  hub.subscribe(() => undefined);
  assert.equal(subscribed, 1, 'one Realtime subscription per process');
  await hub.publishChange('cache:daily');
  const own = store.rows[0]!;
  onRow!({ new: { id: Number(own.id), topic: own.topic, brand: null, at: own.at } });          // our own row, echoed back
  onRow!({ new: { id: 999, topic: 'job:nightly', brand: 'SP', at: '2026-12-07T10:00:00.5+00:00' } });  // another process's
  onRow!({ new: { nothing: true } });
  assert.deepEqual(heard.map(c => [c.topic, c.brand, c.at]), [['cache:daily', null, own.at], ['job:nightly', 'SP', '2026-12-07T10:00:00.500Z']]);
  assert.equal(statuses.length, 2, 'each status logged once when it changes');
  stop();
  hub.close();
  assert.equal(removed, 1);
});

test('SupabaseChangeStore: insert, read since, trim — the PostgREST requests', async () => {
  const asked: { method: string; url: string; body: string }[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    asked.push({ method: req.method, url: decodeURIComponent(req.url), body: req.method === 'GET' ? '' : await req.text() });
    if (req.method === 'POST') return new Response(JSON.stringify({ id: 41 }), { status: 201, headers: { 'content-type': 'application/json' } });
    if (req.method === 'GET') return new Response(JSON.stringify([{ id: 7, topic: 'cache:daily', brand: null, at: '2026-12-07T10:00:00+00:00' }]), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const s = new SupabaseChangeStore(createDb({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'k' }, { fetch: f })!);
  same(await s.append({ topic: 'cache:x', brand: 'SP', at: '2026-12-07T10:00:00.000Z' }), { topic: 'cache:x', brand: 'SP', at: '2026-12-07T10:00:00.000Z', id: '41' });
  same(await s.since(new Date('2026-12-07T00:00:00Z'), 50), [{ topic: 'cache:daily', brand: null, at: '2026-12-07T10:00:00.000Z', id: '7' }]);
  await s.trim(new Date('2026-11-30T00:00:00Z'));
  assert.equal(asked[0]!.method, 'POST');
  assert.match(asked[0]!.url, /\/rest\/v1\/live_changes\?select=id$/);
  same(JSON.parse(asked[0]!.body), { topic: 'cache:x', brand: 'SP', at: '2026-12-07T10:00:00.000Z' });
  assert.match(asked[1]!.url, /\/rest\/v1\/live_changes\?select=id,topic,brand,at&at=gte\.2026-12-07T00:00:00\.000Z&order=at\.asc,id\.asc&limit=50$/);
  assert.equal(asked[2]!.method, 'DELETE');
  assert.match(asked[2]!.url, /\/rest\/v1\/live_changes\?at=lt\.2026-11-30T00:00:00\.000Z$/);
});

function same(a: unknown, b: unknown) { assert.equal(JSON.stringify(a), JSON.stringify(b)); }

/* ================================ 2. /events ================================ */

test('/events: the door refuses a missing or wrong key, and (REQUIRE_SIGNIN=1) a missing signed-in person — like Code.gs', async () => {
  const { app } = await live({ env: { REQUIRE_SIGNIN: '1' } });
  const get = async (url: string) => { const r = await app.inject({ method: 'GET', url }); assert.equal(r.statusCode, 200); assert.doesNotMatch(String(r.headers['content-type']), /event-stream/); return r.json(); };
  same(await get('/events'), { ok: false, error: 'Unauthorized. (no key sent)' });
  same(await get('/events?key=nope'), { ok: false, error: 'Unauthorized.' });
  same(await get(`/events?key=${KEY}`), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  same(await get(`/events?key=${KEY}&idToken=stale`), { ok: false, error: 'Sign in again — the backend could not confirm who you are (token not accepted (400)).' });
  same(await get('/changes?since=1'), { ok: false, error: 'Unauthorized. (no key sent)' });
  await app.close();
  const nokey = await buildServer(loadConfig({ LOG_LEVEL: 'silent' }), { writerOf });
  same((await nokey.inject({ method: 'GET', url: '/events?key=x' })).json(), { ok: false, error: 'API_KEY is not set on the backend.' });
  await nokey.close();
});

test('/events: a write is delivered as {topic, brand, at} with its id; heartbeats; closing the page stops listening; key and token never logged', async () => {
  const L = await live({ env: { REQUIRE_SIGNIN: '1' }, heartbeatMs: 40 });
  const base = await listening(L.app);
  const es = await openEvents(base, `key=${KEY}&idToken=${TOKEN}`, { origin: 'http://localhost:8081' });
  assert.equal(es.r.status, 200);
  assert.match(String(es.r.headers.get('content-type')), /^text\/event-stream/);
  assert.equal(es.r.headers.get('cache-control'), 'no-cache, no-transform');
  assert.equal(es.r.headers.get('x-accel-buffering'), 'no');
  assert.equal(es.r.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  same(await es.next(e => 'retry' in e), { retry: '3000' });
  await waitFor(() => L.hub.listening === 1);

  await L.services.cacheDocs!.write('lm', 'lmCatalog_CPC_0_1', { x: 1 });
  const ev = await es.next(e => e.data !== undefined && !e.event);
  const data = JSON.parse(ev.data!);
  same(Object.keys(data), ['topic', 'brand', 'at']);
  same([data.topic, data.brand], ['cache:lmCatalog_CPC_0_1', 'CPC']);
  assert.equal(ev.id, data.at);
  const beat = await es.next(e => e.event === 'heartbeat');
  assert.ok(!isNaN(Date.parse(JSON.parse(beat.data!).at)));

  es.close();
  await waitFor(() => L.hub.listening === 0);
  await L.app.close();
  const logs = L.lines.join('\n');
  assert.ok(!logs.includes(KEY) && !logs.includes(TOKEN), 'no key or token value in any log line');
  const opened = L.lines.map(l => JSON.parse(l)).find(l => l.msg === 'live connection opened');
  assert.equal(opened.url, '/events?key&idToken');
  assert.equal(opened.who, 'pat@example.com');
  assert.ok(L.lines.map(l => JSON.parse(l)).some(l => l.msg === 'live connection closed'));
});

test('a badly formed address (a bad % code), with and without the right key: answered, logged safely, the server keeps running', async () => {
  const L = await live();
  const base = await listening(L.app);
  const bad = '%zz=bad-value&%E0%A4%A=1';
  const logged = (msg: string) => L.lines.map(l => JSON.parse(l)).filter(l => l.msg === msg).map(l => l.url);
  try {
    for (const path of ['/health', '/exec', '/changes', '/events']) {        // no key
      const r = await fetch(`${base}${path}?${bad}`);
      assert.equal(r.status, 200, path);
      assert.equal(((await r.json()) as { ok: boolean }).ok, path === '/health', path);
      await waitFor(() => logged('request').includes(path + '?(unreadable)&(unreadable)'));
    }
    const c = await fetch(`${base}/changes?key=${KEY}&since=${Date.now()}&${bad}`);
    assert.equal(((await c.json()) as { ok: boolean }).ok, true);
    await waitFor(() => logged('request').includes('/changes?key&since&(unreadable)&(unreadable)'));

    /* a live connection writes a line when it opens and when it closes */
    const s = await openEvents(base, `key=${KEY}&idToken=${TOKEN}&${bad}`);
    assert.equal(s.r.status, 200);
    await waitFor(() => L.hub.listening === 1);
    await L.services.cacheDocs!.write('main', 'daily', { a: 1 });
    await s.next(e => Boolean(e.data?.includes('cache:daily')));
    s.close();
    await waitFor(() => logged('live connection closed').length === 1);
    const names = ['/events?key&idToken&(unreadable)&(unreadable)'];
    assert.deepEqual([logged('live connection opened'), logged('live connection closed')], [names, names]);

    assert.equal((await fetch(base + '/health?x=1')).status, 200, 'still running');
    await waitFor(() => logged('request').includes('/health?x'));
    const all = L.lines.join('\n');
    assert.ok(!all.includes(KEY) && !all.includes(TOKEN) && !all.includes('bad-value'), all);
  } finally { await L.app.close(); }
});

test('/events reconnect: Last-Event-ID → the changes since then come first, then live ones; too old → "reset"', async () => {
  let t = Date.parse('2026-12-07T10:00:00Z');
  const L = await live({ now: () => new Date(t) });
  await L.hub.publishChange('cache:daily');            // 10:00:00
  t += 1000; await L.hub.publishChange('job:nightly', 'SP');   // 10:00:01
  t += 1000; await L.hub.publishChange('cache:weekly');        // 10:00:02
  const base = await listening(L.app);
  const es = await openEvents(base, `key=${KEY}`, { 'last-event-id': '2026-12-07T10:00:01.000Z' });
  const a = await es.next(e => !!e.data), b = await es.next(e => !!e.data);
  same([JSON.parse(a.data!).topic, JSON.parse(b.data!).topic], ['job:nightly', 'cache:weekly']);
  t += 1000; await L.hub.publishChange('cache:ads');
  same(JSON.parse((await es.next(e => !!e.data)).data!).topic, 'cache:ads');
  es.close();

  const old = await openEvents(base, `key=${KEY}&since=` + (t - 8 * 24 * 3600_000));
  await old.next(e => e.event === 'reset');
  old.close();
  await waitFor(() => L.hub.listening === 0);
  await L.app.close();
});

test('the server closes cleanly with pages still connected', async () => {
  const L = await live();
  const base = await listening(L.app);
  const es = await openEvents(base, `key=${KEY}`);
  await es.next(e => 'retry' in e);
  await L.app.close();
  assert.equal(L.hub.listening, 0);
  await assert.rejects(es.next(() => false, 1000), /ended|aborted|terminated/i);
});

/* ================================ 3. /changes ================================ */

test('/changes: the topics changed since then — one per topic + brand, the latest, oldest first; too old → complete false', async () => {
  let t = Date.parse('2026-12-07T10:00:00Z');
  const L = await live({ now: () => new Date(t) });
  const get = async (q: string) => (await L.app.inject({ method: 'GET', url: `/changes?key=${KEY}&` + q })).json();
  await L.hub.publishChange('cache:daily');                  // 10:00:00
  t += 1000; await L.hub.publishChange('cache:lmAplus_SP', 'SP');
  t += 1000; await L.hub.publishChange('cache:daily');         // 10:00:02, again
  t += 1000; await L.hub.publishChange('cache:lmAplus_CPC', 'CPC');
  t += 1000;
  same(await get('since=2026-12-07T10:00:01Z'), {
    ok: true, since: '2026-12-07T10:00:01.000Z', now: '2026-12-07T10:00:04.000Z', complete: true,
    changes: [
      { topic: 'cache:lmAplus_SP', brand: 'SP', at: '2026-12-07T10:00:01.000Z' },
      { topic: 'cache:daily', brand: null, at: '2026-12-07T10:00:02.000Z' },
      { topic: 'cache:lmAplus_CPC', brand: 'CPC', at: '2026-12-07T10:00:03.000Z' },
    ],
  });
  same((await get('since=' + Date.parse('2026-12-07T10:00:03Z'))).changes.map((c: Change) => c.topic), ['cache:lmAplus_CPC']);
  same(await get('since=2026-12-07T10:00:05Z'), { ok: true, since: '2026-12-07T10:00:05.000Z', now: '2026-12-07T10:00:04.000Z', complete: true, changes: [] });
  assert.equal((await get('since=2026-11-01T00:00:00Z')).complete, false, 'older than 7 days: reload everything');
  same(await get(''), { ok: false, error: 'since is missing or not a time (an ISO time, or milliseconds since 1970).' });
  same(await get('since=yesterday'), { ok: false, error: 'since is missing or not a time (an ISO time, or milliseconds since 1970).' });
  const r = await L.app.inject({ method: 'GET', url: `/changes?key=${KEY}&since=1` });
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(parseSince('1765101600000')!.toISOString(), '2025-12-07T10:00:00.000Z');
  await L.app.close();
});

/* ================================ 4. /version ================================ */

test('/version: the commit and build time the image was made with; locally, git\'s commit', async () => {
  const L = await live();
  const r = await L.app.inject({ method: 'GET', url: '/version' });
  same(r.json(), { ok: true, version: 'v', commit: 'abc123', builtAt: '2026-12-07T09:00:00Z', startedAt: '2026-12-07T09:01:00Z' });
  assert.equal(r.headers['cache-control'], 'no-store');
  await L.app.close();
  const b = buildInfo({ SELLORA_COMMIT: '0123abc', SELLORA_BUILT_AT: '2026-12-07T08:00:00Z' }, () => 'from-git');
  same([b.commit, b.builtAt], ['0123abc', '2026-12-07T08:00:00Z']);
  same([buildInfo({ SELLORA_COMMIT: undefined, SELLORA_BUILT_AT: undefined }, () => 'from-git').commit, buildInfo({ SELLORA_COMMIT: undefined, SELLORA_BUILT_AT: undefined }, () => null).builtAt],
    ['from-git', null]);
  assert.equal(buildInfo({ SELLORA_COMMIT: undefined, SELLORA_BUILT_AT: undefined }, () => null).commit, 'unknown');
});

/* ================================ 5. fast answers ================================ */

test('?cache=: an ETag; unchanged → 304 with no body and no data read; after a write → 200, the new answer, a new ETag', async () => {
  const L = await live();
  await L.services.cacheDocs!.write('main', 'daily', { rows: [1, 2, 3] });
  const ask = (etag?: string) => L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cache=daily`, headers: etag ? { 'if-none-match': etag } : {} });
  const a = await ask();
  assert.equal(a.statusCode, 200);
  assert.equal(a.payload, '{"ok":true,"name":"daily","data":{"rows":[1,2,3]}}', 'the same answer text as before');
  const etag = String(a.headers.etag);
  assert.match(etag, /^W\/"[A-Za-z0-9_-]{27}"$/);
  assert.equal(a.headers['cache-control'], 'private, no-cache');
  assert.equal(L.docs.reads, 1);

  const b = await ask(etag);
  assert.equal(b.statusCode, 304);
  assert.equal(b.payload, '');
  assert.equal(b.headers.etag, etag);
  assert.equal(L.docs.reads, 1, 'unchanged: answered from memory, the document is not read again');
  assert.equal((await ask('"something-else"')).statusCode, 200);
  assert.equal(L.docs.reads, 1);

  await L.services.cacheDocs!.write('main', 'daily', { rows: [1, 2, 3, 4] });
  const c = await ask(etag);
  assert.equal(c.statusCode, 200);
  same(c.json(), { ok: true, name: 'daily', data: { rows: [1, 2, 3, 4] } });
  assert.notEqual(c.headers.etag, etag);
  assert.equal(L.docs.reads, 2);
  assert.equal((await ask(String(c.headers.etag))).statusCode, 304);

  same((await ask()).statusCode, 200);
  const none = await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cache=weekly` });
  same(none.json(), { ok: false, error: 'nothing cached for "weekly" yet' });
  await L.app.close();
});

test('?cacheState: an ETag and 304 when NIGHTLY_STATE has not changed', async () => {
  const L = await live();
  await L.services.props!.setProperty('NIGHTLY_STATE', '{"phase":"done"}');
  const a = await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cacheState=1` });
  same(a.json(), { ok: true, state: { phase: 'done' } });
  const b = await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cacheState=1`, headers: { 'if-none-match': String(a.headers.etag) } });
  assert.equal(b.statusCode, 304);
  await L.services.props!.setProperty('NIGHTLY_STATE', '{"phase":"ads"}');
  const c = await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cacheState=1`, headers: { 'if-none-match': String(a.headers.etag) } });
  assert.equal(c.statusCode, 200);
  await L.app.close();
});

test('compression: brotli when accepted, else gzip; nothing under 1 KB or when not accepted; Vary: Accept-Encoding', async () => {
  const L = await live();
  const big = { rows: Array.from({ length: 400 }, (_, i) => ({ sku: 'SKU-' + i, units: i })) };
  await L.services.cacheDocs!.write('main', 'dailyAsin', big);
  await L.services.cacheDocs!.write('main', 'tiny', { a: 1 });
  const ask = (name: string, enc?: string) => L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cache=${name}`, headers: enc ? { 'accept-encoding': enc } : {} });
  const want = JSON.stringify({ ok: true, name: 'dailyAsin', data: big });

  const b = await ask('dailyAsin', 'gzip, deflate, br, zstd');
  assert.equal(b.headers['content-encoding'], 'br');
  assert.equal(brotliDecompressSync(b.rawPayload).toString(), want);
  assert.ok(b.rawPayload.length < want.length / 3);
  assert.match(String(b.headers.vary), /Accept-Encoding/);
  const g = await ask('dailyAsin', 'gzip');
  assert.equal(g.headers['content-encoding'], 'gzip');
  assert.equal(gunzipSync(g.rawPayload).toString(), want);
  const again = await ask('dailyAsin', 'br');
  assert.deepEqual(again.rawPayload, b.rawPayload, 'the same bytes (compressed once, kept with the ETag)');
  assert.equal((await ask('dailyAsin', 'br;q=0, gzip;q=0')).headers['content-encoding'], undefined);
  assert.equal((await ask('dailyAsin')).headers['content-encoding'], undefined);
  assert.equal((await ask('tiny', 'br')).headers['content-encoding'], undefined, 'under 1 KB: not worth it');
  same([chooseEncoding('gzip;q=1.0, *;q=0.5'), chooseEncoding('identity'), chooseEncoding('*'), chooseEncoding(undefined)], ['gzip', null, 'gzip', null]);
  same([etagMatches('W/"a", "b"', '"b"'), etagMatches('*', 'W/"x"'), etagMatches('"a"', 'W/"a"'), etagMatches(undefined, 'W/"a"')], [true, true, true, false]);
  await L.app.close();
});

test('one timing line per request: route, status, ms, encoding — names only, never the key; a 1 MB cache read well under 300 ms', async () => {
  const L = await live();
  await L.services.cacheDocs!.write('main', 'monthAsin', { rows: Array.from({ length: 12000 }, (_, i) => ({ asin: 'B0' + String(i).padStart(8, '0'), units: i, revenue: i * 1.5, title: 'A cushion cover, size ' + i })) });
  await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cache=monthAsin`, headers: { 'accept-encoding': 'br' } });
  await L.app.inject({ method: 'GET', url: `/exec?key=${KEY}&cache=monthAsin`, headers: { 'accept-encoding': 'br' } });
  await L.app.inject({ method: 'GET', url: `/exec?key=nope&lh=poll` });
  const lines = L.lines.map(l => JSON.parse(l)).filter(l => l.msg === 'request');
  assert.equal(lines.length, 3);
  same(lines.map(l => [l.method, l.url, l.route, l.status, l.enc]), [
    ['GET', '/exec?key&cache', 'cache=monthAsin', 200, 'br'], ['GET', '/exec?key&cache', 'cache=monthAsin', 200, 'br'], ['GET', '/exec?key&lh', undefined, 200, undefined],
  ]);
  assert.ok(lines.every(l => typeof l.ms === 'number'));
  assert.ok(lines[1].ms < 300, `a cache read took ${lines[1].ms} ms`);
  assert.ok(!L.lines.join('\n').includes(KEY));
  assert.equal(L.lines.filter(l => /incoming request|request completed/.test(l)).length, 0, 'Fastify\'s own two lines are off');
  await L.app.close();
});
