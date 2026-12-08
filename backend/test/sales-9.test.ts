/* Batch 9 — the sales writes (ours, not Amazon): POST lads:put, POST lads:drop (SalesLive.gs) and POST ai:sales_insight
 * (SalesAI.gs), through the real door with stand-ins only (memory stores, a stand-in Claude, a stand-in sign-in check).
 *
 * The strongest check: THE OLD CODE ITSELF. SalesLive.gs, ListingAI.gs and SalesAI.gs (the read-only copies) are run in a
 * sandbox with stand-ins for Apps Script's services (the cache sheet, Script Properties, CacheService, UrlFetchApp), on the
 * same clock and the same stand-in Claude as the new backend, and every answer, every saved cache tab and every request sent
 * to Claude must be the same. Then what only the new backend has: the door (WRITE_KEY, REQUIRE_SIGNIN, AUTH_PROVIDER=none),
 * the AI log rows, no database, and parity's POST examples. No Amazon request is ever sent. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import { computeDigest, base64EncodeWebSafe, DigestAlgorithm, formatDate } from '../src/core/gas/utilities.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { MemoryAiSavedStore } from '../src/core/db/ai-saved.ts';
import { SAVING_OFF } from '../src/core/auth/who-is.ts';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import * as SAI from '../src/modules/sales/insight.ts';
import { salesServer, same, type ClaudeAnswer, type ClaudeReq } from './sales-standin.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GS = (f: string) => readFileSync(join(HERE, '..', 'apps-script', f), 'utf8');
const SRC = (f: string) => readFileSync(join(HERE, '..', 'src', 'modules', 'sales', f), 'utf8');
const NOW = Date.parse('2026-12-08T10:00:00Z');
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const PAT: Writer = { email: 'pat@ridhi.test' };

/* ================================ the old code, run as it is ================================ */

let clock = NOW;
/** Moves both clocks: the sandbox's Date and the new backend's (mock.timers). */
const tick = (ms: number) => { clock += ms; mock.timers.tick(ms); };

/** A sandbox with the .gs files loaded, `extra` as its globals, and Date on `clock`. */
type Sandbox = Record<string, unknown>;
/** One of the old code's functions, to call. */
const fn = (ctx: Sandbox, name: string) => ctx[name] as (...a: unknown[]) => unknown;

function oldWorld(files: string[], extra: Record<string, unknown>): Sandbox {
  const ctx: Sandbox = { ...extra, __now: () => clock };
  vm.createContext(ctx);
  vm.runInContext(`(function () {
    var D = Date;
    function FD() {
      if (!(this instanceof FD)) return new D(__now()).toString();
      if (!arguments.length) return new D(__now());
      return new (Function.prototype.bind.apply(D, [null].concat(Array.prototype.slice.call(arguments))))();
    }
    FD.now = function () { return __now(); }; FD.UTC = D.UTC; FD.parse = D.parse; FD.prototype = D.prototype;
    Date = FD;
  })();`, ctx);
  for (const f of files) vm.runInContext(GS(f), ctx, { filename: f });
  return ctx;
}

/** SalesLive.gs with the cache spreadsheet as a map (Nightly.gs cacheRead_ / cacheWrite_: JSON text per tab). */
function oldLads(seed: Record<string, unknown> = {}) {
  const sheets = new Map<string, string>(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  const ctx = oldWorld(['SalesLive.gs'], {
    cacheRead_: (n: string) => (sheets.has(n) ? JSON.parse(sheets.get(n)!) : null),
    cacheWrite_: (n: string, o: unknown) => { sheets.set(n, JSON.stringify(o)); return 1; },
  });
  return {
    sheets,
    run: (op: 'put' | 'drop', p: Record<string, unknown>) => copy(fn(ctx, op === 'put' ? 'liveAdsPut_' : 'liveAdsDrop_')(copy(p))) as Record<string, unknown>,
    doc: (n: string) => (sheets.has(n) ? JSON.parse(sheets.get(n)!) : null),
  };
}

/** ListingAI.gs + SalesAI.gs with Script Properties, CacheService, UrlFetchApp (→ the stand-in Claude) and Utilities. */
function oldSai(props: Record<string, string>, claude: (r: ClaudeReq) => ClaudeAnswer | undefined) {
  const cache = new Map<string, string>();
  const sent: ClaudeReq[] = [];
  const ctx = oldWorld(['ListingAI.gs', 'SalesAI.gs'], {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: unknown) => { props[k] = String(v); } }) },
    prop_: (k: string) => { const v = props[k]; return v ? String(v).trim() : ''; },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => { cache.set(k, v); } }) },
    UrlFetchApp: { fetch: (url: string, o: { headers: Record<string, string>; payload: string }) => {
      const r: ClaudeReq = { url, headers: { ...o.headers }, body: JSON.parse(o.payload) };
      sent.push(r);
      const a = claude(r);
      if (!a) throw new Error('the stand-in Claude does not know this question');
      const text = a.text ?? JSON.stringify(a.json ?? {});
      return { getResponseCode: () => a.status ?? 200, getContentText: () => text };
    } },
    Utilities: { computeDigest, base64EncodeWebSafe, DigestAlgorithm, Charset: { UTF_8: 'UTF-8' },
      formatDate: (d: Date, tz: string, p: string) => formatDate(new Date(d.getTime()), tz, p) },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
    Logger: { log: () => undefined },
  });
  return { ask: (p: Record<string, unknown>, who: Writer) => copy(fn(ctx, 'saiInsight_')(copy(p), copy(who))), props, cache, sent, ctx };
}

