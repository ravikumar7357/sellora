#!/usr/bin/env node
/* SELLORA'S OWN BUILD: frontend/src → frontend/public/index.html.
 * A port of Replenish-App/tests/assemble.js (the join Pricing-App uses today), with no dependency on Replenish-App.
 *
 *   node scripts/assemble.js            build public/index.html
 *   node scripts/assemble.js --check    exit 1 when public/index.html is not what src/ + config/ make
 *   node scripts/assemble.js --plain    the page exactly as Pricing-App builds it (no backend switch, Pricing-App's banner),
 *                                       printed to stdout — the tests compare it with Pricing-App/public/index.html
 *
 * The join is the same as today's:
 *   src/index.html holds the page; two lines in it are replaced by files:
 *     <!--@include styles.css-->   src/styles.css                         (inside <style>)
 *     <!--@include app/-->         every src/app/<group>/*.js in the order src/app/ORDER gives (one module, one scope)
 *   every file starts with a "FILE:" comment and every group with a "GROUP:" heading; a banner goes before <title>.
 *
 * What this build adds (and --plain leaves out): ONE classic <script> just before </head> holding config/backend.js (which
 * backend answers each route), runtime/backend-switch.js (sends a route to that backend) and the page's version for the night's lists. With every route on
 * "apps-script" — the default — the switch passes every request through untouched, so the page works exactly as today.
 * It also writes the page's few "/…" addresses without the leading "/" (ROOT_PATHS below), so they work under /sellora/.
 * And it lays Sellora's PPC layout over the Advertising pages (runtime/ppc-layout.css + .js, just before the switch; see
 * layoutParts below): how those pages look, never what they work out.
 * THE FILES THAT COME LATER (24 Dec 2026; not with --plain): the files src/app/LATER names are left out of the page and joined
 * into public/sellora-later-<fingerprint>.js, which the page fetches and runs when the first Advertising page opens
 * (scripts/later.js says how the one scope stays one scope; src/app/ads/ads-code.js does the fetching). An empty LATER, or
 * assemble({ later: false }), puts every file in the page as before.
 *
 * Not supported here (Pricing-App's ORDER uses none of them today; this stops loudly if it ever does): "@shared/" and
 * "@meera/" entries, and .ts files. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { nightVersion } = require('./night-version.js');
const LATER = require('./later.js');   // used when called: later.js asks for this file too

const FRONT = path.join(__dirname, '..');
const SRC = path.join(FRONT, 'src'), PUB = path.join(FRONT, 'public', 'index.html');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

function walk(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(d =>
    d.isDirectory() ? walk(dir, path.posix.join(rel, d.name)) : (d.name.endsWith('.js') ? [path.posix.join(rel, d.name)] : []));
}

/* The app files in join order: src/app/ORDER, every .js file under src/app/ listed exactly once. */
function appFiles(src = SRC) {
  const APP = path.join(src, 'app'), ORDER = path.join(APP, 'ORDER');
  const listed = fs.readFileSync(ORDER, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const odd = listed.filter(f => /^@/.test(f) || f.endsWith('.ts'));
  if (odd.length) throw new Error('src/app/ORDER lists files this build does not join (@shared/, @meera/ or .ts): ' + odd.join(', '));
  const there = new Set(walk(APP));
  const dup = listed.filter((f, i) => listed.indexOf(f) !== i);
  const missing = listed.filter(f => !there.has(f));
  const unlisted = [...there].filter(f => !listed.includes(f));
  if (dup.length || missing.length || unlisted.length)
    throw new Error('src/app/ORDER does not match the files: '
      + [dup.length && 'listed twice ' + dup.join(', '), missing.length && 'listed but missing ' + missing.join(', '),
        unlisted.length && 'not listed ' + unlisted.join(', ')].filter(Boolean).join('; '));
  return listed;
}

const fileMark = f => `/* ${'='.repeat(30)} FILE: src/app/${f} ${'='.repeat(30)} */\n`;
const groupOf = f => f.split('/')[0];
const groupMark = g => `\n/* ${'#'.repeat(100)}\n * GROUP: src/app/${g}/\n * ${'#'.repeat(100)} */\n`;

function joinApp(files, src) {
  let last = '', out = '';
  for (const f of files) {
    const g = groupOf(f);
    if (g !== last) { out += groupMark(g); last = g; }
    out += fileMark(f) + fs.readFileSync(path.join(src, 'app', f), 'utf8');
  }
  return out;
}

/* rootName / rebuild: what the banner names. --plain uses Pricing-App's, so the page is byte for byte Pricing-App's. */
function banner(files, rootName, rebuild) {
  const groups = [...new Set(files.map(groupOf))];
  return `<!-- ${'='.repeat(96)}
     GENERATED FILE. DO NOT READ OR EDIT THE CODE HERE — it is the ${files.length} files of src/ joined into one page.
     The real, grouped source: ${rootName}/src/   (map and workflow: src/README.md)
       src/index.html   page markup        src/styles.css   stylesheet        src/app/ORDER   join order
       src/app/<group>/ the code, by group: ${groups.join(', ')}
     Rebuild after editing src/:  ${rebuild}
     Inside the script below, every source file starts with a "FILE: src/app/..." comment, every group with "GROUP:".
     ${'='.repeat(96)} -->`;
}

/* The backend switch, as one classic script. Classic (not a module) so it runs before the app's module script, which
 * browsers always run after the page is parsed. */
function switchScript(front = FRONT) {
  const cfg = fs.readFileSync(path.join(front, 'config', 'backend.js'), 'utf8');
  const run = fs.readFileSync(path.join(front, 'runtime', 'backend-switch.js'), 'utf8');
  if (/<\/script/i.test(cfg + run)) throw new Error('config/backend.js or runtime/backend-switch.js contains "</script"');
  // and the version of the page's code, for the lists the server makes with it at night (night-version.js, src/app/ads/night-list.js)
  return `<script>/* Sellora backend switch: frontend/config/backend.js + runtime/backend-switch.js */\n${cfg}\n${run}\nwindow.SELLORA_NIGHT_V = '${nightVersion(front)}';\n</script>\n`;
}

/* SELLORA'S PPC LAYOUT (not with --plain): the Advertising pages' layout — one slim filter bar, the filters and help in
 * side drawers, one freshness dot, the account menu (what and why: the top of runtime/ppc-layout.js). The page's own code
 * is left as it is: the build lays a stylesheet and a classic script over the page, like the switch. They go just before
 * the switch, so the switch stays the last thing in <head>. Off in one browser: localStorage 'sellora.layout' = 'classic'. */
function layoutParts(front = FRONT) {
  const css = fs.readFileSync(path.join(front, 'runtime', 'ppc-layout.css'), 'utf8');
  const js = fs.readFileSync(path.join(front, 'runtime', 'ppc-layout.js'), 'utf8');
  if (/<\/style/i.test(css)) throw new Error('runtime/ppc-layout.css contains "</style"');
  if (/<\/script/i.test(js)) throw new Error('runtime/ppc-layout.js contains "</script"');
  return `<style>/* Sellora PPC layout: frontend/runtime/ppc-layout.css */\n${css}</style>\n`
    + `<script>/* Sellora PPC layout: frontend/runtime/ppc-layout.js */\n${js}</script>\n`;
}
/* The layout reads a few of the page's own values (the page on screen, last night's data dates and how far they reach, the page kit's words for a
 * page, whether a page is loading, who is signed in, Amazon's time) through window.__sxApp. Those names live in the app's one module scope,
 * so this hook goes at its end. It only reads, and copies what it returns. One expression, no top-level name (the module's
 * names must not clash: tests/global-names-test.js). */
const LAYOUT_HOOK = `
/* Sellora PPC layout (frontend/scripts/assemble.js): a read-only window onto a few of the page's values, for runtime/ppc-layout.js (pin places the tables' headers again, no more) */
;(() => { try { Object.defineProperty(window, '__sxApp', { configurable: true, value: Object.freeze({
  tab: () => (typeof TAB_NOW !== 'undefined' ? TAB_NOW : ''),
  email: () => (typeof auth !== 'undefined' && auth && auth.currentUser ? String(auth.currentUser.email || '') : ''),
  asof: () => (typeof ADS_ASOF !== 'undefined' ? { st: ADS_ASOF.st, err: ADS_ASOF.err, d: JSON.parse(JSON.stringify(ADS_ASOF.d || {})),
    bars: Object.fromEntries([...ADS_ASOF.bars].map(([id, x]) => [id, (x.brands || []).slice()])),
    old: typeof ADS_ASOF_OLD !== 'undefined' ? ADS_ASOF_OLD : 2, today: typeof sdToday === 'function' ? sdToday() : '' } : null),
  fresh: t => (typeof adsFresh === 'function' ? adsFresh(t) : null),
  stock: t => (t === 'age' && typeof ageReports === 'function' ? ageReports() : null),
  page: p => (typeof PK_PAGES !== 'undefined' && PK_PAGES[p] ? JSON.parse(JSON.stringify(PK_PAGES[p])) : null),
  busy: () => ({ sta: typeof STA_LOADING !== 'undefined' && !!STA_LOADING, px: typeof PX !== 'undefined' && !!(PX && PX.loading),
    asof: typeof ADS_ASOF !== 'undefined' && ADS_ASOF.st === 'loading' }),
  locked: () => (typeof staApplySteps === 'function' ? staApplySteps().filter(x => !x.ok).map(x => String(x.s)) : null),
  clock: () => (typeof crdClock === 'function' ? crdClock(Date.now()) : null),
  pin: () => { if (typeof pkGridPin === 'function') pkGridPin(); },
}) }); } catch (e) { /* the layout works without it */ } })();
`;

/* ROOT PATHS → RELATIVE (not with --plain). The page is served at https://erp.ridhiblockprint.info/sellora/, not at the
 * top of a domain, so an address starting with "/" asks the ERP's site and gets a 404 (products.js, live-data.js, the
 * logo, the Guide), or reads the ERP's page instead of Sellora's (the "new version is out" check). Written without the
 * leading "/", each one is asked under /sellora/ — and still works at the top of a domain (the tunnel, a subdomain).
 * frontend/src is a copy that is never edited here, so the build makes the change. Each string must be found exactly
 * as often as listed: when a sync from Pricing-App changes one, the build stops instead of quietly shipping a 404. */
const ROOT_PATHS = [
  ['src="/products.js', 'src="products.js', 1],     // the "By product" report on Live vs Last Year
  ['src="/live-data.js', 'src="live-data.js', 1],   // Live vs Last Year's figures from Supabase (sellora.page_data)
  ['href="/logo', 'href="logo', 2],                 // the tab icon (logo.png) and the home-screen icon (logo-touch.png)
  ["open('/guide/'", "open('guide/'", 1],           // the Guide button
  ["fetch('/', { method: 'HEAD'", "fetch('./', { method: 'HEAD'", 1],  // "a new version is out": Sellora's page, not the ERP's
];
function relativePaths(out) {
  for (const [from, to, want] of ROOT_PATHS) {
    const got = out.split(from).length - 1;
    if (got !== want) throw new Error(`root path ${from}: expected ${want} in the page, found ${got} — update ROOT_PATHS in scripts/assemble.js`);
    out = out.split(from).join(to);
  }
  return out;
}

/* The files that come later (scripts/later.js): which they are, and the file made of them. Nothing with --plain or later: false. */
function laterOf({ plain = false, src = SRC, later = true } = {}) {
  const all = appFiles(src), names = plain || !later ? [] : LATER.laterFiles(src, all);
  return { all, names, chunk: names.length ? LATER.laterChunk(joinApp(names, src), names) : null };
}
/* The later file must be where the page looks for it: beside public/index.html. The name carries the fingerprint of what is in
 * it, so writing it twice is the same file, and a file of another build is never touched here (the build's own run clears them). */
function laterPut(chunk, front = FRONT) {
  const dir = path.join(front, 'public'), f = path.join(dir, chunk.file);
  if (!fs.existsSync(dir) || (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === chunk.text)) return;
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, chunk.text);
  fs.renameSync(tmp, f);
}

