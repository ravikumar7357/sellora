/* 17 Dec 2026 (Vishesh): live:page — Live vs Last Year's figures (sellora.page_data) through this backend. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryLiveFiguresStore } from '../src/core/db/live-figures.ts';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { livePage } from '../src/modules/sales/live-figures.ts';
import { allRoutes } from '../src/modules/index.ts';

const ANSWER = (b: string) => ({ ok: true, day: '2026-12-17', daily: { [b]: { amazon: { '2026-12-16': [1000, 40, 30] } } }, ads: {}, hours: {} });

test('live:page — normal, both brands: page_data\'s answer as it is; the day and days passed on', async () => {
  const st = new MemoryLiveFiguresStore({ ...ANSWER('SP'), daily: { ...ANSWER('SP').daily, ...ANSWER('CPC').daily } });
  const r = await livePage(st, '2026-12-17', '10') as { ok: boolean; daily: Record<string, unknown> };
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.daily).sort(), ['CPC', 'SP']);
  assert.deepEqual(st.asked, [['2026-12-17', 10]]);
  await livePage(st, undefined, undefined);
  assert.deepEqual(st.asked[1], [null, 800], 'no day = today, no days = the full 800');
});

test('live:page — a short answer is kept for 60 s: many pages at once cost one database call; a long one is not kept', async () => {
  const st = new MemoryLiveFiguresStore(ANSWER('SP'));
  let now = 0;
  const cache = new ScriptCache(() => now);
  await livePage(st, '', '10', cache); await livePage(st, '', '10', cache);
  assert.equal(st.asked.length, 1);
  now += 61_000;
  await livePage(st, '', '10', cache);
  assert.equal(st.asked.length, 2);
  await livePage(st, '', '800', cache); await livePage(st, '', '800', cache);
  assert.equal(st.asked.length, 4);
});

test('live:page — empty, errors and missing or bad parameters', async () => {
  const st = new MemoryLiveFiguresStore(null);
  assert.deepEqual(await livePage(st, '', ''), { ok: false, error: 'page_data answered nothing.' });
  assert.equal(((await livePage(null, '', '')) as { ok: boolean }).ok, false);
  for (const bad of ['17-12-2026', '2026-13-01', 'today']) assert.match(String(((await livePage(st, bad, '')) as { error: string }).error), /yyyy-MM-dd/);
  for (const bad of ['0', '801', 'ten', '-3']) assert.match(String(((await livePage(st, '', bad)) as { error: string }).error), /1 to 800/);
  const broken = { pageData: async () => { throw new Error('page_data: permission denied'); } };
  await assert.rejects(livePage(broken, '', ''), /permission denied/);
});

test('live:page is a registered NEW route of the sales module', () => {
  const r = allRoutes().find(x => x.key === 'live:page');
  assert.ok(r); assert.equal(r!.module, 'sales'); assert.match(r!.replaces, /^NEW/);
});
