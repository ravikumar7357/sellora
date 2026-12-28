'use strict';
const fs = require('fs'), path = require('path'), D = '/tmp/shots';
if (fs.existsSync(D)) for (const f of fs.readdirSync(D).filter(x => /\.(png|jpg)$/.test(x))) { const b = fs.readFileSync(path.join(D, f)).toString('base64'); for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${f} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`); }
