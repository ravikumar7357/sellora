/* The Apps Script services in Node (core/gas): the same strings, answers and errors as Apps Script.
 * Fakes only: HTTP is a fake fetch, Supabase is a fake PostgREST (createDb's test fetch), mail is a fake transport. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { loadConfig } from '../src/core/config/env.ts';
import { createDb } from '../src/core/db/supabase.ts';
import {
  formatDate, computeDigest, DigestAlgorithm, base64Encode, base64EncodeWebSafe, base64Decode, newBlob, ungzip,
} from '../src/core/gas/utilities.ts';
import { createSession } from '../src/core/gas/session.ts';
import { urlFetch, retryOn429, HttpResponse } from '../src/core/gas/url-fetch.ts';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { MemoryPropertyStore, SupabasePropertyStore, getJson, setJson, propTrimmed } from '../src/core/gas/properties.ts';
import { MemoryLeaseStore, SupabaseLeaseStore } from '../src/core/gas/lock.ts';
import {
  storeOf, cellsFor, MemoryCacheDocStore, SupabaseCacheDocStore, cacheFunctions, CACHE_CELL,
} from '../src/core/gas/cache-doc.ts';
import { MailApp, type MailMessage } from '../src/core/gas/mail.ts';
import { MemoryFileStore, SupabaseFileStore } from '../src/core/gas/drive.ts';

/* ---------------- Utilities / Session ---------------- */

