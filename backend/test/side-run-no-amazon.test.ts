/* core/jobs/side-run.ts, noAmazon (additive, after batch 12d): a refused side run says "a side run now would share Amazon's
 * limits with it" — EXCEPT for a timer that makes no Amazon call (style: Claude only). Every other timer's text is word for
 * word what it was. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSideRun } from '../src/core/jobs/side-run.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS } from '../src/modules/ads/timers/jobs.ts';
import { Clock } from './ads-13-standin.ts';
import { Amazon12v, IST, timers12v } from './listing-12v-standin.ts';

const notDone = async () => ({ done: false, why: 'Apps Script\'s pass is not done yet' });

test('the gate: without noAmazon the refusal is word for word the old one; with noAmazon the Amazon sentence is left out, the rest the same', async () => {
  same(await openSideRun({ leases: null, appsScriptDone: notDone }),
    { ok: false, why: 'Apps Script\'s pass is not done yet — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.' });
  same(await openSideRun({ leases: null, appsScriptDone: notDone, noAmazon: false }),
    { ok: false, why: 'Apps Script\'s pass is not done yet — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.' });
  same(await openSideRun({ leases: null, appsScriptDone: notDone, noAmazon: true }),
    { ok: false, why: 'Apps Script\'s pass is not done yet. Try again once it is done, or add --force.' });
  const err = await openSideRun({ leases: null, appsScriptDone: async () => { throw new Error('down'); }, noAmazon: true });
  same(err, { ok: false, why: 'could not ask Apps Script: down. Try again once it is done, or add --force.' });
});

test('the timers: only nightlysales, today, weeksave, figures, admonths and style say they use no Amazon; by hand, kws\'s refusal keeps the Amazon sentence and style\'s leaves it out', async () => {
  same(ADS_TIMERS.filter(t => t.noAmazon).map(t => t.name), ['nightlysales', 'today', 'weeksave', 'figures', 'admonths', 'style']);
  const amazon = new Amazon12v();
  amazon.kwsStatus = { ok: true, running: true, asked: 0, progress: { done: 2, of: 7, by: 'weekly' } };
  amazon.styleGet = { ok: true, style: { guides: {} }, learning: { run: 1, at: IST('10:00') - 60_000, done: 1, of: 4, finished: false, stopped: '', costUsd: 0.12 } };
  const t = timers12v({ clock: new Clock(IST('10:00')), amazon, env: { CLAUDE_API_KEY: 'sk-test' } });
  const last = async (name: string) => { const out: string[] = []; await adsByHand(t.services, [name], { out: l => { out.push(l); } }, { now: t.clock.now }); return out.at(-1); };
  same(await last('kws'), 'Refused: Apps Script\'s keyword scout is running (2 of 7 product types, weekly) — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.');
  same(await last('style'), 'Refused: Apps Script\'s own house-style learning is running (1 of 4 product types, $0.12). Try again once it is done, or add --force.');
});

function same(actual: unknown, expected: unknown, msg?: string) { assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg); }
