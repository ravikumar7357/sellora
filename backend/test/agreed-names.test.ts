/* The names the rules allow in MIRROR_SKIP (modules/ads/timers/agreed-names.ts), which `sellora health` on the server asks for: every one is named in
 * CLAUDE.md rule 4, once. A new timer is among them by itself, so its pull request has to name its caches in rule 4 too. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AGREED_NAMES, NOT_YET, outsideRules } from '../src/modules/ads/timers/agreed-names.ts';
import { ADS_TIMERS } from '../src/modules/ads/timers/jobs.ts';
import { LISTING_FROM_AMAZON } from '../src/modules/listing/timers/from-amazon.ts';
import { PPC_FROM_AMAZON, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { SALES_FROM_AMAZON } from '../src/modules/ads/timers/sales-from-amazon.ts';

const ROOT = new URL('../../', import.meta.url);

test('every allowed name is named in CLAUDE.md rule 4, once; the listing, sales and ads lists are among them', () => {
  const rule = readFileSync(new URL('CLAUDE.md', ROOT), 'utf8').match(/^4\. [\s\S]*?(?=^5\. )/m)![0];
  for (const n of AGREED_NAMES) if (!LISTING_FROM_AMAZON.includes(n)) assert.ok(rule.includes('`' + n + '`'), 'CLAUDE.md rule 4 names ' + n);
  assert.match(rule, /names the six listing caches/);
  assert.equal(new Set(AGREED_NAMES).size, AGREED_NAMES.length, 'no name twice');
  assert.deepEqual(outsideRules([...LISTING_FROM_AMAZON, ...SALES_FROM_AMAZON, ...PPC_FROM_AMAZON]), []);
  for (const n of NOT_YET) assert.ok(ADS_TIMERS.some(t => t.name === n), n + ' is a timer');
});

test('no warning for the line docs/fill-listing.md gives; a cache of a timer that may not run here yet, or a typo, is named', () => {
  assert.deepEqual(outsideRules(ppcMirrorSkipLine(3).slice('MIRROR_SKIP='.length).split(',')), []);
  assert.deepEqual(outsideRules(['matchBiz', 'adsDay', 'ads', 'matchBizz', 'weekSaved']), ['adsDay', 'ads', 'matchBizz']);
  for (const t of ADS_TIMERS) assert.equal(outsideRules(t.writes).length > 0, NOT_YET.includes(t.name), t.name);
  assert.deepEqual(outsideRules([]), []);
});

test('the server\'s health command asks for this very file', () => {
  const asked = readFileSync(new URL('infra/server/sellora', ROOT), 'utf8').match(/import\("\/app\/dist\/([^"]+)\.js"\)\.then\(m => m\.outsideRules\(skip\)/);
  assert.ok(asked);
  assert.ok(existsSync(new URL('backend/src/' + asked[1] + '.ts', ROOT)), asked[1]);
});
