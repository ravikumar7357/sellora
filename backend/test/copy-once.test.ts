/* THE ONE-TIME DATA COPY (core/jobs/copy-once.ts): every part, against a stand-in old Apps Script, Firestore and hand-export
 * files (test/copy-once-standin.ts). Normal (both brands), twice, dry run, empty, errors, missing settings, newer kept,
 * the AI log's dates, the reimbursement chunks — and the routes reading the copied rows answer as old Sellora did. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyOnce, feedCells, lfixKind, monthOf, wholeUploads, type CopyResult, type PartResult } from '../src/core/jobs/copy-once.ts';
import { parseCsv } from '../src/core/lib/csv.ts';
import { fromFirestore } from '../src/core/lib/firestore-rest.ts';
import { same, server } from './listing-standin.ts';
import { supabaseStandIn } from './supabase-standin.ts';
import { supabaseStores } from '../src/core/data/stores.ts';
import {
  AI_HEAD, DOC, FEED, KEY, LFIX, LIMG, NOW, REIMB_CASES, SAI, STYLE, STYLE_WORK, TOKEN, deps, fullOld, stores, toFirestore,
} from './copy-once-standin.ts';

const part = (r: CopyResult, p: string) => r.parts.find(x => x.part === p)!;
const counts = (p: PartResult) => [p.status, p.found, p.added, p.there, p.kept];

test('copy-once: every part, both brands — the rows, the style, the AI log, the opening row, the reimbursement data', async () => {
  const { d, st, asked } = deps(fullOld());
  const r = await copyOnce(d);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.parts.map(p => [p.part, ...counts(p)]), [
    ['limg', 'done', 2, 2, 0, 0], ['lfix', 'done', 4, 4, 0, 0], ['feed', 'done', 2, 2, 0, 0], ['sai', 'done', 2, 2, 0, 0],
    ['style', 'done', 1, 1, 0, 0], ['stylework', 'done', 1, 1, 0, 0], ['ailog', 'done', 4, 4, 0, 0], ['usage', 'done', 1, 1, 0, 0],
    ['reimbdata', 'done', 2, 2, 0, 0], ['reimbcases', 'done', 2, 2, 0, 0],
  ]);
  assert.equal(r.added, 21);

  // the logs: the old rows exactly, newest first, each with its own time
  assert.deepEqual(await st.changes.recent('LIMG_LOG', 200), LIMG);
  assert.deepEqual(await st.changes.recent('LFIX_LOG', 200), LFIX);
  assert.deepEqual(st.changes.entries.filter(e => e.log === 'LFIX_LOG').map(e => [e.row && (e.row as { sku: string }).sku, e.kind]),
    [['C-4', 'attr'], ['S-8', 'create'], ['C-5', 'feed'], ['S-9', 'feed']], 'oldest first, the kind from paths[0]');
  const limg = st.changes.entries.find(e => e.log === 'LIMG_LOG' && e.sku === 'S-1')!;
  assert.deepEqual([limg.kind, limg.brand, limg.who, limg.status, limg.submissionId, limg.sentAt], ['image', 'SP', 'b@ridhi.test', 'ACCEPTED', 's1', '2026-12-01T09:00:00.000Z']);
  const feed = st.changes.entries.filter(e => e.log === 'LFEED_SENT');
  assert.deepEqual(feed.map(e => [e.brand, e.sku, e.feedId, e.sentAt]), [['CPC', undefined, '555', '2026-12-07T10:00:00.000Z'], ['SP', 'S-9', '777', '2026-12-09T10:00:00.000Z']]);
  assert.deepEqual(feed[1]!.row, feedCells(FEED[0]!));
  assert.equal(feed[1]!.row && (feed[1]!.row as unknown[]).length, 12);

  // kept answers, the house style in cache_doc (store lm, where ai.ts reads it), the AI log
  assert.deepEqual(await st.aiSaved.all('sales_insight'), SAI);
  assert.deepEqual(await st.docs.read('lm', 'lmAiStyle'), STYLE);
  assert.deepEqual(await st.docs.read('lm', 'lmAiStyleWork'), STYLE_WORK);
  assert.deepEqual((await st.docs.list('lm')).map(x => [x.name, x.job]), [['lmAiStyle', 'copyOnce'], ['lmAiStyleWork', 'copyOnce']]);
  assert.deepEqual(await st.aiSaved.all('style'), {}, 'not in ai_saved');
  const log = st.aiCalls.rows.filter(x => x.copy_key!.startsWith('AILOG:'));
  assert.deepEqual(log.map(x => [x.at, x.route, x.brand, x.user_email, x.usd, x.ok, x.note]), [
    ['2026-11-30T18:29:00.000Z', 'ask title', 'SP', null, 0.5, true, 'ok'],
    ['2026-11-30T18:30:00.000Z', 'plan CPC', 'CPC', 'b@ridhi.test', 0.25, true, 'ok'],
    ['2026-12-09T12:30:00.000Z', 'sales_insight SP', 'SP', 'a@ridhi.test', 0.75, false, 'refused: a number, not in the facts'],
    ['2026-12-09T12:30:00.000Z', 'learn style', null, null, 0, true, 'ok'],
  ]);
  assert.deepEqual([log[1]!.in_tokens, log[1]!.out_tokens, log[1]!.cache_tokens, log[1]!.cache_write_tokens, log[1]!.who], [500, 100, 50, 10, 'b@ridhi.test']);

  // this month = AI_USAGE exactly: 3.5 = the opening row 2.5 + December's copied rows 0.25 + 0.75 + 0
  const opening = st.aiCalls.rows.find(x => x.copy_key === 'AI_USAGE_202612:opening')!;
  assert.deepEqual([opening.at, opening.usd, opening.route], ['2026-11-30T18:30:00.000Z', 2.5, 'opening balance']);
  assert.equal((await st.aiCalls.spentSince(monthOf(NOW, 'Asia/Kolkata').start)).usd, 3.5);

  // reimbursement: the whole newest uploads, put back together; the broken-off one and the leftover chunk left out
  assert.deepEqual([...st.reimb.uploads.keys()].sort(), ['CPC_ledger_0', 'SP_payouts_0', 'SP_payouts_1']);
  assert.deepEqual(st.reimb.uploads.get('SP_payouts_0'), { id: 'SP_payouts_0', key: 'SP_payouts', part: 0, brand: 'SP', report: 'payouts', parts: 2,
    uploaded_ms: 1765100000000, rows: [{ id: 1 }, { id: 2 }], trail: [{ act: 'uploaded', email: 'a@ridhi.test' }], meta: { file: 'p.csv' } });
  assert.deepEqual([st.reimb.uploads.get('SP_payouts_1')!.rows, st.reimb.uploads.get('SP_payouts_1')!.trail], [[{ id: 3 }], null]);
  assert.ok(part(r, 'reimbdata').notes.some(n => /CPC_inbound: 1 of 2 chunks/.test(n)));
  assert.deepEqual(st.reimb.cases.get('SP_inbound_FBA19AAA'), { id: 'SP_inbound_FBA19AAA', brand: 'SP', type: 'inbound', item_key: 'FBA19AAA', status: 'in_case',
    up_ms: 1765100000000, data: REIMB_CASES[0]![1] });
  assert.equal(st.reimb.cases.get('CPC_lost_X00B')!.brand, 'CPC');

  // read-only: only the GET routes the page uses, and Firestore lists (page by page)
  assert.deepEqual(asked, ['limg=history', 'lfix=history', 'lfeed=log', 'ai=ask&task=style_get', 'ai=ask&task=status',
    'firestore reimbData', 'firestore reimbData page 2', 'firestore reimbData page 4', 'firestore reimbCases']);
});

test('copy-once twice: nothing is added the second time (the opening row is worked out again)', async () => {
  const old = fullOld();
  const st = stores();
  await copyOnce(deps(old, st).d);
  const before = { changes: st.changes.entries.length, ai: st.aiCalls.rows.length, up: st.reimb.uploads.size, cases: st.reimb.cases.size };
  const r = await copyOnce(deps(old, st).d);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.parts.map(p => [p.part, p.added, p.there]), [
    ['limg', 0, 2], ['lfix', 0, 4], ['feed', 0, 2], ['sai', 0, 2], ['style', 0, 1], ['stylework', 0, 1], ['ailog', 0, 4], ['usage', 0, 1],
    ['reimbdata', 0, 2], ['reimbcases', 0, 2],
  ]);
  assert.deepEqual({ changes: st.changes.entries.length, ai: st.aiCalls.rows.length, up: st.reimb.uploads.size, cases: st.reimb.cases.size }, before);

  // a third run after old Sellora moved on: only the new rows; the opening row follows the new month total
  old.routes['limg=history'] = { ok: true, rows: [{ ...LIMG[0]!, at: '2026-12-10T05:00:00.000Z', sku: 'C-2' }, ...LIMG] };
  old.routes['ai=ask&task=status'] = { ok: true, monthUsd: 4 };
  const r3 = await copyOnce(deps(old, st).d);
  assert.deepEqual(counts(part(r3, 'limg')), ['done', 3, 1, 2, 0]);
  assert.equal(st.aiCalls.rows.find(x => x.copy_key === 'AI_USAGE_202612:opening')!.usd, 3);
  assert.deepEqual((await st.changes.recent('LIMG_LOG', 1)), [{ ...LIMG[0]!, at: '2026-12-10T05:00:00.000Z', sku: 'C-2' }]);
});

test('copy-once --dry-run: the same counts, nothing written anywhere', async () => {
  const st = stores();
  const r = await copyOnce({ ...deps(fullOld(), st).d, dryRun: true });
  assert.equal(r.dryRun, true);
  assert.equal(r.added, 21);
  assert.deepEqual([st.changes.entries.length, st.aiCalls.rows.length, Object.keys(await st.aiSaved.all('sales_insight')).length,
    (await st.docs.list()).length, st.reimb.uploads.size, st.reimb.cases.size], [0, 0, 0, 0, 0, 0]);
});

test('copy-once --only: just those parts', async () => {
  const { d, st, asked } = deps(fullOld());
  const r = await copyOnce({ ...d, only: ['lfix', 'reimbcases'] });
  assert.deepEqual(r.parts.map(p => p.part), ['lfix', 'reimbcases']);
  assert.deepEqual(asked, ['lfix=history', 'firestore reimbCases']);
  assert.equal(st.changes.entries.length, 4);
});

test('copy-once: empty everywhere — done, nothing added, said so', async () => {
  const { d, st } = deps({
    routes: { 'limg=history': { ok: true, rows: [] }, 'lfix=history': { ok: true, rows: [] }, 'lfeed=log': { ok: true, rows: [] },
      'ai=ask&task=style_get': { ok: true, style: { guides: {} }, learning: null }, 'ai=ask&task=status': { ok: true, monthUsd: 0 } },
    firestore: { reimbData: [], reimbCases: [] },
    files: { 'SAI_KEEP.json': '{}', 'lmAiStyleWork.csv': '', 'ai-log.csv': AI_HEAD + '\r\n' },
  });
  const r = await copyOnce(d);
  assert.deepEqual(r.parts.map(p => [p.part, p.status, p.added]), COPY.map(p => [p, 'done', 0]));
  assert.ok(part(r, 'style').notes.includes('no house style learnt in Apps Script'));
  assert.ok(part(r, 'usage').notes.includes('nothing to carry over'));
  assert.deepEqual([st.changes.entries.length, st.aiCalls.rows.length, (await st.docs.list()).length], [0, 0, 0]);
});
const COPY = ['limg', 'lfix', 'feed', 'sai', 'style', 'stylework', 'ailog', 'usage', 'reimbdata', 'reimbcases'];

test('copy-once: errors stop only their part; the key and the token never in a message', async () => {
  const old = fullOld();
  old.routes['limg=history'] = { ok: false, error: 'Unauthorized' };
  old.routes['lfix=history'] = '<html>Apps Script is down</html>';
  old.routes['lfeed=log'] = new Error('timeout reaching https://script.google.com/macros/s/OLD/exec?key=' + KEY);
  old.firestore.reimbData = 403;
  old.files['SAI_KEEP.json'] = '{ not json';
  old.files['lmAiStyleWork.csv'] = 'abc\r\n';
  old.files['ai-log.csv'] = 'when,what\r\n1,2\r\n';
  const { d, st } = deps(old);
  const r = await copyOnce(d);
  assert.deepEqual(r.failed, ['limg', 'lfix', 'feed', 'sai', 'stylework', 'ailog', 'usage', 'reimbdata']);
  assert.equal(part(r, 'limg').error, 'Apps Script answered: Unauthorized');
  assert.match(part(r, 'lfix').error!, /was not JSON/);
  assert.match(part(r, 'feed').error!, /\[hidden\]/);
  assert.match(part(r, 'sai').error!, /SAI_KEEP\.json is not JSON/);
  assert.match(part(r, 'stylework').error!, /do not join into JSON/);
  assert.match(part(r, 'ailog').error!, /is not the "AI log" tab/);
  assert.equal(part(r, 'reimbdata').error, 'Firestore reimbData: 403 PERMISSION_DENIED');
  for (const p of r.parts) assert.ok(!JSON.stringify(p).includes(KEY) && !JSON.stringify(p).includes(TOKEN), p.part);
  assert.deepEqual([part(r, 'style').status, part(r, 'reimbcases').status], ['done', 'done'], 'the others still ran');
  assert.equal(st.reimb.cases.size, 2);
});

test('copy-once: missing settings and files — each part skipped with the NAMES, nothing read', async () => {
  const { d, asked } = deps({ routes: {}, firestore: {}, files: {} }, stores(), { ask: null, firestore: null });
  const r = await copyOnce(d);
  assert.deepEqual(r.parts.map(p => [p.part, p.status, p.missing]), [
    ['limg', 'skipped', ['APPS_SCRIPT_URL', 'API_KEY']], ['lfix', 'skipped', ['APPS_SCRIPT_URL', 'API_KEY']], ['feed', 'skipped', ['APPS_SCRIPT_URL', 'API_KEY']],
    ['sai', 'skipped', ['/copy-in/SAI_KEEP.json (exported by hand: docs/runbook.md)']], ['style', 'skipped', ['APPS_SCRIPT_URL', 'API_KEY']],
    ['stylework', 'skipped', ['/copy-in/lmAiStyleWork.csv (exported by hand: docs/runbook.md)']], ['ailog', 'skipped', ['/copy-in/ai-log.csv (exported by hand: docs/runbook.md)']],
    ['usage', 'skipped', ['APPS_SCRIPT_URL', 'API_KEY']], ['reimbdata', 'skipped', ['COPY_ID_TOKEN']], ['reimbcases', 'skipped', ['COPY_ID_TOKEN']],
  ]);
  assert.deepEqual(asked, []);
  const noDb = await copyOnce(deps(fullOld(), { changes: null, aiCalls: null, aiSaved: null, docs: null, reimb: null } as never).d);
  assert.ok(noDb.parts.every(p => p.status === 'skipped' && p.missing!.includes('SUPABASE_URL') && p.missing!.includes('SUPABASE_SERVICE_KEY')));
});

test('copy-once: what is newer here (or written here by another job) is kept', async () => {
  const st = stores();
  await st.aiSaved.put('sales_insight', 'SP|2026-11-29', { h: 'new', text: 'Newer.', model: 'm', at: 1765999999999 });
  await st.docs.write('lm', 'lmAiStyle', { guides: { X: {} } }, { job: 'aiLearnStyleTick' });
  await st.reimb.putUpload([{ id: 'SP_payouts_0', key: 'SP_payouts', part: 0, brand: 'SP', report: 'payouts', parts: 1, uploaded_ms: 1765999999999, rows: [], trail: [], meta: {} }]);
  await st.reimb.putCases([{ id: 'SP_inbound_FBA19AAA', brand: 'SP', type: 'inbound', item_key: 'FBA19AAA', status: 'paid', up_ms: 1765999999999, data: { status: 'paid' } }]);
  const r = await copyOnce({ ...deps(fullOld(), st).d, only: ['sai', 'style', 'reimbdata', 'reimbcases'] });
  assert.deepEqual(r.parts.map(p => [p.part, p.added, p.kept]), [['sai', 1, 1], ['style', 0, 1], ['reimbdata', 1, 1], ['reimbcases', 1, 1]]);
  assert.equal((await st.aiSaved.all('sales_insight') as Record<string, { h: string }>)['SP|2026-11-29']!.h, 'new');
  assert.deepEqual(await st.docs.read('lm', 'lmAiStyle'), { guides: { X: {} } });
  assert.equal(st.reimb.uploads.get('SP_payouts_0')!.uploaded_ms, 1765999999999);
  assert.equal(st.reimb.cases.get('SP_inbound_FBA19AAA')!.status, 'paid');
});

test('copy-once: a style learning still running in Apps Script is said loudly', async () => {
  const old = fullOld();
  old.routes['ai=ask&task=style_get'] = { ok: true, style: STYLE, learning: { done: 1, of: 4, finished: false, stopped: '' } };
  const r = await copyOnce({ ...deps(old).d, only: ['style'] });
  assert.ok(part(r, 'style').notes.some(n => /^WARNING: a style learning is still running/.test(n)));
});

test('copy-once: the AI log\'s dates — yyyy-MM-dd, d/M/yyyy and M/d/yyyy found from the file, else --dates; identical rows both kept', async () => {
  const run = async (lines: string[], more = {}) => {
    const old = fullOld();
    old.files['ai-log.csv'] = [AI_HEAD, ...lines].join('\n');
    const { d, st } = deps(old, stores(), more);
    const r = await copyOnce({ ...d, only: ['ailog'] });
    return { p: part(r, 'ailog'), at: st.aiCalls.rows.map(x => x.at), keys: st.aiCalls.rows.map(x => x.copy_key) };
  };
  const row = (t: string) => `${t},ask title,m,1,1,0,0,0.1,page (CPC A),ok`;
  assert.deepEqual((await run([row('25/11/2026 10:00:00'), row('3/12/2026 9:05:00')])).at, ['2026-11-25T04:30:00.000Z', '2026-12-03T03:35:00.000Z']);
  assert.deepEqual((await run([row('11/25/2026 10:00:00'), row('12/3/2026 9:05:00')])).at, ['2026-11-25T04:30:00.000Z', '2026-12-03T03:35:00.000Z']);
  const amb = await run([row('3/12/2026 9:05:00')]);
  assert.deepEqual([amb.p.status, amb.p.error], ['failed', 'the AI log\'s dates could be d/M/yyyy or M/d/yyyy: run again with --dates dmy or --dates mdy']);
  assert.deepEqual((await run([row('3/12/2026 9:05:00')], { dates: 'mdy' })).at, ['2026-03-12T03:35:00.000Z']);
  const twice = await run([row('2026-12-02T10:00:00'), row('2026-12-02T10:00:00'), row('yesterday')]);
  assert.deepEqual([twice.p.found, twice.p.added, twice.keys.map(k => k!.slice(-2))], [2, 2, ['#0', '#1']]);
  assert.ok(twice.p.notes.includes('1 row(s) without a time that could be read: left out'));
});

test('copy-once: reimbData put back together as the page does (rbUploadsLoad)', () => {
  const notes: string[] = [];
  const out = wholeUploads([
    { id: 'SP_ledger_1', data: DOC('SP', 'ledger', 1, 2, 5, [{ b: 1 }])[1] },
    { id: 'SP_ledger_0', data: DOC('SP', 'ledger', 0, 2, 5, [{ a: 1 }], { trail: [1], meta: { m: 1 } })[1] },
    { id: 'SP_ledger_2', data: DOC('SP', 'ledger', 2, 3, 4, [{ old: 1 }])[1] },
    { id: 'CPC_payouts_1', data: DOC('CPC', 'payouts', 1, 2, 9, [])[1] },
  ], notes);
  assert.deepEqual(out.map(u => u.map(p => [p.id, p.part, p.parts, p.rows])), [[['SP_ledger_0', 0, 2, [{ a: 1 }]], ['SP_ledger_1', 1, 2, [{ b: 1 }]]]]);
  assert.deepEqual(notes, ['CPC_payouts: no chunk 0, left out']);
});

test('the helpers: lfix kinds, feed cells, CSV, Firestore values, the month', () => {
  assert.deepEqual(LFIX.map(r => lfixKind(r)), ['feed', 'feed', 'create', 'attr']);
  assert.deepEqual(lfixKind({}), 'attr');
  assert.deepEqual(feedCells(FEED[1]!), [FEED[1]!.at, '', 'CPC', '', 'feed report', 0, 0, 0, 'DONE — {}', '555', '', '[]']);
  assert.deepEqual(parseCsv('﻿a,"b,c","d ""e"""\r\n"line\nbreak",,\n\nlast'), [['a', 'b,c', 'd "e"'], ['line\nbreak', '', ''], [''], ['last']]);
  assert.deepEqual(parseCsv(''), []);
  const v = { s: 'x', i: 12, f: 1.5, b: false, n: null, a: [1, { k: 'v' }], e: [], m: {} };
  assert.deepEqual(fromFirestore(toFirestore(v)), v);
  assert.equal(fromFirestore({ timestampValue: '2026-12-10T00:00:00Z' }), '2026-12-10T00:00:00Z');
  assert.deepEqual(monthOf(Date.parse('2026-11-30T18:30:00.000Z'), 'Asia/Kolkata'), { key: 'AI_USAGE_202612', start: '2026-11-30T18:30:00.000Z' });
  assert.deepEqual(monthOf(Date.parse('2026-11-30T18:29:59.000Z'), 'Asia/Kolkata'), { key: 'AI_USAGE_202611', start: '2026-10-31T18:30:00.000Z' });
});

/* ---------------- the routes that read the copied rows answer exactly as old Sellora did, and the live ones as today */

