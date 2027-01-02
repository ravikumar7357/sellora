/* Batch 14 (Vishesh): the reimbursement JOBS — the modules' jobs hook (modules/index.ts moduleJobs, agreed with Vansh), left
 * out with the missing names as coreJobs, nothing scheduled unless TIMERS = 1, the runner and its lease, every Amazon call a
 * READ on the read-only list, and the by-hand command (npm run reimb) refusing without its settings. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { coreJobs } from '../src/core/jobs/jobs.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import type { JobDef } from '../src/core/jobs/scheduler.ts';
import type { MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { reimbJobs } from '../src/modules/reimbursement/jobs.ts';
import { buildInbound } from '../src/modules/reimbursement/inbound.ts';
import { buildLedger, buildPaid } from '../src/modules/reimbursement/reports.ts';
import { SP_REPORT_TYPES_READ, AmazonWritesOffError, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { LEDGER_HEAD, MP, NOW, PAID_HEAD, StandInAmazon, ledgerRow, paidRow, reimbServer, tsv } from './reimb-standin.ts';

const BACKEND = join(dirname(fileURLToPath(import.meta.url)), '..');
const CREDS = { SP_CLIENT_ID: 'a', SP_CLIENT_SECRET: 'b', SP_REFRESH_TOKEN: 'c', CPC_CLIENT_ID: 'd', CPC_CLIENT_SECRET: 'e', CPC_REFRESH_TOKEN: 'f' };
const services = (env: Record<string, string>) => createServices(loadConfig({ LOG_LEVEL: 'silent', ...env }));
/* Only the reimbursement jobs: the ads module's timers (batch 13) are tested in ads-13a-*.test.ts (here they are left out:
 * no Ads keys). */
const REIMB = /^reimb/;
const reimbOf = (m: ReturnType<typeof moduleJobs>) => ({ jobs: m.jobs.filter(j => REIMB.test(j.name)), left: m.left.filter(l => REIMB.test(l.job)) });

test('moduleJobs: the three reimbursement jobs, nightly in India time (06:00, 07:00, 08:00), each with its lease', () => {
  const all = moduleJobs(services({ DATA_PROVIDER: 'memory', ...CREDS })), m = reimbOf(all);
  // without Ads keys only these run, and lmTick (batch 12a: it needs both brands' SP-API logins and the database, no Ads login)
  // and Vansh's apm (batch 12b: the same needs); and today (24 Dec 2026: Today's list and the ready words, the database alone) and nightlysales (2 Jan 2027: the same)
  assert.deepEqual(all.jobs.map(j => j.name), ['nightlysales', 'today', 'weeksave', 'figures', 'admonths', 'lm', 'apm', 'kws', ...m.jobs.map(j => j.name)], 'without Ads keys, only these run (and nightlysales, today, weeksave, figures, admonths, lm, apm, kws)');
  assert.deepEqual(m.left, []);
  assert.deepEqual(m.jobs.map(j => [j.name, j.schedule, j.leaseMs]), [
    ['reimbPaid', { atHours: [6] }, 60 * 60_000], ['reimbLedger', { atHours: [7] }, 240 * 60_000], ['reimbInbound', { atHours: [8] }, 120 * 60_000]]);
  assert.ok(m.jobs.every(j => /^\(new\) reimb/.test(j.replaces)));
});