/* ================================ the same constants, prompt, texts ================================ */

test('ai:sales_insight copies SalesAI.gs exactly: SAI_SYSTEM character for character, the limits, the task, every error text; the pure parts give the same answers', () => {
  const old = oldSai({}, () => undefined).ctx;
  assert.equal(SAI.SAI_SYSTEM, old.SAI_SYSTEM, 'the system prompt, character for character');
  for (const k of ['SAI_KEEP_PROP', 'SAI_KEEP_MAX', 'SAI_TEXT_MAX', 'SAI_MOVERS_MAX'] as const) assert.equal(SAI[k], old[k], k);
  same(SAI.saiTask_(), fn(old, 'saiTask_')());
  // every error text of saiInsight_, word for word (and Code.gs's sign-in line in index.ts)
  const all = GS('SalesAI.gs'), gs = all.slice(all.indexOf('function saiInsight_'), all.indexOf('function saiTest')), ts = SRC('insight.ts');
  const texts = [...gs.matchAll(/error: '((?:[^'\\]|\\.)*)'/g)].map(m => m[1]!);
  assert.ok(texts.length >= 9, String(texts.length));
  for (const t of new Set(texts)) assert.ok(ts.includes("'" + t + "'"), 'missing error text: ' + t);
  assert.ok(SRC('index.ts').includes("'Sign in again — the backend could not confirm who you are (' + c.who?.why + ').'"));
  assert.match(GS('Code.gs'), /if \(p\.ai === 'sales_insight'\) return json_\(who\.email \? saiInsight_\(p, who\) : \{ ok: false, error: 'Sign in again — the backend could not confirm who you are \(' \+ who\.why \+ '\)\.' \}\);/);
  // the facts check and the numbers check, against the old functions, on awkward input
  const good = facts('Nov 15-21');
  const inputs: unknown[] = [null, 'text', 7, {}, good, { ...good, brand: 'Ridhi + CPC', changePct: '—', topMoverShare: '1234%' },
    { ...good, brand: 'ridhi' }, { ...good, week: 'Nov 15-Dec 2' }, { ...good, week: 'Nov 15 - 21' }, { ...good, direction: 'up' },
    { ...good, change: '-$9,400.50' }, { ...good, change: '−$9,400' }, { ...good, changePct: '12%' }, { ...good, everythingElse: 5 },
    { ...good, movers: [...good.movers, ...Array.from({ length: 9 }, (_, i) => ({ name: '  Mover\n ' + i + ' '.repeat(80) + 'x', change: '+$' + i, driver: '' }))] },
    { ...good, movers: [{ name: 'x', change: '9400' }, null, { change: '$1', changePct: '5', driver: 'd'.repeat(200) }] }, { ...good, movers: 'nope' }];
  for (const f of inputs) same(SAI.saiFacts_(copy(f) as never), copy(fn(old, 'saiFacts_')(copy(f))));
  for (const t of ['Revenue fell $9,400 (−12.3%).', 'From 16-22 Nov: 1,234.5 and .5 and 007', '', '   ', null, 'no numbers', 'x 1e5 2,000,000.25'])
    same(SAI.saiNums_(t), copy(fn(old, 'saiNums_')(t)));
  const cleaned = SAI.saiFacts_(good as never);
  for (const t of ['Revenue fell $9,400, or 12.3%; the napkins (Set of 4) explain 41%.', 'Revenue fell $9,401.', '', 'Nothing moved.', 'On Nov 23, 0 units.'])
    assert.equal(SAI.saiNumbersOk_(t, cleaned), fn(old, 'saiNumbersOk_')(t, fn(old, 'saiFacts_')(copy(good))), t);
});

test('lads:put / lads:drop copy SalesLive.gs: every error text word for word', () => {
  const gs = GS('SalesLive.gs'), body = gs.slice(gs.indexOf('function liveAdsPut_'), gs.indexOf('function liveMonthsPublish_'));
  const texts = [...body.matchAll(/error: '((?:[^'\\]|\\.)*)'/g)].map(m => m[1]!);
  assert.deepEqual(texts, ['Pick Ridhi or CPC before uploading.', 'Ad type must be sp, sd or sb.', 'No months in the upload.', 'Nothing uploaded for that month.']);
  for (const t of texts) assert.ok(SRC('uploads.ts').includes("'" + t + "'"), t);
});

/* ================================ lads:put / lads:drop: the old code and the new, side by side ================================ */

