#!/usr/bin/env node
/* TEMPORARY, side branch only (never merged): runs the Budgets browser test and prints its pictures in the log. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
if (!/^1\//.test(process.argv[process.argv.indexOf('--shard') + 1] || '1/1')) { console.log('nothing here'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'sellora-budgets-chrome-test.js')], { env: Object.assign({}, process.env, { ADS_SHOTS: dir }), encoding: 'utf8', maxBuffer: 1 << 28 });
console.log(r.stdout + r.stderr);
for (const f of fs.readdirSync(dir)) {
  const s = fs.readFileSync(path.join(dir, f)).toString('base64');
  for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${f} ${j} ${s.slice(i, i + 6000)}`);
  console.log(`@@END ${f} ${s.length}`);
}