test('Utilities.formatDate: the patterns the code uses, same strings as Apps Script', () => {
  const t = new Date('2026-11-19T12:00:00Z');
  const ist = 'Asia/Kolkata', pt = 'America/Los_Angeles';
  assert.equal(formatDate(t, ist, 'yyyy-MM-dd'), '2026-11-19');
  assert.equal(formatDate(t, ist, 'yyyy-MM-dd HH:mm'), '2026-11-19 17:30');
  assert.equal(formatDate(t, ist, 'yyyy-MM-dd HH:mm:ss'), '2026-11-19 17:30:00');
  assert.equal(formatDate(t, ist, 'yyyy-MM'), '2026-11');
  assert.equal(formatDate(t, ist, 'yyyyMM'), '202611');
  assert.equal(formatDate(t, ist, 'H'), '17');
  assert.equal(formatDate(t, ist, 'mm'), '30');
  assert.equal(formatDate(t, ist, 'd MMM yyyy'), '19 Nov 2026');
  assert.equal(formatDate(t, ist, 'd MMM HH:mm'), '19 Nov 17:30');
  assert.equal(formatDate(t, ist, 'MMMM yyyy'), 'November 2026');
  assert.equal(formatDate(t, ist, 'EEE'), 'Thu');
  assert.equal(formatDate(t, ist, 'Z'), '+0530');
  // Amazon days are Pacific: winter -0800, summer -0700, and the day turns at Pacific midnight
  assert.equal(formatDate(t, pt, 'Z'), '-0800');
  assert.equal(formatDate(new Date('2026-07-01T12:00:00Z'), pt, 'Z'), '-0700');
  assert.equal(formatDate(new Date('2026-03-01T07:30:00Z'), pt, 'yyyy-MM-dd'), '2026-02-28');
  assert.equal(formatDate(t, pt, 'H'), '4');
  const early = new Date('2026-01-05T03:07:09Z');
  assert.equal(formatDate(early, 'UTC', 'm'), '7');
  assert.equal(formatDate(early, 'UTC', 'mm'), '07');
  assert.equal(formatDate(early, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'"), '2026-01-05T03:07:09Z');
  assert.equal(formatDate(early, 'UTC', 'EEEE'), 'Monday');
});

test('Session: the script time zone is SCRIPT_TZ (Asia/Kolkata when empty), never the server\'s', () => {
  assert.equal(createSession({ SCRIPT_TZ: '', MAIL_FROM: undefined }).getScriptTimeZone(), 'Asia/Kolkata');
  assert.equal(createSession({ SCRIPT_TZ: 'UTC', MAIL_FROM: 'a@b.c' }).getScriptTimeZone(), 'UTC');
  assert.equal(createSession({ SCRIPT_TZ: '', MAIL_FROM: 'a@b.c' }).effectiveUserEmail(), 'a@b.c');
});

test('Utilities bytes: signed digests, web-safe base64 keeps padding, ungzip', () => {
  const md5 = computeDigest(DigestAlgorithm.MD5, 'abc');          // 900150983cd24fb0d6963f7d28e17f72
  assert.equal(md5.length, 16);
  assert.deepEqual(md5.slice(0, 3), [-112, 1, 80]);
  assert.equal(computeDigest(DigestAlgorithm.SHA_256, 'abc').length, 32);
  assert.equal(base64Encode('hello'), 'aGVsbG8=');
  assert.equal(base64Encode([-5, -1]), '+/8=');
  assert.equal(base64EncodeWebSafe([-5, -1]), '-_8=');
  assert.deepEqual(base64Decode('-_8='), [-5, -1]);
  assert.equal(ungzip(newBlob(gzipSync('hi there'))).getDataAsString(), 'hi there');
  assert.throws(() => ungzip(newBlob('plain text')), { message: 'Could not decompress gzip.' });
  const b = newBlob('x', 'text/plain', 'a.txt');
  assert.equal(b.getName(), 'a.txt');
  assert.equal(b.setContentType('image/png').getContentType(), 'image/png');
});

/* ---------------- UrlFetchApp ---------------- */

function fakeHttp(answers: { status: number; body?: string; headers?: Record<string, string> }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const a = answers.shift() ?? { status: 200, body: '' };
    return new Response(a.body ?? '', { status: a.status, headers: a.headers ?? {} });
  };
  return { f, calls };
}

test('UrlFetchApp: payload as a form, Apps Script\'s error text, muteHttpExceptions, network failure', async () => {
  const ok = fakeHttp([{ status: 200, body: '{"a":1}', headers: { 'content-type': 'application/json' } }]);
  const r = await urlFetch('https://h.example/x', { method: 'post', payload: { a: 1, b: 'x y' } }, ok.f);
  assert.equal(r.getResponseCode(), 200);
  assert.equal(r.getContentText(), '{"a":1}');
  assert.equal(r.getHeaders()['Content-Type'], 'application/json');
  assert.equal(ok.calls[0]!.init.method, 'POST');
  assert.equal(ok.calls[0]!.init.body, 'a=1&b=x%20y');
  assert.equal((ok.calls[0]!.init.headers as Record<string, string>)['content-type'], 'application/x-www-form-urlencoded');

  const bad = fakeHttp([{ status: 404, body: 'x'.repeat(150) }]);
  await assert.rejects(urlFetch('https://h.example/a/b?key=1', {}, bad.f), {
    message: 'Request failed for https://h.example returned code 404. Truncated server response: ' + 'x'.repeat(100)
      + ' (use muteHttpExceptions option to examine full response)',
  });
  const muted = fakeHttp([{ status: 500, body: 'oops' }]);
  const m = await urlFetch('https://h.example/a', { muteHttpExceptions: true }, muted.f);
  assert.equal(m.getResponseCode(), 500);
  assert.equal(m.getContentText(), 'oops');

  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(urlFetch('https://h.example/a', {}, down), { message: 'Address unavailable: https://h.example/a' });
});

test('retryOn429: 1.5 s, 3 s, 4.5 s, then the last answer whatever it is', async () => {
  const run = async (codes: number[]) => {
    const waits: number[] = [];
    let n = 0;
    const r = await retryOn429(async () => { n++; return new HttpResponse(codes.shift() ?? 200, Buffer.from(''), {}); }, 3, async ms => { waits.push(ms); });
    return { code: r.getResponseCode(), n, waits };
  };
  assert.deepEqual(await run([429, 429, 200]), { code: 200, n: 3, waits: [1500, 3000] });
  assert.deepEqual(await run([429, 429, 429, 429, 429]), { code: 429, n: 4, waits: [1500, 3000, 4500] });
  assert.deepEqual(await run([400]), { code: 400, n: 1, waits: [] });
});

/* ---------------- CacheService ---------------- */

test('CacheService: expiry, default 600 s, at most 6 hours, Apps Script\'s size limits', () => {
  let t = 1_000_000;
  const c = new ScriptCache(() => t);
  c.put('a', 'A', 10);
  c.put('b', 'B');
  c.put('c', 'C', 99999);
  t += 9_999;
  assert.equal(c.get('a'), 'A');
  t += 1;
  assert.equal(c.get('a'), null);
  assert.deepEqual(c.getAll(['a', 'b', 'zz']), { b: 'B' });
  t = 1_000_000 + 600_000;
  assert.equal(c.get('b'), null);
  t = 1_000_000 + 21_600_000 - 1;
  assert.equal(c.get('c'), 'C');
  t += 1;
  assert.equal(c.get('c'), null);
  c.putAll({ x: '1', y: '2' });
  c.removeAll(['x']);
  assert.deepEqual(c.getAll(['x', 'y']), { y: '2' });
  assert.throws(() => c.put('k'.repeat(251), 'v'), { message: 'Argument too large: key' });
  assert.throws(() => c.put('k', 'v'.repeat(100 * 1024 + 1)), { message: 'Argument too large: value' });
});

/* ---------------- a fake Supabase (PostgREST + Storage), so no test reaches a database ---------------- */

interface Req { method: string; url: string; headers: Headers; body: unknown }
function fakeSupabase(reply: (r: Req) => { status: number; body?: unknown }) {
  const reqs: Req[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
    let body: unknown = init.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* keep the text */ } }
    const r: Req = { method: init.method ?? 'GET', url, headers: new Headers(init.headers), body };
    reqs.push(r);
    const a = reply(r);
    return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  const db = createDb({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'service-key' }, { fetch: f })!;
  return { db, reqs };
}