const row = (asin: unknown, sku?: unknown, ...n: unknown[]) => [asin, sku, ...n];
const ROWS_A = [row('b0abc12345xyz99', ' SKU-1 ', '12.345', 3, null, 'x', 7, 1e3), 'not a row', row('B0DEF'), row(null, null), row(' b0ghi ', 'S'.repeat(90), -1.005, 2.675, 1, 1, 1, 1)];
const ROWS_B = [row('B0JKL', 'SKU-2', 5, 10, 1, 1, 20, 300)];
const BIG = Array.from({ length: 6005 }, (_, i) => row('B0' + String(i).padStart(8, '0'), 'S' + i, i / 100, i, 1, 1, 2, 3));
const AMAZON_DAYS = { SP: { '2026-01-05': { sp: [1000, 20, 5.5, 30, 2] }, '2026-01-06': { sp: [9, 9, 9, 9, 9], u: { sp: 1 } } } };

test('lads:put / lads:drop answer and save exactly as SalesLive.gs: both brands, every ad type, days beside Amazon\'s own, replace, drop, errors, 6,000 rows, 60 files', async t => {
  clock = NOW;
  mock.timers.enable({ apis: ['Date'], now: NOW }); t.after(() => mock.timers.reset());
  const old = oldLads({ adsDay: AMAZON_DAYS });
  const docs = new MemoryCacheDocStore();
  await docs.write('main', 'adsDay', copy(AMAZON_DAYS));
  const s = await salesServer({ docs });
  const steps: ['put' | 'drop', Record<string, unknown>][] = [
    ['put', {}],                                                                   // missing everything
    ['put', { brand: 'cpc', kind: 'XX', months: { '2026-01': ROWS_B } }],         // a wrong ad type
    ['put', { brand: 'SP', kind: 'SD' }],                                          // no months
    ['put', { brand: 'SP', months: { '2026-1': ROWS_B, junk: ROWS_B } }],          // no month in the right form
    ['put', { brand: 'Ridhi', months: { '2026-01': ROWS_B } }],                    // the brand as the page names it: refused
    ['put', { brand: 'sp', file: 'Sponsored Products Advertised product report.csv', months: { '2026-02': ROWS_A, '2026-01': ROWS_B, '2026-13': 'nope' },
      days: { '2026-01-05': [1, 2, 3, 4, 5, 6], '2026-01-06': [7, 8, 9, 10, 11, 12], '2026-01-07': ['1.234', null, 3], bad: [1], '2026-02-01': 'x' } }],
    ['put', { brand: 'CPC', kind: 'sb', file: 'x'.repeat(200), months: { '2026-01': BIG } }],
    ['put', { brand: 'SP', kind: 'sd', months: { '2026-01': ROWS_A }, days: { '2026-01-05': [5, 5, 5, 5, 5, 5] } }],
    ['put', { brand: 'SP', kind: 'sp', months: { '2026-01': ROWS_A } }],          // the same month again: replaced
    ['drop', { brand: 'SP', kind: 'sp', month: '2026-02' }],
    ['drop', { brand: 'SP', kind: 'sp', month: '2026-02' }],                       // again: nothing there
    ['drop', { brand: 'cpc', kind: 'SB', month: '2026-01' }],                      // CPC's only type: the month goes
    ['drop', { brand: 'SP', kind: 'sp', month: '2026-01' }],                       // its uploaded days go, Amazon's stay
    ['drop', { brand: 'SP' }],                                                     // no kind, no month
    ['drop', {}],
  ];
  for (const [op, p] of steps) {
    tick(1000);
    const want = old.run(op, p);
    same(await s.post({ key: 'k', lads: op, ...p }), want);
  }
  same(await s.docs!.read('main', 'monthAds'), old.doc('monthAds'));
  same(await s.docs!.read('main', 'adsDay'), old.doc('adsDay'));
  const m = old.doc('monthAds') as { d: Record<string, Record<string, Record<string, unknown[] | undefined>>> };
  assert.equal(m.d.SP!['2026-01']!.sd!.length, 4, 'rows that are not lists are dropped');
  assert.equal(m.d.SP!['2026-01']!.sp, undefined);
  assert.deepEqual(old.doc('adsDay').SP['2026-01-05'], { sp: [1000, 20, 5.5, 30, 2], sd: [5, 5, 5, 5, 5], u: { sd: 1 } }, "Amazon's own sp day kept; the sd upload added");
  // 61 more uploads: the file list keeps the newest 60
  for (let i = 0; i < 61; i++) {
    tick(1000);
    const p = { brand: i % 2 ? 'SP' : 'CPC', kind: ['sp', 'sd', 'sb'][i % 3], file: 'f' + i, months: { '2025-12': ROWS_B } };
    same(await s.post({ key: 'k', lads: 'put', ...p }), old.run('put', p));
  }
  const mine = await s.docs!.read('main', 'monthAds') as { files: { name: string }[] };
  same(mine, old.doc('monthAds'));
  assert.equal(mine.files.length, 60);
  assert.equal(mine.files[0]!.name, 'f60');
  assert.equal(s.calls.length, 0, 'no Amazon request');
  await s.app.close();
});

