/* OUR OWN TEST (never touched by the sync): THE FILES THAT COME LATER (24 Dec 2026). The files src/app/LATER names are not in
 * the page: they are one file beside it, fetched and run when the first Advertising page opens (scripts/later.js,
 * src/app/ads/ads-code.js). This test guards four things:
 *   A. THE BUILD: the page holds every other file and an empty name for each top-level name of the later files; the later file
 *      holds exactly those files, changed only where a top-level const / let / var loses its keyword; with nothing in LATER
 *      every file is in the page.
 *   B. THE BORDER: nothing may need a later file before an Advertising page has opened.
 *        1. no file outside src/app/ads/ uses a later name (the few that do are listed below with the reason);
 *        2. no file that stays uses a later name while the page is being set up;
 *        3. what Sales, Listing, Reimbursement and the core can reach in the Advertising files that stay uses no later name
 *           (the few places that do are listed below with the reason);
 *        4. no file that stays assigns to a later file's function, and no later file adds a tab.
 *   C. ONE SCOPE: a made-up app split in two gives the same answers as the same app in one piece (every kind of declaration,
 *      a name written from both sides, a name read before the later file is in).
 *   D. THE LOADER (ads/ads-code.js) with made-up answers from the server: it fetches once, runs once, opens the page that
 *      waits, and says the right thing when the file is missing, is another version's, or stops while it runs.
 * WHEN B FAILS after a change: the message names the file, the name and the place. Either the use belongs behind the page's
 * own opening (then nothing is wrong: add it to the list below with the reason), or the later file is needed earlier: take it
 * out of src/app/LATER (it is then in the page as before, nothing else changes).
 *   node tests/sellora-later-test.js      (acorn comes with Node: the test starts itself again with --expose-internals) */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
if (!process.execArgv.includes('--expose-internals')) {
  const r = cp.spawnSync(process.execPath, ['--expose-internals', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(r.status == null ? 1 : r.status);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const { assemble, appFiles, joinApp, laterOf, LAYOUT_HOOK } = require('../scripts/assemble.js');
const { laterFiles, laterChunk } = require('../scripts/later.js');
const { analyze } = require('./sellora-later-scope.js');

const FRONT = path.join(__dirname, '..'), SRC = path.join(FRONT, 'src'), APP = path.join(SRC, 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined && extra !== '' ? '\n       ' + String(extra).slice(0, 3000).split('\n').join('\n       ') : '')); } };
const parse = (code, sourceType = 'module') => acorn.parse(code, { ecmaVersion: 'latest', sourceType, locations: true });
const same = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
const diff = (a, b) => `only first: ${a.filter(x => !b.includes(x)).slice(0, 12).join(', ') || 'none'}; only second: ${b.filter(x => !a.includes(x)).slice(0, 12).join(', ') || 'none'}`;

/* ---------------------------------------------------------------------------------------------------------------------------
 * THE BORDER'S LISTS. Each entry is a use that is right as it stands, with the reason. Keep them short: a new entry is a new
 * place where the page leans on code that is not there until an Advertising page has opened.
 * ------------------------------------------------------------------------------------------------------------------------- */
// 1. Files outside src/app/ads/ that use a later name.
const OUTSIDE_OK = {
  // showTab calls a page's loader only after adsCodeWait said the code is in (the line just above the loaders)
  'core/nav.js': ['ensureTrends', 'ensureCamps', 'ensureNgram', 'ensurePlc', 'ensureDaypart', 'ensureInvGuard', 'ensureBudgets'],
  // pkStockAgeOf: behind "typeof ADSX !== 'undefined' && ADSX.state" in a try; without it the answer is null, as in a page without Advertising
  'core/page-kit.js': ['ADSX'],
};
// 3. Places in the Advertising files that stay which the other modules can reach, and which use a later name.
const REACH_OK = {
  // adsPageTurn empties the page that was left (the Overview: ADSX.leave, ADSH.leave) only behind its line that asks adsCodeWaits:
  // a page that waited for its code drew nothing and is not emptied (checked below, and run in D)
  'ads/ads-leave.js adsPageTurn': ['ADSX', 'ADSH'],
  // only inside adsSettled's try: a page that waits for its code is counted busy before these are looked at (adsCodeWaits comes first)
  'ads/ads-loading.js adsBusy': ['ADSX', 'ADSH'],
  // the review list's "Apply at Amazon" and bulk file (core/page-kit.js): an Inventory Guard or launch item only exists once
  // Inventory Guard or the Campaign builder has been open, so on an Advertising page
  'ads/search-terms.js staApiCall': ['igApiCall'],
  // a campaign's budget, its bidding, an ad group's bid and state: such a change is only made on the Campaigns page. Behind "typeof CMK !== 'undefined'": without it a kind is named as one not known
  'ads/search-terms.js staMoreKind': ['CMK'],
  // (a launch that waited is looked at again by lnfHold, a later name itself: the Campaign builder's own figures, on its page, are reached through it)
  'ads/search-terms.js staBulkRow': ['lnfRows', 'lnfMay', 'LNF_NO', 'lnfHold', 'igBulkRow'],
};
/* The Advertising pages' loaders (every function named ensure… in src/app/ads/) run only once the code is in: showTab calls
 * them after adsCodeWait, and adsPageTurn calls Today's and the Campaign builder's only after adsCodeWaits said no. The test
 * checks both places, and then does not follow what the loaders use. Until its code is in a page is not open either: its
 * pane stays hidden (ads-code.js; checked in D and in the real browser), so no button of its own starts a loader meanwhile,
 * and the files that stay, which ask a pane's "hide" class before they draw into a page, leave it alone. */