test('after the copy: limg:history, lfix:history and lfeed:log answer what Apps Script answered, byte for byte', async () => {
  const s = await server(() => undefined);
  const r = await copyOnce({ ...deps(fullOld(), { ...stores(), changes: s.changes }).d, only: ['limg', 'lfix', 'feed'] });
  assert.deepEqual(r.failed, []);
  same(await s.get('limg=history'), { ok: true, rows: LIMG });
  same(await s.get('lfix=history'), { ok: true, rows: LFIX });
  same(await s.get('limg=history&sku=S-1'), { ok: true, rows: [LIMG[1]] });
  same(await s.get('lfeed=log'), { ok: true, rows: FEED });
  same(await s.get('lfeed=log&brand=CPC'), { ok: true, rows: [FEED[1]] });
  await s.app.close();
});

test('lfeed:status and lfeed:log answer exactly as today, with old rows copied in AFTER the live ones (sent_at order)', async () => {
  const s = await server(req => (req.path === '/feeds/2021-06-30/feeds/60001' ? { json: { processingStatus: 'IN_PROGRESS' } }
    : req.path === '/feeds/2021-06-30/feeds/60002' ? { json: { processingStatus: 'FATAL' } } : undefined));
  const row = (at: string, brand: string, result: string) => [at, 'a@ridhi.test', brand, 'PILLOW', 'items', 2, 1, 1, result, '', 'S1, S2', '[]'];
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t1', 'SP', 'live first') });
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t2', 'CPC', 'live second') });
  const before = await s.get('lfeed=log');
  same(await s.get('lfeed=status&brand=SP&feedId=60001'), { ok: true, feedId: '60001', status: 'IN_PROGRESS', done: false });

  await copyOnce({ ...deps(fullOld(), { ...stores(), changes: s.changes }).d, only: ['feed'] });
  const after = await s.get('lfeed=log');
  same(after.rows.slice(0, 2), before.rows);                                 // the live rows: first, unchanged
  same(after.rows.slice(2), FEED);                                           // the old rows after them, as Apps Script gave them
  // a live row written now still comes first, and lfeed:status answers as today
  same(await s.get('lfeed=status&brand=SP&feedId=60002'), { ok: true, feedId: '60002', status: 'FATAL', done: true });
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t3', 'SP', 'live third') });
  assert.deepEqual((await s.get('lfeed=log')).rows.map((x: { result: string }) => x.result),
    ['live third', 'live second', 'live first', FEED[0]!.result, FEED[1]!.result]);
  same((await s.get('lfeed=log&brand=SP')).rows[0], { at: 't3', by: 'a@ridhi.test', brand: 'SP', pt: 'PILLOW', way: 'items', n: 2, partial: 1, full: 1, result: 'live third', feedId: '', skus: 'S1, S2', each: [] });
  await s.app.close();
});