/* ================================ ai:sales_insight: the old code and the new, side by side ================================ */

const MOVERS = [{ name: 'Test Napkins Set of 4', change: '−$3,850', changePct: '−62%', driver: 'out of stock — 0 FBA units as of 23 Nov; 3 days without a sale' },
  { name: 'Test Tablecloth', change: '+$1,200', changePct: '+18%', driver: 'price −10%' }];
function facts(week: string, o: Record<string, unknown> = {}) {
  return { brand: 'Ridhi', week, weekBefore: 'Nov 8-14', direction: 'fell', change: '$9,400', changePct: '−12.3%', topMoverShare: '41%', movers: MOVERS, everythingElse: '−$6,750', ...o };
}
const USAGE = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };   // $0.0002 on Haiku
const reply = (o: { summary?: unknown; text?: string; stop?: string; model?: string; usage?: unknown } = {}): ClaudeAnswer => ({ json: {
  id: 'msg_1', type: 'message', role: 'assistant', model: o.model ?? 'claude-haiku-5-5', stop_reason: o.stop ?? 'end_turn', usage: o.usage ?? USAGE,
  content: [{ type: 'text', text: o.text ?? JSON.stringify({ summary: o.summary }) }] } });
const GOOD = 'Revenue fell $9,400, or −12.3%; Test Napkins Set of 4 explains 41% of it (out of stock).';
/** The stand-in Claude: what it answers depends on the facts' week. */
function claude(r: ClaudeReq): ClaudeAnswer | undefined {
  const user = String(r.body.messages[0]?.content ?? '');
  const week = JSON.parse(user.slice(user.indexOf('FACTS: ') + 7)).week as string;
  switch (week) {
    case 'Nov 15-21': return reply({ summary: GOOD });
    case 'Nov 22-28': return reply({ summary: 'Revenue fell $99 this week.' });            // a number not in the facts
    case 'Nov 1-7': return { status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } };
    case 'Oct 25-31': return reply({ stop: 'refusal', text: '' });
    case 'Oct 18-24': return reply({ summary: '   ' });
    case 'Oct 11-17': return { status: 401, json: { error: { message: 'invalid x-api-key' } } };
    case 'Oct 4-10': return reply({ stop: 'max_tokens', text: '{"summary":"Revenue fe' });
    case 'Sep 27-Oct 3': return reply({ text: 'Here is the summary you wanted.' });
    case 'Sep 20-26': return { status: 500, text: 'oops' };
    case 'Sep 13-19': return { status: 400, json: { error: { message: 'messages: too long' } } };
    default: return undefined;
  }
}
const ask = (brand: string, week: string, f?: unknown) => ({ brand, week, ...(f === undefined ? {} : { facts: f }) });

/** Runs the same questions on the old code and the new backend; every answer must be the same. */
async function sideBySide(t: { after(fn: () => void): void }, setting: Record<string, string>, questions: (Record<string, unknown> | (() => Promise<void> | void))[],
  o: { who?: Writer } = {}) {
  clock = NOW;
  mock.timers.enable({ apis: ['Date'], now: NOW }); t.after(() => mock.timers.reset());
  const old = oldSai({ ...setting }, claude);
  const s = await salesServer({ env: setting, claude, writer: () => o.who ?? PAT });
  const answers: unknown[] = [];
  for (const q of questions) {
    if (typeof q === 'function') { await q.call({ old, s }); continue; }
    tick(1000);
    const want = old.ask(q, o.who ?? PAT);
    const got = await s.post({ key: 'k', idToken: 'tok', ai: 'sales_insight', ...q });
    same(got, want);
    answers.push(got);
  }
  same(s.claude.map(r => r.body), old.sent.map(r => r.body));             // the very same questions to Claude: prompt, model, schema
  same(s.claude.map(r => [r.url, r.headers['x-api-key'], r.headers['anthropic-version']]), old.sent.map(r => [r.url, r.headers['x-api-key'], r.headers['anthropic-version']]));
  assert.equal(s.calls.length, 0, 'no Amazon request');
  return { old, s, answers };
}

