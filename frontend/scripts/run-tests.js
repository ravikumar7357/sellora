#!/usr/bin/env node
/* RUN THE FRONTEND TESTS: every tests/*-test.js (the suites copied from Pricing-App, plus our own tests/sellora-*-test.js),
 * one Node process each, with a summary at the end.
 *
 *   node frontend/scripts/run-tests.js              all of them
 *   node frontend/scripts/run-tests.js listing      only files whose name contains "listing"
 *
 * KNOWN_FAILING: suites that ALSO FAIL ON Pricing-App ITSELF at the commit the copy was taken from — not something the copy
 * broke. They still run and their result is printed; they fail this run only if a DIFFERENT assertion fails than the one
 * listed (or the suite crashes). When a fix lands in Pricing-App and is synced, the suite passes and must be taken off
 * this list (the run says so).
 *
 * FLAKY: suites that fail SOMETIMES on Pricing-App too. They are run again, up to `tries` times in all; if they still fail
 * with only their `known` assertions, they count as known. A pass after a retry is printed "PASS (passed on try N)".
 * Fix them in ridhi-apps, then take them off. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');

const FRONT = path.join(__dirname, '..'), TESTS = path.join(FRONT, 'tests');

const FLAKY = {
  // fails on Pricing-App too, more often than not on ridhi-apps e23c2c7d (checked 7 Dec 2026): the warning "the saved
  // TABLECLOTH template is CPC's" does not always come when a RIDHI SKU is copied. A real Create Listing bug to fix in
  // ridhi-apps; until then, after 3 tries, these two assertions count as known.
  'create-step3-test.js': { tries: 3, known: ["copied a RIDHI SKU while only CPC's TABLECLOTH template is saved", '…step 1 says it too'] },
  // timing checks a slow computer can miss — on GitHub's runner always (7 Dec 2026), on a PC rarely: "every listing judged in
  // under 1 second", and two that wait only 30 ms for the background sync to start reading
  'listing-match-test.js': { tries: 3, known: ['4,400 listings: data ready from the saved copy', 'no ListingMatch data: the sync runs as before', 'ListingMatch older than 24 hours: the sync runs as before'] },
};

const KNOWN_FAILING = {
  // fails on Pricing-App too (checked 4 Dec 2026 on devA 3bde6360): the Dashboard is still offered to an account granted nothing
  'core-hash-test.js': ['an account granted nothing: no Dashboard either'],
  // fails on Pricing-App too (checked 4 Dec 2026 on devA 3bde6360): the bell shows Fix status sections next to My tasks
  'tasks-test.js': ['…but the bell shows, with the count of their task items', '…the panel: "My tasks" only (no Fix status sections)', 'mark as seen → one fewer'],
  // fails on Pricing-App too from 10 Dec 2026 on (checked on ridhi-apps f95debc8): the test's fixed 7-day window, 26 Nov–2 Dec,
  // is "settled" once it ends 8 or more days before today (page-kit.js), so it no longer says "calendar". The test needs a
  // window that moves with today: a fix for ridhi-apps.
  'xl-st-ng-plc-test.js': ['the window chips show their real days'],
};

const only = process.argv[2] || '';
const files = fs.readdirSync(TESTS).filter(f => f.endsWith('-test.js') && f.includes(only)).sort();
if (!files.length) { console.error('no test files match "' + only + '"'); process.exit(1); }
if (!fs.existsSync(path.join(FRONT, 'public', 'index.html'))) {
  console.error('public/index.html is missing — run: node frontend/scripts/assemble.js'); process.exit(1);
}

let bad = 0;
const rows = [];
for (const f of files) {
  const t0 = Date.now();
  const run = () => cp.spawnSync(process.execPath, [path.join(TESTS, f)], { cwd: FRONT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600000 });
  let r = run(), tries = 1;
  while (r.status !== 0 && tries < ((FLAKY[f] && FLAKY[f].tries) || 1)) { r = run(); tries++; }
  const out = (r.stdout || '') + (r.stderr || '');
  const failed = out.split(/\r?\n/).filter(l => /^\s*FAIL\b/.test(l)).map(l => l.replace(/^\s*FAIL\s+/, '').trim());
  const ms = Date.now() - t0;
  const known = KNOWN_FAILING[f] || (FLAKY[f] && FLAKY[f].known);
  let verdict;
  if (r.status === 0) verdict = KNOWN_FAILING[f] ? 'PASS (now passes — take it off KNOWN_FAILING)' : tries > 1 ? `PASS (passed on try ${tries})` : 'PASS';
  else if (known && failed.length && failed.every(l => known.some(k => l.startsWith(k)))) verdict = `KNOWN (${failed.length} assertion(s) that fail on Pricing-App too)`;
  else { verdict = 'FAIL'; bad++; }
  if (KNOWN_FAILING[f] && r.status === 0) bad++;   // a stale entry must be removed, so the list stays true (FLAKY ones may pass)
  rows.push(`${verdict.startsWith('PASS') ? 'ok  ' : verdict.startsWith('KNOWN') ? 'known' : 'FAIL'} ${f.padEnd(36)} ${String(ms).padStart(6)} ms  ${verdict.startsWith('PASS') && verdict !== 'PASS' ? verdict : verdict.startsWith('KNOWN') ? verdict : ''}`);
  if (verdict === 'FAIL') {
    console.log(`\n--- ${f} (exit ${r.status}${r.signal ? ', ' + r.signal : ''}) ---`);
    console.log((failed.length ? failed.map(l => '  FAIL ' + l) : out.split(/\r?\n/).slice(-15)).join('\n'));
    // on GitHub: each failed check also as an annotation on the run, which anyone can read (the log needs admin rights)
    const esc = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    if (process.env.GITHUB_ACTIONS) (failed.length ? failed : [`exit ${r.status}${r.signal ? ', ' + r.signal : ''}`]).slice(0, 8).forEach(l => console.log(`::error title=${f}::${esc(l)}`));
  }
}
console.log(rows.join('\n'));
const passed = rows.filter(r => r.startsWith('ok')).length, known = rows.filter(r => r.startsWith('known')).length;
console.log(`\n${files.length} suites: ${passed} passed, ${known} known (fail on Pricing-App too), ${bad} to look at`);
process.exit(bad ? 1 : 0);
