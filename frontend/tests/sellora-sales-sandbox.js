/* NOT A TEST: what the Sales pages' own suites share. app({ now, files, ctx, vals }) loads the page's files as they are, in one scope, with the clock at `now`,
 * made-up elements, and nothing outside (no network, no database: give baCall, getDoc … in ctx). A name of a file that is not loaded becomes an inert stub.
 * page-kit.js comes as its two parts these pages use ("Try again" and pkEsc), save-errors.js whole.
 *   C.run(code) in the page's scope · C.$(id) an element · text(C, id) what it says, without its tags · C.store this browser's localStorage */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8').replace(/\r\n/g, '\n');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('page-kit.js: ' + (i < 0 ? a : b) + ' is not there'); return s.slice(i, j); };
const KIT = () => { const s = read('core/page-kit.js'); return between(s, 'const pkEsc = ', '\n') + '\n' + between(s, '/* ---------- "Try again"', '/* ---------- the product ----------'); };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
const STUBS = [];
function makeEl(id, vals) {
  const cls = new Set(), on = {};
  let html = '';
  return { get innerHTML() { return html; }, set innerHTML(v) { html = String(v); }, get textContent() { return plain(html); }, set textContent(v) { html = pkText(v); },   // (one content, as in a browser)
    id, value: vals[id] != null ? vals[id] : '', checked: false, hidden: false, title: '', dataset: {}, style: {}, disabled: false, options: [], className: '', on,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, want) => { const v = want === undefined ? !cls.has(c) : !!want; if (v) cls.add(c); else cls.delete(c); return v; } },
    addEventListener(t, f) { (on[t] = on[t] || []).push(f); }, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    querySelector: () => null, querySelectorAll: () => [], focus() {}, closest: () => null, insertAdjacentHTML(w, h) { html += h; }, appendChild() {}, scrollIntoView() {} };
}
const pkText = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const plain = h => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
function app({ now, files, ctx, vals, store }) {
  const SRC = ['core/save-errors.js'].concat(files).map(read).concat(KIT()).join('\n;\n');
  for (let tries = 0; tries < 400; tries++) {
    const els = {}, kept = store || {};
    const $ = id => { const e = els[id] || (els[id] = makeEl(id, vals || {})); return e; };
    const base = Object.assign({ __now: Date.parse(now), $, els, console: { log() {}, table() {}, warn() {}, error() {} }, Intl, Math, JSON, Promise, Set, Map, WeakMap, Number, String, Object, Array, isFinite, isNaN, parseFloat, parseInt,
      Symbol, Proxy, Error, RegExp, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, performance: { now: () => 0 }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, removeItem: k => { delete kept[k]; } },
      document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: id => els[id] || null, visibilityState: 'visible', createElement: () => makeEl('x', {}), activeElement: null, body: {} },
      window: { addEventListener() {} }, ME: { email: 'x@example.com', admin: true, tabs: [], brands: [] }, adBrands: () => ['SP', 'CPC'], tBrands: () => ['SP', 'CPC'],
      BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, W_MON: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] }, ctx);
    STUBS.forEach(n => { if (!(n in base)) base[n] = stub(); });
    vm.createContext(base);
    vm.runInContext('(() => { const RD = Date; class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(globalThis.__now); } static now() { return globalThis.__now; } } globalThis.Date = FD; })();', base);
    try {
      vm.runInContext(SRC, base, { filename: 'app.js' });
      base.run = code => vm.runInContext(code, base);
      base.store = kept;
      return base;
    } catch (e) {
      const m = /^(\w+) is not defined/.exec(e.message), dup = /Identifier '(\w+)' has already been declared/.exec(e.message);
      if (m && !STUBS.includes(m[1])) { STUBS.push(m[1]); continue; }
      if (dup && dup[1] in base) { const i = STUBS.indexOf(dup[1]); if (i >= 0) { STUBS.splice(i, 1); continue; } }
      throw e;
    }
  }
  throw new Error('sandbox: too many missing globals');
}
const text = (C, id) => plain(C.$(id).innerHTML.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** A suite's counters: ok(name, cond, extra), eq(name, got, want), done() prints the count and ends with the right exit code. */
function counter() {
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
  return { ok, eq: (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want }),
    threw: e => { fail++; console.log('  FAIL threw — ' + ((e && e.stack) || e)); }, done: () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
}
module.exports = { app, text, read, counter };
