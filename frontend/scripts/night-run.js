#!/usr/bin/env node
/* THE PAGE'S OWN CODE, RUN BY THE SERVER AT NIGHT (24 Dec 2026, PR 13 of Vishesh's Advertising plan).
 *
 * WHY: the Today list and the Campaign builder's ready words are worked out in the page, from its own rules (src/app/ads/). For the server
 * to make them at night there are two ways: write the rules a second time on the server, where the two would drift apart, or let the
 * server run the page's own code. This is the second: every file of src/app/ORDER in one sandbox without a screen, the nightly
 * figures and the saved lists handed in, and the page's own nlMake() (src/app/ads/night-list.js) asked for the answer.
 *
 * WHO RUNS IT: the backend's timer `today` (backend/src/modules/ads/timers/today.ts) starts this file as a process of its own, so nothing it
 * does can hold up or bring down the backend. It is given no key and no address: it can only ask its parent for a few named
 * things, over the line Node opens between the two (process.send).
 *   it asks   { ask: <n>, what: 'cache' | 'stock' | 'doc' | 'list', name }     one nightly cache, one brand's stock, one saved
 *             document (adsSettings/SP), every document of one collection (adsActions)
 *   it gets   { to: <n>, text } the answer's JSON as text (null: there is none), or { to: <n>, err }
 *   it ends   { done: { v, today, words, asked, ms, rss } } or { failed: <why> }
 *
 * WHAT IT MAY READ is listed below (CACHES, DOCS, LISTS). Anything else the page's code asks for ends the run with its name: a new thing the
 * rules read must be added here, never quietly missed. NONE is what the page reads for its own drawing and the lists do not need:
 * answered with "not there". NOTHING IS WRITTEN: what the page's code saves on its way (a change found done at Amazon, …) stays in
 * this process's memory and is gone with it.
 * Tested by tests/ads-night-test.js (the same made-up account in the page and here: the same list, line by line).
 *
 * A SECOND JOB (25 Dec 2026): started with the word `weekly` it folds last night's reports into the weekly store instead (night-weekly.js, for
 * the timer `weeksave`), with the same page without a screen and a list of its own of what it may read. */
/* global queueMicrotask, TextEncoder, TextDecoder, Blob, structuredClone, AbortController */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { nightFiles, nightVersion } = require('./night-version.js');

/* ---------- what it may read ---------- */
const CACHES = /^(srchTerm|targeting|adGroup|adEntities|adPortfolios|side_adPortfolios|adBudgets|adIds|(st|tgt|plc)(Settled|Recent)|ads|daily|lmMeta|lmListings_(SP|CPC)_\d+_\d+)$/;
const DOCS = /^(adsSettings\/(SP|CPC)|history\/adsmarks|audit\/(weekly|weeklylog|costs)|weeklyrows\/[\w.-]+|imgsnap\/(SP|CPC)|imgrows\/(SP|CPC)_\d+)$/;   // (imgsnap, imgrows: only on a day the listing cache is over 24 hours old)
const LISTS = /^(adsActions|weeklyrows)$/;
// The page reads these too, and the lists do not depend on them: the day's list as people keep it, the "Apply" switch, screens' own things.
const NONE = /^(history\/adstoday|config\/adsApply)$/;

/* ---------- a page without a screen ---------- */
function element(id) {
  const cls = new Set(/^pane/.test(id) ? ['hide'] : []);
  return {
    id, value: '', checked: false, disabled: false, hidden: false, innerHTML: '', textContent: '', title: '', className: '', dataset: {}, options: [], children: [], childNodes: [], files: [], clientWidth: 0, scrollTop: 0,
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c),
      toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; },
    },
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, hasAttribute: () => false,
    querySelector: () => null, querySelectorAll: () => [], closest: () => null, contains: () => false, matches: () => false,
    appendChild: x => x, append() {}, prepend() {}, insertBefore: x => x, insertAdjacentHTML() {}, insertAdjacentElement() {}, before() {}, after() {}, replaceWith() {}, replaceChildren() {}, remove() {},
    scrollIntoView() {}, focus() {}, blur() {}, click() {}, select() {}, setSelectionRange() {}, showModal() {}, close() {}, cloneNode: () => element(id),
    getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 }), getContext: () => null,
  };
}
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: () => null, length: 0 }; };

