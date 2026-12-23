#!/usr/bin/env node
/* TEMPORARY, side branch only (never merged): runs the Budgets browser test and prints its pictures in the log. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
if (!/^1\//.test(process.argv[process.argv.indexOf('--shard') + 1] || '1/1')) {
  // the same test three times over on the other machines: does it ever stop?
  let bad = 0;
  for (let i = 0; i < 3; i++) { const x = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', /^[23]\//.test(process.argv[process.argv.indexOf('--shard') + 1]) ? 'sellora-ads-speed-chrome-test.js' : 'sellora-budgets-chrome-test.js')], { encoding: 'utf8', maxBuffer: 1 << 28 }); console.log((x.stdout + x.stderr).split('\n').filter(l => /FAIL|passed,/.test(l)).join('\n')); if (x.status) bad++; }
  process.exit(bad ? 1 : 0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'sellora-budgets-chrome-test.js')], { env: Object.assign({}, process.env, { ADS_SHOTS: dir }), encoding: 'utf8', maxBuffer: 1 << 28 });
console.log(r.stdout + r.stderr);
for (const f of fs.readdirSync(dir)) {
  const s = fs.readFileSync(path.join(dir, f)).toString('base64');
  for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${f} ${j} ${s.slice(i, i + 6000)}`);
  console.log(`@@END ${f} ${s.length}`);
}
