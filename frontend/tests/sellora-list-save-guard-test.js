/* OUR OWN TEST: a shared list that did not load is never wiped by the next save (23 Dec 2026).
 * These lists are one document each, written whole. When the read had failed the page held an empty list, and one saved change
 * replaced everybody's entries: 500 became 1. core/save-errors.js listRead / listMustBeRead now stand between the two.
 * Each list's OWN load and save functions are taken from src/ and run against a stand-in database (made-up data, no network):
 *   1. the read failed        → the save is refused, in words, and the 500 entries are still there;
 *   2. the read worked        → the save goes through: 501;
 *   3. there is no list yet   → a really empty list can still be saved: 1;
 *   4. the lists that read by themselves when they save (Fix-all log, Season Planner log, headings, allowed words): a failed read
 *      is tried once more, a read still under way is waited for, and nothing sent meanwhile is lost;
 *   5. the PPC change log is read even when there is no weekly store yet.
 *   node tests/sellora-list-save-guard-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const APP = path.join(__dirname, '..', 'src', 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const src = f => fs.readFileSync(path.join(APP, f), 'utf8').replace(/\r\n/g, '\n');
/** The source of the named top-level functions of one file, as they are (each ends at the first "}" in column 0). */
const take = (file, names) => names.map(n => {
  const m = new RegExp('^(?:async )?function ' + n + '\\([\\s\\S]*?\\n}\\n', 'm').exec(src(file));
  if (!m) throw new Error(file + ': function ' + n + ' not found');
  return m[0];
}).join('\n');

/* ----- the stand-in database: documents by path; MODE.fail makes every read fail, MODE.hold keeps reads waiting ----- */
function database(docs) {
  const store = JSON.parse(JSON.stringify(docs || {})), MODE = { fail: false, hold: null, reads: 0, writes: 0 };
  const api = {
    db: {}, serverTimestamp: () => 0, doc: (_, c, id) => c + '/' + id, collection: (_, c) => c,
    getDoc: async p => {
      MODE.reads++;
      if (MODE.fail) throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
      const v = store[p] === undefined ? undefined : JSON.parse(JSON.stringify(store[p]));
      if (MODE.hold) await MODE.hold;
      return { id: p, exists: () => v !== undefined, data: () => v };
    },
    getDocs: async () => { throw new Error('one by one'); },
    setDoc: async (p, d) => { MODE.writes++; store[p] = JSON.parse(JSON.stringify(d)); },
    // one save: 'a.b' is the field b of a; null takes the field out (as the database layer, vendor/erp-data/build.js)
    runTransaction: async (_, fn) => {
      const put = [], r = await fn({ get: p => api.getDoc(p), set: (p, d) => put.push([p, d]), update: (p, d) => put.push([p, d, 1]) });
      put.forEach(([p, d, some]) => {
        MODE.writes++;
        const v = JSON.parse(JSON.stringify(d));
        if (!some) { store[p] = v; return; }
        Object.entries(v).forEach(([k, x]) => { const at = k.split('.'), last = at.pop(), o = at.reduce((y, f) => y[f] || (y[f] = {}), store[p]); if (x === null) delete o[last]; else o[last] = x; });
      });
      return r;
    },
  };
  return { store, MODE, api };
}
/** One page: save-errors.js, the state the functions use, the functions; then the names in `out` are handed back. */
function page(D, state, code, out) {
  const env = Object.assign({ ME: { email: 'tester@example.com' }, BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, aMsg: () => {}, faRedraw: () => {} }, D.api);
  return new Function(...Object.keys(env), src('core/save-errors.js') + '\n' + state + '\n' + code + '\nreturn { saveErrWords, ' + out + ' };')(...Object.values(env));
}
const many = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, i) => f(i)));
const rows = n => Array.from({ length: n }, (_, i) => ({ id: 'old' + i }));
const size = x => (x == null ? 0 : Array.isArray(x) ? x.length : Object.keys(x).length);

