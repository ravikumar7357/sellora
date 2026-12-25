#!/usr/bin/env node
/* SWITCHED OFF (16 Dec 2026): new Sellora owns its page now (decision "New Sellora owns its page (DevB)"; the same day
 * Vansh: "page work happens in this repo"). frontend/src, frontend/public and frontend/tests are edited HERE, by PR, and
 * a fix made later in ridhi-apps is copied over BY HAND. A plain run therefore refuses (exit 1, nothing written).
 *   --check   still works and writes nothing: what Pricing-App changed since the last copy, our own files, any clash
 *   --copy    ONLY if Vansh and Vishesh agreed: copies what ONLY Pricing-App changed. Even then it NEVER overwrites or
 *             deletes a file changed or made here (the three-way rule below); a file changed on both sides stops it.
 *   --overwrite-page (until 16 Dec: the old full copy, which wiped the page edits made here) is gone: it refuses too.
 *
 * ONE-WAY COPY: ridhi-apps/Pricing-App (today's Sellora) → this repo's frontend/. Never writes anything in ridhi-apps.
 *
 *   node frontend/scripts/sync-from-pricing-app.js --check     only say what WOULD be copied; exit 1 if anything would
 *   node frontend/scripts/sync-from-pricing-app.js --copy      (both agreed) copy what only Pricing-App changed, print it all
 *   node frontend/scripts/sync-from-pricing-app.js --copy --merged src/app/core/nav.js
 *        after a CLASH: you put Pricing-App's change into our file by hand; this says so, then copies the rest
 *   node frontend/scripts/sync-from-pricing-app.js --copy --init   record the copy as it is now (only when it is in step)
 *
 * WHERE ridhi-apps IS: the folder next to this repo (…/ridhi-apps beside …/sellora), or the path in RIDHI_APPS.
 * Pull ridhi-apps first (the branch you want to copy, usually devA or dev); the commit copied is written to
 * frontend/SYNCED-FROM.txt.
 *
 * What is copied (byte for byte, except the test path fixes below):
 *   Pricing-App/src/        → frontend/src/        (the app's source: page, styles, src/app/<group>/*.js, ORDER)
 *   Pricing-App/public/*    → frontend/public/     (every static page and file, NOT index.html: scripts/assemble.js builds it)
 *   Pricing-App/tests/      → frontend/tests/      (the test suites; files named sellora-* are ours and never touched)
 *   Pricing-App/docs/       → frontend/docs/       (Sellora's own notes: flat file, listing word rules, sales metrics)
 *   Pricing-App/design/     → frontend/design/
 *   Pricing-App/templates/  → frontend/templates/
 * NOT copied: Pricing-App's Firebase settings and database rules (firebase.json, .firebaserc, firestore.rules,
 * database.rules*.json, rules/). They belong to today's live Firebase project and are deployed from ridhi-apps only.
 *
 * THE THREE-WAY RULE. frontend/SYNCED-FILES.json keeps a fingerprint (sha256 of the bytes) of every file as it was last
 * copied: the BASE. For each file, OURS is the file here and THEIRS is Pricing-App's file now:
 *   ours = theirs                     in step: nothing to do
 *   ours = base   (only they changed) THEIRS is copied (or the file is removed, if Pricing-App removed it)
 *   theirs = base (only we changed)   OURS is kept: a file changed, made or removed here is never touched
 *   both changed                      a CLASH: NOTHING is copied at all. Pricing-App's version goes to
 *                                     frontend/.sync-incoming/ (not in git); put its change into ours by hand, then
 *                                     run with --merged <file> (it then counts as ours, with their change in it)
 * Files named sellora-* are ours and never touched.
 *
 * TEST PATH FIXES. A copied test that reads a file outside its own app — the Apps Script files (Pricing-API/*.gs),
 * firestore.rules, the rules draft, or ridhi-apps' git history — is pointed at the real one in ridhi-apps (read only).
 * (25 Dec 2026: the tests here read those files from tests/sellora-old-code.js instead, so they need no ridhi-apps. After a
 *  --copy, change a newly copied test to it too: tests/sellora-old-code-test.js names it.)
 * Each fix is listed in REWRITES; the count of each is printed so a fix that stops matching is noticed. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');

const FRONT = path.join(__dirname, '..');
const RIDHI = process.env.RIDHI_APPS ? path.resolve(process.env.RIDHI_APPS) : path.join(FRONT, '..', '..', 'ridhi-apps');

const IGNORE = new Set(['.last-assembled.sha256', 'deps.json', 'node_modules', '.DS_Store', 'Thumbs.db']);
const OURS = name => /^sellora-/.test(name);   // our own files inside a synced folder

/* [what it fixes, regex, replacement] — applied to tests/*.js only. */
/* Where ridhi-apps is, written INTO the copied tests (the same rule as above: RIDHI_APPS, else the folder next to this repo).
 * The tests sit in frontend/tests, so the folder next to this repo is __dirname/../../../ridhi-apps. */