function assemble({ plain = false, src = SRC, front = FRONT, later = true } = {}) {
  const shell = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
  const L = laterOf({ plain, src, later });
  const files = L.chunk ? L.all.filter(f => !L.names.includes(f)) : L.all;   // the files in the page
  if (L.chunk) laterPut(L.chunk, front);   // whoever serves this page from public/ (the test servers do) finds its later file there
  const parts = {
    'styles.css': () => fs.readFileSync(path.join(src, 'styles.css'), 'utf8'),
    'app/': () => joinApp(files, src) + (L.chunk ? L.chunk.section : '') + (plain ? '' : LAYOUT_HOOK),
  };
  let seen = 0;
  let out = shell.replace(/^<!--@include ([^>]+?)-->\r?\n/gm, (m, name) => {
    if (!parts[name]) throw new Error('unknown include: ' + name);
    seen++;
    return parts[name]();
  });
  if (seen !== 2) throw new Error(`src/index.html should have 2 include lines, it has ${seen}`);
  const at = out.indexOf('<title');
  if (at < 0) throw new Error('src/index.html has no <title> to put the banner before');
  out = out.slice(0, at)
    + (plain ? banner(files, 'Pricing-App', 'node Replenish-App/tests/assemble.js --root Pricing-App')
      : banner(files, 'frontend', 'node frontend/scripts/assemble.js'))
    + out.slice(at);
  if (plain) return out;
  const head = out.indexOf('</head>');
  if (head < 0) throw new Error('src/index.html has no </head> to put the backend switch before');
  return relativePaths(out.slice(0, head) + layoutParts(front) + switchScript(front) + out.slice(head));
}