test('cache_doc: Code.gs\'s routing of a name to its store, cell count as cacheWrite_', () => {
  for (const [n, s] of [['daily', 'main'], ['adEntities', 'ads'], ['plcRecent', 'ads'], ['lmMeta', 'lm'], ['lmMetaX', 'main'],
    ['lmListings_SP_4_0', 'lm'], ['lmCatalog_CPC_0', 'lm'], ['lmAplus_SP', 'lm'], ['lmAplus_Mods_CPC', 'lm'], ['lmScr_x', 'main']] as const)
    assert.equal(storeOf(n), s, n);
  assert.equal(cellsFor(''), 1);
  assert.equal(cellsFor('x'.repeat(CACHE_CELL)), 1);
  assert.equal(cellsFor('x'.repeat(CACHE_CELL + 1)), 2);
});

test('cache_doc (memory): the same JSON back, key order kept, wrong store = nothing, the GAS names', async () => {
  const m = new MemoryCacheDocStore();
  const f = cacheFunctions(m, 'nightly');
  assert.equal(await f.cacheWrite_('daily', { z: 1, a: [1, 2] }), 1);
  assert.equal(JSON.stringify(await f.cacheRead_('daily')), '{"z":1,"a":[1,2]}');
  assert.equal(await f.lmGet_('daily'), null, 'a main name is not in the Listing cache');
  await f.adsPut_('adEntities', [1]);
  assert.deepEqual(await f.adsCacheRead_('adEntities'), [1]);
  assert.equal(await f.adsCacheRead_('daily'), null, 'adsCacheRead_ only reads ADS_TABS');
  assert.equal(await f.cacheRead_('never'), null);
  assert.equal(f.cacheTrim_(), undefined);
  assert.deepEqual((await m.list('ads')).map(x => [x.name, x.job]), [['adEntities', 'nightly']]);
});

test('cache_doc (Supabase): upsert on name into schema sellora, read by name AND store, errors named', async () => {
  const { db, reqs } = fakeSupabase(r => {
    if (r.method === 'POST') return { status: 201 };
    if (r.url.includes('name=eq.daily')) return { status: 200, body: [{ data: { z: 1, a: 2 } }] };
    if (r.url.includes('name=eq.broken')) return { status: 404, body: { message: 'relation "sellora.cache_doc" does not exist' } };
    return { status: 200, body: [] };
  });
  const s = new SupabaseCacheDocStore(db);
  assert.equal(await s.write('main', 'daily', { z: 1, a: 2 }, { job: 'cacheMirror', at: new Date('2026-12-07T00:00:00Z') }), 1);
  const w = reqs[0]!;
  assert.match(w.url, /\/rest\/v1\/cache_doc\?on_conflict=name/);
  assert.equal(w.headers.get('content-profile'), 'sellora');
  assert.match(w.headers.get('prefer') ?? '', /resolution=merge-duplicates/);
  assert.deepEqual(w.body, { name: 'daily', store: 'main', data: { z: 1, a: 2 }, written_at: '2026-12-07T00:00:00.000Z', job: 'cacheMirror', size_bytes: 13 });
  assert.deepEqual(await s.read('main', 'daily'), { z: 1, a: 2 });
  assert.match(reqs[1]!.url, /name=eq\.daily&store=eq\.main/);
  assert.equal(reqs[1]!.headers.get('accept-profile'), 'sellora');
  assert.equal(await s.read('lm', 'lmMeta'), null);
  await assert.rejects(s.read('main', 'broken'), /^Error: cache_doc read: relation "sellora.cache_doc" does not exist/);
});