test('ai:sales_insight answers exactly as SalesAI.gs: errors, a summary, the kept week, other facts, every Claude failure, the number check, the 6-hour cache', async t => {
  const KEY = { CLAUDE_API_KEY: 'sk-test-NEVER-SHOWN' };
  const { s, answers } = await sideBySide(t, KEY, [
    ask('XX', '2026-11-15', facts('Nov 15-21')),                                   // brand
    ask('sp', '15-11-2026', facts('Nov 15-21')),                                   // week
    ask('SP', '2026-11-15'),                                                       // no facts (missing parameter)
    ask('SP', '2026-11-15', facts('Nov 15-21', { movers: [{ name: 'x', change: '9400' }] })),   // no usable mover
    ask('SP', '2026-11-15', facts('Nov 15-21')),                                   // a summary: one call
    ask('sp', '2026-11-15', facts('Nov 15-21')),                                   // the same facts: the kept text, free
    ask('SP', '2026-11-15', facts('Nov 15-21', { change: '$9,500' })),            // other facts, same week: no new call
    ask('CPC', '2026-11-15', facts('Nov 22-28', { brand: 'CPC' })),               // refused: a number not in the facts
    ask('ALL', '2026-11-01', facts('Nov 1-7', { brand: 'Ridhi + CPC' })),         // Claude busy (429, nothing used)
    ask('CPC', '2026-10-25', facts('Oct 25-31', { brand: 'CPC' })),               // Claude declined
    ask('SP', '2026-10-18', facts('Oct 18-24')),                                   // no summary
    ask('SP', '2026-10-11', facts('Oct 11-17')),                                   // the key not accepted
    ask('SP', '2026-10-04', facts('Oct 4-10')),                                    // cut off
    ask('SP', '2026-09-27', facts('Sep 27-Oct 3')),                                // not JSON
    ask('SP', '2026-09-20', facts('Sep 20-26')),                                   // Claude down
    ask('SP', '2026-09-13', facts('Sep 13-19')),                                   // another 400
    function (this: { old: ReturnType<typeof oldSai>; s: Awaited<ReturnType<typeof salesServer>> }) { delete this.old.props.SAI_KEEP; (this.s.aiSaved as MemoryAiSavedStore).rows.clear(); },   // the kept week gone…
    ask('SP', '2026-11-15', facts('Nov 15-21')),                                   // …the 6-hour cache still answers, free
  ]);
  const errs = answers.map(a => (a as { error?: string }).error ?? 'ok');
  assert.deepEqual(errs, ['brand must be SP, CPC or ALL', 'week must be the week\'s Sunday, yyyy-MM-dd', 'The movers sent are not in the expected form',
    'The movers sent are not in the expected form', 'ok', 'ok', 'This week was already summarised once — Sellora\'s own summary is shown for the new figures',
    'The AI summary named a number that is not in the movers — Sellora\'s own summary is shown', 'The AI is busy — try again in a minute',
    'The AI declined this one', 'The AI gave no summary', 'The AI key was not accepted — check CLAUDE_API_KEY', 'The AI answer was cut off — try again',
    'The AI did not answer in the expected form — try again', 'The AI service is down for a moment — try again', 'The AI request failed (400): messages: too long', 'ok']);
  same(answers[4], { ok: true, text: GOOD, model: 'claude-haiku-5-5', cached: false, costUsd: 0.0002, monthUsd: 0.0002, limitUsd: 50 });
  same(answers[6], { ok: false, error: 'This week was already summarised once — Sellora\'s own summary is shown for the new figures', kept: GOOD, monthUsd: 0.0002, limitUsd: 50 });
  assert.equal(s.claude.length, 10, 'one call each for the summary and the ten failures, none for the kept week or the cache');
  assert.equal(s.claude[0]!.body.system[0].text, SAI.SAI_SYSTEM);
  assert.equal(s.claude[0]!.body.model, 'claude-haiku-5-5');
  same(s.claude[0]!.body.output_config, { effort: 'low', format: { type: 'json_schema', schema: SAI.saiTask_().schema } });
  // the AI log: one row per Claude call + the refusal's own $0 row (Apps Script: a second "AI log" line), with who asked
  const rows = (s.aiCalls as MemoryAiCallStore).rows;
  assert.equal(rows.length, 11);
  same(rows.slice(0, 3).map(r => [r.route, r.brand, r.user_email, r.who, r.usd, r.ok, r.note]), [
    ['sales_insight SP', 'SP', 'pat@ridhi.test', 'pat@ridhi.test', 0.0002, true, 'ok'],
    ['sales_insight CPC', 'CPC', 'pat@ridhi.test', 'pat@ridhi.test', 0.0002, true, 'ok'],
    ['sales_insight CPC', 'CPC', 'pat@ridhi.test', 'pat@ridhi.test', 0, false, 'refused: a number not in the facts'],
  ]);
  same(rows[3]!.brand, 'ALL');
  for (const r of rows) assert.ok(!JSON.stringify(r).includes('NEVER-SHOWN'), 'the key is never in a row');
  same(await (s.aiSaved as MemoryAiSavedStore).all('sales_insight'), {});   // the kept week was removed above; the cache answer keeps nothing new
  await s.app.close();
});