if (require.main === module) {
  // no process.exit() right after the write: on a pipe it cut the 7 MB page off at 64 KB
  if (process.argv.includes('--plain')) { process.stdout.write(assemble({ plain: true })); return; }
  const check = process.argv.includes('--check');
  const { chunk } = laterOf();
  const dir = path.dirname(PUB), lf = chunk ? path.join(dir, chunk.file) : '';
  // the later files of other builds (the name carries the fingerprint, so an old one is never asked for again)
  const stale = () => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => /^sellora-later-[0-9a-f]+\.js$/.test(f) && (!chunk || f !== chunk.file));
  if (check) {
    const cur = fs.existsSync(PUB) ? fs.readFileSync(PUB, 'utf8') : '';
    const laterOk = !chunk || (fs.existsSync(lf) && fs.readFileSync(lf, 'utf8') === chunk.text);   // read before assemble() could put it there
    const out = assemble();
    if (cur === out && laterOk && !stale().length) { console.log('public/index.html is what src/ + config/ make' + (chunk ? ', and so is public/' + chunk.file : '')); process.exit(0); }
    console.error('public/index.html' + (chunk ? ' or public/' + chunk.file : '') + ' is NOT what src/ + config/ make — run: node scripts/assemble.js');
    process.exit(1);
  }
  const out = assemble();
  fs.mkdirSync(dir, { recursive: true });
  stale().forEach(f => fs.rmSync(path.join(dir, f)));
  if (chunk) laterPut(chunk);
  fs.writeFileSync(PUB, out);
  console.log(`public/index.html assembled from src/ (${(Buffer.byteLength(out) / 1024).toFixed(0)} KB, sha256 ${sha(out).slice(0, 16)})`);
  if (chunk) console.log(`public/${chunk.file}: ${laterOf().names.length} files that come later (${(Buffer.byteLength(chunk.text) / 1024).toFixed(0)} KB)`);
}
module.exports = { assemble, appFiles, joinApp, laterOf, ROOT_PATHS, LAYOUT_HOOK };
