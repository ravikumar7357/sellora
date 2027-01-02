/* ONE SET OF STORE TESTS FOR EVERY DATA PROVIDER (docs/providers.md). Each provider in PROVIDERS runs the same tests; a new
 * provider adds one entry here (how to make its stores, how to put catalog / perms rows in, how to see job runs) and must
 * pass them all. Stand-ins only: "supabase" is the real Supabase client against test/supabase-standin.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStores, supabaseStores, type DataStores } from '../src/core/data/stores.ts';
import { MemoryCatalogStore, type CatalogLine, type CatalogRow } from '../src/core/db/catalog.ts';
import { MemoryPermsStore } from '../src/core/db/perms.ts';
import { MemoryAmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import type { OrderLine } from '../src/core/db/orders.ts';
import { MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { newBlob } from '../src/core/gas/utilities.ts';
import { supabaseStandIn } from './supabase-standin.ts';
import { readAll } from '../src/core/gas/scratch.ts';

interface UnderTest {
  stores: DataStores;
  seedCatalog(rows: CatalogRow[]): void;
  seedPerms(emails: string[]): void;
  jobRuns(): { job: string; status: string; rows?: unknown; error?: unknown }[];
  amazonCalls(): unknown[];
}

const PROVIDERS: { name: string; make(): UnderTest }[] = [
  {
    name: 'memory',
    make() {
      const stores = memoryStores();
      return {
        stores,
        seedCatalog: rows => { (stores.catalog as MemoryCatalogStore).all.push(...rows); },
        seedPerms: emails => { for (const e of emails) (stores.perms as MemoryPermsStore).emails.add(e.toLowerCase()); },
        jobRuns: () => [...(stores.jobLog as MemoryJobRunLog).runs.values()].map(r => ({ job: r.job, status: r.status, rows: r.rows, error: r.error })),
        amazonCalls: () => (stores.amazonCalls as MemoryAmazonCallsStore).rows,
      };
    },
  },
  {
    name: 'supabase',
    make() {
      const sb = supabaseStandIn();
      return {
        stores: supabaseStores(sb.db, { STORAGE_BUCKET: 'listing-images' }),
        seedCatalog: rows => { (sb.tables.catalog ??= []).push(...rows.map(r => ({ ...r }))); },
        seedPerms: emails => { (sb.tables.perms ??= []).push(...emails.map(email => ({ email: email.toLowerCase() }))); },
        jobRuns: () => (sb.tables.job_runs ?? []).map(r => ({ job: String(r.job), status: String(r.status), rows: r.rows ?? undefined, error: r.error ?? undefined })),
        amazonCalls: () => sb.tables.amazon_calls ?? [],
      };
    },
  },
];

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

for (const p of PROVIDERS) {
  test(`[${p.name}] cache_doc: write, read (key order kept), stamp, list, one store per name, replace`, async () => {
    const { cacheDocs } = p.make().stores;
    const c = cacheDocs!;
    assert.equal(await c.read('main', 'daily'), null);
    assert.equal(await c.stamp('main', 'daily'), null);
    assert.equal(await c.write('main', 'daily', { z: 1, a: [1, 2], m: { y: null, b: 'x' } }, { at: new Date('2026-12-07T10:00:00Z'), job: 'nightly' }), 1);
    assert.equal(JSON.stringify(await c.read('main', 'daily')), '{"z":1,"a":[1,2],"m":{"y":null,"b":"x"}}');
    const s1 = await c.stamp('main', 'daily');
    assert.equal(s1!.written_at.slice(0, 19), '2026-12-07T10:00:00');
    assert.equal(s1!.size_bytes, Buffer.byteLength('{"z":1,"a":[1,2],"m":{"y":null,"b":"x"}}'));
    assert.equal(await c.read('ads', 'daily'), null, 'the name is in the main store, not ads');
    assert.equal(await c.write('ads', 'adEntities', 'x'.repeat(50_000)), 2, 'cells of 40,000 characters, as the sheet');
    await c.write('main', 'daily', { z: 2 }, { at: new Date('2026-12-07T11:00:00Z') });
    assert.deepEqual(await c.read('main', 'daily'), { z: 2 });
    assert.notDeepEqual(await c.stamp('main', 'daily'), s1);
    const all = await c.list();
    assert.deepEqual(all.map(d => [d.store, d.name]).sort(), [['ads', 'adEntities'], ['main', 'daily']]);
    assert.deepEqual((await c.list('ads')).map(d => d.name), ['adEntities']);
    assert.equal((await c.list('main'))[0]!.job, null);
    await assert.rejects(c.write('main', 'nothing', undefined), /nothing to write/);
  });

  test(`[${p.name}] job_cursor (stored values): missing → null, set, replace, delete; lease names refused`, async () => {
    const props = p.make().stores.props!;
    assert.equal(await props.getProperty('NIGHTLY_STATE'), null);
    await props.setProperty('NIGHTLY_STATE', '{"phase":"daily"}');
    assert.equal(await props.getProperty('NIGHTLY_STATE'), '{"phase":"daily"}');
    await props.setProperty('NIGHTLY_STATE', 'plain text');
    assert.equal(await props.getProperty('NIGHTLY_STATE'), 'plain text');
    await props.setProperty('SP_SELLER_ID', 'A1');
    await props.deleteProperty('NIGHTLY_STATE');
    assert.equal(await props.getProperty('NIGHTLY_STATE'), null);
    assert.equal(await props.getProperty('SP_SELLER_ID'), 'A1');
    await assert.rejects(props.setProperty('lease:x', '1'), /cannot be a property name/);
  });

  test(`[${p.name}] leases: one holder at a time, freed by release (only by its holder) or when it runs out`, async () => {
    const { leases, props } = p.make().stores;
    const l = leases!;
    const a = await l.tryLock('job:nightly', 60_000);
    assert.ok(a);
    assert.equal(await l.tryLock('job:nightly', 60_000), null);
    assert.ok(await l.tryLock('job:other', 60_000), 'another name is free');
    await l.release(a!);
    const b = await l.tryLock('job:nightly', 60_000);
    assert.ok(b, 'free again after release');
    const short = await l.tryLock('job:short', 30);
    assert.ok(short);
    await wait(60);
    const taken = await l.tryLock('job:short', 60_000);
    assert.ok(taken, 'ran out: another can take it');
    await l.release(short!);
    assert.equal(await l.tryLock('job:short', 60_000), null, 'the old holder\'s release leaves the new holder alone');
    assert.equal(await props!.getProperty('SP_SELLER_ID'), null, 'leases are not stored values');
  });

  test(`[${p.name}] files: a stored picture answers id, name, url, type, size; the same name twice is two files`, async () => {
    const files = p.make().stores.files!;
    const blob = newBlob(Buffer.from('PNGDATA'), 'image/png', 'main photo.png');
    const a = await files.createFile(blob, 'SP');
    const b = await files.createFile(blob, 'SP');
    assert.equal(a.name, 'main photo.png');
    assert.equal(a.contentType, 'image/png');
    assert.equal(a.size, 7);
    assert.match(a.id, /^SP\/[0-9a-f-]{36}\/main_photo\.png$/);
    assert.ok(a.url.endsWith(a.id), a.url);
    assert.notEqual(a.id, b.id);
  });

  test(`[${p.name}] listing_changes: each log apart, newest first, the old row exactly`, async () => {
    const lc = p.make().stores.listingChanges!;
    await lc.append({ log: 'LIMG_LOG', kind: 'image', row: { at: 1, sku: 'A' }, brand: 'SP', sku: 'A' });
    await lc.append({ log: 'LFIX_LOG', kind: 'attr', row: { at: 2, paths: ['/x'] } });
    await lc.append({ log: 'LIMG_LOG', kind: 'image', row: { at: 3, sku: 'B' }, brand: 'CPC' });
    await lc.append({ log: 'LFEED_SENT', kind: 'feed', row: ['2026-12-07', 'SP', 'F1'] });
    assert.deepEqual(await lc.recent('LIMG_LOG', 10), [{ at: 3, sku: 'B' }, { at: 1, sku: 'A' }]);
    assert.deepEqual(await lc.recent('LIMG_LOG', 1), [{ at: 3, sku: 'B' }]);
    assert.deepEqual(await lc.recent('LFEED_SENT', 10), [['2026-12-07', 'SP', 'F1']]);
    assert.deepEqual(await lc.recent('LFIX_LOG', 0), []);
  });

  test(`[${p.name}] listing_changes (one-time copy, 0008): old rows sort by their own time before live rows; a copy_key once`, async () => {
    const lc = p.make().stores.listingChanges!;
    await lc.append({ log: 'LIMG_LOG', kind: 'image', row: { at: 'live 1' } });
    await lc.append({ log: 'LIMG_LOG', kind: 'image', row: { at: 'live 2' } });
    assert.deepEqual([...await lc.copyKeys()], [], 'live rows have no copy key');
    const old = (at: string, n: number) => ({ log: 'LIMG_LOG' as const, kind: 'image' as const, row: { at, n }, sentAt: at, copyKey: 'LIMG_LOG:k' + n });
    assert.equal(await lc.copyIn([old('2026-11-01T10:00:00.000Z', 1), old('2026-11-02T10:00:00.000Z', 2), old('2026-11-02T10:00:00.000Z', 3)]), 3);
    assert.deepEqual((await lc.recent('LIMG_LOG', 10)).map(r => (r as { at: string; n?: number }).n ?? (r as { at: string }).at),
      ['live 2', 'live 1', 3, 2, 1], 'newest first; old rows with one time keep the order they were copied in');
    assert.equal(await lc.copyIn([old('2026-11-01T10:00:00.000Z', 1), old('2026-11-03T10:00:00.000Z', 4)]), 1, 'a key already there is not added again');
    assert.deepEqual([...await lc.copyKeys()].sort(), ['LIMG_LOG:k1', 'LIMG_LOG:k2', 'LIMG_LOG:k3', 'LIMG_LOG:k4']);
    assert.equal((await lc.recent('LIMG_LOG', 10)).length, 6);
  });

  test(`[${p.name}] ai_calls (one-time copy, 0008): copyIn keep / replace by copy_key; the month's sum counts them`, async () => {
    const ai = p.make().stores.aiCalls!;
    const row = (k: string, at: string, usd: number) => ({ at, route: 'ask title', model: 'm', brand: 'SP', user_email: null, who: 'page (SP X)',
      in_tokens: 1, out_tokens: 1, cache_tokens: 0, cache_write_tokens: 0, usd, ok: true, note: 'ok', copy_key: k });
    assert.equal(await ai.copyIn([row('AILOG:a#0', '2026-12-02T00:00:00.000Z', 1), row('AILOG:b#0', '2026-12-03T00:00:00.000Z', 2)], 'keep'), 2);
    assert.equal(await ai.copyIn([row('AILOG:a#0', '2026-12-02T00:00:00.000Z', 9)], 'keep'), 0, 'kept as it was');
    assert.equal(await ai.copyIn([row('AI_USAGE_202612:opening', '2026-11-30T18:30:00.000Z', 3)], 'replace'), 1);
    assert.equal(await ai.copyIn([row('AI_USAGE_202612:opening', '2026-11-30T18:30:00.000Z', 4)], 'replace'), 1);
    const s = await ai.spentSince('2026-11-30T18:30:00.000Z');
    assert.deepEqual([s.usd, s.calls], [7, 3]);
    assert.deepEqual([...await ai.copyKeys()].sort(), ['AILOG:a#0', 'AILOG:b#0', 'AI_USAGE_202612:opening']);
  });

  test(`[${p.name}] erp_stock (0010): one row per brand — { idx, rows } back exactly as written; replaced whole; info without the rows; brands apart`, async () => {
    const st = p.make().stores.erpStock!;
    assert.deepEqual([await st.get('SP'), await st.info('SP'), await st.get('CPC')], [null, null, null]);
    const cols = ['SKU', 'fulfillable', "Dec '26 Rec.", 'Last 30 Days'];
    const idx = { n: 2, count: 3, at: 1796283176510, cols, brand: 'SP', months: ['2026-12'], awdErr: '' };
    const rows = [['NAP-1', 40, 0, 12], ['NAP "2"', 0, 5, 3.5], ['ü-3', -1, 0, 0]];
    const info = await st.replace('SP', idx, rows);
    assert.deepEqual([info.rows, info.erpAt, info.bytes], [3, new Date(1796283176510).toISOString(), Buffer.byteLength(JSON.stringify(idx)) + Buffer.byteLength(JSON.stringify(rows))]);
    assert.ok(!Number.isNaN(Date.parse(info.copiedAt)));
    assert.deepEqual(await st.get('SP'), { idx, rows });
    assert.deepEqual(Object.keys((await st.get('SP'))!.idx), Object.keys(idx), 'the index keeps its keys in order');
    assert.deepEqual(await st.info('SP'), info);
    assert.equal(await st.get('CPC'), null, 'the other brand is not touched');
    await st.replace('CPC', { n: 1, count: 1, cols: ['SKU'] }, [['C-1']]);
    // replaced whole: fewer rows, other columns, no `at`
    const cols2 = ['SKU', "Dec '26 Rec.", "Jan '27 Rec.", 'fulfillable'];
    const info2 = await st.replace('SP', { n: 1, count: 1, cols: cols2 }, [['NAP-1', 0, 9, 41]]);
    assert.deepEqual([info2.rows, info2.erpAt], [1, null]);
    assert.deepEqual(await st.get('SP'), { idx: { n: 1, count: 1, cols: cols2 }, rows: [['NAP-1', 0, 9, 41]] });
    assert.deepEqual([(await st.get('CPC'))!.rows, (await st.info('CPC'))!.rows], [[['C-1']], 1]);
    await st.replace('CPC', { n: 1, count: 0, cols: ['SKU'] }, []);
    assert.deepEqual([(await st.get('CPC'))!.rows, (await st.info('CPC'))!.rows], [[], 0]);
    await assert.rejects(st.get('XX' as never), /not a brand/);
    await assert.rejects(st.replace('SP', [] as never, []), /the index is not an object/);
    await assert.rejects(st.replace('SP', {}, 'rows' as never), /the rows are not a list/);
  });

  test(`[${p.name}] reimb_uploads + reimb_cases (0008): parts replaced, leftover parts removed, stamps; cases by id`, async () => {
    const rc = p.make().stores.reimbCopy!;
    assert.deepEqual([...await rc.uploadStamps()], []);
    const part = (n: number, of: number, ms: number) => ({ id: 'SP_payouts_' + n, key: 'SP_payouts', part: n, brand: 'SP', report: 'payouts', parts: of,
      uploaded_ms: ms, rows: [{ n }], trail: n ? null : [{ act: 'uploaded' }], meta: n ? null : {} });
    await rc.putUpload([part(0, 3, 100), part(1, 3, 100), part(2, 3, 100)]);
    await rc.putUpload([{ ...part(0, 1, 200), id: 'CPC_ledger_0', key: 'CPC_ledger', brand: 'CPC', report: 'ledger' }]);
    assert.deepEqual([...await rc.uploadStamps()].sort(), [['CPC_ledger', 200], ['SP_payouts', 100]]);
    await rc.putUpload([part(0, 2, 300), part(1, 2, 300)]);
    assert.deepEqual([...await rc.uploadStamps()].sort(), [['CPC_ledger', 200], ['SP_payouts', 300]], 'the shorter, newer upload; its old part 2 is gone');
    assert.deepEqual([...await rc.caseStamps()], []);
    await rc.putCases([{ id: 'SP_inbound_FBA1', brand: 'SP', type: 'inbound', item_key: 'FBA1', status: 'draft', up_ms: 5, data: { brand: 'SP', up: 5 } },
      { id: 'CPC_lost_X', brand: 'CPC', type: 'lost', item_key: 'X', status: 'paid', up_ms: null, data: { brand: 'CPC' } }]);
    await rc.putCases([{ id: 'SP_inbound_FBA1', brand: 'SP', type: 'inbound', item_key: 'FBA1', status: 'in_case', up_ms: 9, data: { brand: 'SP', up: 9 } }]);
    assert.deepEqual([...await rc.caseStamps()].sort(), [['CPC_lost_X', null], ['SP_inbound_FBA1', 9]]);
  });

  test(`[${p.name}] job_runs trim (0009): old finished rows go; new rows, running rows and each job's newest row stay; a dry run deletes nothing`, async () => {
    const u = p.make(), log = u.stores.jobLog;
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000 - 60_000);
    // each finished row carries a number in `rows`, to tell them apart
    const done = async (job: string, days: number, mark: number, status: 'ok' | 'failed' | 'skipped' | 'kept_old' = 'ok') => {
      const id = await log.start(job, ago(days));
      await log.finish(id, { status, finishedAt: ago(days), rows: mark });
    };
    await done('cacheMirror', 40, 1);
    await done('cacheMirror', 35, 2, 'failed');
    await done('cacheMirror', 31, 3, 'skipped');
    await done('cacheMirror', 29, 4);                  // younger than 30 days
    await done('cacheMirror', 0, 5);
    await done('rare', 200, 6);                        // the only row of a job that runs rarely: its newest
    await done('nightly', 50, 7);
    const crashedAt = ago(45);
    await log.start('nightly', crashedAt);             // a crashed run: still 'running'
    await done('nightly', 33, 8, 'kept_old');          // the newest row of nightly, though old
    const left = () => u.jobRuns().map(r => (r.status === 'running' ? r.job + ' running' : r.rows)).sort();
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 'nightly running'];

    const dry = await log.trim({ days: 30, dryRun: true });
    assert.deepEqual(dry, { deleted: 4, staleRunning: 1, stale: [{ job: 'nightly', startedAt: crashedAt.toISOString() }] });
    assert.deepEqual(left(), all, 'a dry run deletes nothing');

    const real = await log.trim({ days: 30 });
    assert.deepEqual([real.deleted, real.staleRunning], [4, 1]);
    assert.deepEqual(left(), [4, 5, 6, 8, 'nightly running'], '1, 2, 3 and 7 are gone; the running row, the newest rows and the young rows stay');
    assert.deepEqual([(await log.trim({ days: 30 })).deleted, (await log.trim({ days: 60 })).deleted], [0, 0], 'again: nothing more');
    assert.equal((await log.trim({ days: 7 })).deleted, 1, 'with 7 days the 29-day-old row goes too');
    assert.deepEqual(left(), [5, 6, 8, 'nightly running']);
    for (const days of [6, 0, -1, 7.5]) await assert.rejects(log.trim({ days }), /days must be 7 or more/, String(days));
    assert.deepEqual(left(), [5, 6, 8, 'nightly running'], 'fewer than 7 days is refused: nothing deleted');
  });

  test(`[${p.name}] job_runs trim: a job whose lease is HELD and that has a running row still loses its old finished rows; its running row and its newest row stay; the lease is untouched`, async () => {
    const u = p.make(), log = u.stores.jobLog, leases = u.stores.leases!;
    const ago = (days: number, ms = 0) => new Date(Date.now() - days * 86_400_000 - 60_000 + ms);
    const done = async (job: string, at: Date, mark: number, status: 'ok' | 'skipped' = 'ok') => {
      const id = await log.start(job, at);
      await log.finish(id, { status, finishedAt: at, rows: mark });
    };
    const lease = await leases.tryLock('job:cacheMirror', 600_000);     // as the runner holds it while the job runs
    assert.ok(lease);
    await done('cacheMirror', ago(40), 1);
    await done('cacheMirror', ago(32), 2);
    const running = await log.start('cacheMirror', ago(0));              // the run going on right now
    await done('cacheMirror', ago(0, 30_000), 3, 'skipped');             // a tick that found the lease held: the newest row
    await done('ent', ago(45), 4);
    await log.start('ent', ago(0));                                      // here the running row IS the newest
    const r = await log.trim({ days: 30 });
    assert.deepEqual([r.deleted, r.staleRunning], [3, 0]);
    assert.deepEqual(u.jobRuns().map(x => [x.job, x.status, x.rows]), [['cacheMirror', 'running', undefined], ['cacheMirror', 'skipped', 3], ['ent', 'running', undefined]]);
    // the run can still finish its own row, and the lease is still held, then freed by its holder
    await log.finish(running, { status: 'ok', finishedAt: new Date(), rows: 99 });
    assert.deepEqual(u.jobRuns()[0], { job: 'cacheMirror', status: 'ok', rows: 99, error: undefined });
    assert.equal(await leases.tryLock('job:cacheMirror', 1000), null, 'the trim did not free the lease');
    await leases.release(lease!);
    assert.ok(await leases.tryLock('job:cacheMirror', 1000), 'and did not change it: its holder can still release it');
  });

  test(`[${p.name}] job_runs: a run is started, then finished with its status, rows and error`, async () => {
    const u = p.make();
    const log = u.stores.jobLog;
    const id1 = await log.start('nightly', new Date('2026-12-07T01:00:00Z'));
    const id2 = await log.start('cacheMirror', new Date('2026-12-07T01:00:01Z'));
    assert.notEqual(id1, id2);
    await log.finish(id1, { status: 'ok', finishedAt: new Date('2026-12-07T01:05:00Z'), rows: 12 });
    await log.finish(id2, { status: 'failed', finishedAt: new Date('2026-12-07T01:00:02Z'), error: 'Amazon away' });
    assert.deepEqual(u.jobRuns(), [
      { job: 'nightly', status: 'ok', rows: 12, error: undefined },
      { job: 'cacheMirror', status: 'failed', rows: undefined, error: 'Amazon away' },
    ]);
  });

  test(`[${p.name}] job_runs: when a job's newest run began — running, failed or done, not a skipped one; another job's run is not its own; never ran → null`, async () => {
    const log = p.make().stores.jobLog;
    assert.equal(await log.lastStart('ent'), null);
    const at = (h: string) => new Date('2026-12-07T' + h + ':00:00Z');
    const done = async (job: string, h: string, status: 'ok' | 'failed' | 'skipped') => log.finish(await log.start(job, at(h)), { status, finishedAt: at(h) });
    await done('ent', '03', 'ok');
    await done('ent', '01', 'ok');                     // put in later, began earlier
    await done('ent', '05', 'skipped');
    await done('dec', '06', 'ok');
    assert.equal((await log.lastStart('ent'))!.toISOString(), '2026-12-07T03:00:00.000Z');
    await done('ent', '07', 'failed');
    assert.equal((await log.lastStart('ent'))!.toISOString(), '2026-12-07T07:00:00.000Z');
    await log.start('ent', at('08'));                  // still running, or cut off
    assert.equal((await log.lastStart('ent'))!.toISOString(), '2026-12-07T08:00:00.000Z');
  });

  test(`[${p.name}] live_changes: stored with an id, read since a time (oldest first, a limit), old ones trimmed`, async () => {
    const ch = p.make().stores.changes;
    const a = await ch.append({ topic: 'cache:daily', brand: null, at: '2026-12-01T10:00:00.000Z' });
    await ch.append({ topic: 'job:nightly', brand: 'SP', at: '2026-12-07T10:00:00.000Z' });
    await ch.append({ topic: 'cache:lmAplus_CPC', brand: 'CPC', at: '2026-12-07T10:00:01.000Z' });
    assert.ok(a.id);
    assert.deepEqual((await ch.since(new Date('2026-12-07T10:00:00Z'), 10)).map(c => [c.topic, c.brand, c.at]), [
      ['job:nightly', 'SP', '2026-12-07T10:00:00.000Z'], ['cache:lmAplus_CPC', 'CPC', '2026-12-07T10:00:01.000Z'],
    ]);
    assert.equal((await ch.since(new Date('2026-11-01T00:00:00Z'), 2)).length, 2);
    await ch.trim(new Date('2026-12-02T00:00:00Z'));
    assert.deepEqual((await ch.since(new Date('2026-11-01T00:00:00Z'), 10)).map(c => c.topic), ['job:nightly', 'cache:lmAplus_CPC']);
  });

  test(`[${p.name}] catalog (read-only): parents per brand; SKUs with an ASIN, by SKU, up to a limit; empty at first`, async () => {
    const u = p.make();
    const cat = u.stores.catalog!;
    assert.deepEqual(await cat.skuParents('SP'), []);
    u.seedCatalog([
      { brand: 'SP', sku: 'B-2', asin: 'B0B0000002', parent_asin: 'B0PARENT01' },
      { brand: 'SP', sku: 'A-1', asin: 'B0A0000001', parent_asin: null },
      { brand: 'SP', sku: 'C-3', asin: null, parent_asin: 'B0PARENT01' },
      { brand: 'CPC', sku: 'Z-9', asin: 'B0Z0000009', parent_asin: 'B0PARENTZZ' },
    ]);
    assert.deepEqual((await cat.skuParents('SP')).map(r => [r.sku, r.parent_asin]).sort(), [['A-1', null], ['B-2', 'B0PARENT01'], ['C-3', 'B0PARENT01']]);
    assert.deepEqual(await cat.skuAsins('SP', 50), [{ sku: 'A-1', asin: 'B0A0000001' }, { sku: 'B-2', asin: 'B0B0000002' }]);
    assert.deepEqual(await cat.skuAsins('SP', 1), [{ sku: 'A-1', asin: 'B0A0000001' }]);
    assert.deepEqual(await cat.skuAsins('CPC', 50), [{ sku: 'Z-9', asin: 'B0Z0000009' }]);
  });

  test(`[${p.name}] catalog: the whole SKU → ASIN map, past one database page (1,000 rows) — Market Basket's "mine"`, async () => {
    const u = p.make();
    u.seedCatalog(Array.from({ length: 2345 }, (_, i) => ({ brand: 'CPC' as const, sku: 'S-' + String(i).padStart(5, '0'), asin: 'B0' + String(i).padStart(8, '0') })));
    const all = await u.stores.catalog!.skuAsins('CPC', 100000);
    assert.equal(all.length, 2345);
    assert.deepEqual([all[0], all[2344]], [{ sku: 'S-00000', asin: 'B000000000' }, { sku: 'S-02344', asin: 'B000002344' }]);
    assert.equal((await u.stores.catalog!.skuAsins('CPC', 1500)).length, 1500);
  });

  test(`[${p.name}] ai_calls: every call kept; the spend since a time is the sum of its rows (past one page); empty at first`, async () => {
    const ai = p.make().stores.aiCalls!;
    assert.deepEqual(await ai.spentSince('2026-12-01T00:00:00.000Z'), { usd: 0, calls: 0 });
    const row = (at: string, usd: number, ok = true) => ({ at, route: 'ask title', model: 'claude-sonnet-5-5', brand: 'SP', user_email: null,
      who: 'page (SP SKU-1)', in_tokens: 1000, out_tokens: 200, cache_tokens: 50, cache_write_tokens: 10, usd, ok, note: ok ? 'ok' : 'The AI is busy — try again in a minute' });
    await ai.add(row('2026-11-30T18:29:59.000Z', 5));      // the last second of November in India
    await ai.add(row('2026-11-30T18:30:00.000Z', 0.25));   // the first second of December in India
    await ai.add(row('2026-12-07T10:00:00.000Z', 0.5, false));
    const dec = await ai.spentSince('2026-11-30T18:30:00.000Z');
    assert.deepEqual([Math.round(dec.usd * 1e6) / 1e6, dec.calls], [0.75, 2]);
    for (let i = 0; i < 1200; i++) await ai.add(row('2026-12-07T11:00:00.000Z', 0.001));
    const all = await ai.spentSince('2026-12-01T00:00:00.000Z');
    assert.deepEqual([Math.round(all.usd * 1e6) / 1e6, all.calls], [1.7, 1201]);
  });

  test(`[${p.name}] ai_saved (batch 9): one row per key and kind; put replaces a key's data; drop takes keys out; empty at first`, async () => {
    const st = p.make().stores.aiSaved!;
    assert.deepEqual(await st.all('sales_insight'), {});
    await st.put('sales_insight', 'SP|2026-11-15', { h: 'h1', text: 'Revenue fell $9,400.', model: 'claude-haiku-5-5', at: 1 });
    await st.put('sales_insight', 'CPC|2026-11-15', { h: 'h2', text: 'Revenue rose.', model: 'claude-haiku-5-5', at: 2 });
    await st.put('style', 'PILLOW', { text: 'another kind' });
    await st.put('sales_insight', 'SP|2026-11-15', { h: 'h3', text: 'Revenue held.', model: 'claude-haiku-5-5', at: 3 });
    const all = await st.all('sales_insight');
    assert.deepEqual(Object.keys(all).sort(), ['CPC|2026-11-15', 'SP|2026-11-15']);
    assert.deepEqual(all['SP|2026-11-15'], { h: 'h3', text: 'Revenue held.', model: 'claude-haiku-5-5', at: 3 });
    await st.drop('sales_insight', ['SP|2026-11-15', 'PILLOW', 'never-there']);
    assert.deepEqual(await st.all('sales_insight'), { 'CPC|2026-11-15': { h: 'h2', text: 'Revenue rose.', model: 'claude-haiku-5-5', at: 2 } });
    assert.deepEqual(await st.all('style'), { PILLOW: { text: 'another kind' } }, 'drop only takes keys of its own kind');
    await st.drop('sales_insight', []);
  });

  test(`[${p.name}] job_scratch (batch 13): pieces in the order added, key order kept, repeats dropped (last wins), jobs apart, cleared; past one page`, async () => {
    const sc = p.make().stores.scratch!;
    assert.deepEqual(await sc.readRaw('nightly', 'weekly'), []);
    await sc.append('nightly', 'weekly', { k: 'weekly|0|2', brand: 'SP', d: { Z: 1, A: 2 } });
    await sc.append('nightly', 'weekly', { k: 'weekly|0|12002', brand: 'SP', d: {} });
    await sc.append('nightly', 'weekly', { brand: 'CPC', d: { old: true } });
    await sc.append('nightly', 'weekly', { k: 'weekly|0|2', brand: 'SP', d: { again: 1 } });
    await sc.append('side_nightly', 'weekly', { k: 'weekly|0|2', brand: 'SP', d: { side: 1 } });
    await sc.append('nightly', 'ads', { k: 'ads|1', d: {} });
    const raw = await sc.readRaw('nightly', 'weekly');
    assert.equal(raw.length, 4);
    assert.equal(JSON.stringify(raw[0]), '{"k":"weekly|0|2","brand":"SP","d":{"Z":1,"A":2}}', 'the text comes back as written');
    assert.deepEqual((await readAll(sc, 'nightly', 'weekly')).map(x => JSON.stringify(x)),
      ['{"k":"weekly|0|12002","brand":"SP","d":{}}', '{"brand":"CPC","d":{"old":true}}', '{"k":"weekly|0|2","brand":"SP","d":{"again":1}}']);
    assert.deepEqual(await sc.readRaw('side_nightly', 'weekly'), [{ k: 'weekly|0|2', brand: 'SP', d: { side: 1 } }]);
    await sc.clear('nightly', 'weekly');
    assert.deepEqual(await sc.readRaw('nightly', 'weekly'), []);
    assert.equal((await sc.readRaw('side_nightly', 'weekly')).length, 1, 'another job is not touched');
    assert.equal((await sc.readRaw('nightly', 'ads')).length, 1, 'another name is not touched');
    for (let i = 0; i < 230; i++) await sc.append('v2', 'v2_weekly', { k: 'v2w|' + i, d: i });
    const back = await sc.readRaw('v2', 'v2_weekly');
    assert.equal(back.length, 230);
    assert.deepEqual([(back[0] as { d: number }).d, (back[229] as { d: number }).d], [0, 229]);
    await assert.rejects(sc.append('v2', 'x', undefined), /nothing to append/);
  });

  test(`[${p.name}] live_snapshot (batch 11b): two rows apart; the text back exactly (key order too); replaced; as_of; another row or nothing refused`, async () => {
    const ls = p.make().stores.liveSnapshot!;
    assert.equal(await ls.read('snapshot'), null);
    assert.equal(await ls.read('months'), null);
    await ls.write('snapshot', { asOf: '2026-12-10T10:00:00.000Z', day: '2026-12-10', brands: { SP: { yoy: { z: 1, a: [2, null] } }, CPC: {} }, monthsGid: '' },
      new Date('2026-12-10T10:00:05Z'));
    const r = await ls.read('snapshot');
    assert.equal(JSON.stringify(r!.data), '{"asOf":"2026-12-10T10:00:00.000Z","day":"2026-12-10","brands":{"SP":{"yoy":{"z":1,"a":[2,null]}},"CPC":{}},"monthsGid":""}');
    assert.equal(r!.asOf!.slice(0, 19), '2026-12-10T10:00:05');
    assert.equal(await ls.read('months'), null, 'the two rows are apart');
    await ls.write('months', { ok: true, d: null }, new Date('2026-12-10T10:01:00Z'));
    await ls.write('snapshot', { day: '2026-12-11' }, new Date('2026-12-11T00:00:00Z'));
    assert.deepEqual((await ls.read('snapshot'))!.data, { day: '2026-12-11' });
    assert.equal((await ls.read('snapshot'))!.asOf!.slice(0, 19), '2026-12-11T00:00:00');
    assert.deepEqual((await ls.read('months'))!.data, { ok: true, d: null });
    await assert.rejects(ls.write('other' as never, {}, new Date()), /snapshot or months/);
    await assert.rejects(ls.read('other' as never), /snapshot or months/);
    await assert.rejects(ls.write('months', undefined, new Date()), /nothing to write/);
    await assert.rejects(ls.write('months', null, new Date()), /nothing to write/);
    assert.deepEqual((await ls.read('months'))!.data, { ok: true, d: null }, 'a refused write changes nothing');
  });

  test(`[${p.name}] amazon_calls (0022): the rows as given; the same id again is not a second row; the old ones go`, async () => {
    const u = p.make(), ac = u.stores.amazonCalls!;
    const row = (id: string, at: string, status: number | null) => ({ id, at, api: 'Ads API' as const, brand: 'SP' as const, operation: 'createAsyncReport', report_type: 'spSearchTerm', status, ms: 240, rate_limit: null, asked_by: 'job:dec' });
    const a = row('a', '2026-11-20T10:00:00.000Z', 200), b = row('b', '2026-12-23T10:00:00.000Z', 429), c = row('c', '2026-12-24T10:00:00.000Z', null);
    await ac.add([a, b]);
    await ac.add([{ ...b, status: 200 }, c]);
    assert.deepEqual(u.amazonCalls(), [a, b, c]);
    await ac.trim(new Date('2026-11-24T10:00:00Z'));
    assert.deepEqual(u.amazonCalls(), [b, c]);
  });

  test(`[${p.name}] perms: a row means "may save", any case; no row → no rights`, async () => {
    const u = p.make();
    assert.equal(await u.stores.perms!.hasRights('pat@example.com'), false);
    u.seedPerms(['Pat@Example.com']);
    assert.equal(await u.stores.perms!.hasRights('pat@example.com'), true);
    assert.equal(await u.stores.perms!.hasRights(' PAT@EXAMPLE.COM '), true);
    assert.equal(await u.stores.perms!.hasRights('sam@example.com'), false);
  });

  test(`[${p.name}] ddCache (sellora.dd_cache, 17 Dec): keep, read back, replace, forget; kinds and names checked`, async () => {
    const dd = p.make().stores.ddCache!;
    assert.equal(await dd.get('niche', 'Qwzs3IAmGs'), null, 'never kept → null');
    const at = Date.parse('2026-12-10T08:00:00.000Z');
    await dd.put('niche', 'Qwzs3IAmGs', { keywords: [{ kw: 'tablecloth', sv: 9000, rel: 0.8 }], note: 'ñ ü' }, { at, by: null });
    const got = await dd.get('niche', 'Qwzs3IAmGs');
    assert.deepEqual(got, { data: { keywords: [{ kw: 'tablecloth', sv: 9000, rel: 0.8 }], note: 'ñ ü' }, readAt: at, by: null });
    assert.equal(await dd.get('find', 'Qwzs3IAmGs'), null, 'the same name in another kind is another row');
    await dd.put('niche', 'Qwzs3IAmGs', { keywords: [] }, { at: at + 1000 });
    assert.deepEqual(await dd.get('niche', 'Qwzs3IAmGs'), { data: { keywords: [] }, readAt: at + 1000, by: null }, 'a second put replaces');
    await dd.put('pick', 'SP|B0PICK0001', { id: 'NicheA' }, { by: 'pat@example.com' });
    assert.equal((await dd.get('pick', 'SP|B0PICK0001'))!.by, 'pat@example.com');
    await dd.drop('niche', 'Qwzs3IAmGs');
    assert.equal(await dd.get('niche', 'Qwzs3IAmGs'), null);
    await dd.drop('niche', 'never-kept');
    await assert.rejects(dd.get('nope' as never, 'x'), /not a kind/);
    await assert.rejects(dd.put('niche', '', {}), /1–200/);
    await assert.rejects(dd.put('niche', 'x'.repeat(201), {}), /1–200/);
    await assert.rejects(dd.put('niche', 'x', undefined), /nothing to keep/);
    assert.equal(dd.where, p.name === 'memory' ? 'memory' : 'database');
  });
}

test('supabase provider without its settings: the stores that need the database are null (as before providers), the job log and signals stay in memory', () => {
  const s = supabaseStores(null, { STORAGE_BUCKET: 'listing-images' });
  assert.deepEqual(Object.entries(s).filter(([, v]) => v === null).map(([k]) => k), ['cacheDocs', 'props', 'leases', 'files', 'listingChanges', 'catalog', 'perms', 'rights', 'aiCalls', 'orders', 'aiSaved', 'scratch', 'liveSnapshot', 'reimbCopy', 'erpStock', 'replDocs', 'pageDocs', 'ddCache', 'liveFigures', 'changeLog', 'amazonCalls']);
  assert.ok(s.jobLog instanceof MemoryJobRunLog);
});

/* sellora.orders and sellora.catalog (batch 2): what the ERP copy writes and bookOpen_ reads — on every provider. */
const line = (order_id: string, sku: string, day: string | null, o: Partial<OrderLine> = {}): OrderLine =>
  ({ order_id, purchased_at: '2026-12-01T10:00:00.000Z', day_pt: day, sku, asin: 'B0ORDER001', units: 1, revenue: 10.5, status: 'Shipped', channel: 'Amazon.com', mcf: false, ...o });