/* The saved documents, as the page gets them on the server (vendor/erp-data/build.js __r1Doc): plain JSON, a time in one of these fields
 * a thing with toDate(). */
const TIMES = ['at', 'dataAt', 'saved', 'updatedAt'];
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const stampOf = s => { const d = new Date(s); return { toDate: () => new Date(d), toMillis: () => d.getTime(), seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0, toJSON: () => s, toString: () => s, valueOf: () => d.getTime() }; };
function snapOf(ref, v) {
  const out = v == null ? undefined : v;
  if (out && typeof out === 'object') TIMES.forEach(f => { if (typeof out[f] === 'string' && ISO.test(out[f])) out[f] = stampOf(out[f]); });
  return { id: ref.id, ref, exists: () => v != null, data: () => out, get: f => (out || {})[f] };
}

/** The page's code in a sandbox. o: { front, ask(what, name) → text or null, now: () => ms (a test's clock), may: another list of what it may read }
 *  → { run(code), asked: ['cache srchTerm', …], failed: Map 'cache srchTerm' → it and why, missing: what it asked for that is not on the lists,
 *  kept: Map path → what the page's code saved, as text (it stays in this process) } */
function page(o) {
  const may = o.may || { CACHES, DOCS, LISTS, NONE };
  const app = path.join(o.front, 'src', 'app'), asked = [], failed = new Map(), missing = [], kept = new Map();
  // One thing from the parent. A failure is written down as well as thrown: the page's code goes on without what it could not read, and a list
  // made so would be a wrong one. (Some it asks for again by itself after a moment: read then, it is no failure any more.)
  const ask = async (what, name) => {
    const k = what + ' ' + name;
    asked.push(k);
    try { const x = await o.ask(what, name); failed.delete(k); return x; } catch (e) { failed.set(k, k + ': ' + ((e && e.message) || e)); throw e; }
  };
  const not = what => { missing.push(what); return new Error('the night run may not read ' + what); };
  // --- the backend: ?cache=<name> and the stock, the two things these lists ask it for ---
  const fetch = async url => {
    const q = new URL(String(url)).searchParams, name = q.get('cache'), brand = q.get('brand');
    let text;
    if (name && may.CACHES.test(name)) {
      const t = await ask('cache', name);
      text = t == null ? JSON.stringify({ ok: false, error: `nothing cached for "${name}" yet` }) : `{"ok":true,"name":${JSON.stringify(name)},"data":${name === 'lmMeta' ? listingsOnly(t) : /^lmListings_/.test(name) ? withoutTexts(t) : t}}`;
    } else if (q.get('route') === 'stock:get' && /^(SP|CPC)$/.test(brand || '')) text = await ask('stock', brand);
    else throw not('the backend\'s ' + (name ? 'cache ' + name : [...q.keys()].filter(k => k !== 'key').map(k => k + '=' + q.get(k)).join('&')));
    return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
  };
  // --- the saved documents ---
  const read = async p => {
    if (kept.has(p)) return JSON.parse(kept.get(p));
    if (may.NONE.test(p)) return null;
    if (!may.DOCS.test(p)) throw not('the document ' + p);
    const t = await ask('doc', p);
    return t == null ? null : JSON.parse(t);
  };
  const plain = v => (v === undefined ? 'null' : JSON.stringify(v));
  const merge = (a, b) => { Object.entries(b || {}).forEach(([k, x]) => { a[k] = x && typeof x === 'object' && !Array.isArray(x) ? merge(a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? a[k] : {}, x) : x; }); return a; };
  const write = async (p, v, opt) => { kept.set(p, plain(opt && opt.merge ? merge((await read(p).catch(() => null)) || {}, JSON.parse(plain(v))) : v)); };   // in this process only
  const doc = (...a) => { const s = a.slice(1).join('/').split('/'), id = s.pop(); return { id, path: s.concat(id).join('/'), parent: { id: s.join('/') } }; };
  const collection = (...a) => ({ id: a.slice(1).join('/'), path: a.slice(1).join('/') });
  const getDocs = async q => {
    const c = q && q.col ? q.col : q;
    if (!may.LISTS.test(c.path) || (q && q.col)) throw not('the collection ' + c.path + (q && q.col ? ' (a search in it)' : ''));
    const t = await ask('list', c.path), docs = (t == null ? [] : JSON.parse(t)).map(x => snapOf({ id: x.id, path: c.path + '/' + x.id, parent: c }, x.data));
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
  };
  const getDoc = async r => snapOf(r, await read(r.path));
  const runTransaction = async (db, fn) => {
    const later = [], tx = { get: getDoc, set: (r, v, opt) => { later.push([r.path, v, opt]); return tx; }, update: (r, v) => { later.push([r.path, v, { merge: true }]); return tx; }, delete: () => tx };
    const out = await fn(tx);
    for (const x of later) await write(...x);
    return out;
  };
  // --- the page around the code ---
  const els = new Map(), el = id => els.get(id) || els.set(id, element(id)).get(id), none = () => {};
  const document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], getElementsByClassName: () => [], getElementsByTagName: () => [], createElement: () => element(''), createElementNS: () => element(''),
    createTextNode: () => element(''), createDocumentFragment: () => element(''), addEventListener: none, removeEventListener: none, dispatchEvent: () => true, body: element('body'), head: element('head'), documentElement: element('html'),
    visibilityState: 'visible', hidden: false, cookie: '', title: '', activeElement: null, fonts: { ready: Promise.resolve() } };
  // the page's clock: this process's, or the one a test sets
  const RealDate = Date, now = o.now || null;
  const PageDate = now ? class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } } : RealDate;
  // What a page starts by itself when it opens (looking for a newer version, other screens' own checks) does not start here: a timer set while the
  // files load never goes off, a repeating one never at all. The ones the lists' own code sets later are real.
  let loaded = false;
  const later = (f, ms, ...a) => (loaded ? setTimeout(f, ms, ...a) : 0);
  const say = { log: none, info: none, debug: none, table: none, group: none, groupEnd: none, time: none, timeEnd: none, warn: none, error: none };
  const base = {
    console: say, document, fetch, Date: PageDate, Intl, setTimeout: later, clearTimeout, setInterval: () => 0, clearInterval: none, requestAnimationFrame: () => 0, cancelAnimationFrame: none, queueMicrotask, performance: { now: () => PageDate.now(), mark: none, measure: none },
    TextEncoder, TextDecoder, URL, URLSearchParams, Blob, structuredClone, AbortController, crypto: globalThis.crypto, localStorage: store(), sessionStorage: store(),
    location: { search: '', hash: '', href: 'https://night.invalid/', protocol: 'https:', host: 'night.invalid', hostname: 'night.invalid', pathname: '/', origin: 'https://night.invalid', reload: none, replace: none }, history: { replaceState: none, pushState: none, state: null },
    navigator: { userAgent: '', language: 'en-GB', onLine: true, platform: '' }, matchMedia: () => ({ matches: false, addEventListener: none, removeEventListener: none, addListener: none }), getComputedStyle: () => ({ getPropertyValue: () => '' }),
    addEventListener: none, removeEventListener: none, dispatchEvent: () => true, innerWidth: 1400, innerHeight: 900, scrollTo: none, alert: none, confirm: () => false, prompt: () => null, open: () => null,
    CustomEvent: class { constructor(type, x) { this.type = type; this.detail = x && x.detail; } }, Event: class { constructor(type) { this.type = type; } }, MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} unobserve() {} },
    IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} }, CSS: { escape: String, supports: () => false },
    // what core/setup.js brings in from Google's sign-in and document kit: nobody is signed in, and the documents are the ones above
    initializeApp: () => ({}), app: {}, getAuth: () => ({}), auth: { currentUser: null }, onAuthStateChanged: none, signInWithEmailAndPassword: async () => { throw new Error('nobody signs in here'); }, signOut: async () => {}, sendEmailVerification: async () => {}, sendPasswordResetEmail: async () => {}, setPersistence: async () => {}, indexedDBLocalPersistence: {}, browserSessionPersistence: {},
    getFirestore: () => ({}), doc, collection, getDoc, getDocs, getDocsFromServer: getDocs, setDoc: (r, v, opt) => write(r.path, v, opt), addDoc: async (c, v) => { const r = doc(null, c.path, 'n' + kept.size); await write(r.path, v); return r; }, deleteDoc: async () => {},
    runTransaction, serverTimestamp: () => new PageDate().toISOString(), onSnapshot: () => none, query: (col, ...cs) => ({ col, cs }), where: (...a) => a, orderBy: (...a) => a, limit: n => n,
  };
  base.window = base.self = base;
  const ctx = vm.createContext(base), run = (code, name) => vm.runInContext(code, ctx, { filename: name || 'night' });
  run(fs.readFileSync(path.join(o.front, 'config', 'backend.js'), 'utf8'), 'config/backend.js');
  base.SELLORA_NIGHT_V = nightVersion(o.front);
  run(nightFiles(app).filter(f => f !== 'core/setup.js').map(f => `/* ${f} */\n` + fs.readFileSync(path.join(app, f), 'utf8')).join('\n;\n'), 'src/app');
  // who the page's code thinks is looking: an account that may see everything, of both brands, with no name and no address
  run(`ME = { email: '', admin: true, approve: false, tabs: TABS.slice(), brands: [], accessView: false }; TAB_OK = t => TABS.includes(t); TAB_NOW = ''; API = { url: 'https://night.invalid/exec', key: '' };`);
  loaded = true;
  return { run, asked, failed, missing, kept };
}
// The listing cache's index without the parts these lists do not use (Amazon's catalogue pages, A+): the page's code then does not ask for them.
function listingsOnly(text) {
  const m = JSON.parse(text);
  if (m && m.parts) { m.parts = { listings: m.parts.listings }; delete m.aplus; }
  return JSON.stringify(m);
}