test('ai:sales_insight: no CLAUDE_API_KEY → "AI not set up yet" (no call); the monthly limit is checked before calling; AI_MODEL_FAST names the model', async t => {
  const noKey = await sideBySide(t, {}, [ask('SP', '2026-11-15', facts('Nov 15-21')), ask('CPC', '2026-11-15', facts('Nov 15-21', { brand: 'CPC' }))]);
  same(noKey.answers, [{ ok: false, error: 'AI not set up yet' }, { ok: false, error: 'AI not set up yet' }]);
  assert.equal(noKey.s.claude.length, 0);
  await noKey.s.app.close();
  mock.timers.reset();
  const lim = await sideBySide(t, { CLAUDE_API_KEY: 'sk-test', AI_MONTH_LIMIT_USD: '0.0003', AI_MODEL_FAST: 'claude-haiku-5-5-20261101' }, [
    ask('SP', '2026-11-15', facts('Nov 15-21')),                                   // $0.0002 spent
    ask('CPC', '2026-11-15', facts('Nov 15-21', { brand: 'CPC' })),               // under the limit: $0.0004 spent
    ask('SP', '2026-11-08', facts('Nov 15-21')),                                   // at / over: no call
    ask('SP', '2026-11-15', facts('Nov 15-21')),                                   // the kept week is still answered (free)
  ]);
  same(lim.answers.map(a => [(a as { error?: string }).error ?? 'ok', (a as { monthUsd: number }).monthUsd]),
    [['ok', 0.0002], ['ok', 0.0004], ['Monthly AI limit reached', 0.0004], ['ok', 0.0004]]);
  assert.equal(lim.s.claude.length, 2);
  assert.equal(lim.s.claude[0]!.body.model, 'claude-haiku-5-5-20261101');
  await lim.s.app.close();
});

test('ai:sales_insight keeps only the newest 12 brand-weeks, as SAI_KEEP did (the oldest goes first)', async t => {
  const weeks = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 8, 6 + 7 * i)).toISOString().slice(0, 10));
  const { old, s } = await sideBySide(t, { CLAUDE_API_KEY: 'sk-test' }, [
    ...weeks.map(w => ask('SP', w, facts('Nov 15-21'))),
    ask('CPC', weeks[0]!, facts('Nov 15-21', { brand: 'CPC' })),
    ask('SP', weeks[13]!, facts('Nov 15-21')),                                    // the newest again: kept, free
  ]);
  const mine = await (s.aiSaved as MemoryAiSavedStore).all('sales_insight');
  const theirs = JSON.parse(old.props.SAI_KEEP!) as Record<string, { h: string; text: string; model: string }>;
  assert.deepEqual(Object.keys(mine).sort(), Object.keys(theirs).sort());
  assert.equal(Object.keys(mine).length, 12);
  assert.ok(!('SP|' + weeks[2] in mine) && 'SP|' + weeks[3] in mine && 'CPC|' + weeks[0] in mine);
  for (const k of Object.keys(theirs)) same([(mine[k] as typeof theirs[string]).h, (mine[k] as typeof theirs[string]).text], [theirs[k]!.h, theirs[k]!.text]);
  await s.app.close();
});

/* ================================ the door, as Code.gs's doPost ================================ */

const BODIES: Record<string, Record<string, unknown>> = {
  'lads:put': { lads: 'put', brand: 'SP', kind: 'sp', months: { '2026-01': ROWS_B } },
  'lads:drop': { lads: 'drop', brand: 'CPC', kind: 'sb', month: '2026-01' },
  'ai:sales_insight': { ai: 'sales_insight', brand: 'SP', week: '2026-11-15', facts: facts('Nov 15-21') },
};

test('the door: a wrong WRITE_KEY → "Unauthorized."; REQUIRE_SIGNIN=1 with nobody signed in → refused; AUTH_PROVIDER=none → saving is off — for all three, and nothing is saved or asked', async () => {
  const cases: [Record<string, string>, Writer | null, string, string][] = [
    [{ WRITE_KEY: 'wk' }, PAT, 'k', 'Unauthorized.'],                                         // the read key no longer opens a POST
    [{ WRITE_KEY: 'wk' }, PAT, '', 'Unauthorized.'],
    [{ REQUIRE_SIGNIN: '1' }, null, 'k', 'Sign in again before saving — the backend could not confirm who you are (no token sent).'],
    [{ REQUIRE_SIGNIN: '1', WRITE_KEY: 'wk' }, { why: 'token not accepted (400)' }, 'wk', 'Sign in again before saving — the backend could not confirm who you are (token not accepted (400)).'],
    [{ AUTH_PROVIDER: 'none' }, PAT, 'k', SAVING_OFF],
  ];
  for (const [env, who, key, error] of cases) {
    const s = await salesServer({ env: { CLAUDE_API_KEY: 'sk-test', ...env }, claude, ...(who ? { writer: () => who } : {}) });
    for (const body of Object.values(BODIES)) same(await s.post({ key, idToken: who ? 'tok' : '', ...body }), { ok: false, error });
    assert.equal((await s.docs!.list()).length, 0, 'nothing saved');
    assert.equal(s.claude.length + s.calls.length, 0, 'nobody asked');
    await s.app.close();
  }
  // with the right key and a signed-in person, all three reach their route
  const s = await salesServer({ env: { CLAUDE_API_KEY: 'sk-test', WRITE_KEY: 'wk', REQUIRE_SIGNIN: '1' }, claude, writer: () => PAT });
  same((await s.post({ key: 'wk', idToken: 'tok', ...BODIES['lads:put'] })).ok, true);
  same(await s.post({ key: 'wk', idToken: 'tok', ...BODIES['lads:drop'] }), { ok: false, error: 'Nothing uploaded for that month.' });
  same((await s.post({ key: ' wk ', idToken: 'tok', ...BODIES['ai:sales_insight'] })).ok, true);   // the key is trimmed, as Code.gs does
  await s.app.close();
});

