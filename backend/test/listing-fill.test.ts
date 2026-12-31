/* LISTING FROM AMAZON (19 Dec 2026, modules/listing/timers/from-amazon.ts, docs/fill-listing.md). The test server runs
 * TIMERS = 1 with MIRROR_SKIP = the six listing caches. Checked here, with stand-ins only (no Amazon, no Supabase, no
 * network): which of the REAL core + module jobs the scheduler plans (lm, apm, kws + the mirror, the trim, erpCopy; never a
 * PPC / sales timer, style or the reimbursement jobs), that the mirror skips only the listing names and still copies every
 * PPC / ads and sales cache, and that the droplet's health command names the same six caches. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { coreJobs } from '../src/core/jobs/jobs.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { mirrorSkipOf } from '../src/core/jobs/live.ts';
import { MIRROR_MAIN, mirrorCaches } from '../src/core/jobs/cache-mirror.ts';
import { ADS_TABS, MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import type { FetchLike } from '../src/core/gas/url-fetch.ts';
import { LISTING_FROM_AMAZON, LISTING_MIRROR_SKIP_LINE, outsideListing } from '../src/modules/listing/timers/from-amazon.ts';

const NOW = new Date('2026-12-19T06:30:00Z');
const GAS = 'https://script.example/macros/s/ID/exec';
const KEY = 'stand-in-key';
const SKIP = LISTING_MIRROR_SKIP_LINE.slice('MIRROR_SKIP='.length);

/** The real jobs the server would build, with a stand-in value for every setting NAME they ask for (nothing is run). */
function realJobs(more: Record<string, string> = {}): { jobs: JobDef[]; config: ReturnType<typeof loadConfig> } {
  const base = { DATA_PROVIDER: 'memory', TIMERS: '1', APPS_SCRIPT_URL: GAS, API_KEY: KEY, CLAUDE_API_KEY: 'stand-in', ...more };
  const names = new Set([...coreJobs(createServices(loadConfig(base))).left, ...moduleJobs(createServices(loadConfig(base))).left]
    .flatMap(l => l.missing).filter(n => /^[A-Z][A-Z0-9_]+$/.test(n) && !/^SUPABASE/.test(n)));
  const config = loadConfig({ ...base, ...Object.fromEntries([...names].map(n => [n, n.endsWith('REGION') ? 'na' : '1'])) });
  const s = createServices(config);
  return { jobs: [...coreJobs(s).jobs, ...moduleJobs(s).jobs], config };
}

function plannedWith(jobs: JobDef[], config: ReturnType<typeof loadConfig>): string[] {
  const s = createServices(config);
  const sch = new Scheduler({ runner: s.runner, tz: 'Asia/Kolkata', timersOn: config.TIMERS === '1', mirrorSkip: mirrorSkipOf(config),
    now: () => NOW, setTimer: () => 1, clearTimer: () => undefined });
  sch.start(jobs);
  const names = [...sch.planned.keys()].sort();
  sch.stop();
  return names;
}

const PPC_SALES = ['nightly', 'v2', 'match', 'matchbiz', 'ent', 'dec', 'windows', 'periods', 'budgets', 'changes', 'adids', 'adproducts', 'live'];
const REIMB = ['reimbPaid', 'reimbLedger', 'reimbInbound'];
const CORE = ['cacheMirror', 'erpCopy', 'jobRunsTrim'];

test('the six listing caches: every cache lm, apm and kws write; the .env line; anything else is outside the scope', () => {
  assert.deepEqual([...LISTING_FROM_AMAZON], ['lmMeta', 'lmAplus_SP', 'lmAplus_CPC', 'lmAplus_Mods_SP', 'lmAplus_Mods_CPC', 'kwScout']);
  assert.equal(LISTING_MIRROR_SKIP_LINE, 'MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout');
  assert.deepEqual(outsideListing([...LISTING_FROM_AMAZON]), []);
  assert.deepEqual(outsideListing(['lmMeta', 'daily', 'adsDay']), ['daily', 'adsDay']);
  assert.deepEqual(outsideListing([]), []);
});

