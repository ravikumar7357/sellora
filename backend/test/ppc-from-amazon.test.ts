/* PPC from Amazon (21 Dec 2026, Vishesh; docs/fill-listing.md "PPC from Amazon, one timer at a time", CLAUDE.md rules 4 and
 * 12): ent, match (matchAds since the 13c split) and dec write only PPC caches, so each goes live on the test server on its
 * own once its caches are in MIRROR_SKIP, one step a day; the nightly, v2 and live keep their ads caches mirrored. Nothing
 * is switched on in code: this checks the steps, the lines the doc gives, the parity groups and what the scheduler plans.
 * Stand-ins only (test/ads-13-standin.ts): no real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { DEC_TIMER, ENT_TIMER, MATCH_BIZ_TIMER, MATCH_TIMER, NIGHTLY_TIMER, V2_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { DEC_JOBS } from '../src/modules/ads/timers/dec.ts';
import { MATCH_ADS_PART } from '../src/modules/ads/timers/match.ts';
import { PPC_FROM_AMAZON, PPC_STEPS, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { SALES_FROM_AMAZON } from '../src/modules/ads/timers/sales-from-amazon.ts';
import { LISTING_FROM_AMAZON } from '../src/modules/listing/timers/from-amazon.ts';
import { LIVE_TIMER } from '../src/modules/sales/timers/job.ts';
import { SIDE_BATCHES } from '../../tools/parity.ts';
import { same } from './ads-standin.ts';
import { Amazon13, T0, timers13 } from './ads-13-standin.ts';

const skipOf = (line: string) => line.slice('MIRROR_SKIP='.length).split(',');
const DEC_NAMES = ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'];

test('the three steps: ent, then match (matchAds), then dec; only PPC caches, none shared with a sales or listing timer', () => {
  same(PPC_STEPS.map(s => s.timer.name), ['ent', 'match', 'dec']);
  same(PPC_STEPS.map(s => [...s.caches]), [['adEntities'], ['matchAds'], DEC_NAMES]);
  same(PPC_STEPS.map(s => s.caches), [ENT_TIMER.writes, MATCH_TIMER.writes, DEC_TIMER.writes]);
  same([...MATCH_ADS_PART.caches], ['matchAds']);
  same(Object.keys(DEC_JOBS), DEC_NAMES);
  same(PPC_FROM_AMAZON, ['adEntities', 'matchAds', ...DEC_NAMES]);
  // none of them is a sales cache, a listing cache, or a cache the nightly, v2, live or matchbiz write
  const others = new Set([...SALES_FROM_AMAZON, ...LISTING_FROM_AMAZON, ...NIGHTLY_TIMER.writes, ...V2_TIMER.writes, ...LIVE_TIMER.writes,
    ...MATCH_BIZ_TIMER.writes]);
  same(PPC_FROM_AMAZON.filter(n => others.has(n)), []);
  // each step's timer needs no other timer live first
  for (const s of PPC_STEPS) same([s.timer.name, s.timer.waiting([])], [s.timer.name, []]);
});

test('the lines: each step adds only its own names to the end; with each line only that step\'s timer (and those before) goes live', () => {
  const base = 'MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz';
  same(ppcMirrorSkipLine(0), base);
  same(ppcMirrorSkipLine(1), base + ',adEntities');
  same(ppcMirrorSkipLine(2), base + ',adEntities,matchAds');
  same(ppcMirrorSkipLine(3), base + ',adEntities,matchAds,' + DEC_NAMES.join(','));
  const liveWith = (line: string) => [ENT_TIMER, MATCH_TIMER, DEC_TIMER, NIGHTLY_TIMER, V2_TIMER, LIVE_TIMER]
    .filter(t => liveCheck(t.writes, skipOf(line), t.waiting(skipOf(line))).live).map(t => t.name);
  same(liveWith(ppcMirrorSkipLine(0)), []);
  same(liveWith(ppcMirrorSkipLine(1)), ['ent']);
  same(liveWith(ppcMirrorSkipLine(2)), ['ent', 'match']);
  same(liveWith(ppcMirrorSkipLine(3)), ['ent', 'match', 'dec']);
  // dec needs all six: five of them keep it waiting
  same(liveCheck(DEC_TIMER.writes, [...skipOf(ppcMirrorSkipLine(2)), ...DEC_NAMES.slice(0, 5)]).missing, ['plcRecent']);
});

test('docs/fill-listing.md gives each line and parity group; CLAUDE.md rules 4 and 12 name the PPC steps; the runbook names the groups', () => {
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  for (const n of [1, 2, 3]) assert.ok(doc.includes(ppcMirrorSkipLine(n)), 'fill-listing names the line after step ' + n);
  for (const s of PPC_STEPS) {
    assert.ok(doc.includes('--side ' + s.parity), 'fill-listing names ' + s.parity);
    assert.ok(doc.includes(s.sideRun), 'fill-listing names ' + s.sideRun);
  }
  const rules = readFileSync(new URL('../../CLAUDE.md', import.meta.url), 'utf8');
  assert.match(rules, /"PPC from Amazon"/);
  for (const n of PPC_FROM_AMAZON) assert.ok(rules.includes('`' + n + '`'), 'CLAUDE.md names ' + n);
  const runbook = readFileSync(new URL('../../docs/runbook.md', import.meta.url), 'utf8');
  for (const s of PPC_STEPS) assert.ok(runbook.includes('--side ' + s.parity), 'the runbook names ' + s.parity);
});

test('parity: one side group per step, holding exactly that step\'s caches; the old joint groups stay as they were', () => {
  for (const s of PPC_STEPS) same([s.parity, SIDE_BATCHES[s.parity]], [s.parity, [...s.caches]]);
  same(SIDE_BATCHES['batch-13d'], ['adEntities', ...DEC_NAMES]);
  same(SIDE_BATCHES['batch-13c'], ['matchBiz', 'matchAds']);
});

test('the scheduler (TIMERS = 1): each line plans only the timers whose caches it names; the nightly, v2 and live are never planned', async () => {
  const plannedWith = (line: string) => {
    const skip = skipOf(line).join(',');
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip.split(','),
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'matchbiz', 'ent', 'dec', 'live'].includes(k));
  };
  same(plannedWith(ppcMirrorSkipLine(0)), ['matchbiz']);
  same(plannedWith(ppcMirrorSkipLine(1)), ['matchbiz', 'ent']);
  same(plannedWith(ppcMirrorSkipLine(2)), ['match', 'matchbiz', 'ent']);
  same(plannedWith(ppcMirrorSkipLine(3)), ['match', 'matchbiz', 'ent', 'dec']);
});
