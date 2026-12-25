/* THE VERSION OF THE PAGE'S CODE, for the lists the server makes at night (scripts/night-run.js). One short hash of every file the page is
 * joined from (src/app/ORDER and the files it names). The build writes it into the page (scripts/assemble.js: window.SELLORA_NIGHT_V), the
 * night's run writes it into what it makes, and the page uses a night's list only when the two are the same: a list made by older or
 * newer rules than the ones on screen is never shown. Every file counts, not only the ones known to matter: the cost of a
 * needless difference is one night's list made again, the cost of a missed one a wrong figure. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

/** The page's files in the order they are joined in. app: …/src/app */
const nightFiles = app => fs.readFileSync(path.join(app, 'ORDER'), 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));

/** The version: 16 letters. front: the frontend folder. */
function nightVersion(front) {
  const app = path.join(front, 'src', 'app'), h = crypto.createHash('sha256');
  for (const f of nightFiles(app)) h.update(f + '\0').update(fs.readFileSync(path.join(app, f))).update('\0');
  return h.digest('hex').slice(0, 16);
}
module.exports = { nightFiles, nightVersion };