/* ---------------- PropertiesService → job_cursor ---------------- */

test('Properties (memory): null when never set, JSON helpers, prop_ trims, lease rows are not properties', async () => {
  const p = new MemoryPropertyStore();
  assert.equal(await p.getProperty('NIGHTLY_STATE'), null);
  assert.deepEqual(await getJson(p, 'NIGHTLY_STATE', {}), {});
  await setJson(p, 'NIGHTLY_STATE', { phase: 'ads', i: 3 });
  assert.equal(await p.getProperty('NIGHTLY_STATE'), '{"phase":"ads","i":3}');
  await p.setProperty('BAD', '{not json');
  assert.deepEqual(await getJson(p, 'BAD', { d: 1 }), { d: 1 });
  await p.setProperty('X', '  v \n');
  assert.equal(await propTrimmed(p, 'X'), 'v');
  assert.equal(await propTrimmed(p, 'NOPE'), '');
  await p.deleteProperty('X');
  assert.equal(await p.getProperty('X'), null);
  await assert.rejects(p.setProperty('lease:x', '1'), { message: '"lease:x" cannot be a property name' });
});

test('Properties (Supabase): one job_cursor row per name, the text back exactly', async () => {
  const { db, reqs } = fakeSupabase(r => {
    if (r.method === 'GET' && r.url.includes('job=eq.LM_STATE')) return { status: 200, body: [{ state: '{"b":1,"a":2}' }] };
    if (r.method === 'GET') return { status: 200, body: [] };
    return { status: r.method === 'POST' ? 201 : 204 };
  });
  const p = new SupabasePropertyStore(db, () => new Date('2026-12-07T01:02:03Z'));
  assert.equal(await p.getProperty('LM_STATE'), '{"b":1,"a":2}');
  assert.equal(await p.getProperty('NEVER'), null);
  await p.setProperty('LM_STATE', '{"x":1}');
  const up = reqs[2]!;
  assert.equal(up.method, 'POST');
  assert.match(up.url, /job_cursor\?on_conflict=job/);
  assert.deepEqual(up.body, { job: 'LM_STATE', state: '{"x":1}', updated_at: '2026-12-07T01:02:03.000Z' });
  await p.deleteProperty('LM_STATE');
  assert.equal(reqs[3]!.method, 'DELETE');
  assert.match(reqs[3]!.url, /job=eq\.LM_STATE/);
});

/* ---------------- LockService → a lease ---------------- */

test('Lease (memory): one holder until it runs out; release only frees our own', async () => {
  let t = 0;
  const l = new MemoryLeaseStore(() => t);
  const a = await l.tryLock('nightly', 1000);
  assert.ok(a);
  assert.equal(await l.tryLock('nightly', 1000), null);
  assert.ok(await l.tryLock('other', 1000), 'another name is free');
  t = 1000;
  const b = await l.tryLock('nightly', 1000);
  assert.ok(b, 'a lease that ran out can be taken');
  await l.release(a!);
  assert.equal(await l.tryLock('nightly', 1000), null, 'the old holder cannot free the new holder\'s lease');
  await l.release(b!);
  assert.ok(await l.tryLock('nightly', 1000));
});

test('Lease (Supabase): take-if-free in one update, else create the row; lost race = not held', async () => {
  const now = Date.parse('2026-12-07T10:00:00Z');
  let patchRows: unknown[] = [], postRows: unknown[] = [];
  const { db, reqs } = fakeSupabase(r => (r.method === 'PATCH' ? { status: 200, body: patchRows } : { status: 201, body: postRows }));
  const l = new SupabaseLeaseStore(db, () => now);

  patchRows = [{ job: 'lease:job:x' }];
  assert.deepEqual(await l.tryLock('job:x', 60_000), { name: 'job:x', until: '2026-12-07T10:01:00.000Z' });
  assert.equal(reqs.length, 1, 'taken by the update: no insert');
  assert.match(reqs[0]!.url, /job=eq\.lease:job:x/);
  assert.match(reqs[0]!.url, /or=\(lease_until\.is\.null,lease_until\.lt\."2026-12-07T10:00:00\.000Z"\)/);

  patchRows = []; postRows = [{ job: 'lease:job:x' }];
  assert.ok(await l.tryLock('job:x', 60_000), 'no row yet: made, held');
  assert.match(reqs[2]!.headers.get('prefer') ?? '', /resolution=ignore-duplicates/);

  patchRows = []; postRows = [];
  assert.equal(await l.tryLock('job:x', 60_000), null, 'held by someone else');

  await l.release({ name: 'job:x', until: '2026-12-07T10:01:00.000Z' });
  const rel = reqs.at(-1)!;
  assert.equal(rel.method, 'PATCH');
  assert.match(rel.url, /lease_until=eq\.2026-12-07T10:01:00\.000Z/);
  assert.equal((rel.body as { lease_until: unknown }).lease_until, null);
});

