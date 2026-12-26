/* OUR OWN TEST (never touched by the sync): THE LOCK ON "APPLY TO AMAZON" (26 Dec 2026; vishesh: "that lock will wait for these safety parts"), over
 * the real files in one sandbox, on stand-ins only: no backend, no Firebase, no Amazon. The only "backend" is a function of this test that counts
 * what is sent to it.   node tests/ads-apply-lock-test.js
 * Covers:
 *   1. as the page stands today: five safety checks, none marked built, so Apply is locked
 *   2. THE SWITCH ALONE OPENS NOTHING: with config/adsApply { on, editor, route } all true and an admin, every path that could send a change (the
 *      review list, its undo, the shared bar of the page kit, Inventory Guard, Dayparting) sends nothing and says what is missing
 *   3. nothing written in the settings can stand for a safety check
 *   4. each of the five alone keeps it shut; so does each of the other steps with all five built; an account without the right stays shut
 *   5. all of it there: it opens, and the same paths do send (to this test) — so the checks above can fail
 *   6. the button: one look and one wording while locked; a place with no Apply of its own stays shut also after the lock opens
 *   7. in the code: every request that applies or undoes asks the lock first, and the five marks stand in one place, in no settings
 * What a person sees on every page: tests/sellora-ads-apply-everywhere-chrome-test.js. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const APP = path.join(__dirname, '..', 'src', 'app');
const FILES = ['core/page-kit.js', 'sales/sales-dashboard.js', 'ads/ads-numbers.js', 'ads/ads-dates.js', 'ads/first-screens.js', 'ads/ads-marks.js', 'ads/deal-calendar.js', 'ads/planner.js', 'ads/completed-deals.js',
  'ads/account-trends.js', 'ads/search-terms.js', 'ads/daypart.js', 'ads/daypart-cal.js', 'ads/daypart-demo.js', 'ads/inv-guard.js', 'ads/ppc-history.js', 'reimb/reimb-core.js'];
const SRC = FILES.map(f => `/* ${f} */\n` + fs.readFileSync(path.join(APP, f), 'utf8')).join('\n;\n');

function makeEl(id) {
  const cls = new Set();
  return { id, value: '', checked: false, innerHTML: '', textContent: '', dataset: {}, style: { setProperty() {} }, disabled: false, title: '', options: [],
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], focus() {}, closest: () => null,
    insertAdjacentHTML() {}, appendChild() {}, scrollIntoView() {} };
}
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
const STUBS = [];
// cfg: the settings document config/adsApply; safe: which of the five are built (default: as the code has them); me: the account. posts: what was sent.
function app(o) {
  for (let tries = 0; tries < 400; tries++) {
    const els = {}, store = {}, posts = [], $ = id => els[id] || (els[id] = makeEl(id));
    const base = { $, els, posts, console: { log() {}, warn() {}, error() {}, info() {} }, Intl, Math, JSON, Promise, Set, Map, WeakMap, Number, String, Object, Array, isFinite, isNaN, parseFloat, parseInt, Symbol, Proxy, Error,
      RegExp, TextEncoder, TextDecoder, Uint8Array, setTimeout: (f, ms) => { if (!(ms > 1000)) Promise.resolve().then(f); return 0; }, clearTimeout() {}, setInterval: () => 0, requestAnimationFrame: () => 0,
      localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
      document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => makeEl('a') }, window: { addEventListener() {} },
      navigator: { userAgent: '', userAgentData: { platform: 'Windows', brands: [] } }, location: { search: '', hash: '' },
      ME: Object.assign({ email: 'asha.verma@example.com', admin: true, tabs: ['st'] }, o.me || {}), auth: { currentUser: { uid: 'u1', getIdToken: async () => 'tok' } }, API: { url: 'https://backend.example/exec', key: 'k' }, API_ERR: '',
      fetch: async (url, init) => { const b = JSON.parse(init.body); posts.push(b); return { text: async () => JSON.stringify({ ok: true, results: (b.calls || []).map(c => ({ ids: c.ids, ok: true, would: 'ok' })) }) }; },
      db: {}, doc: (d, c, id) => ({ c, id }), collection: (d, c) => ({ c }), query: () => ({}), where: () => ({}), orderBy: () => ({}),
      getDoc: async ref => (ref.c === 'config' && ref.id === 'adsApply' && o.cfg ? { exists: () => true, data: () => o.cfg } : { exists: () => false, data: () => ({}) }),
      getDocs: async () => { throw new Error('not in this check'); }, setDoc: async () => { throw new Error('not expected'); }, deleteDoc: async () => {}, runTransaction: async () => { throw new Error('not expected'); }, onSnapshot: () => () => {},
      indexedDB: { open: () => { throw new Error('no IndexedDB here'); } }, BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, adBrands: () => ['SP', 'CPC'], tBrands: () => ['SP', 'CPC'] };
    STUBS.forEach(n => { if (!(n in base)) base[n] = stub(); });
    const ctx = vm.createContext(base);
    try {
      vm.runInContext(SRC, ctx, { filename: 'apply-lock.js' });
      ctx.run = code => vm.runInContext(code, ctx);
      ctx.run(`ST_RL.where = 'local'; STS.where = 'fs'; ST.ent = { at: '', d: { SP: { cp: {}, ag: {}, kw: {} } } };`);
      if (o.safe) ctx.run(`STA_SAFE.forEach((x, i) => { x.ok = ${JSON.stringify(o.safe)}[i]; });`);
      return ctx;
    } catch (e) {
      const m = /^(\w+) is not defined/.exec(e.message);
      if (m && !STUBS.includes(m[1])) { STUBS.push(m[1]); continue; }
      throw e;
    }
  }
  throw new Error('sandbox: too many missing globals');
}
const ALL = { on: true, dryRun: false, editor: true, route: true }, FIVE = [true, true, true, true, true];
const less = (o, k) => { const c = Object.assign({}, o); delete c[k]; return c; };
// Every way a change could leave the page, tried one after another. → { what: answer }, and how many requests went out.
const ITEM = `{ id: 'x1', brand: 'SP', kind: 'neg', status: 'approved', term: 'blue mat', cid: 'C1', ag: 'G1', cn: 'c', agn: 'g', neg: { type: 'negativeExact', level: 'ag' }, trail: [] }`;
async function tryAll(C) {
  C.run(`ST_RL.items = [${ITEM}];`);
  const said = {};
  said.review = await C.run(`staApply(ST_RL.items.slice())`);
  said.undo = await C.run(`staUnapply({ id: 'x2', brand: 'SP', status: 'applied', trail: [], undoCall: { method: 'PUT', path: '/sp/keywords', body: {} } })`);
  said.bar = (await C.run(`pkApplyItems([pkStateItem('SP', { cid: 'C1', ag: 'G1', sku: 'S1' }, 'pause-ad')], false)`)).msg;
  said.barDry = (await C.run(`pkApplyItems([pkStateItem('SP', { cid: 'C1', ag: 'G1', sku: 'S1' }, 'pause-ad')], true)`)).msg;
  said.stock = (await C.run(`igApply([], true)`)).msg;
  said.hours = (await C.run(`dpApply(dpRules('SP', { '5|1': 10, '5|2': 10 }, ['C1'], 'up'), true)`)).msg;
  return { said, sent: C.posts.length, on: C.run('staApplyOn()') };
}
const shut = r => r.sent === 0 && r.on === false && Object.values(r.said).every(m => /^Apply is not switched on yet — Waiting for: /.test(m));

(async () => {
  console.log('== 1. as the page stands today ==');
  {
    const C = app({});
    eq('five safety checks, and none is marked built yet (the change that builds one marks it, and says so here)', JSON.parse(C.run('JSON.stringify(STA_SAFE.map(x => x.ok))')), [false, false, false, false, false]);
    eq('Apply waits for five steps, the safety checks one of them', JSON.parse(C.run('JSON.stringify(staApplySteps().map(s => s.s))')),
      ['Amazon edit permission (Editor role on the Ads login)', 'the backend Apply route', 'the safety checks on the server (0 of 5 ready)', 'the Apply switch', 'your Apply right']);
    ok('nothing can be sent', shut(await tryAll(C)));
  }

  console.log('== 2. the switch alone opens nothing ==');
  {
    const only = app({ cfg: { on: true, dryRun: false } }), a = await tryAll(only);
    ok('config/adsApply { on: true }, an admin: every path shut, nothing sent', shut(a), a);
    const C = app({ cfg: ALL }), r = await tryAll(C);
    ok('…with the Editor role and the route marked there too: still shut, nothing sent', shut(r), r);
    eq('…and what is left to wait for is the safety checks, no other step', [...new Set(Object.values(r.said))], ['Apply is not switched on yet — Waiting for: The safety checks on the server: 0 of 5 are ready — your Sellora admin']);
    eq('the item it was pressed for is as it was', JSON.parse(C.run('JSON.stringify(ST_RL.items.map(x => [x.id, x.status, x.trail.length]))')), [['x1', 'approved', 0]]);
  }

  console.log('== 3. no setting stands for a safety check ==');
  for (const more of [{ safe: true }, { safe: 5 }, { safety: FIVE }, { STA_SAFE: FIVE.map((x, i) => ({ e: i + 1, ok: true })) }, { checks: true, steps: [], ok: true }]) {
    ok('config/adsApply with ' + Object.keys(more).join(', ') + ' in it: shut', shut(await tryAll(app({ cfg: Object.assign({}, ALL, more) }))));
  }
  for (const v of ['true', 1, {}]) ok(`a mark that is not exactly true (${JSON.stringify(v)}) does not count`, shut(await tryAll(app({ cfg: ALL, safe: [true, true, true, true, v] }))));
  {
    const C = app({ cfg: ALL, safe: FIVE });
    C.run('STA_SAFE.length = 4;');
    ok('a check taken off the list does not make it "all there"', shut(await tryAll(C)));
  }

  console.log('== 4. every step is needed ==');
  for (let i = 0; i < 5; i++) {
    const C = app({ cfg: ALL, safe: FIVE.map((x, j) => j !== i) }), r = await tryAll(C);
    ok(`safety check ${i + 1} missing, everything else there: shut`, shut(r) && /4 of 5 are ready/.test(r.said.review), r);
  }
  for (const k of ['on', 'editor', 'route']) ok(`all five built, "${k}" not set: shut`, shut(await tryAll(app({ cfg: less(ALL, k), safe: FIVE }))));
  ok('all five built, the settings not there at all: shut', shut(await tryAll(app({ safe: FIVE }))));
  ok('all of it, for an account without the Apply right: shut', shut(await tryAll(app({ cfg: ALL, safe: FIVE, me: { admin: false } }))));

  console.log('== 5. with every step there it opens (so the checks above can fail) ==');
  {
    const C = app({ cfg: ALL, safe: FIVE }), r = await tryAll(C);
    ok('the lock is open', r.on === true && C.run('staApplyWhy()') === '', r);
    eq('the same paths send now, to this test: the review list, its undo, the bar of the page kit twice, Dayparting (Inventory Guard had nothing ticked)', C.posts.map(p => [p.ads, p.dryRun]), [['apply', false], ['undo', false], ['apply', false], ['apply', true], ['apply', true]]);
    const D = app({ cfg: Object.assign({}, ALL, { dryRun: true }), safe: FIVE });
    await tryAll(D);
    ok('with the settings on "dry run only", every request says so', D.posts.length === 5 && D.posts.every(p => p.dryRun === true), D.posts.map(p => p.dryRun));
  }

  console.log('== 6. the button ==');
  {
    const L = app({ cfg: ALL }), O = app({ cfg: ALL, safe: FIVE }), N = app({ cfg: ALL, safe: FIVE, me: { admin: false } });
    for (const C of [L, O, N]) { await C.run('staApplyCfg()'); C.run(`pkActions({ id: 'b', list: () => [{ act: 'pause', what: 'Pause', where: 'w' }], apply: async () => ({ msg: '' }), review: async () => '', bulk: async () => '' });`); }
    const B = /^<button type="button" class="pk-apply is-locked[ a-z-]*"[^>]* disabled>🔒 Apply to Amazon<\/button>$/;
    const btns = h => String(h).match(/<button[^>]*pk-apply[^>]*>[^<]*<\/button>/g) || [];
    ok('locked: a bar of the page kit has the one locked button, beside Send to review and Add to bulk file', btns(L.run(`pkActionsHtml('b')`)).length === 1 && B.test(btns(L.run(`pkActionsHtml('b')`))[0]) && /Send to review/.test(L.run(`pkActionsHtml('b')`)));
    ok('…and so has a place with no Apply of its own, the same button', btns(L.run('pkLockSet()')).length === 1 && B.test(btns(L.run('pkLockSet()'))[0]));
    ok('why, in the same words', /Apply is locked: Sellora can't change ads at Amazon yet\. Use Send to review for now\./.test(strip(L.run(`pkActionsHtml('b')`))) && /Apply is locked: Sellora can't change ads at Amazon yet\. Use Send to review for now\./.test(strip(L.run('pkLockSet()'))));
    ok('open: the bar\'s button can be pressed, with no lock and no reason', /class="pk-apply" data-pkact="apply" data-pkid="b">Apply to Amazon</.test(O.run(`pkActionsHtml('b')`)) && !/is-locked|Apply is locked/.test(O.run(`pkActionsHtml('b')`)));
    ok('…a place with no Apply of its own stays shut, and says why there', B.test(btns(O.run('pkLockSet()'))[0]) && /Apply is locked: it is not ready in this place yet\. Use Send to review for now\./.test(strip(O.run('pkLockSet()'))), strip(O.run('pkLockSet()')));
    ok('only the account\'s right is missing: it says so, and who can give it', /Apply is locked for your account\. An admin can allow it on the Access page\./.test(strip(N.run(`pkActionsHtml('b')`))));
    ok('…but not in a place with no Apply of its own, where the right would open nothing', /Apply is locked: it is not ready in this place yet\./.test(strip(N.run('pkLockSet()'))) && !/Access page/.test(N.run('pkLockSet()')), strip(N.run('pkLockSet()')));
    N.run(`document.documentElement = { classList: { contains: () => false } }`);
    ok('in a browser with the Advertising layout switched off, such a place is as it was before; the page\'s own Apply still shows its lock', N.run('pkLockSet()') === '' && /is-locked/.test(N.run(`pkActionsHtml('b')`)));
  }

  console.log('== 7. in the code ==');
  {
    const src = {}, walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(f => (f.isDirectory() ? walk(path.join(d, f.name)) : f.name.endsWith('.js') && (src[path.relative(APP, path.join(d, f.name)).replace(/\\/g, '/')] = fs.readFileSync(path.join(d, f.name), 'utf8').replace(/\r\n/g, '\n'))));
    walk(APP);
    const asks = [];
    for (const [f, s] of Object.entries(src)) for (const m of s.matchAll(/adsPost\(\{ ads: '(\w+)'/g)) {
      const at = s.lastIndexOf('\nasync function ', m.index), head = s.slice(at, m.index);
      asks.push([f, m[1], (/^\nasync function (\w+)/.exec(head) || [])[1], /\n {2}await staApplyCfg\(\);\n {2}if \(!staApplyOn\(\)\) return /.test(head)]);
    }
    eq('every request that applies or undoes stands in a function that asks the lock first', asks.sort((p, q) => (p[0] + p[2] < q[0] + q[2] ? -1 : 1)),
      [['ads/daypart.js', 'apply', 'dpApply', true], ['ads/search-terms.js', 'apply', 'staApply', true], ['ads/search-terms.js', 'undo', 'staUnapply', true], ['core/page-kit.js', 'apply', 'pkApplyItems', true]]);
    eq('no other request to apply is written another way', Object.entries(src).filter(([, s]) => /ads:\s*['"`](apply|undo)/.test(s.replace(/adsPost\(\{ ads: '(apply|undo)'/g, '').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''))).map(([f]) => f), []);
    eq('the five marks stand in one file', Object.entries(src).filter(([, s]) => /STA_SAFE/.test(s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''))).map(([f]) => f), ['ads/search-terms.js']);
    ok('…and nothing in it changes one while the page runs', !/STA_SAFE[^;\n]*\.ok = |STA_SAFE\.(push|splice|length =(?!=))/.test(src['ads/search-terms.js']) && (src['ads/search-terms.js'].match(/STA_SAFE\b/g) || []).length >= 3);
    eq('the page never writes the settings of Apply', Object.entries(src).filter(([, s]) => /(setDoc|updateDoc|tx\.set)\([^;\n]*adsApply'/.test(s) && /'config', 'adsApply'/.test((s.match(/(setDoc|updateDoc|tx\.set)\([^;\n]*/g) || []).join('\n'))).map(([f]) => f), []);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e && e.stack || e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