// A listing without its texts and pictures: half of everything that is read, and these lists go by its status and its product type alone
// (ads-night-test.js makes them with and without: the same).
const LISTING_TEXTS = ['bl', 'd', 'kw', 'hl', 'img'];
function withoutTexts(text) {
  const part = JSON.parse(text);
  Object.values((part && part.items) || {}).forEach(x => { if (x) LISTING_TEXTS.forEach(k => { delete x[k]; }); });
  return JSON.stringify(part);
}

/** Make both lists. → { v, today, words, asked }. Throws when anything could not be read: half a list is not a list. */
async function nightRun(o) {
  const P = page(o);
  const wrong = () => (P.failed.size ? 'could not read ' + [...P.failed.values()].join('; ') : P.missing.length ? 'the page now reads ' + [...new Set(P.missing)].join(', ') + ': add it to frontend/scripts/night-run.js' : '');
  let out;
  try { out = JSON.parse(await P.run('niteMake().then(x => JSON.stringify(x))')); } catch (e) { throw new Error(wrong() || String((e && e.message) || e), { cause: e }); }
  if (wrong()) throw new Error(wrong());
  return { v: nightVersion(o.front), today: out.today, words: out.words, asked: P.asked };
}
module.exports = { nightRun, page, CACHES, DOCS, LISTS, NONE };