/* ---------------- MailApp ---------------- */

function fakeLog() {
  const lines: { o: object; msg: string }[] = [];
  return { lines, info: (o: object, msg: string) => lines.push({ o, msg }), warn: (o: object, msg: string) => lines.push({ o, msg }) };
}
const mailCfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', ...extra });

test('MailApp: MAIL_OUT off = logged only ("mail not sent (MAIL_OUT=0)" + the count; never addresses or subject)', async () => {
  const log = fakeLog();
  const sent: MailMessage[] = [];
  const m = new MailApp(mailCfg(), log, async msg => { sent.push(msg); });
  await m.sendEmail('a@x.com, b@x.com', 'Nightly failed', 'body text');
  assert.equal(sent.length, 0);
  assert.equal(m.sentCount.logged, 1);
  assert.deepEqual(log.lines[0], { o: { recipients: 2 }, msg: 'mail not sent (MAIL_OUT=0)' });
  assert.ok(!JSON.stringify(log.lines).includes('a@x.com') && !JSON.stringify(log.lines).includes('Nightly'));
  await assert.rejects(m.sendEmail('', 's', 'b'), { message: 'Invalid email: ' });
  assert.equal(m.getRemainingDailyQuota(), null);
});

test('MailApp: MAIL_OUT=1 needs the SMTP names, then the sender', async () => {
  await assert.rejects(new MailApp(mailCfg({ MAIL_OUT: '1' }), fakeLog()).sendEmail('a@x.com', 's', 'b'),
    { message: 'Mail cannot be sent: not set: SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM.' });
  const smtp = { MAIL_OUT: '1', SMTP_HOST: 'smtp.example', SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'from@x.com' };
  await assert.rejects(new MailApp(mailCfg(smtp), fakeLog()).sendEmail('a@x.com', 's', 'b'),
    { message: 'Mail cannot be sent yet: the SMTP sender (package nodemailer) is not installed in this backend.' });
  const sent: (MailMessage & { from: string })[] = [];
  const m = new MailApp(mailCfg(smtp), fakeLog(), async msg => { sent.push(msg); });
  await m.sendEmail({ to: 'a@x.com', subject: 'S', htmlBody: '<b>x</b>' });
  assert.deepEqual(sent, [{ to: 'a@x.com', subject: 'S', htmlBody: '<b>x</b>', from: 'from@x.com' }]);
});

/* ---------------- DriveApp → Storage ---------------- */

test('Drive → Storage: a new file each time, a public link Amazon can fetch', async () => {
  const mem = new MemoryFileStore();
  const a = await mem.createFile(newBlob([1, 2, 3], 'image/jpeg', 'main pic.jpg'), 'SP');
  const b = await mem.createFile(newBlob([1], 'image/jpeg', 'main pic.jpg'), 'SP');
  assert.notEqual(a.id, b.id, 'the same name twice = two files, as Drive');
  assert.match(a.id, /^SP\/[0-9a-f-]{36}\/main_pic\.jpg$/);
  assert.equal(a.size, 3);

  const { db, reqs } = fakeSupabase(() => ({ status: 200, body: { Key: 'k', Id: 'i' } }));
  const s = new SupabaseFileStore(db, 'listing-images');
  const f = await s.createFile(newBlob([9, 9], 'image/png', 'x.png'), 'CPC');
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0]!.method, 'POST');
  assert.ok(reqs[0]!.url.startsWith('https://proj.supabase.co/storage/v1/object/listing-images/CPC/'), reqs[0]!.url);
  assert.equal(f.url, 'https://proj.supabase.co/storage/v1/object/public/listing-images/' + f.id);
  assert.equal(f.contentType, 'image/png');
});
