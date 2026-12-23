#!/usr/bin/env node
/* SIDE BRANCH ONLY, never merged: the Advertising suites with THE MACHINE'S OWN CLOCK set around midnight in California
 * (GitHub's runner; `date -s`, put right after each suite). --shard k/n as the real script. MODE below: new = with the one
 * clock of tests/sellora-test-clock.js, old = without it (as on main), to see which suites a midnight breaks. */
'use strict';
const path = require('path'), fs = require('fs'), cp = require('child_process');
const FRONT = path.join(__dirname, '..'), TESTS = path.join(FRONT, 'tests');
const MODE = 'new';
const S = { 'sellora-ads-builder-chrome': 130, 'sellora-ads-today-chrome': 45, 'sellora-ads-two-cards-chrome': 45, 'sellora-ads-controls-chrome': 140, 'sellora-ads-loading-chrome': 70, 'sellora-ads-clean-chrome': 95,
  'sellora-ads-look-chrome': 40, 'sellora-ads-overview-chrome': 32, 'sellora-ads-cards-chrome': 75, 'sellora-ads-speed-chrome': 60, 'sellora-ads-products-chrome': 60, 'sellora-budgets-chrome': 60, 'sellora-ads-figures-chrome': 15,
  'sellora-ads-pause-chrome': 20, 'sellora-target-acos-chrome': 14, 'sellora-dark-chrome': 121, 'sellora-grid-pages-chrome': 35, 'sellora-grid-paging-chrome': 19, 'sellora-page-fixes-chrome': 17, 'sellora-sidebar-chrome': 179,
  'placement': 0.6, 'sellora-ad-windows': 0.6, 'ads-builder': 3, 'ads-builder-goals': 3, 'ads-today': 2 };
// not Advertising: only looked at, on the old clock
const OTHER = { 'sellora-plr-chrome': 52, 'sellora-variation-chrome': 42, 'sellora-dashboard-chrome': 22, 'sellora-grid-chrome': 27, 'sellora-campaigns-chrome': 14, 'sellora-settings-chrome': 37 };
const MID = Date.parse('2026-12-23T08:00:00Z'), IST = Date.parse('2026-12-23T18:30:00Z'), UTC = Date.parse('2026-12-24T00:00:00Z');
const PASSES = MODE === 'new'
  ? [['midnight comes half way through', MID, s => -s / 2], ['starts 2 s before midnight', MID, () => -2], ['starts at midnight', MID, () => 0], ['starts 5 s after midnight', MID, () => 5]]
  : [['midnight comes a quarter in', MID, s => -s / 4], ['midnight comes half way through', MID, s => -s / 2], ['midnight comes three quarters in', MID, s => -s * 0.75], ['starts 2 s before midnight', MID, () => -2]];
const jobs = [];
const list = MODE === 'new' ? S : Object.assign({}, S, OTHER);
Object.entries(list).forEach(([t, s]) => PASSES.forEach(([name, at, off]) => jobs.push({ t, s, name, start: at + Math.round(off(s) * 1000) })));
if (MODE === 'new') ['sellora-ads-figures-chrome', 'sellora-ads-overview-chrome'].forEach(t => [['midnight in India half way through', IST], ['midnight in London half way through', UTC]].forEach(([name, at]) => jobs.push({ t, s: S[t], name, start: at - Math.round(S[t] * 500) })));
const [k, n] = process.argv[process.argv.indexOf('--shard') + 1].split('/').map(Number);
const shares = Array.from({ length: n }, () => ({ s: 0, jobs: [] }));
jobs.slice().sort((a, b) => b.s - a.s || (a.t + a.name < b.t + b.name ? -1 : 1)).forEach(j => { const to = shares.reduce((m, x) => (x.s < m.s ? x : m)); to.s += j.s + 1; to.jobs.push(j); });
const mine = shares[k - 1].jobs;
console.log(`${MODE} clock, share ${k}/${n}: ${mine.length} runs, about ${Math.round(shares[k - 1].s)} s`);
const sh = c => cp.spawnSync('bash', ['-c', c], { encoding: 'utf8' });
sh('sudo timedatectl set-ntp false; sudo systemctl stop chrony chronyd systemd-timesyncd 2>/dev/null; true');
const real0 = Date.now(), mono0 = process.hrtime.bigint();
const realNow = () => real0 + Number(process.hrtime.bigint() - mono0) / 1e6;
const setClock = ms => { const r = sh(`sudo date -s @${(ms / 1000).toFixed(3)}`); if (r.status) throw new Error('the clock could not be set: ' + r.stderr); };
process.on('exit', () => setClock(realNow()));
const pt = () => new Date().toLocaleString('en-CA', { timeZone: 'America/Los_Angeles', hourCycle: 'h23' }).replace(', ', ' ');
let bad = 0;
for (const j of mine) {
  setClock(j.start);
  const a = pt(), r = cp.spawnSync(process.execPath, [path.join(TESTS, j.t + '-test.js')], { cwd: FRONT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600000 }), b = pt();
  setClock(realNow());
  const out = (r.stdout || '') + (r.stderr || ''), failed = out.split(/\r?\n/).filter(l => /^\s*FAIL\b/.test(l)).map(l => l.trim().slice(0, 230));
  if (r.status !== 0) bad++;
  console.log(`RESULT ${MODE} | ${r.status === 0 ? 'ok  ' : 'FAIL'} | ${j.t} | ${j.name} | California ${a} to ${b} | ${(out.match(/\d+ passed, \d+ failed/g) || ['']).pop()}`);
  if (r.status !== 0) (failed.length ? failed.slice(0, 6) : out.split(/\r?\n/).slice(-6)).forEach(l => console.log('    ' + l));
}
console.log(`\n${mine.length} runs, ${bad} failed`);
process.exit(MODE === 'new' && bad ? 1 : 0);