const LAUNCH_JS = take('listing/launch.js', ['migrateAuditSlot', 'loadAuditCache', 'saveAuditCache', 'loadManualParents', 'saveManualParents', 'loadLaunch', 'saveLaunch']);
const LAUNCH_STATE = 'let AUDIT = { SP: {}, CPC: {} }, AUDIT_MANUAL = { SP: {}, CPC: {} }, LAUNCH = { SP: {}, CPC: {} }, AUDIT_LOADED = false;';
const launchPage = (D, out) => page(D, LAUNCH_STATE, LAUNCH_JS, out);
const CPY_JS = take('listing/listing-copy.js', ['cpyHsLoad', 'cpyListReady', 'cpyHsSave', 'cpyVocLoad', 'cpyVocAllow']);
const CPY_STATE = `const CPY_HS_DOC = 'cpyheads', CPY_VOC_DOC = 'cpywords', cpyLine = s => String(s || '').trim(), cpyHsKey = (b, p) => b + '|' + p, cpyHsChanged = () => {};
  const CPY_HS = { saved: {}, read: false, edit: null }, CPY_VOC = { allow: {}, read: false, memo: new Map() };`;
const FIX_JS = take('listing/fix-all.js', ['faLogLoad', 'faLogRead', 'faLogAdd', 'faLogSave']), FIX_STATE = 'const FA_LOG_MAX = 800, FA = { log: null, logLoading: false, logErr: "" };';
const SEA_JS = take('listing/season-planner.js', ['spLogLoad', 'spLogAdd']), SEA_STATE = 'const SP_LOG_MAX = 1500, SP = { log: null, logErr: "", itemsKey: "" };';
const PPC_JS = take('ads/ppc-organic.js', ['wChunks', 'loadWeekly_', 'loadWeeklyLog', 'saveWeeklyLog']), PPC_STATE = 'let WEEKLY = { weeks: [], rows: {} }, W_LOG = [];';