const R = "(process.env.RIDHI_APPS || require('path').join(__dirname, '..', '..', '..', 'ridhi-apps'))";
const REWRITES = [
  ['Apps Script files (Pricing-API/*.gs)', /__dirname, '\.\.', '\.\.', 'Pricing-API'/g, `${R}, 'Pricing-API'`],
  ['firestore.rules', /__dirname, '\.\.', 'firestore\.rules'/g, `${R}, 'Pricing-App', 'firestore.rules'`],
  ['ROOT/firestore.rules', /path\.join\(ROOT, 'firestore\.rules'\)/g, `path.join(${R}, 'Pricing-App', 'firestore.rules')`],
  ['ROOT/../Pricing-API', /path\.join\(ROOT, '\.\.', 'Pricing-API'\)/g, `path.join(${R}, 'Pricing-API')`],
  ['database.rules.next.json', /__dirname, '\.\.', 'database\.rules\.next\.json'/g, `${R}, 'Pricing-App', 'database.rules.next.json'`],
  ['ridhi-apps root (git commands)', /path\.join\(__dirname, '\.\.', '\.\.'\)/g, `path.join(${R})`],
  /* a git command run from the test's own folder (or Pricing-App's) must run inside ridhi-apps, where its history is */
  ['git run from tests/ or Pricing-App/', /(execSync\((?:`|')git [^\n]*?\{ cwd: )(?:__dirname|ROOT)\b/g, (m, head) => head + R],
];

/* The copied folders: [name, skip(rel), transform(rel, buf, counts)]. The name is both Pricing-App's and our folder. */
const GROUPS = [
  ['src'], ['public', r => r === 'index.html'], ['tests', null, (r, buf, counts) => (r.endsWith('.js') ? testText(buf, counts) : buf)],
  ['docs'], ['design'], ['templates'],
];

const hash = buf => (buf == null ? null : crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16));

function walk(dir, rel = '') {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(d => {
    if (IGNORE.has(d.name)) return [];
    const r = rel ? rel + '/' + d.name : d.name;
    return d.isDirectory() ? walk(dir, r) : [r];
  });
}

function testText(buf, counts) {
  let s = buf.toString('utf8');
  for (const [name, re, rep] of REWRITES) s = s.replace(re, (...m) => { counts[name]++; return typeof rep === 'function' ? rep(...m) : rep; });
  return Buffer.from(s, 'utf8');
}

/* Every file of every copied folder, decided by the three-way rule. base: { 'src/app/ORDER': fingerprint, … }.
 * act: same | added | changed | removed (taken from Pricing-App) · ours | made | gone (kept here) · clash. */
const TAKE = new Set(['added', 'changed', 'removed']), KEPT = new Set(['ours', 'made', 'gone']);
function planAll(pa, front, base) {
  const counts = Object.fromEntries(REWRITES.map(r => [r[0], 0]));
  const items = [];
  for (const [g, skip = null, transform = null] of GROUPS) {
    const left = r => (skip && skip(r)) || OURS(path.posix.basename(r));
    const srcDir = path.join(pa, g), dstDir = path.join(front, g);
    const want = new Map(walk(srcDir).filter(r => !left(r)).map(r => {
      const buf = fs.readFileSync(path.join(srcDir, r));
      return [r, transform ? transform(r, buf, counts) : buf];
    }));
    const have = new Set(walk(dstDir).filter(r => !left(r)));
    for (const r of [...new Set([...want.keys(), ...have])].sort()) {
      const key = g + '/' + r, p = path.join(dstDir, r);
      const theirs = want.has(r) ? want.get(r) : null, ours = have.has(r) ? fs.readFileSync(p) : null;
      const hT = hash(theirs), hO = hash(ours), hB = Object.prototype.hasOwnProperty.call(base, key) ? base[key] : null;
      let act;
      if (hT === hO) act = 'same';
      else if (hO === hB) act = theirs ? (ours ? 'changed' : 'added') : 'removed';   // only Pricing-App changed it
      else if (hT === hB) act = ours ? (hB ? 'ours' : 'made') : 'gone';              // only we changed (made, removed) it
      else act = 'clash';
      items.push({ g, r, key, p, act, theirs, hT, hB });
    }
  }
  return { items, counts };
}

/* The base after a run with no clash: what was copied (or already the same) is Pricing-App's; what is ours keeps its base. */
function nextBase(items) {
  const out = {};
  for (const it of items) {
    const h = it.act === 'same' || TAKE.has(it.act) ? it.hT : it.hB;
    if (h) out[it.key] = h;
  }
  return out;
}

const readRecord = file => {
  if (!fs.existsSync(file)) return null;
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return j && j.files && typeof j.files === 'object' ? j : null;
};
const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const writeRecord = (file, from, files) =>
  fs.writeFileSync(file, JSON.stringify({ v: 1, from: from || null, files: sorted(files) }, null, 1) + '\n');
const shaOf = text => ((String(text || '').match(/^commit ([0-9a-f]{7,40})$/m) || [])[1] || null);

const WHY = {
  added: 'new in Pricing-App', changed: 'changed in Pricing-App', removed: 'removed in Pricing-App',
  ours: 'changed here: kept', made: 'made here: kept', gone: 'removed here: kept removed', clash: 'CLASH: changed here AND in Pricing-App',
};

/* What the sync would do now, without writing anything: { take, clash, ours } as lists of 'group/file', or null when
 * ridhi-apps or the record is missing. tests/sellora-assemble-test.js uses it. */
function status(o = {}) {
  const front = o.front || FRONT, pa = path.join(o.ridhi || RIDHI, 'Pricing-App');
  const rec = readRecord(path.join(front, 'SYNCED-FILES.json'));
  if (!rec || !fs.existsSync(path.join(pa, 'src', 'app', 'ORDER'))) return null;
  const { items } = planAll(pa, front, rec.files);
  const keys = f => items.filter(f).map(it => it.key);
  return { take: keys(it => TAKE.has(it.act)), clash: keys(it => it.act === 'clash'), ours: keys(it => KEPT.has(it.act)) };
}

/* The whole run. o: { front, ridhi, log, from } (from: the "Copied from" text, instead of asking ridhi-apps' git). → exit code */
function run(argv, o = {}) {
  const front = o.front || FRONT, ridhi = o.ridhi || RIDHI, log = o.log || console.log;
  const pa = path.join(ridhi, 'Pricing-App');
  const RECORD = path.join(front, 'SYNCED-FROM.txt'), FILES = path.join(front, 'SYNCED-FILES.json');
  const INCOMING = path.join(front, '.sync-incoming');
  const check = argv.includes('--check'), init = argv.includes('--init'), copy = argv.includes('--copy');
  /* SWITCHED OFF (16 Dec 2026): only --check, or --copy when both agreed; the old wiping copy is gone */
  if (argv.includes('--overwrite-page')) {
    log('--overwrite-page is gone (16 Dec 2026): it wiped the page edits made here. Nothing was copied.\n'
      + 'To see what Pricing-App changed: --check. To copy it (only if Vansh and Vishesh agreed): --copy, which never'
      + ' overwrites or deletes a file changed or made here.');
    return 1;
  }
  if (!check && !copy) {
    log('The page sync is switched off (16 Dec 2026): new Sellora owns its page, and frontend/ is edited here.\n'
      + 'Copy a ridhi-apps fix BY HAND instead. To only see what Pricing-App changed: add --check.\n'
      + '(--copy copies what ONLY Pricing-App changed and never touches a file changed or made here: only if Vansh and'
      + ' Vishesh agreed.)');
    return 1;
  }
  const merged = argv.flatMap((a, i) => (a === '--merged' && argv[i + 1] ? [argv[i + 1].replace(/\\/g, '/').replace(/^(\.\/)?(frontend\/)?/, '')] : []));
  if (!fs.existsSync(path.join(pa, 'src', 'app', 'ORDER'))) {
    log(`Pricing-App/src/app/ORDER not found in ${ridhi} — clone ridhi-apps next to this repo, or set RIDHI_APPS.`);
    return 2;
  }
  const rec = readRecord(FILES);

  /* --init: record the copy as it is now, as the base. Only when it is in step (else we cannot tell who changed what). */
  if (init) {
    const { items } = planAll(pa, front, {});
    const off = items.filter(it => it.act !== 'same' && it.act !== 'made');
    if (off.length) {
      off.forEach(it => log(`  differs ${it.key}`));
      log(`${off.length} file(s) differ from Pricing-App, so the base cannot be recorded: it is recorded only when the copy is in step (done once, 16 Dec 2026).`);
      return 1;
    }
    const from = shaOf(fs.existsSync(RECORD) ? fs.readFileSync(RECORD, 'utf8') : '');
    if (!check) writeRecord(FILES, from, nextBase(items));
    log(`${check ? 'would record' : 'recorded'} ${items.filter(it => it.act === 'same').length} copied file(s) as the base (SYNCED-FILES.json)`
      + `${items.some(it => it.act === 'made') ? `; ${items.filter(it => it.act === 'made').length} file(s) made here` : ''}`);
    return 0;
  }
  if (!rec) {
    log('frontend/SYNCED-FILES.json is missing or unreadable: without it the sync cannot tell our changes from Pricing-App\'s, so it copies nothing.'
      + ' Get it back from git (git checkout -- frontend/SYNCED-FILES.json).');
    return 2;
  }

  /* --merged: you put Pricing-App's change into our file by hand; its base becomes Pricing-App's file now */
  const base = Object.assign({}, rec.files);
  if (merged.length) {
    const { items } = planAll(pa, front, base);
    for (const m of merged) {
      const it = items.find(x => x.key === m);
      if (!it) { log(`--merged ${m}: no such copied file (write it as group/file, e.g. src/app/core/nav.js)`); return 2; }
      if (it.hT) base[m] = it.hT; else delete base[m];
      log(`merged by hand: ${m} — it now counts as ours, with Pricing-App's change in it`);
    }
    if (!check) writeRecord(FILES, rec.from, base);
  }

  const { items, counts } = planAll(pa, front, base);
  for (const [g] of GROUPS) {
    const its = items.filter(it => it.g === g), n = a => its.filter(it => it.act === a).length;
    const take = its.filter(it => TAKE.has(it.act)), kept = its.filter(it => KEPT.has(it.act)), clash = its.filter(it => it.act === 'clash');
    const parts = [];
    if (take.length) parts.push(`${n('added')} added, ${n('changed')} changed, ${n('removed')} removed`);
    if (kept.length) parts.push(`${kept.length} ours kept`);
    if (clash.length) parts.push(`${clash.length} CLASH`);
    log(`${g}/: ${parts.length ? parts.join(' · ') : 'no change'}`);
    for (const it of its) if (it.act !== 'same') log(`  ${it.act.padEnd(7)} ${it.key}  (${WHY[it.act]})`);
  }
  log('test path fixes: ' + Object.entries(counts).map(([k, n]) => `${k} ×${n}`).join(', '));

  const clash = items.filter(it => it.act === 'clash'), take = items.filter(it => TAKE.has(it.act));
  if (!check) fs.rmSync(INCOMING, { recursive: true, force: true });
  if (clash.length) {
    if (!check) for (const it of clash) {
      if (!it.theirs) continue;
      const p = path.join(INCOMING, it.key);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, it.theirs);
    }
    const was = rec.from ? ` (what we last copied: git -C ridhi-apps show ${rec.from.slice(0, 8)}:Pricing-App/<file>)` : '';
    log(`${clash.length} file(s) changed BOTH here and in Pricing-App, so NOTHING was copied. `
      + (check ? 'Run without --check to get Pricing-App\'s versions in frontend/.sync-incoming/.'
        : `Pricing-App's versions are in frontend/.sync-incoming/${was}.`)
      + ' Put each change into our file by hand, then: node frontend/scripts/sync-from-pricing-app.js --copy '
      + clash.map(it => `--merged ${it.key}`).join(' '));
    return 1;
  }
  if (check) {
    const kept = items.filter(it => KEPT.has(it.act)).length;
    log(take.length ? `${take.length} file(s) changed in Pricing-App since the last copy — copy what you need BY HAND (or, if both agreed: --copy)`
      : `frontend/ is in step with Pricing-App${kept ? ` (plus ${kept} file(s) of our own, kept)` : ''}`);
    return take.length ? 1 : 0;
  }
  for (const it of take) {
    if (it.act === 'removed') fs.rmSync(it.p);
    else { fs.mkdirSync(path.dirname(it.p), { recursive: true }); fs.writeFileSync(it.p, it.theirs); }
  }
  const files = nextBase(items);
  const moved = JSON.stringify(sorted(files)) !== JSON.stringify(sorted(rec.files));
  if (take.length || moved || !fs.existsSync(RECORD)) {
    let from = o.from;
    if (!from) {
      try {
        const git = a => cp.execFileSync('git', a, { cwd: ridhi, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        from = `ridhi-apps ${git(['rev-parse', '--abbrev-ref', 'HEAD'])} ${git(['log', '-1', '--format=%h %cs %s'])}\ncommit ${git(['rev-parse', 'HEAD'])}`;
      } catch { from = 'ridhi-apps (git not readable)'; }
    }
    /* line 2 "commit <sha>": the ridhi-apps commit this copy is from */
    fs.writeFileSync(RECORD, `Copied from ${from}\n`);
    writeRecord(FILES, shaOf(from), files);
    log('copied from: ' + from);
  }
  log(take.length ? `${take.length} file(s) copied or removed. Next: node frontend/scripts/assemble.js` : 'Already in step with Pricing-App — nothing copied.');
  return 0;
}

if (require.main === module) process.exit(run(process.argv.slice(2)));
module.exports = { REWRITES, status, run, planAll };