test('missing keys → each job LEFT OUT with the names it misses (names only), the same form as coreJobs', () => {
  const noCpc = reimbOf(moduleJobs(services({ DATA_PROVIDER: 'memory', ...CREDS, CPC_REFRESH_TOKEN: '' })));
  assert.deepEqual(noCpc.jobs, []);
  assert.deepEqual(noCpc.left, ['reimbPaid', 'reimbLedger', 'reimbInbound'].map(job => ({ job, missing: ['CPC_REFRESH_TOKEN'] })));
  const noDb = services(CREDS);                     // DATA_PROVIDER supabase, without its settings
  assert.deepEqual(reimbOf(moduleJobs(noDb)).left[0], { job: 'reimbPaid', missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] });
  const none = services({});
  assert.deepEqual(reimbOf(moduleJobs(none)).left[0]!.missing, ['SP_CLIENT_ID', 'SP_CLIENT_SECRET', 'SP_REFRESH_TOKEN', 'CPC_CLIENT_ID', 'CPC_CLIENT_SECRET', 'CPC_REFRESH_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
  // the same shape the core's list gives
  const core = coreJobs(none);
  assert.deepEqual(Object.keys(core.left[0]!), Object.keys(moduleJobs(none).left[0]!));
  const missingValues = JSON.stringify(moduleJobs(services({ DATA_PROVIDER: 'memory', ...CREDS, CPC_REFRESH_TOKEN: '' })));
  for (const v of ['"a"', '"b"', '"c"', '"d"', '"e"']) assert.equal(missingValues.includes(v), false, 'never a value');
});

test('TIMERS = 0 → nothing is scheduled; TIMERS = 1 → each job at its next India-time hour', () => {
  const s = services({ DATA_PROVIDER: 'memory', ...CREDS });
  const jobs = moduleJobs(s).jobs;
  const timers: number[] = [];
  const setTimer = (_fn: () => void, ms: number) => { timers.push(ms); return timers.length; };
  const off = new Scheduler({ runner: s.runner, tz: 'Asia/Kolkata', timersOn: s.config.TIMERS === '1', now: () => NOW, setTimer, clearTimer: () => undefined });
  assert.equal(s.config.TIMERS, '0');
  assert.equal(off.start(jobs), 0);
  assert.equal(off.planned.size, 0);
  assert.deepEqual(timers, []);
  // 19 Dec 2026 (docs/fill-listing.md): each job names the cache it writes, so TIMERS = 1 alone plans none of them (the
  // test server runs TIMERS = 1 for the listing timers); naming them in MIRROR_SKIP plans them.
  assert.deepEqual(jobs.filter(j => j.name.startsWith('reimb')).map(j => j.writes), [['reimbPaid'], ['reimbLedger'], ['reimbInbound']]);
  const notNamed = new Scheduler({ runner: s.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: ['lmMeta'], now: () => NOW, setTimer, clearTimer: () => undefined });
  assert.equal(notNamed.start(jobs), 0);
  assert.deepEqual(timers, []);
  const on = new Scheduler({ runner: s.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: ['reimbPaid', 'reimbLedger', 'reimbInbound'],
    now: () => NOW, setTimer, clearTimer: () => undefined });
  assert.equal(on.start(jobs), 3);
  // NOW = 06:30 in India: the payouts next run tomorrow 06:00, the ledger today 07:00, the shipments today 08:00
  assert.deepEqual(Object.fromEntries([...on.planned].map(([k, v]) => [k, v.toISOString()])),
    { reimbPaid: '2026-12-09T00:30:00.000Z', reimbLedger: '2026-12-08T01:30:00.000Z', reimbInbound: '2026-12-08T02:30:00.000Z' });
  on.stop();
});

test('the server starts the modules\' jobs with the core\'s, through the same scheduler (so only when TIMERS = 1)', () => {
  const src = readFileSync(join(BACKEND, 'src', 'index.ts'), 'utf8');
  assert.match(src, /import \{ moduleJobs \} from '\.\/modules\/index\.ts';/);
  assert.match(src, /const core = coreJobs\(services\), mods = moduleJobs\(services, jobLogger\);/);
  assert.match(src, /const jobs = \[\.\.\.core\.jobs, \.\.\.mods\.jobs\], left = \[\.\.\.core\.left, \.\.\.mods\.left\];/);
  assert.match(src, /timersOn: config\.TIMERS === '1'/);
  assert.match(src, /scheduler\.start\(jobs\);/);
});

test('through the runner: one job_runs row per run; never two copies at once', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = a => ({ text: tsv(PAID_HEAD, [paidRow('2026-11-20T08:12:33+00:00', '9' + a.n, 'SKU1', '1')]) });
  const t = await reimbServer(amazon);
  const job = reimbJobs(t.services, t.log, { only: ['reimbPaid'] })[0] as JobDef;
  const [a, b] = await Promise.all([t.services.runner.runJob(job.name, job.run, job), t.services.runner.runJob(job.name, job.run, job)]);
  assert.deepEqual([a.status, b.status], ['ok', 'skipped']);
  assert.equal(b.details?.why, 'already running in this process');
  const runs = [...(t.services.jobLog as MemoryJobRunLog).runs.values()];
  assert.deepEqual(runs.map(r => [r.job, r.status, r.rows]).sort(), [['reimbPaid', 'ok', 2], ['reimbPaid', 'skipped', undefined]]);
  assert.deepEqual((runs.find(r => r.status === 'ok')!.details as { rows: unknown }).rows, { SP: 1, CPC: 1 });
  assert.equal((await t.get('cache=reimbPaid')).data.d.SP.rows.length, 1);
});