/* ----- the eleven lists: where each is kept, 500 entries in it, its page, its load, "one change, then save" → the error's words or '' ----- */
const said = async (P, f) => { try { const r = await f(); return r === false ? 'false' : typeof r === 'string' ? r : ''; } catch (e) { return P.saveErrWords(e); } };
const LISTS = [
  { name: 'unit costs', at: 'audit/costs', full: { c: many(500, i => ['B' + i, { c: 5 }]) }, n: d => size(d.c),
    page: D => page(D, 'const PF_DEFAULT_MODEL = {}; let PF_MODEL = {}, COST = {}, COST_AT = "", PF_LOADED = false, PF_UNREAD = "", PF_SAVING = Promise.resolve(); const PF_MANY = 60, PF_WAIT = new Map();', take('sales/profit-margin.js', ['loadCosts', 'saveCosts']), 'load: loadCosts, one: () => { COST.NEW = { c: 9 }; return saveCosts({ costs: { NEW: COST.NEW } }); }') },
  { name: 'parent names', at: 'parentnames/SP', full: { n: many(500, i => ['B' + i, { v: 'Name ' + i }]) }, n: d => size(d.n),
    page: D => page(D, 'let PNAME = { SP: {}, CPC: {} }, PNAME_LOADED = false;', take('listing/listing-rules-tab.js', ['loadParentNames', 'saveParentNames']), 'load: loadParentNames, one: () => { PNAME.SP.NEW = { v: "New" }; return saveParentNames("SP"); }') },
  { name: 'launch details', at: 'auditlaunch/SP', full: { p: many(500, i => ['B' + i, { note: 'n' + i }]) }, n: d => size(d.p),
    page: D => launchPage(D, 'load: loadLaunch, one: () => { LAUNCH.SP.NEW = { note: "new" }; return saveLaunch("SP"); }') },
  { name: 'hand-typed parents', at: 'auditmanual/SP', full: { p: many(500, i => ['B' + i, { name: 'p' + i }]) }, n: d => size(d.p),
    page: D => launchPage(D, 'load: loadManualParents, one: () => { AUDIT_MANUAL.SP.NEW = { name: "new" }; return saveManualParents("SP"); }') },
  { name: 'attachments', at: 'audit/SP', full: { docs: many(500, i => ['B' + i, { brief: { v: [{ url: 'https://example.com/' + i }] } }]) }, n: d => size(d.docs),
    page: D => launchPage(D, 'load: loadAuditCache, one: () => { AUDIT.SP.NEW = { brief: { v: [{ url: "https://example.com/new" }] } }; return saveAuditCache("SP"); }') },
  { name: 'the Deal Calendar plan', at: 'audit/deals', full: { chunks: 1, plan: many(500, i => ['B' + i + '|2026-12-20', { t: 'deal' }]) }, more: { 'dealrows/0': { r: [{ asin: 'B1' }] } }, n: d => size(d.plan),
    page: D => page(D, 'const DEALS = { recs: [], at: "" }, D_CHUNK = 400; let D_ENTRIES = [], D_EVENTS = {}, D_PLAN = {}, D_IMG = {}, D_HDA = [], D_HDA_MIN = 30;', take('ads/deal-calendar.js', ['loadDeals', 'saveDeals']), 'load: loadDeals, one: () => { D_PLAN["NEW|2026-12-20"] = { t: "deal" }; return saveDeals(false); }') },
  { name: 'the PPC change log', at: 'audit/weeklylog', full: { entries: rows(500) }, n: d => size(d.entries),
    page: D => page(D, PPC_STATE, PPC_JS, 'load: loadWeekly_, one: () => { W_LOG.push({ id: "new" }); return saveWeeklyLog(); }') },
  { name: 'the Season Planner log', at: 'listingrules/seasonlog', full: { rows: rows(500) }, n: d => size(d.rows), page: D => page(D, SEA_STATE, SEA_JS, 'SP, load: spLogLoad, one: () => spLogAdd([{ id: "new" }]), add: spLogAdd, state: () => SP.log') },
  { name: 'the Fix-all log', at: 'listingrules/fixlog', full: { rows: rows(500) }, n: d => size(d.rows), page: D => page(D, FIX_STATE, FIX_JS, 'load: faLogLoad, one: () => faLogAdd([{ id: "new" }]), add: faLogAdd, state: () => FA.log') },
  { name: 'team headings', at: 'history/cpyheads', full: { styles: many(500, i => ['B' + i + '|APRON', { heads: ['A'] }]) }, n: d => size(d.styles),
    page: D => page(D, CPY_STATE, CPY_JS, 'start: () => { CPY_HS.loading = cpyHsLoad(); return CPY_HS.loading; }, load: () => { CPY_HS.loading = cpyHsLoad(); return CPY_HS.loading; }, one: () => cpyHsSave("Ridhi", "NEW", ["Soft"])') },
  { name: 'allowed words', at: 'history/cpywords', full: { allow: many(500, i => ['B' + i + '|APRON', ['w']]) }, n: d => size(d.allow),
    page: D => page(D, CPY_STATE, CPY_JS, 'start: () => { CPY_VOC.loading = cpyVocLoad(); return CPY_VOC.loading; }, load: () => { CPY_VOC.loading = cpyVocLoad(); return CPY_VOC.loading; }, one: () => cpyVocAllow("Ridhi", "NEW", "table")') },
];
const withFull = L => database(Object.assign({ [L.at]: L.full }, L.more));