/* ---------- as a process of the backend ---------- */
if (require.main === module) {
  if (!process.send) { console.error('Run by the backend (backend/src/modules/ads/timers/page-run.ts), not by hand.'); process.exit(2); }
  const wait = new Map(), t0 = Date.now();
  let n = 0;
  process.on('message', m => { const w = m && wait.get(m.to); if (!w) return; wait.delete(m.to); if (m.err) w.no(new Error(m.err)); else w.yes(m.text == null ? null : m.text); });
  process.on('disconnect', () => process.exit(3));       // the backend is gone: nobody to make it for
  const end = msg => process.send(msg, () => process.exit(0));
  const ask = (what, name) => new Promise((yes, no) => { const id = ++n; wait.set(id, { yes, no }); process.send({ ask: id, what, name }); });
  process.on('uncaughtException', e => end({ failed: String((e && e.message) || e).slice(0, 400) }));
  process.on('unhandledRejection', () => {});            // a side read of the page's code that nobody waits for; the ones that count are in failed
  const job = process.argv[2] === 'weekly' ? require('./night-weekly.js').weeklyRun : nightRun;
  job({ front: path.join(__dirname, '..'), ask }).then(
    r => end({ done: Object.assign(r, { ms: Date.now() - t0, rss: Math.round(process.resourceUsage().maxRSS / 1024) }) }),
    e => end({ failed: String((e && e.message) || e).slice(0, 400) }));
}