for (const p of PROVIDERS) {
  test(`[${p.name}] orders: whole months replaced in the ERP's order; month counts; rows by position; past one page; brands apart`, async () => {
    const o = p.make().stores.orders!;
    assert.deepEqual(await o.monthCounts('SP'), {});
    // the ERP's order is kept as given (not sorted by day / order / SKU)
    assert.equal(await o.replaceMonth('SP', '2026-12', [line('113-9', 'B', '2026-12-02'), line('113-1', 'A', '2026-12-01', { mcf: true }), line('', '', null, { mcf: null, asin: null, units: 0, revenue: 0, purchased_at: null, status: null, channel: null })]), 3);
    await o.replaceMonth('SP', '2026-11', [line('112-0', 'X', '2026-11-30')]);
    await o.replaceMonth('CPC', '2026-12', [line('114-1', 'Z', '2026-12-05')]);
    assert.deepEqual(await o.monthCounts('SP'), { '2026-11': 1, '2026-12': 3 });
    assert.deepEqual(await o.monthCounts('CPC'), { '2026-12': 1 });
    const dec = await o.monthRows('SP', '2026-12', 0, 10);
    assert.deepEqual(dec.map(r => [r.seq, r.order_id, r.sku, r.day_pt, r.mcf]), [[202612000000, '113-9', 'B', '2026-12-02', false], [202612000001, '113-1', 'A', '2026-12-01', true], [202612000002, '', '', null, null]]);
    assert.deepEqual([dec[0]!.units, dec[0]!.revenue, dec[0]!.asin, dec[0]!.status, dec[0]!.channel, dec[0]!.brand], [1, 10.5, 'B0ORDER001', 'Shipped', 'Amazon.com', 'SP']);
    assert.deepEqual((await o.monthRows('SP', '2026-12', 1, 1)).map(r => r.sku), ['A']);
    assert.deepEqual(await o.monthRows('SP', '2026-12', 5, 3), []);
    // replacing a month replaces only that month; an empty list empties it
    await o.replaceMonth('SP', '2026-12', [line('115-0', 'N', '2026-12-06')]);
    assert.deepEqual(await o.monthCounts('SP'), { '2026-11': 1, '2026-12': 1 });
    await o.replaceMonth('SP', '2026-11', []);
    assert.deepEqual(await o.monthCounts('SP'), { '2026-12': 1 });
    // a month bigger than one database page (1,000 rows) comes back whole and in order
    const big = Array.from({ length: 2345 }, (_, i) => line('O-' + i, 'S-' + i, '2026-10-01'));
    await o.replaceMonth('CPC', '2026-10', big);
    const back = await o.monthRows('CPC', '2026-10', 0, 2345);
    assert.equal(back.length, 2345);
    assert.deepEqual([back[0]!.order_id, back[999]!.order_id, back[1000]!.order_id, back[2344]!.order_id], ['O-0', 'O-999', 'O-1000', 'O-2344']);
    assert.deepEqual((await o.monthRows('CPC', '2026-10', 1500, 3)).map(r => r.order_id), ['O-1500', 'O-1501', 'O-1502']);
    await assert.rejects(o.replaceMonth('SP', '2026-13', []), /month must be yyyy-MM/);
  });

  test(`[${p.name}] catalog: replace a brand in the ERP's order; rows / skuParents / skuAsins read it; a repeated SKU is refused`, async () => {
    const c = p.make().stores.catalog!;
    const cl = (sku: string, asin: string | null, parent: string | null, color: string | null = null): CatalogLine => ({ sku, asin, fnsku: null, parent_asin: parent,
      title: 'T ' + sku, brand_name: 'Ridhi', image_url: null, color, size: null, sub_category: null, updated_at: '2026-12-01T00:00:00.000Z', listing_type: 'Old', parent_title: null });
    assert.equal(await c.replaceAll('SP', [cl('Z-1', 'B0Z0000001', 'B0P0000001', 'Blue'), cl('A-1', null, null)]), 2);
    await c.replaceAll('CPC', [cl('C-1', 'B0C0000001', null)]);
    assert.deepEqual((await c.rows('SP')).map(r => [r.sku, r.asin, r.parent_asin, r.color, r.title, r.updated_at]),
      [['Z-1', 'B0Z0000001', 'B0P0000001', 'Blue', 'T Z-1', '2026-12-01T00:00:00.000Z'], ['A-1', null, null, null, 'T A-1', '2026-12-01T00:00:00.000Z']]);
    assert.deepEqual((await c.skuParents('SP')).sort((a, b) => (a.sku < b.sku ? -1 : 1)), [{ sku: 'A-1', parent_asin: null }, { sku: 'Z-1', parent_asin: 'B0P0000001' }]);
    assert.deepEqual(await c.skuAsins('SP', 10), [{ sku: 'Z-1', asin: 'B0Z0000001' }]);
    await c.replaceAll('SP', [cl('N-1', 'B0N0000001', null)]);
    assert.deepEqual((await c.rows('SP')).map(r => r.sku), ['N-1']);
    assert.deepEqual((await c.rows('CPC')).map(r => r.sku), ['C-1']);
    await assert.rejects(c.replaceAll('SP', [cl('D', null, null), cl('D', null, null)]), /twice/);
    assert.deepEqual((await c.rows('SP')).map(r => r.sku), ['N-1'], 'a refused replace changes nothing');
    // skuParents reads past one page (lh:poll, InventoryAge)
    await c.replaceAll('CPC', Array.from({ length: 1500 }, (_, i) => cl('K-' + String(i).padStart(4, '0'), null, 'B0PARENT01')));
    assert.equal((await c.skuParents('CPC')).length, 1500);
    assert.equal((await c.rows('CPC')).length, 1500);
  });
}