(async () => {
  console.log('== 1. the read failed: the save is refused and the 500 entries stay ==');
  for (const L of LISTS) {
    const D = withFull(L), P = L.page(D);
    D.MODE.fail = true;
    await P.load();
    const why = await said(P, P.one);
    ok(`${L.name}: still 500, nothing written`, L.n(D.store[L.at]) === 500 && D.MODE.writes === 0, `${L.n(D.store[L.at])} left, ${D.MODE.writes} written`);
    ok('…and the save says why', why === 'false' || /the saved list did not load, .*reload the page and try again/.test(why), why || '(nothing said)');
  }

  console.log('== 2. the read worked: the change is saved with the 500 ==');
  for (const L of LISTS) {
    const D = withFull(L), P = L.page(D);
    await P.load();
    const why = await said(P, P.one);
    ok(`${L.name}: 501`, L.n(D.store[L.at]) === 501 && !why, `${L.n(D.store[L.at])} ${why}`);
  }

  console.log('== 3. no list yet: a really empty list can still be saved ==');
  for (const L of LISTS) {
    const D = database({}), P = L.page(D);
    await P.load();
    const why = await said(P, P.one);
    ok(`${L.name}: the first entry is saved`, !!D.store[L.at] && L.n(D.store[L.at]) === 1 && !why, why || JSON.stringify(D.store[L.at]));
  }

  console.log('== 4. the lists that read by themselves when they save ==');
  for (const L of LISTS.slice(7)) {
    const D = withFull(L), P = L.page(D);
    D.MODE.fail = true;
    await P.load();
    D.MODE.fail = false;                                   // the database is back when the person saves
    const why = await said(P, P.one);
    ok(`${L.name}: a failed read is tried once more at the save, then 501`, L.n(D.store[L.at]) === 501 && !why, `${L.n(D.store[L.at])} ${why}`);
  }
  for (const L of LISTS.slice(8)) {
    const D = withFull(L), P = L.page(D);
    let go;
    D.MODE.hold = new Promise(r => { go = r; });
    const reading = P.load(), saving = said(P, P.one);      // saved while the first read is still on its way
    D.MODE.hold = null;
    go();
    await reading;
    const why = await saving;
    ok(`${L.name}: a save during the read waits for it, then 501`, L.n(D.store[L.at]) === 501 && !why, `${L.n(D.store[L.at])} ${why}`);
  }
  for (const L of LISTS.slice(7, 9)) {
    const D = withFull(L), P = L.page(D);
    D.MODE.fail = true;
    await P.load();
    await P.add([{ id: 'first' }]);
    ok(`${L.name}: what was sent while it could not be read stays on this page (Put back)`, P.state().map(r => r.id).join() === 'first', JSON.stringify(P.state()));
    D.MODE.fail = false;
    await P.add([{ id: 'second' }]);
    const ids = D.store[L.at].rows.map(r => r.id);
    ok('…and goes in with the next save: both on top of the 500', ids.length === 502 && ids.slice(0, 3).join() === 'second,first,old0', ids.length + ' ' + ids.slice(0, 3));
  }

  console.log('== 5. a part of it did not load ==');
  {
    const L = LISTS[5], D = withFull(L), P = L.page(D), get = D.api.getDoc;
    const D2 = Object.assign({}, D, { api: Object.assign({}, D.api, { getDoc: p => (/^dealrows\//.test(p) ? Promise.reject(new Error('offline')) : get(p)) }) }), P2 = L.page(D2);
    await P2.load();
    const why = await said(P2, P2.one);
    ok('the Deal Calendar read but not its recommendations: not saved (their count would be lost)', D.MODE.writes === 0 && /did not load/.test(why), why);
    await P.load();
    ok('…and with all of it read: saved', !(await said(P, P.one)) && D.store['audit/deals'].chunks === 1 && D.store['audit/deals'].n === 1);
  }
  {
    const D = database({ 'audit/weeklylog': { entries: rows(500) } }), P = LISTS[6].page(D);   // no audit/weekly
    await P.load();
    ok('the PPC change log is read, and saved with its 500, when there is no weekly store yet', !(await said(P, P.one)) && size(D.store['audit/weeklylog'].entries) === 501, size(D.store['audit/weeklylog'].entries));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the suite stopped — ' + (e && e.stack)); process.exit(1); });