test('the page\'s upload as live-yoy.js sends it (the READ key, no sign-in token): saved while WRITE_KEY is unset and REQUIRE_SIGNIN is not 1 — kept as Code.gs; ai:sales_insight still needs a signed-in person', async () => {
  const s = await salesServer({ env: { CLAUDE_API_KEY: 'sk-test' }, claude });                       // nobody signed in
  same(await s.post({ key: 'k', ...BODIES['lads:put'] }), { ok: true, brand: 'SP', kind: 'sp', months: ['2026-01'], days: 0 });
  same(await s.post({ key: 'k', ...BODIES['lads:drop'], brand: 'SP', kind: 'sp' }), { ok: true });
  same(await s.post({ key: 'k', ...BODIES['ai:sales_insight'] }), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  assert.equal(s.claude.length, 0, 'the Claude budget is never spent without a signed-in person');
  await s.app.close();
});

/* ================================ no database, a failing store ================================ */

test('no database: lads:* say which settings are missing; ai:sales_insight says the AI log is not set up (before any call); a failing cache write is the answer', async () => {
  const s = await salesServer({ docs: null, aiCalls: null, aiSaved: null, env: { CLAUDE_API_KEY: 'sk-test' }, claude, writer: () => PAT });
  same(await s.post({ key: 'k', ...BODIES['lads:put'] }), { ok: false, error: 'The cache (sellora.cache_doc) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' });
  same(await s.post({ key: 'k', ...BODIES['lads:drop'] }), { ok: false, error: 'Nothing uploaded for that month.' });   // nothing to drop: nothing is written
  same(await s.post({ key: 'k', idToken: 'tok', ...BODIES['ai:sales_insight'] }),
    { ok: false, error: 'The AI summary failed: the AI log (sellora.ai_calls) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  assert.equal(s.claude.length, 0);
  await s.app.close();
  // the AI log there, the kept answers not: Claude answered (and it is logged), then keeping it fails — the answer says so
  const t2 = await salesServer({ aiSaved: null, env: { CLAUDE_API_KEY: 'sk-test' }, claude, writer: () => PAT });
  same(await t2.post({ key: 'k', idToken: 'tok', ...BODIES['ai:sales_insight'] }),
    { ok: false, error: 'The AI summary failed: the kept AI answers (sellora.ai_saved) are not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  assert.equal((t2.aiCalls as MemoryAiCallStore).rows.length, 1, 'what Claude used is still counted');
  await t2.app.close();
  // a cache write that fails
  const broken = new MemoryCacheDocStore();
  broken.write = async () => { throw new Error('cache_doc write: the database is down'); };
  const t3 = await salesServer({ docs: broken });
  same(await t3.post({ key: 'k', ...BODIES['lads:put'] }), { ok: false, error: 'cache_doc write: the database is down' });
  await t3.app.close();
});

/* ================================ parity: the POST examples ================================ */

test('parity batch 9: 2 examples per route, sent only with PARITY_POST=1, each refused before anything is saved; the paid one only with PARITY_AI=1 too; by hand a POST is never sent', async () => {
  const { EXAMPLES, BATCHES, PAID, runnable, bodyFor, IGNORE } = await import('../../tools/parity.ts');
  const routes = ['POST lads:put', 'POST lads:drop', 'POST ai:sales_insight'];
  assert.deepEqual(BATCHES['batch-9'], routes);
  for (const r of routes) assert.equal(EXAMPLES[r]?.length, 2, r);
  for (const r of routes) assert.deepEqual(runnable(r, {}), [], r + ': nothing without PARITY_POST=1');
  assert.deepEqual(runnable('POST lads:put', { PARITY_POST: '1' }).map(x => x.index), [0, 1]);
  assert.deepEqual(runnable('POST ai:sales_insight', { PARITY_POST: '1' }).map(x => x.index), [0]);
  assert.deepEqual(runnable('POST ai:sales_insight', { PARITY_AI: '1' }).map(x => x.index), [], 'PARITY_AI alone sends no POST');
  assert.deepEqual(runnable('POST ai:sales_insight', { PARITY_POST: '1', PARITY_AI: '1' }).map(x => x.index), [0, 1]);
  assert.deepEqual(PAID['POST ai:sales_insight'], [1]);
  assert.deepEqual(IGNORE['POST ai:sales_insight'], ['text', 'model', 'cached', 'costUsd', 'monthUsd', 'limitUsd']);
  // every free example is refused before anything is saved or asked — checked on the OLD code and on this backend
  const old = oldLads();
  const s = await salesServer({ env: { CLAUDE_API_KEY: 'sk-test' }, claude, writer: () => PAT });
  for (const r of routes) for (const { words, index } of runnable(r, { PARITY_POST: '1' })) {
    const body = bodyFor(r, words);
    const got = await s.post({ key: 'k', idToken: 'tok', ...body });
    assert.equal(got.ok, false, r + ' #' + index);
    if (r !== 'POST ai:sales_insight') same(got, old.run(r === 'POST lads:put' ? 'put' : 'drop', body));
  }
  assert.equal((await s.docs!.list()).length + s.claude.length + s.calls.length, 0, 'nothing saved, nothing asked');
  assert.equal(old.sheets.size, 0, 'Apps Script would save nothing either');
  // the paid one is saiTest's made-up week, word for word
  const paid = bodyFor('POST ai:sales_insight', EXAMPLES['POST ai:sales_insight']![1]!);
  assert.equal(paid.week, '2000-01-02');
  const saiTest = GS('SalesAI.gs').match(/function saiTest\(\) \{\r?\n {2}var facts = (\{[\s\S]*?\});\r?\n/)![1]!;
  same(paid.facts, vm.runInNewContext('(' + saiTest + ')'));
  await s.app.close();
});

function listen(srv: Server): Promise<number> {
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res((srv.address() as { port: number }).port)));
}

test('parity end to end: --examples batch-9 with PARITY_POST=1 sends the POSTs (WRITE_KEY) to both sides → "Same answer."; without it nothing is sent', async () => {
  // a stand-in Apps Script: Code.gs's doPost in short (WRITE_KEY, the sign-in line) around the OLD SalesLive.gs functions
  const old = oldLads();
  const posts: Record<string, unknown>[] = [];
  const fakeAppsScript = createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += String(c); });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method !== 'POST') return res.end(JSON.stringify({ ok: false, error: 'GET?' }));
      const p = JSON.parse(raw) as Record<string, unknown>;
      posts.push(p);
      if (String(p.key ?? '').trim() !== 'wk') return res.end(JSON.stringify({ ok: false, error: 'Unauthorized.' }));
      if (p.lads === 'put' || p.lads === 'drop') return res.end(JSON.stringify(old.run(p.lads, p)));
      if (p.ai === 'sales_insight') return res.end(JSON.stringify({ ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' }));
      res.end(JSON.stringify({ ok: false, error: 'Unknown POST action.' }));
    });
  });
  const oldPort = await listen(fakeAppsScript);
  const app = await buildServer(loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', WRITE_KEY: 'wk', DATA_PROVIDER: 'memory' }), { writerOf: async () => ({ why: 'no token sent' }) });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const newPort = (app.server.address() as { port: number }).port;
  const TOOL = join(HERE, '..', '..', 'tools', 'parity.ts');
  const base: Record<string, string | undefined> = { ...process.env, APPS_SCRIPT_URL: `http://127.0.0.1:${oldPort}/exec`, PARITY_NEW_URL: `http://127.0.0.1:${newPort}/exec`, API_KEY: 'k', WRITE_KEY: 'wk' };
  delete base.PARITY_POST; delete base.PARITY_AI; delete base.PARITY_ID_TOKEN;
  const run = (env: Record<string, string | undefined>, ...a: string[]) => new Promise<{ status: number | null; out: string }>(res => {
    const p = spawn(process.execPath, [TOOL, ...a], { env });
    let out = '';
    p.stdout.on('data', d => { out += String(d); });
    p.stderr.on('data', d => { out += String(d); });
    p.on('close', status => res({ status, out }));
  });
  try {
    const off = await run(base, '--examples', 'batch-9');
    assert.match(off.out, /Skipped POST lads:put: a POST \(each example is refused before anything is saved\) — set PARITY_POST=1 to send it/);
    assert.equal(posts.length, 0, 'nothing sent without PARITY_POST=1');
    const on = await run({ ...base, PARITY_POST: '1' }, '--examples', 'batch-9');
    assert.equal(on.status, 0, on.out);
    assert.equal((on.out.match(/Same answer\./g) ?? []).length, 5, on.out);
    assert.match(on.out, /Skipped POST ai:sales_insight example 2: it calls Claude \(costs money\) — set PARITY_AI=1 to run it/);
    assert.match(on.out, /PARITY_ID_TOKEN is not set/);
    assert.equal(posts.length, 5);
    for (const p of posts) { assert.equal(p.key, 'wk', 'the write key'); assert.ok(!('idToken' in p)); }
    assert.ok(!on.out.includes('wk'), 'the key is never printed');
    const byHand = await run({ ...base, PARITY_POST: '1' }, 'POST lads:put', 'brand=SP');
    assert.equal(byHand.status, 2);
    assert.match(byHand.out, /POST routes change things — parity never sends them\./);
    assert.equal(posts.length, 5);
  } finally {
    await app.close();
    fakeAppsScript.close();
  }
});
