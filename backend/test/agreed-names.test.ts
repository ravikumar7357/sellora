/* The names the rules allow in MIRROR_SKIP (modules/ads/timers/agreed-names.ts), which `sellora health` on the server asks for: every one is named in
 * CLAUDE.md rule 4, is written by a timer that writes nothing else, and is there once. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AGREED_NAMES, outsideRules } from '../src/modules/ads/timers/agreed-names.ts';
import { AD_IDS_TIMER, AD_PRODUCTS_TIMER, BUDGETS_TIMER, CHANGES_TIMER, DEC_TIMER, ENT_TIMER, MATCH_BIZ_TIMER, MATCH_TIMER, NIGHTLY_TIMER, PERIODS_TIMER, TODAY_TIMER, V2_TIMER,
  WEEK_SAVE_TIMER, WINDOWS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { LIVE_TIMER } from '../src/modules/sales/timers/job.ts';
import { LISTING_FROM_AMAZON } from '../src/modules/listing/timers/from-amazon.ts';
import { ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';

const ROOT = new URL('../../', import.meta.url);

test('every allowed name is named in CLAUDE.md rule 4, once; every timer that may go live has all its caches among them', () => {
  const rule = readFileSync(new URL('CLAUDE.md', ROOT), 'utf8').match(/^4\. [\s\S]*?(?=^5\. )/m)![0];
  for (const n of AGREED_NAMES) if (!LISTING_FROM_AMAZON.includes(n)) assert.ok(rule.includes('`' + n + '`'), 'rule 4 names ' + n);
  assert.match(rule, /names the six listing caches/);
  assert.equal(new Set(AGREED_NAMES).size, AGREED_NAMES.length, 'no name twice');
  for (const t of [MATCH_BIZ_TIMER, ENT_TIMER, MATCH_TIMER, DEC_TIMER, WINDOWS_TIMER, PERIODS_TIMER, BUDGETS_TIMER, CHANGES_TIMER, AD_IDS_TIMER, AD_PRODUCTS_TIMER, TODAY_TIMER, WEEK_SAVE_TIMER]) {
    assert.deepEqual(outsideRules(t.writes), [], t.name);
  }
});

test('no warning for the lines docs/fill-listing.md gives; a cache of a timer that still waits for its split, or a typo, is named', () => {
  assert.deepEqual(outsideRules(ppcMirrorSkipLine(3).slice('MIRROR_SKIP='.length).split(',')), []);
  assert.deepEqual(outsideRules(['matchBiz', 'adsDay', 'ads', 'matchBizz', 'weekSaved']), ['adsDay', 'ads', 'matchBizz']);
  for (const t of [NIGHTLY_TIMER, V2_TIMER, LIVE_TIMER]) assert.notDeepEqual(outsideRules(t.writes), [], t.name + ' writes ads caches the mirror still copies');
  assert.deepEqual(outsideRules([]), []);
});

test('the server\'s health command asks for this very file', () => {
  const asked = readFileSync(new URL('infra/server/sellora', ROOT), 'utf8').match(/import\("\/app\/dist\/([^"]+)\.js"\)\.then\(m => m\.outsideRules\(skip\)/);
  assert.ok(asked);
  assert.ok(existsSync(new URL('backend/src/' + asked[1] + '.ts', ROOT)), asked[1]);
});