test('TIMERS = 1 + MIRROR_SKIP = the listing caches: the real jobs plan lm, apm, kws and the core jobs; no PPC / sales timer, no style, no reimbursement job', () => {
  const { jobs, config } = realJobs({ MIRROR_SKIP: SKIP });
  const all = jobs.map(j => j.name);
  // every job this test is about is really in the list (else "not planned" would prove nothing)
  for (const n of [...PPC_SALES, 'lm', 'apm', 'kws', 'style', ...REIMB]) assert.ok(all.includes(n), n + ' built: ' + all.join(', '));
  const planned = plannedWith(jobs, config);
  for (const n of ['lm', 'apm', 'kws']) assert.ok(planned.includes(n), n + ' planned: ' + planned.join(', '));
  assert.deepEqual(planned.filter(n => !CORE.includes(n)), ['apm', 'kws', 'lm'], 'nothing else but the core jobs');
  for (const n of CORE) if (all.includes(n)) assert.ok(planned.includes(n), n + ' planned when built');
});

test('TIMERS = 1, MIRROR_SKIP empty: only the core jobs (mirror, trim, erpCopy) — no timer calls Amazon for a cache', () => {
  const { jobs, config } = realJobs();
  const planned = plannedWith(jobs, config);
  assert.deepEqual(planned.filter(n => !CORE.includes(n)), []);
});

test('TIMERS = 0 (a PC): nothing is planned, whatever MIRROR_SKIP says', () => {
  const { jobs, config } = realJobs({ TIMERS: '0', MIRROR_SKIP: SKIP });
  assert.deepEqual(plannedWith(jobs, config), []);
});

test('a reimbursement name in MIRROR_SKIP is what turns that job on (and nothing else)', () => {
  const { jobs, config } = realJobs({ MIRROR_SKIP: SKIP + ',reimbPaid' });
  assert.deepEqual(plannedWith(jobs, config).filter(n => !CORE.includes(n)), ['apm', 'kws', 'lm', 'reimbPaid']);
});

test('the mirror skips only the listing caches (and the lm tabs lmMeta names) and still copies every PPC / ads and sales cache', async () => {
  const asked: string[] = [];
  const fetch: FetchLike = async url => {
    const name = new URL(url).searchParams.get('cache')!;
    asked.push(name);
    const data = name === 'lmMeta' ? { parts: { listings: { SP: ['lmListings_SP_1'] }, catalog: { SP: ['lmCatalog_SP_1'] } } } : { name };
    return new Response(JSON.stringify({ ok: true, data }), { status: 200 });
  };
  const store = new MemoryCacheDocStore();
  const res = await mirrorCaches({ appsScriptUrl: GAS, apiKey: KEY, store, fetch, skip: SKIP.split(',') });
  const d = res.details as { skipped: string[]; failed: Record<string, string> };
  assert.deepEqual(d.failed, {});
  assert.deepEqual([...d.skipped].sort(), [...LISTING_FROM_AMAZON].sort());
  for (const n of LISTING_FROM_AMAZON) assert.ok(!asked.includes(n), n + ' never asked');
  assert.ok(!asked.some(n => /^lm(Listings|Catalog)_/.test(n)), 'lmMeta skipped → its listing / catalog tabs are not copied either');
  // every other name the pages read is still copied: sales, PPC / ads, the ads tabs
  const rest: string[] = [...MIRROR_MAIN, ...ADS_TABS].filter(n => !LISTING_FROM_AMAZON.includes(n));
  assert.deepEqual(asked, rest);
  for (const n of ['daily', 'weekly', 'sessions', 'ads', 'adsDay', 'matchAds', 'v2_adsAsin', 'adEntities', 'stSettled']) {
    assert.ok(rest.includes(n), n);
    assert.deepEqual(await store.read(n === 'adEntities' || n === 'stSettled' ? 'ads' : 'main', n), { name: n }, n + ' copied');
  }
  assert.equal(res.rows, rest.length);
});

test('the droplet: health names the same six caches; compose forces TIMERS = 1 with AMAZON_WRITES and MAIL_OUT at 0', () => {
  const sellora = readFileSync(new URL('../../infra/server/sellora', import.meta.url), 'utf8');
  const m = sellora.match(/const LISTING = (\[[^\]]*\]);/);
  assert.ok(m);
  assert.deepEqual(JSON.parse(m[1]!), [...LISTING_FROM_AMAZON]);
  const compose = readFileSync(new URL('../../infra/server/docker-compose.yml', import.meta.url), 'utf8');
  for (const [k, v] of [['AMAZON_WRITES', '0'], ['MAIL_OUT', '0'], ['TIMERS', '1']]) assert.match(compose, new RegExp('^ {6}' + k + ': "' + v + '"$', 'm'));
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(LISTING_MIRROR_SKIP_LINE), 'the runbook gives the exact .env line');
});
