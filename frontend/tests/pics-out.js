'use strict';
// TEMPORARY, never merged: prints the screenshots into the job's log so they can be read back.
const fs = require('fs'), path = require('path'), dir = process.argv[2];
for (const f of (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => /^drafts-.*\.png$/.test(f)).sort()) {
  const b = fs.readFileSync(path.join(dir, f)).toString('base64'), k = 3000;
  for (let i = 0; i * k < b.length; i++) console.log(`@@PIC ${f.replace(/\.png$/, '')} ${i} ${b.slice(i * k, i * k + k)}`);
  console.log(`@@END ${f}`);
}