test('READS ONLY: every Amazon call of a full run of the three jobs is on the read-only list and is sent with AMAZON_WRITES = 0; the inbound writes stay refused', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = a => ({ text: a.type === 'GET_FBA_REIMBURSEMENTS_DATA' ? tsv(PAID_HEAD, [paidRow('2026-11-20T08:12:33+00:00', '9' + a.n, 'SKU1', '1')])
    : tsv(LEDGER_HEAD, [ledgerRow('2026-11-02', 'SKU' + a.n, 'Adjustments', 'r' + a.n, -1, 'M')], { quoted: true }), gzip: a.n % 2 === 0 });
  amazon.shipments = { SP: [{ ShipmentId: 'FBA1', ShipmentStatus: 'CLOSED', items: [1, 2, 3].map(i => ({ SellerSKU: 'S' + i, QuantityShipped: i }))}, { ShipmentId: 'FBA2', items: [] }, { ShipmentId: 'FBA3', items: [] }],
    CPC: [{ ShipmentId: 'FBAC', items: [{ SellerSKU: 'C', QuantityShipped: 1 }] }] };
  const t = await reimbServer(amazon);
  assert.equal(t.config.AMAZON_WRITES, '0');
  for (const build of [buildPaid, buildLedger, buildInbound]) assert.equal((await build(t.deps())).keptOld, false);
  const names = new Set(amazon.calls.map(c => knownRead(c.method, c.path)));
  assert.deepEqual([...names].sort(), ['createReport', 'getReport', 'getReportDocument', 'getShipmentItems', 'getShipmentItemsByShipmentId', 'getShipments']);
  for (const c of amazon.calls) {
    assert.equal(isSpWrite(c.method, c.path), false, c.method + ' ' + c.path);
    assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, c.method, c.path));
  }
  assert.deepEqual(SP_REPORT_TYPES_READ.filter(r => /batch 14/.test(r.by)), [
    { type: 'GET_FBA_REIMBURSEMENTS_DATA', by: 'the reimbPaid job (batch 14)' }, { type: 'GET_LEDGER_DETAIL_VIEW_DATA', by: 'the reimbLedger job (batch 14)' }]);
  assert.deepEqual([...new Set(amazon.asked.map(a => a.type))], ['GET_FBA_REIMBURSEMENTS_DATA', 'GET_LEDGER_DETAIL_VIEW_DATA']);
  for (const [m, p] of [['PUT', `/fba/inbound/v0/shipments/FBA1?MarketplaceId=${MP}`], ['POST', '/fba/inbound/v0/shipments/FBA1'], ['POST', '/fba/inbound/v0/plans'],
    ['PUT', '/fba/inbound/v0/shipments/FBA1/transport'], ['POST', '/fba/inbound/v0/shipments/FBA1/transport/confirm'], ['DELETE', '/fba/inbound/v0/shipments/FBA1']] as const) {
    assert.equal(knownRead(m, p), null);
    assert.throws(() => guardAmazonWrite('SP-API', false, m, p), AmazonWritesOffError, m + ' ' + p);
  }
});

test('npm run reimb without its settings: lists the missing NAMES, does nothing, exits 2 (no Amazon, no database)', () => {
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', LOG_LEVEL: 'silent' };
  const r = spawnSync(process.execPath, [join(BACKEND, 'src', 'cli', 'reimb.ts'), 'paid'], { env, encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^reimbPaid cannot run: not set: SP_CLIENT_ID, SP_CLIENT_SECRET, SP_REFRESH_TOKEN, CPC_CLIENT_ID, CPC_CLIENT_SECRET, CPC_REFRESH_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_KEY \(they live in the droplet's environment\)\./);
  const bad = spawnSync(process.execPath, [join(BACKEND, 'src', 'cli', 'reimb.ts'), 'payouts'], { env, encoding: 'utf8', timeout: 60_000 });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^Not understood: payouts/);
  const pkg = JSON.parse(readFileSync(join(BACKEND, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.reimb, 'node --env-file-if-exists=../.env src/cli/reimb.ts');
});
