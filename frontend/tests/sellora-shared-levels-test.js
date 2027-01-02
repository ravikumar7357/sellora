/* OUR OWN TEST (never touched by the sync): the shared levels of Sales Alerts and the Forecast (sales/sales-alerts.js alLevels, alLevelsOf, alStoreSave;
 * sales/forecast.js foStoreLoad, foStoreSave), with the real click handlers, two or three "PCs" and one stand-in database that saves as the ERP's does
 * (vendor/erp-data/build.js setDoc with merge: every leaf by itself, an empty map in place of what was there).
 *   a level typed back to its default is the default for everybody · two people who change two levels both keep theirs · "Back to defaults" too ·
 *   an empty box, a word or an unchanged box saves nothing · a level that could not be shared stays here and goes with the next save ·
 *   "Try again" beside a save or a read that failed, also after a reload, for levels and for dismissed alerts ·
 *   the Forecast says when 60 days is only a default, and typing 60 sets it.   node tests/sellora-shared-levels-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const SRC = p => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', p), 'utf8');
const CODE = ['core/save-errors.js', 'sales/sales-alerts.js', 'sales/forecast.js'].map(SRC).join('\n');

const DB = {};                                    // { 'history/forecast': {…} }: one for every PC
let OFF = false, WRITES = [];
function merge(into, from) {
  Object.keys(from).forEach(k => {
    const v = from[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) merge(into[k] && typeof into[k] === 'object' ? into[k] : (into[k] = {}), v);
    else if (v === null) delete into[k]; else into[k] = v;
  });
}
const copy = v => JSON.parse(JSON.stringify(v));
/** One PC: its own browser store, the page's code, and press(page, act, boxes) → the page's own handler, awaited. */
function pc(who, ls) {
  const store = ls || {}, on = [];
  let boxes = [];
  const document = { addEventListener: (t, f) => { if (t === 'click') on.push(f); }, getElementById: () => null, querySelector: () => null, querySelectorAll: q => (/-set\]$/.test(q) ? boxes : []) };
  const ctx = vm.createContext({ console, Intl, Math, JSON, Number, String, Object, Array, Set, Map, WeakMap, Promise, Date, isFinite, setTimeout, clearTimeout, document, addEventListener() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    ME: { admin: true, tabs: [], email: who }, SD: { at: '', d: {} }, SD_CH: 'SP', sdToday: () => '2026-11-25',
    db: {}, doc: (d, a, b) => a + '/' + b, pkRetryBtn: id => `<button type="button" class="sta-btn sm" data-pkretry="${id}">Try again</button>`,      // core/page-kit.js: its own press is pkTryAgain
    getDoc: async k => { if (OFF) throw Object.assign(new Error('x'), { code: 'unavailable' }); return { exists: () => k in DB, data: () => copy(DB[k]) }; },
    setDoc: async (k, v, o) => { if (OFF) throw Object.assign(new Error('x'), { code: 'unavailable' }); WRITES.push([k, copy(v)]); if (o && o.merge) merge(DB[k] || (DB[k] = {}), copy(v)); else DB[k] = copy(v); } });
  vm.runInContext(CODE + '\n;this.__x = { AL, FO, AL_DEF, FO_DEF, alStart, foStart, alStoreLoad, foStoreLoad, alAgain, foAgain, foBarHtml, foSetHtml, foUnsetHtml, foCompute };', ctx);
  const X = ctx.__x;
  X.alStart(); X.foStart();
  const PAGE = { fo: ['foAct', 'foSet'], al: ['alAct', 'alSet'] };
  return Object.assign(X, { store, click: async t => { for (const f of on) await f({ target: t, preventDefault() {} }); },
    open: async () => { await X.alStoreLoad(); await X.foStoreLoad(); return X; },
    lead: k => Object.assign({}, X.FO_DEF, X.FO.store.settings)[k], level: k => Object.assign({}, X.AL_DEF, X.AL.store.settings)[k],
    press: async (page, act, typed) => {          // the boxes as the page draws them: the levels in use, and what was typed over them
      const used = page === 'fo' ? Object.assign({}, X.FO_DEF, X.FO.store.settings) : Object.assign({}, X.AL_DEF, X.AL.store.settings);
      const un = k => page === 'fo' && k !== 'soon' && !(k in X.FO.store.settings);      // (a lead time nobody typed: an empty box)
      boxes = Object.keys(used).map(k => ({ dataset: Object.assign({ [PAGE[page][1]]: k }, un(k) && { unset: '1' }), value: String(typed && k in typed ? typed[k] : un(k) ? '' : used[k]) }));
      const t = { dataset: { [PAGE[page][0]]: act }, disabled: false, closest: q => (page === 'fo' ? q === '#paneFcast' || /data-fo-act/.test(q) : /#alPane/.test(q)) ? t : null, matches: () => false };
      for (const f of on) await f({ target: t, preventDefault() {} });
    } });
}

(async () => {
  for (const [page, name, key, def, other, otherDef, docId] of [['fo', 'Forecast', 'leadSP', 60, 'leadCPC', 60, 'history/forecast'], ['al', 'Sales Alerts', 'drop', 25, 'minWeek', 500, 'history/salesalerts']]) {
    console.log('== ' + name + ' ==');
    const get = (X, k) => (page === 'fo' ? X.lead(k) : X.level(k)), msg = X => (page === 'fo' ? X.FO.msg : X.AL.msg);
    Object.keys(DB).forEach(k => delete DB[k]);
    const A = await pc('a@x').open(), B = await pc('b@x').open();
    await A.press(page, 'save-set', { [key]: 45, [other]: 70 });
    await B.open();
    ok('two levels changed: another PC shows both', get(B, key) === 45 && get(B, other) === 70, [get(B, key), get(B, other)]);
    await A.press(page, 'save-set', { [key]: def });
    await B.open();
    ok(`one typed back to its default (${def}): another PC shows ${def}, the other one stays`, get(B, key) === def && get(B, other) === 70, [get(B, key), get(B, other)]);
    ok('…and the page says it was saved', /saved\.$/.test(msg(A)), msg(A));

    // B changed a level itself once, so its browser holds a copy of its own: A puts everything back
    await B.press(page, 'save-set', { [key]: 33 });
    await A.open();
    await A.press(page, 'reset-set');
    await B.open();
    ok('"Back to defaults": a PC that had saved a level of its own shows the default too', get(B, key) === def && get(B, other) === otherDef, [get(B, key), get(B, other)]);

    // both pages open, two levels, two people
    await A.open(); await B.open();
    await A.press(page, 'save-set', { [key]: 50 });
    await B.press(page, 'save-set', { [other]: 90 });
    await A.open();
    ok('two people change two levels: both are kept', get(A, key) === 50 && get(A, other) === 90, [get(A, key), get(A, other)]);

    const before = WRITES.length, was = copy(DB[docId]);
    await A.press(page, 'save-set');
    await A.press(page, 'save-set', { [key]: '' });
    await A.press(page, 'save-set', { [key]: 'abc' });
    await A.press(page, 'save-set', { [key]: -5 });
    ok('nothing changed, a box left empty, a word, a minus: nothing is saved, and the page says so', WRITES.length === before && JSON.stringify(DB[docId]) === JSON.stringify(was) && get(A, key) === 50 && /Nothing to save/.test(msg(A)), [WRITES.length - before, get(A, key), msg(A)]);

    // the line is off
    OFF = true;
    await A.press(page, 'save-set', { [key]: 20 });
    ok('the save fails: the page says it is in this browser only, and why', get(A, key) === 20 && /Saved in this browser only/.test(msg(A)) && /internet connection/.test(msg(A)), msg(A));
    OFF = false;
    await B.open();
    ok('…another PC still shows the shared level', get(B, key) === 50, get(B, key));
    const A2 = await pc('a@x', A.store).open();
    ok('…opened again, this browser still holds it', get(A2, key) === 20, get(A2, key));
    await A2.press(page, 'save-set', { [other]: 77 });
    await B.open();
    ok('…and it goes with the next save, for everybody', get(B, key) === 20 && get(B, other) === 77, [get(B, key), get(B, other)]);
    await B.press(page, 'save-set', { [key]: 30 });
    await A2.open();
    ok('…after which a colleague\'s newer level shows here', get(A2, key) === 30, get(A2, key));
  }
  console.log('== "Try again" ==');
  for (const [page, name, key, docId] of [['fo', 'Forecast', 'leadSP', 'history/forecast'], ['al', 'Sales Alerts', 'drop', 'history/salesalerts']]) {
    const get = (X, k) => (page === 'fo' ? X.lead(k) : X.level(k)), say = X => (page === 'fo' ? X.FO : X.AL), again = X => (page === 'fo' ? X.foAgain() : X.alAgain());
    Object.keys(DB).forEach(k => delete DB[k]);
    const A = await pc('a@x').open(), B = await pc('b@x').open();
    OFF = true;
    await A.press(page, 'save-set', { [key]: 41 });
    ok(name + ': the save fails, the note stands with the reason', /Saved in this browser only/.test(say(A).storeNote), say(A).storeNote);
    await again(A);
    ok('…pressed while the line is still off: the same words, nothing lost', /Saved in this browser only/.test(say(A).storeNote) && get(A, key) === 41 && !DB[docId], say(A).storeNote);
    OFF = false;
    const A2 = await pc('a@x', A.store).open();
    ok('…after a reload the page still says so', /in this browser only, and not saved for everybody yet/.test(say(A2).storeNote) && get(A2, key) === 41, say(A2).storeNote);
    await again(A2);
    await B.open();
    ok('…pressed with the line back: another PC shows the level, and who saved it', get(B, key) === 41 && DB[docId].setBy === 'a@x' && say(A2).storeNote === '' && say(A2).msg === 'Saved for everybody.', [get(B, key), DB[docId], say(A2).msg]);
    OFF = true;
    const C = await pc('c@x').open();
    ok('a read that fails: the reason, and no word of a save', /^The shared settings could not be read \(Sellora could not reach/.test(say(C).storeNote), say(C).storeNote);
    OFF = false;
    const n = WRITES.length;
    await again(C);
    ok('…"Try again" reads them, and writes nothing', get(C, key) === 41 && say(C).storeNote === '' && WRITES.length === n, [get(C, key), say(C).storeNote]);
  }
  {
    const A = await pc('a@x').open();
    ok('the button stands beside the note, and only then', !/data-pkretry/.test(A.foBarHtml()) && (A.FO.storeNote = 'x', /x <button type="button" class="fo-btn" data-pkretry="fcast">Try again</.test(A.foBarHtml())), A.foBarHtml().slice(0, 900));
  }
  {
    Object.keys(DB).forEach(k => delete DB[k]);
    const A = await pc('a@x').open(), t = { dataset: { alAct: 'dismiss', alId: 'SP|P|2026-11-01' }, disabled: false, closest: q => (/#alPane/.test(q) ? t : null) };
    OFF = true;
    await A.click(t);
    OFF = false;
    const A2 = await pc('a@x', A.store).open();
    ok('a dismissed alert that was not shared: still dismissed here, and said', A2.AL.store.marks['SP|P|2026-11-01'].a === 'dismiss' && /not saved for everybody yet/.test(A2.AL.storeNote), A2.AL.storeNote);
    await A2.alAgain();
    ok('…"Try again" shares the mark and no level', DB['history/salesalerts'].marks['SP|P|2026-11-01'].by === 'a@x' && !('settings' in DB['history/salesalerts']) && A2.AL.storeNote === '', DB['history/salesalerts']);
  }
  console.log('== Forecast: 60 days that nobody has typed ==');
  {
    Object.keys(DB).forEach(k => delete DB[k]);
    const A = await pc('a@x').open(), B = await pc('b@x').open();
    const box = (X, k) => (new RegExp('<label class="fo-setl">(?:(?!</label>).)*data-fo-set="' + k + '".*?</label>').exec(X.foSetHtml()) || [''])[0];
    const hero = (X, brand, un) => X.foUnsetHtml({ brand, leadUnset: un }).replace(/<[^>]+>/g, '');
    ok('the settings: "60 days, not set yet" on both, the box empty; "soon" as before', ['leadSP', 'leadCPC'].every(k => /60 days, not set yet/.test(box(A, k)) && /value="" placeholder="60" data-unset="1"/.test(box(A, k))) && /value="30"/.test(box(A, 'soon')) && !/not set/.test(box(A, 'soon')), box(A, 'leadSP'));
    ok('beside the headline: one brand, one of two, both', hero(A, 'SP', ['SP']) === ' · lead time 60 days, not set yet Set it' && hero(A, 'ALL', ['CPC']) === ' · CPC lead time 60 days, not set yet Set it' && hero(A, 'ALL', ['SP', 'CPC']) === ' · lead time 60 days, not set yet Set it' && hero(A, 'SP', []) === '', [hero(A, 'SP', ['SP']), hero(A, 'ALL', ['CPC'])]);
    ok('…the forecast itself knows it, and still counts with 60', JSON.stringify(A.foCompute({ weekly: { rows: { K1: { brand: 'SP', weeks: { '2026-11-15': { u: 5 } } } } }, today: '2026-11-25', brand: 'ALL', settings: { leadCPC: 50 }, now: 0 }).leadUnset) === '["SP"]');
    await A.press('fo', 'save-set', { leadSP: 60 });
    await B.open();
    ok('somebody types 60 for Ridhi: it is set now, for everybody, and CPC still is not', DB['history/forecast'].settings.leadSP === 60 && !('leadCPC' in DB['history/forecast'].settings) && !/not set/.test(box(B, 'leadSP')) && /value="60"/.test(box(B, 'leadSP')) && /not set yet/.test(box(B, 'leadCPC')), DB['history/forecast']);
  }
  console.log('== the marks of Sales Alerts are saved as before ==');
  {
    const A = await pc('a@x').open();
    WRITES = [];
    const t = { dataset: { alAct: 'dismiss', alId: 'SP|P|2026-11-01' }, disabled: false, closest: q => (/#alPane/.test(q) ? t : null) };
    for (const act of ['dismiss', 'undo']) { t.dataset.alAct = act; await A.click(t); }
    ok('dismiss writes its own mark and no level; undo takes it off', WRITES.length === 2 && WRITES.every(w => !('settings' in w[1])) && WRITES[0][1].marks['SP|P|2026-11-01'].a === 'dismiss' && WRITES[1][1].marks['SP|P|2026-11-01'] === null, WRITES);
  }
})().catch(e => { fail++; console.log('  FAIL threw — ' + ((e && e.stack) || e)); }).then(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