const isLoader = name => /^ensure[A-Z]/.test(name);
// What adsPageTurn does for the page that opens, after its "does the page wait for its code?" line (checked below): not followed from there.
// atgTouch (the brands' targets kept current, GitHub 79) is called there for an Advertising page only, and what it draws again are
// the pages whose pane is not hidden (staRedrawAds, atgRedraw): none is, until the code is in. Listed here so that this test
// holds with and without that change; a name that is not in the code is not asked for.
const HELD = ['mkLoad', 'ensureToday', 'ensureBuilder', 'adsFreshAsk', 'atgTouch'];
// 4. Names a later file may not touch while its own lines run: adding a tab has to happen when the page opens.
const TAB_LISTS = ['TABS', 'TAB_TITLE', 'TAB_INHERIT', 'HIDDEN_TABS'];
// The files that show and load the rest: never later.
const NEVER_LATER = ['ads/ads-code.js', 'ads/ads-loading.js', 'ads/ads-leave.js'];

/* =============================================== A. THE BUILD =============================================== */
console.log('A. the build');
const all = appFiles(SRC), later = laterFiles(SRC, all), stay = all.filter(f => !later.includes(f));
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');
const page = assemble(), whole = assemble({ later: false });
const fileMarks = html => [...html.matchAll(/\/\* =+ FILE: src\/app\/(\S+) =+ \*\//g)].map(m => m[1]);
const L = laterOf();

ok('with later: false every file of ORDER is in the page, in order, and nothing is left for later', fileMarks(whole).join() === all.join() && !whole.includes('function sxLaterRun(') && !whole.includes('THE FILES THAT COME LATER (frontend/scripts/later.js)'));
ok('the files that show and load the rest are never later', !NEVER_LATER.some(f => later.includes(f)), NEVER_LATER.filter(f => later.includes(f)).join(', '));

if (!later.length) {
  ok('src/app/LATER names no file: the page is the whole app', page === whole);
} else {
  const c = L.chunk;
  ok(`the page holds the ${stay.length} files that stay, in ORDER's order, and none of the ${later.length} later ones`, fileMarks(page).join() === stay.join());
  ok('…and the page with every file differs from it only by those files and the later section', whole.length - page.length > 0.9 * later.reduce((s, f) => s + read(f).length, 0) - c.section.length);
  // the section: once, at the end of the module, just before the layout's hook
  const secAt = page.indexOf(c.section);
  ok('the later section is in the page once, right before the layout\'s hook at the end of the module', secAt > 0 && page.indexOf(c.section, secAt + 1) < 0 && secAt + c.section.length === page.indexOf(LAYOUT_HOOK));
  // the names: what the parser finds at the top level of the later files
  const names = [], fns = [];
  for (const f of later) {
    for (const n of parse(read(f)).body) {
      if (n.type === 'FunctionDeclaration') { names.push(n.id.name); fns.push(n.id.name); }
      else if (n.type === 'ClassDeclaration') names.push(n.id.name);
      else if (n.type === 'VariableDeclaration') n.declarations.forEach(d => require('./sellora-later-scope.js').patNames(d.id, names));
    }
  }
  const sec = parse(c.section, 'script');
  const secVars = sec.body.filter(n => n.type === 'VariableDeclaration').flatMap(n => n.declarations.map(d => d.id.name));
  ok(`the page declares an empty name for every top-level name of the later files (${names.length})`, same(secVars, names), diff(secVars, names));
  ok('…as "var" with no value: a name the files that stay may read at any moment', sec.body.filter(n => n.type === 'VariableDeclaration').every(n => n.kind === 'var' && n.declarations.every(d => !d.init)));
  const setter = sec.body.find(n => n.type === 'FunctionDeclaration' && n.id.name === 'sxLaterFns');
  const setNames = setter ? setter.body.body[0].expression.left.properties.map(p => p.key.name) : [];
  ok(`sxLaterFns hands over every top-level function of the later files (${fns.length})`, same(setNames, fns), diff(setNames, fns));
  ok('the section adds only: the names, sxLaterFns, sxLaterRun and sxLater', sec.body.map(n => (n.type === 'FunctionDeclaration' ? n.id.name : n.type)).join() === [...sec.body.filter(n => n.type === 'VariableDeclaration').map(() => 'VariableDeclaration'), 'sxLaterFns', 'sxLaterRun', 'sxLater'].join());
  // none of those names is declared by a file that stays (a name declared twice stops the whole page: tests/global-names-test.js checks the page too)
  const stayTop = new Set(stay.flatMap(f => parse(read(f)).body.flatMap(n => (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration' ? [n.id.name] : n.type === 'VariableDeclaration' ? n.declarations.flatMap(d => require('./sellora-later-scope.js').patNames(d.id, [])) : []))));
  ok('no later name is also declared by a file that stays (nor sxLater, sxLaterRun, sxLaterFns)', ![...names, 'sxLater', 'sxLaterRun', 'sxLaterFns'].some(n => stayTop.has(n)), [...names, 'sxLater', 'sxLaterRun', 'sxLaterFns'].filter(n => stayTop.has(n)).join(', '));

  // the later file
  const lf = path.join(FRONT, 'public', c.file);
  ok(`public/${c.file} is what the build makes`, fs.existsSync(lf) && fs.readFileSync(lf, 'utf8') === c.text, 'run node scripts/assemble.js');
  const meta = Function(`${c.section}\nreturn sxLater();`)();
  ok('sxLater() names that file, its first line and its size', meta.file === c.file && c.text.startsWith(meta.mark + '\n') && meta.files === later.length && meta.bytes === Buffer.byteLength(c.text));
  ok('the file\'s name and first line carry the fingerprint of its code', /^sellora-later-[0-9a-f]{16}\.js$/.test(c.file) && meta.mark === `/* sellora-later ${c.file.slice(14, 30)} */`
    && require('crypto').createHash('sha256').update(c.text.slice(meta.mark.length + 1, c.text.lastIndexOf('\n//# sourceURL=')), 'utf8').digest('hex').startsWith(c.file.slice(14, 30)));
  ok('the later file holds the later files, in ORDER\'s order', fileMarks(c.text).join() === later.join());
  const prog = parse('"use strict";' + c.text, 'script');
  const call = prog.body[prog.body.length - 1].expression;
  const inner = call && call.type === 'CallExpression' && call.callee.type === 'ArrowFunctionExpression' && call.callee.async ? call.callee.body.body : [];
  ok('it is one async function called on the spot (the page waits for it)', inner.length > 0);
  ok('its first line hands the functions to the page', inner[0] && inner[0].type === 'ExpressionStatement' && inner[0].expression.callee && inner[0].expression.callee.name === 'sxLaterFns');
  ok('inside it nothing is declared at the top but the functions: every other name is the page\'s own', !inner.some(n => /^(VariableDeclaration|ClassDeclaration|Import|Export)/.test(n.type))
    && same(inner.filter(n => n.type === 'FunctionDeclaration').map(n => n.id.name), fns));
  // line by line: the source, with only a keyword blanked out (and brackets round a pattern)
  const norm = s => s.replace(/^(const|let|var)\s/, '').replace(/[;()\s]/g, '');
  const joined = joinApp(later, SRC), bodyAt = c.text.indexOf(joined.slice(0, joined.indexOf('*/') + 2));   // the first group's heading
  const src = joined.split('\n'), out = c.text.slice(bodyAt).split('\n').slice(0, src.length);
  const off = src.map((l, i) => i).filter(i => src[i] !== out[i]);
  ok(`the later files' lines are the source's, same line and same length where a declaration lost its keyword (${off.length} lines changed of ${src.length})`,
    off.every(i => norm(src[i]) === norm(out[i]) && /^(const|let|var)\s/.test(src[i]) && (src[i].length === out[i].length || /[{[]/.test(src[i]))),
    off.filter(i => !(norm(src[i]) === norm(out[i]) && /^(const|let|var)\s/.test(src[i]))).slice(0, 3).map(i => `${i}: ${src[i].slice(0, 100)} → ${out[i].slice(0, 100)}`).join('\n'));
  ok('…and every top-level const, let and var of the later files is among them', off.length === later.reduce((s, f) => s + parse(read(f)).body.filter(n => n.type === 'VariableDeclaration').length, 0));
}

/* =============================================== B. THE BORDER =============================================== */
console.log('B. the border');
if (later.length) {
  let code = '';
  const spans = [];
  for (const f of all) { const t = read(f); spans.push({ f, from: code.length, to: code.length + t.length }); code += t + '\n'; }
  const fileAt = p => spans.find(s => p >= s.from && p <= s.to).f;
  const lineAt = p => { const s = spans.find(x => p >= x.from && p <= x.to); return code.slice(s.from, p).split('\n').length; };
  const { units, top } = analyze(parse(code));
  units.forEach(u => { u.f = fileAt(u.node.start); u.line = lineAt(u.node.start); });
  const fileOf = name => top.get(name).unit.f;
  const isLater = f => later.includes(f), isAds = f => f.startsWith('ads/');
  const label = u => (u.node.type === 'FunctionDeclaration' ? u.node.id.name : u.names.length ? u.names.join(',') : 'line ' + u.line);
  const laterUses = u => [...u.uses].filter(([n]) => isLater(fileOf(n)));

  // 1. outside src/app/ads/
  const outside = {};
  for (const u of units) if (!isAds(u.f)) for (const [n] of laterUses(u)) (outside[u.f] = outside[u.f] || new Set()).add(n);
  const notListed = Object.entries(outside).flatMap(([f, s]) => [...s].filter(n => !(OUTSIDE_OK[f] || []).includes(n)).map(n => `${f} uses ${n} (${fileOf(n)})`));
  ok('1. no file outside src/app/ads/ uses a later name, but for the listed ones', !notListed.length, notListed.join('\n'));
  const gone = Object.entries(OUTSIDE_OK).flatMap(([f, ns]) => ns.filter(n => !(outside[f] && outside[f].has(n))).map(n => `${f}: ${n}`));
  ok('…and every listed one is still there (take a line off the list when its use is gone)', !gone.length, gone.join(', '));

  // 2. while the page is being set up
  const early = units.filter(u => !isLater(u.f)).flatMap(u => laterUses(u).filter(([, x]) => x.now).map(([n]) => `${u.f}:${u.line} ${label(u)} uses ${n} (${fileOf(n)}) while the page is being set up`));
  ok('2. no file that stays uses a later name while the page is being set up', !early.length, early.join('\n'));

  // 3. what the other modules can reach
  // 3a. the loaders are behind the gate, in both places that call them from outside their own pages
  const loaders = [...top].filter(([n, t]) => isLoader(n) && isAds(t.unit.f) && t.unit.node.type === 'FunctionDeclaration').map(([n]) => n);
  const navSrc = read('core/nav.js'), gateAt = navSrc.indexOf("if (typeof adsCodeWait === 'function' && adsCodeWait(which)) return;");
  const navCalls = [...navSrc.matchAll(/\b(ensure[A-Z]\w*)\(/g)].filter(m => loaders.includes(m[1]));
  ok(`showTab asks adsCodeWait before it calls any Advertising loader (${navCalls.length} calls in core/nav.js)`, gateAt > 0 && navCalls.length > 0 && navCalls.every(m => m.index > gateAt));
  const outsideLoaders = units.filter(u => !isAds(u.f) && u.f !== 'core/nav.js').flatMap(u => [...u.uses].filter(([n]) => loaders.includes(n)).map(([n]) => `${u.f}:${u.line} ${n}`));
  ok('…and no other file outside src/app/ads/ calls one', !outsideLoaders.length, outsideLoaders.join('\n'));
  const leaveSrc = read('ads/ads-leave.js'), leaveCode = leaveSrc.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, m => ' '.repeat(m.length));
  const turnAt = leaveCode.indexOf('function adsPageTurn('), holdAt = leaveCode.indexOf("if (typeof adsCodeWaits === 'function') { if (adsCodeWaits(now)) return; if (adsCodeWaits(prev)) prev = ''; }", turnAt);
  const leaveCalls = [...leaveCode.matchAll(/\b(ensure[A-Z]\w*)\(\)/g)].filter(m => loaders.includes(m[1]));
  ok(`adsPageTurn opens Today and the Campaign builder only after it asked whether the page waits for its code (${leaveCalls.length} calls in ads/ads-leave.js)`, turnAt > 0 && holdAt > turnAt && leaveCalls.length > 0 && leaveCalls.every(m => m.index > holdAt));
  const BEHIND = HELD.filter(n => top.has(n)).concat(['ADSX', 'ADSH']), heldAt = BEHIND.flatMap(n => [...leaveCode.matchAll(new RegExp('\\b' + n + '\\b', 'g'))].map(m => [n, m.index]));
  ok(`…and so is everything else it does for the page that opens and the page that is left (${BEHIND.join(', ')})`, BEHIND.every(n => heldAt.some(x => x[0] === n)) && heldAt.every(x => x[1] > holdAt), heldAt.filter(x => !(x[1] > holdAt)).map(x => x[0]).join(', '));
  // 3b. everything else the other modules use, and what that uses in turn
  const reached = new Map(), queue = [];   // unit → how it is reached
  const add = (n, how) => { const u = top.get(n).unit; if (isLoader(n) && loaders.includes(n)) return; if (!isLater(u.f) && isAds(u.f) && !reached.has(u)) { reached.set(u, how + ' > ' + n); queue.push(u); } };
  for (const u of units) if (!isAds(u.f)) for (const [n] of u.uses) { if (!(OUTSIDE_OK[u.f] || []).includes(n)) add(n, u.f); }
  while (queue.length) { const u = queue.pop(), turn = u.f === 'ads/ads-leave.js' && label(u) === 'adsPageTurn'; for (const [n] of u.uses) if (!(turn && HELD.includes(n))) add(n, reached.get(u)); }
  const reach = {}, how = {};
  for (const [u, h] of reached) for (const [n] of laterUses(u)) { (reach[`${u.f} ${label(u)}`] = reach[`${u.f} ${label(u)}`] || new Set()).add(n); how[`${u.f} ${label(u)}`] = h; }
  const reachNew = Object.entries(reach).flatMap(([k, s]) => [...s].filter(n => !(REACH_OK[k] || []).includes(n)).map(n => `${k} uses ${n} (${fileOf(n)}); reached by: ${how[k]}`));
  ok('3. what the other modules can reach in the Advertising files that stay uses no later name, but for the listed places', !reachNew.length, reachNew.join('\n'));
  const reachGone = Object.entries(REACH_OK).flatMap(([k, ns]) => ns.filter(n => !(reach[k] && reach[k].has(n))).map(n => `${k}: ${n}`));
  ok('…and every listed place is still there', !reachGone.length, reachGone.join(', '));

  // 4. functions stay functions; tabs are added when the page opens
  const fnNames = new Set(units.filter(u => isLater(u.f) && u.node.type === 'FunctionDeclaration').map(u => u.node.id.name));
  const wrote = units.flatMap(u => [...u.uses].filter(([n, x]) => x.write && fnNames.has(n)).map(([n]) => `${u.f}:${u.line} assigns to ${n}`));
  ok('4. nobody assigns to a later file\'s function (the page and the later file would each keep their own)', !wrote.length, wrote.join('\n'));
  const tabs = units.filter(u => isLater(u.f)).flatMap(u => [...u.uses].filter(([n, x]) => TAB_LISTS.includes(n) && x.now).map(([n]) => `${u.f}:${u.line} touches ${n} in its own lines`));
  ok('…and no later file adds a tab: that has to happen when the page opens', !tabs.length, tabs.join('\n'));
} else console.log('  (nothing comes later: no border to check)');

/* =============================================== C. ONE SCOPE =============================================== */
console.log('C. one scope: a made-up app, whole and split');
{
  const mark = f => `/* ${'='.repeat(30)} FILE: src/app/${f} ${'='.repeat(30)} */\n`;
  const A = `
const LOG = [];
let counter = 1;
function stayFn() { return typeof laterFn === 'function' ? laterFn(2) : 'not yet'; }
function bump() { LATER_LET += 10; return LATER_LET; }             // a file that stays writes a later file's variable
function readBack() { return [LATER_CONST, LATER_LET, pa, pb, first, rest.join('+'), typeof LaterClass, GEN_SUM, AWAITED, lateVar, m1, m2]; }
`;
  const B = `
const LATER_CONST = hoisted() + counter;                           // a function used above its own line, and a name of the page
let LATER_LET = 5, m1 = 'one',
  m2 = 'two';
var lateVar = 'v';
const { pa, pb = 7 } = { pa: 3 };
const [first, ...rest] = ['f', 'r1', 'r2'];
class LaterClass { static hi() { return 'class'; } }
function hoisted() { return 100; }
function laterFn(x) { LATER_LET += x; counter += 1; return LaterClass.hi() + LATER_LET; }     // writes its own variable and the page's
async function laterAsync() { return 'async'; }
function* gen() { yield 1; yield 2; }
const GEN_SUM = [...gen()].reduce((a, b) => a + b, 0);
const AWAITED = await laterAsync();                                // a top-level await
LOG.push('later ran');
`;
  const tail = `
const before = [stayFn(), typeof LATER_CONST, typeof laterFn];
await LOAD();
const out = { before, after: [stayFn(), bump(), laterFn(1), ...readBack()], counter, log: LOG.slice() };
return out;
`;
  const chunk = laterChunk(mark('ads/b.js') + B, ['ads/b.js']);
  const AsyncFunction = (async () => {}).constructor;
  const split = new AsyncFunction('TEXT', `'use strict';\n${A}\n${chunk.section}\nconst LOAD = () => sxLaterRun(TEXT);\n${tail}`);
  const one = new AsyncFunction(`'use strict';\n${A}\nconst LOAD = async () => {};\nconst before = ['not yet', 'undefined', 'undefined'];\n${B}\nconst out = { before, after: [stayFn(), bump(), laterFn(1), ...readBack()], counter, log: LOG.slice() };\nreturn out;`);
  Promise.all([split(chunk.text), one()]).then(([s, o]) => {
    ok('before the later file is in: its names are empty, nothing fails', JSON.stringify(s.before) === JSON.stringify(['not yet', 'undefined', 'undefined']));
    ok('after it: the split app answers exactly as the app in one piece', JSON.stringify(s.after) === JSON.stringify(o.after) && s.counter === o.counter && s.log.join() === o.log.join(), JSON.stringify(s) + '\n' + JSON.stringify(o));
    ok('…with real values (const, let, var, patterns, class, generator, await, both sides writing one variable)', JSON.stringify(o.after) === JSON.stringify(['class7', 17, 'class18', 101, 18, 3, 7, 'f', 'r1+r2', 'function', 3, 'async', 'v', 'one', 'two']) && o.counter === 3, JSON.stringify(o));
    // what the build refuses
    const refuses = (code, word) => { try { laterChunk(mark('ads/x.js') + code, ['ads/x.js']); return 'built'; } catch (e) { return new RegExp(word).test(e.message) && /ads\/x\.js:\d+/.test(e.message) ? '' : e.message; } };
    ok('the build stops, with the file and the line, on: an import', refuses('import x from "y";\n', 'cannot import') === '', refuses('import x from "y";\n', 'cannot import'));
    ok('…an export', refuses('export const a = 1;\n', 'cannot export') === '');
    ok('…a function of its own that is assigned to', refuses('function f() {}\nfunction g() { f = null; }\n', 'is assigned to') === '');
    ok('…a "var" inside a block at the top level', refuses('if (true) { var hidden = 1; }\n', '"var" inside a block') === '');
    ok('…a name declared twice', (() => { try { laterChunk(mark('ads/x.js') + 'var a = 1;\nvar a = 2;\n', ['ads/x.js']); return false; } catch (e) { return /declared twice/.test(e.message); } })());
    return loader();
  }).then(() => {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }).catch(e => { console.log('  FAIL the test itself stopped: ' + (e && e.stack || e)); process.exit(1); });
}

/* =============================================== D. THE LOADER =============================================== */
async function loader() {
  console.log('D. the loader (ads/ads-code.js) with made-up answers');
  const code = read('ads/ads-code.js');
  // A page of made-up pieces. answer(): what the server says next. → what happened.
  const world = (o = {}) => {
    const W = { tab: o.tab || 'st', opened: [], fetched: [], ran: 0, hid: [], card: null, cards: 0, clicks: null, reloads: 0, warn: 0 };
    // every page's pane: showTab shows it (the test does that by hand), this file hides it again and puts its card after it
    const panes = {}, pane = t => panes[t] || (panes[t] = { t, hide: false, classList: { add: c => { if (c === 'hide') { panes[t].hide = true; W.hid.push(t); } }, remove: () => {} }, after: el => { W.card = el; el.at = t; W.cards++; } });
    const el = () => { const e = { className: '', innerHTML: '', cls: [], classList: { add: c => e.cls.push(c) }, querySelector: () => ({ classList: { add: c => e.cls.push('bar ' + c) }, style: { setProperty: () => {} } }), remove() { if (W.card === e) W.card = null; } }; return e; };
    const env = {
      $: id => pane(id.slice(4)), capId: t => t, NAV_GROUPS: [{ key: 'ads', tabs: ['st', 'camp', 'today', 'weekly'] }, { key: 'sales', tabs: ['sales'] }, { key: 'inv', tabs: ['age', 'invguard'], head: { dataset: { ads: 'invguard' } } }],
      showTab: t => { W.opened.push(t); pane(t).hide = false; }, adlCard: T => Object.assign(el(), { words: T }), ADL_TXT: { st: ['Reading your search terms', '', 'table'], camp: ['Opening your campaigns', '', 'table'] },
      pkError: x => JSON.stringify(x), auth: { currentUser: o.signedOut ? null : {} },
      fetch: f => { W.fetched.push(f); return o.answer(W.fetched.length); },
      document: { createElement: el, addEventListener: (t, f) => { W.clicks = f; } }, location: { reload: () => { W.reloads++; } },
      console: { warn: () => { W.warn++; } }, setTimeout: () => 0,
    };
    if (!o.whole) { env.sxLater = () => ({ file: 'sellora-later-abc.js', mark: '/* sellora-later abc */' }); env.sxLaterRun = c => { W.ran++; return o.run ? o.run(c) : Promise.resolve(); }; }
    const keys = Object.keys(env);
    const api = Function(...keys, 'W', `'use strict'; let TAB_NOW = W.tab; Object.defineProperty(W, 'now', { set: v => { TAB_NOW = v; }, get: () => TAB_NOW });\n${code}\nreturn { adsCodeWait, adsCodeWaits, adsCodeIn, adsCodeLoad, adsCodeState, adsCodeTab };`)(...keys.map(k => env[k]), W);
    // a page picked in the menu, as showTab does it: the page on screen changes, its pane is shown, then the question
    W.pick = t => { W.now = t; pane(t).hide = false; return api.adsCodeWait(t); };
    W.pane = pane;
    return Object.assign(W, api);
  };
  const text = (body = '') => ({ ok: true, status: 200, text: async () => '/* sellora-later abc */\n' + body });
  const tick = () => new Promise(r => setImmediate(r));
  const failText = W => (W.card && /adc-fail/.test(W.card.className) ? W.card.innerHTML : '');
  const waitCard = (W, t) => !!W.card && W.card.at === t && W.card.cls.includes('adc-wait') && W.card.cls.includes('bar is-any');

  let W = world({ answer: () => Promise.resolve(text()) });
  ok('a page outside the Advertising menu never waits, and nothing is fetched', W.adsCodeWait('sales') === false && !W.fetched.length);
  ok('Inventory Age does not wait either: its menu does not name it as a page with Advertising\'s code', W.pick('age') === false && !W.fetched.length && !W.pane('age').hide);
  const waits = W.pick('st');
  ok('an Advertising page waits: true, and until its code is in it is not open: its pane is hidden again', waits === true && W.adsCodeWaits('st') && W.pane('st').hide && !W.opened.length);
  ok('…in its place stands the loading card with the page\'s own words, its bar going to and fro', waitCard(W, 'st') && W.card.words[0] === 'Reading your search terms');
  W.pick('st');
  ok('…asked again for the same page (showTab has shown the pane again): hidden again, the same card stays', W.pane('st').hide && W.cards === 1 && waitCard(W, 'st'));
  await tick(); await tick();
  ok('…this version\'s file is fetched', W.fetched[0] === 'sellora-later-abc.js');
  ok('asked twice while it loads: still one fetch, run once, and the page opened once when the code is in', W.fetched.length === 1 && W.ran === 1 && W.opened.join() === 'st' && W.adsCodeIn());
  ok('…the card is taken away first, and showTab shows the page (its loader shows its own loading card)', W.card === null && !W.pane('st').hide);
  ok('after that no page waits and nothing is fetched again', W.pick('camp') === false && W.adsCodeWaits('camp') === false && W.fetched.length === 1 && !W.pane('camp').hide);

  W = world({ answer: () => Promise.resolve(text()) });
  W.pick('weekly');
  ok('a page with no loading words of its own waits under general ones', waitCard(W, 'weekly') && W.card.words[0] === 'Opening this page');
  W = world({ answer: () => Promise.resolve(text()) });
  const guard = W.pick('invguard');
  ok('Inventory Guard, opened first from the Inventory menu, waits for the same code: its pane hidden, a loading card in its place', guard === true && W.adsCodeWaits('invguard') && W.pane('invguard').hide && !!W.card && W.card.at === 'invguard' && !W.opened.length);
  await tick(); await tick();
  ok('…and is opened when the code is in', W.opened.join() === 'invguard' && W.fetched.length === 1 && W.ran === 1 && W.card === null && !W.pane('invguard').hide);
  W = world({ answer: () => Promise.resolve(text()) });
  W.pick('st'); W.pick('camp');
  ok('another Advertising page picked while it loads: its own card, in its place, and the first page\'s card is gone', waitCard(W, 'camp') && W.card.words[0] === 'Opening your campaigns' && W.pane('camp').hide && W.pane('st').hide);
  await tick(); await tick();
  ok('…only the page on screen is opened when the code is in', W.opened.join() === 'camp' && W.fetched.length === 1 && W.card === null);
  W = world({ answer: () => Promise.resolve(text()) });
  W.pick('st');
  const left = W.pick('sales');
  ok('a page outside Advertising picked while it loads: it opens as always, and the card that waited goes at once', left === false && W.card === null && !W.pane('sales').hide && W.pane('st').hide);
  await tick(); await tick();
  ok('…the code is in, and no page is opened over it', W.adsCodeIn() && !W.opened.length && W.card === null);
  W = world({ signedOut: true, answer: () => Promise.resolve(text()) });
  W.pick('st');
  await tick(); await tick();
  ok('signed out meanwhile: no page is opened', W.adsCodeIn() && !W.opened.length);

  W = world({ answer: n => (n === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(text())) });
  W.pick('st');
  await tick(); await tick();
  ok('no answer from the server: the page says so and offers "Try again"; nothing was run', /Could not open this page/.test(failText(W)) && /Try again/.test(failText(W)) && W.ran === 0 && !W.opened.length && W.adsCodeWaits('st'));
  ok('…in the place of the loading card, and the page is still not open', W.card.at === 'st' && W.cards === 2 && W.pane('st').hide);
  W.clicks({ target: { closest: () => ({ dataset: { adc: 'again' } }) } });
  ok('…"Try again": the loading card again', waitCard(W, 'st'));
  await tick(); await tick();
  ok('…it fetches again, and the page opens', W.fetched.length === 2 && W.ran === 1 && W.opened.join() === 'st' && W.card === null);
  W = world({ answer: () => Promise.reject(new Error('offline')) });
  W.pick('st'); W.pick('sales');
  await tick(); await tick();
  const over = W.card, again = W.pick('st'), card = waitCard(W, 'st');
  await tick();
  ok('no answer while another page is on screen: nothing is put over that page, and the next opening asks again', over === null && again === true && card && W.fetched.length === 2);

  W = world({ answer: () => Promise.resolve({ ok: false, status: 404, text: async () => 'not found' }) });
  W.pick('st');
  await tick(); await tick();
  ok('the file is gone (404): "A new version of Sellora is ready", with "Update now"', /A new version of Sellora is ready/.test(failText(W)) && /Update now/.test(failText(W)) && W.ran === 0);
  W.clicks({ target: { closest: () => ({ dataset: { adc: 'reload' } }) } });
  ok('…"Update now" reloads the page', W.reloads === 1);
  W = world({ answer: () => Promise.resolve({ ok: true, status: 200, text: async () => '<!doctype html><html>the page itself</html>' }) });
  W.pick('st');
  await tick(); await tick();
  ok('the server answers with the page itself, or another version\'s file: never run, "A new version of Sellora is ready"', W.ran === 0 && /A new version of Sellora is ready/.test(failText(W)));
  W = world({ answer: () => Promise.resolve({ ok: false, status: 503, text: async () => '' }) });
  W.pick('st');
  await tick(); await tick();
  ok('the server is down (503): "Try again"', /Try again/.test(failText(W)) && W.ran === 0);

  W = world({ answer: () => Promise.resolve(text()), run: () => Promise.reject(new Error('stopped half way')) });
  W.pick('st');
  await tick(); await tick();
  ok('the code stops while it runs: "Reload Sellora"', /did not start/.test(failText(W)) && /Reload Sellora/.test(failText(W)) && !W.opened.length);
  W.pick('st');
  await tick(); await tick();
  ok('…and it is never fetched or run a second time in this tab', W.fetched.length === 1 && W.ran === 1 && W.adsCodeState().st === 'broken' && /Reload Sellora/.test(failText(W)));

  // adsPageTurn (ads/ads-leave.js), run as it is, with the later names empty as the page has them before the code is in
  const turn = (waits, prev, now) => {
    const T = { did: [], emptied: [] };
    const env = { adsLeft: () => false, adsKit: f => f(), mkLoad: () => T.did.push('mkLoad'), ensureToday: () => T.did.push('ensureToday'), ensureBuilder: () => T.did.push('ensureBuilder'),
      adsFreshAsk: t => T.did.push('fresh ' + t), adsCodeWaits: t => waits.includes(t), $: id => ({ set innerHTML(v) { T.emptied.push(id); }, contains: () => false }), PKG: { grids: {} }, pkgDrop: () => {}, pxLeave: () => T.did.push('pxLeave'),
      ADSX: waits.length ? undefined : { leave: () => T.did.push('ADSX.leave') }, ADSH: waits.length ? undefined : { leave: () => T.did.push('ADSH.leave') }, document: undefined, TAB_NOW: now };
    const keys = Object.keys(env);
    try { Function(...keys, `'use strict';\n${read('ads/ads-leave.js')}\nreturn adsPageTurn;`)(...keys.map(k => env[k]))(prev, now); } catch (e) { T.err = String(e); }
    return T;
  };
  const ADS = ['trends', 'st', 'today', 'cbuild'];
  let T = turn(ADS, 'sales', 'today');
  ok('adsPageTurn, the page that comes waits for its code: it opens nothing', !T.err && !T.did.length && !T.emptied.length, T.err || T.did.join());
  T = turn(ADS, 'trends', 'st');
  ok('…from the Overview (which waited too) to another Advertising page: nothing opened, nothing emptied, no error', !T.err && !T.did.length && !T.emptied.length, T.err || T.did.join());
  T = turn(ADS, 'trends', 'sales');
  ok('…from the Overview that waited to a page outside Advertising: nothing to empty, no error (ADSX is not there yet)', !T.err && T.did.join() === 'fresh sales' && !T.emptied.length, T.err || T.did.join());
  T = turn([], 'trends', 'today');
  await tick();
  ok('with the code in: as before, Today is opened and the Overview that was left is emptied', !T.err && T.did.join() === 'mkLoad,fresh today,ADSX.leave,ADSH.leave,ensureToday' && T.emptied.length > 0, T.err || T.did.join());

  W = world({ whole: true, answer: () => Promise.reject(new Error('never asked')) });
  ok('a page built with nothing for later: no page ever waits, nothing is fetched, no pane is hidden', W.pick('st') === false && W.adsCodeIn() && !W.fetched.length && !W.pane('st').hide && W.card === null);
}