test('copy-once never sends anything but GET, and never to Amazon', async () => {
  const { d } = deps(fullOld());
  const r = await copyOnce(d);           // the stand-in throws on any other method or address
  assert.deepEqual(r.failed, []);
});

test('Firestore with a wrong token: a clear refusal, the token never shown', async () => {
  const { d } = deps(fullOld(), stores(), {});
  const r = await copyOnce({ ...d, only: ['reimbcases'], firestore: { ...d.firestore!, idToken: 'wrong' } });
  assert.equal(part(r, 'reimbcases').error, 'Firestore reimbCases: 401 UNAUTHENTICATED');
  assert.equal(SAI['SP|2026-11-29'].h, 'h1');
});


test('copy-once on the Supabase stores (the real client, stand-in database): every part, then again — no duplicate rows', async () => {
  const sb = supabaseStandIn();
  const s = supabaseStores(sb.db, { STORAGE_BUCKET: 'listing-images' });
  const st = { changes: s.listingChanges!, aiCalls: s.aiCalls!, aiSaved: s.aiSaved!, docs: s.cacheDocs!, reimb: s.reimbCopy! };
  const r1 = await copyOnce(deps(fullOld(), st as never).d);
  assert.deepEqual([r1.failed, r1.added], [[], 21]);
  const n = () => ['listing_changes', 'ai_calls', 'ai_saved', 'cache_doc', 'reimb_uploads', 'reimb_cases'].map(t => (sb.tables[t] ?? []).length);
  assert.deepEqual(n(), [8, 5, 2, 2, 3, 2]);
  const r2 = await copyOnce(deps(fullOld(), st as never).d);
  assert.deepEqual([r2.failed, r2.added], [[], 0]);
  assert.deepEqual(n(), [8, 5, 2, 2, 3, 2]);
  assert.deepEqual(await st.changes.recent('LIMG_LOG', 200), LIMG);
  assert.deepEqual(await st.changes.recent('LFIX_LOG', 200), LFIX);
  assert.equal((await st.aiCalls.spentSince(monthOf(NOW, 'Asia/Kolkata').start)).usd, 3.5);
  assert.ok((sb.tables.listing_changes ?? []).every(r => typeof r.copy_key === 'string' && typeof r.sent_at === 'string'));
});
