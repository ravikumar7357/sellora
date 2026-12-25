/* OUR OWN TEST (never touched by the sync): ONE-BRAND ACCOUNTS (24 Dec 2026), the setting in Lists & settings that is switched off, over the
 * real files in the stand-in page of ads-today-test.js, with the real adBrands() of core/access.js and made-up accounts.
 *   1. OFF (never switched on; switched off again; cannot be read): every kind of account sees and saves what it did before, one-brand accounts
 *      included; an account with both brands never even asks for the setting
 *   2. ON: an account of one brand cannot save the other brand's target, words or limits; its own brand, and everybody else, as before
 *   3. a page opened before the switch, two brands changed in one go, a refusal in the middle: nothing half saved, and it is said
 *   4. the switch: an admin's only, asks once before it goes on, kept with who and when; a save the database refuses changes nothing
 *   5. Settings → Brands & ad targets: an account of one brand has its own brand's card only (that was so already)
 * The same window in a real browser: sellora-ads-brand-lock-chrome-test.js.
 *   node tests/ads-brand-lock-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { app, settle, strip, J } = require('./ads-today-test.js');
const APP = path.join(__dirname, '..', 'src', 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
const un = h => String(h).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* ---------- the accounts: perms/{email} as the Access page saves it ---------- */
const WHO = { admin: { admin: true, brands: [] }, 'an admin with only Ridhi ticked': { admin: true, brands: ['SP'] }, 'no brand ticked (both)': { admin: false, brands: [] }, 'both brands ticked': { admin: false, brands: ['SP', 'CPC'] },
  'only Ridhi': { admin: false, brands: ['SP'] }, 'only Cotton Print Club': { admin: false, brands: ['CPC'] } };
const ONE = { 'only Ridhi': ['SP', 'CPC'], 'only Cotton Print Club': ['CPC', 'SP'] };      // its own brand, the other one
const NAME = { SP: 'Ridhi', CPC: 'Cotton Print Club' };
const AD_BRANDS = /function adBrands\(\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(APP, 'core/access.js'), 'utf8'))[0];
const LOCK = 'adsSettings/brandLock', P = { SP: 'adsSettings/SP', CPC: 'adsSettings/CPC' };
const DOCS = () => ({ [P.SP]: { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'], productWords: [], blocked: ['cheap'], competitors: [], ig: { low: 7 } }, [P.CPC]: { fallbackTgt: 14, fallbackBe: 36, brandTerms: ['cotton print club'], productWords: [], blocked: ['cheap'], competitors: [], ig: { low: 9 } } });

// one person's page over the shared documents, with the lists read. The window's fields hold what was drawn in them, and are shut when the page shuts them.
async function person(docs, who, o) {
  const C = app(Object.assign({ store: docs, me: Object.assign({ email: 'asha.verma@example.com', tabs: ['st'] }, WHO[who]) }, o || {})), body = C.$('stSetBody');
  let html = '', ids = [];
  Object.defineProperty(body, 'innerHTML', { get: () => html, set: h => {
    html = h;
    ids = [...h.matchAll(/<(?:textarea|input|select) id="(\w+)"/g)].map(m => m[1]);
    ids.forEach(id => { C.$(id).disabled = false; });
    [...h.matchAll(/<textarea id="(\w+)"[^>]*>([^<]*)<\/textarea>/g)].forEach(m => { C.$(m[1]).value = un(m[2]); });
    [...h.matchAll(/<input id="(\w+)"[^>]*?value="([^"]*)"/g)].forEach(m => { C.$(m[1]).value = m[2]; });
    [...h.matchAll(/<select id="(\w+)">([\s\S]*?)<\/select>/g)].forEach(m => { const on = /<option value="([^"]*)" selected/.exec(m[2]) || /<option value="([^"]*)"/.exec(m[2]); C.$(m[1]).value = on ? on[1] : ''; });
  } });
  body.querySelectorAll = () => ids.map(id => C.$(id));
  // the switch's own part of the window, drawn again by itself
  C.document.getElementById = id => (id === 'stSetLock' && /id="stSetLock"/.test(html) ? { set outerHTML(h) { html = html.replace(/<div id="stSetLock">[\s\S]*$/, () => h); } } : null);
  C.run(AD_BRANDS + `\n$('stSet').classList.add('hide'); renderSt = () => {}; atgRedraw = () => {}; staRedrawAds = () => {};`);
  await C.run('atgLoad()');
  C.reads.length = 0;
  C.writes.length = 0;
  return Object.assign(C, { fields: () => ids });
}
const open = async (C, b) => { C.run(`staSetOpen(${JSON.stringify(b)}, 'tgt')`); await settle(6); };
const pressBrand = async (C, b) => { C.els.stSetSeg.on.click.forEach(f => f({ target: { closest: () => ({ dataset: { b } }) } })); await settle(2); };
const save = async C => { await C.run('staSetOk()'); await settle(6); };
const lockBtn = async (C, act) => { await Promise.all(C.els.stSetBody.on.click.map(f => f({ target: { closest: s => (s === '[data-stalock]' ? { dataset: { stalock: act } } : null) } }))); await settle(6); };
const note = C => strip(C.$('stSetNote').innerHTML || C.$('stSetNote').textContent), shut = C => C.$('stSet').classList.contains('hide');
const block = C => { const m = /<div id="stSetLock">[\s\S]*$/.exec(C.$('stSetBody').innerHTML); return m ? strip(m[0]) : ''; };
const viewOnly = C => { const f = C.fields(); return f.length > 8 && f.every(id => C.$(id).disabled === true); }, openAll = C => { const f = C.fields(); return f.length > 8 && f.every(id => C.$(id).disabled === false); };
const refuseLock = docs => ({ globals: { getDoc: async r => { if (r.path === LOCK) throw Object.assign(new Error('The network is down'), { code: 'unavailable' }); const v = docs[r.path]; return { exists: () => v !== undefined, data: () => clone(v) }; } } });

(async () => {
  console.log('== 1. switched off: everybody as before ==');
  for (const [how, lock] of [['never switched on', null], ['switched off again', { on: false, up: 5, by: 'ravi@example.com' }], ['something else than true in it', { on: 'yes' }], ['it cannot be read', { on: false }]]) {
    for (const who of Object.keys(WHO)) {
      const docs = DOCS();
      if (lock) docs[LOCK] = clone(lock);
      const C = await person(docs, who, how === 'it cannot be read' ? refuseLock(docs) : null), got = [];
      for (const [b, tgt] of [['SP', '20'], ['CPC', '16']]) {
        await open(C, b);
        got.push(openAll(C) && C.$('stSetOk').disabled === false && note(C) === 'Shared with everyone who has this tab.');
        C.$('stSetTgt').value = tgt;
        C.$('stSetBlock').value = 'cheap\nfree';
        C.$('igSetLow').value = '11';
        await save(C);
        const d = docs[P[b]];
        got.push(d.fallbackTgt === Number(tgt) && d.blocked.join() === 'cheap,free' && d.ig.low === 11 && d.by === 'asha.verma@example.com' && shut(C));
      }
      ok(`${how}, ${who}: both brands open, both saved (target, words, a limit)`, got.every(Boolean) && C.writes.join() === [P.SP, P.CPC].join(), [got, C.writes, note(C)]);
      const asks = !!(WHO[who].admin || ONE[who]);
      if (!lock) same(`…${asks ? 'the setting is asked for' : 'and the setting is never asked for'}`, C.reads.includes(LOCK), asks);
      if (!WHO[who].admin && !lock) ok('…and nothing in the window speaks of it', block(C) === '' && !/One-brand|view only/i.test(C.$('stSetBody').innerHTML + note(C)));
    }
  }

  console.log('\n== 2. switched on ==');
  for (const who of Object.keys(WHO)) {
    const docs = Object.assign(DOCS(), { [LOCK]: { on: true, up: 5, by: 'ravi@example.com' } }), C = await person(docs, who), was = clone(docs);
    if (!ONE[who]) {
      for (const [b, tgt] of [['SP', '20'], ['CPC', '16']]) { await open(C, b); C.$('stSetTgt').value = tgt; if (!openAll(C)) break; await save(C); }
      same(`${who}: both brands as before`, [docs[P.SP].fallbackTgt, docs[P.CPC].fallbackTgt], [20, 16]);
      continue;
    }
    const [own, other] = ONE[who];
    await open(C, other);
    ok(`${who}: ${NAME[other]}'s lists are seen, not changed: every field shut, Save off, and why`, viewOnly(C) && C.$('stSetOk').disabled === true && C.$('stSetTgt').value === String(was[P[other]].fallbackTgt)
      && note(C) === `View only. Your account is for ${NAME[own]}, so it can't change ${NAME[other]}'s target or lists.`, [C.$('stSetOk').disabled, note(C)]);
    C.$('stSetTgt').value = '20';
    await save(C);
    same('…saved all the same (a page that was tampered with a little): nothing is written', [docs, C.writes], [was, []]);
    await pressBrand(C, own);
    ok(`…${NAME[own]}: open, and saved`, openAll(C) && C.$('stSetOk').disabled === false && note(C) === 'Shared with everyone who has this tab.', note(C));
    C.$('stSetTgt').value = '20';
    await pressBrand(C, other);
    ok('…its change is kept while the other brand is looked at, and Save is there for it', viewOnly(C) && C.$('stSetOk').disabled === false && note(C).endsWith(`What you changed for ${NAME[own]} is kept: Save saves it too.`), note(C));
    await save(C);
    same('…saved from there: its own brand only', [docs[P[own]].fallbackTgt, docs[P[other]], C.writes, shut(C)], [20, was[P[other]], [P[own]], true]);
  }

  console.log('\n== 3. switched on while a page is open ==');
  {
    const docs = DOCS(), was = clone(docs), C = await person(docs, 'only Ridhi');
    await open(C, 'CPC');
    C.$('stSetTgt').value = '20';
    docs[LOCK] = { on: true };
    await save(C);
    ok('the save looks again: refused, the window says why, and is view only from then on', JSON.stringify(docs[P.CPC]) === JSON.stringify(was[P.CPC]) && !shut(C) && viewOnly(C) && C.$('stSetTgt').value === '14'
      && note(C) === "Your account is for Ridhi, so it can't change Cotton Print Club's target or lists. Nothing changed.", [docs[P.CPC], note(C)]);
    docs[LOCK] = { on: false };
    C.run('staSetShut()');
    await open(C, 'CPC');
    ok('switched off again: open at the next look', openAll(C), note(C));
  }
  {
    const docs = DOCS(), was = clone(docs), C = await person(docs, 'only Ridhi');
    await open(C, 'SP');
    C.$('stSetTgt').value = '20';
    await pressBrand(C, 'CPC');
    C.$('stSetTgt').value = '16';
    await pressBrand(C, 'SP');
    docs[LOCK] = { on: true };
    await save(C);
    ok('both brands changed, then the switch: its own is saved, the other is not, and it says which', docs[P.SP].fallbackTgt === 20 && JSON.stringify(docs[P.CPC]) === JSON.stringify(was[P.CPC]) && C.run('STS_B') === 'CPC' && viewOnly(C)
      && note(C) === "Your account is for Ridhi, so it can't change Cotton Print Club's target or lists. Ridhi's lists are saved, Cotton Print Club's are not.", [docs, note(C)]);
  }
  {
    // the setting cannot be read inside the save (the lists could be, a moment before): nothing is saved, and it is said; pressed again when it works, saved
    const docs = DOCS(), was = clone(docs);
    let down = true;
    const tx = async (db, fn) => { const later = []; await fn({ get: async r => { if (down && r.path === LOCK) throw Object.assign(new Error('The network is down'), { code: 'unavailable' }); const v = docs[r.path]; return { exists: () => v !== undefined, data: () => clone(v) }; }, set: (r, v) => later.push([r.path, v]) }); later.forEach(([p, v]) => { docs[p] = clone(v); }); };
    const C = await person(docs, 'only Ridhi', { globals: { runTransaction: tx, saveErrWords: e => 'Not saved: ' + e.message + '.' } });
    await open(C, 'CPC');
    C.$('stSetTgt').value = '20';
    await save(C);
    ok('the setting cannot be read in the middle of a save of the other brand: not saved, the window stays as typed', JSON.stringify(docs) === JSON.stringify(was) && !shut(C) && C.$('stSetTgt').value === '20' && note(C) === 'Not saved: The network is down. Nothing changed.', [docs, note(C)]);
    down = false;
    await save(C);
    ok('…pressed again when it works: saved, as today', docs[P.CPC].fallbackTgt === 20 && shut(C));
  }
  {
    // the read of the setting is still on its way when something is typed for the other brand
    const docs = Object.assign(DOCS(), { [LOCK]: { on: true } }), was = clone(docs[P.CPC]);
    let go = null;
    const C = await person(docs, 'only Ridhi', { globals: { getDoc: async r => { if (r.path === LOCK) await new Promise(f => { go = f; }); const v = docs[r.path]; return { exists: () => v !== undefined, data: () => clone(v) }; } } });
    await open(C, 'CPC');
    C.$('stSetTgt').value = '20';
    ok('a slow read of the setting: the window is there at once', openAll(C));
    go();
    await settle(6);
    ok('…and turns view only when the answer comes, with the saved target', viewOnly(C) && C.$('stSetTgt').value === '14', C.$('stSetTgt').value);
    C.run('staSetShut()');
    C.run(`staSetOpen('CPC', 'tgt')`);
    ok('…opened once more: view only from the first moment', viewOnly(C));
    same('…nothing was written', docs[P.CPC], was);
  }

  console.log('\n== 4. the switch ==');
  {
    const docs = DOCS(), C = await person(docs, 'admin');
    await open(C, 'SP');
    ok('an admin sees it at the foot of the window: off, what it would do, and that it is no lock', /^One-brand accounts Off: everyone who can open this window can change both brands\. Switched on, someone whose account has one brand can see the other brand's target and lists here, but not change them\. Switch on It stops mistakes on this page\. It is not a lock/.test(block(C)), block(C));
    C.$('stSetTgt').value = '20';                       // typed, not saved yet
    await lockBtn(C, 'ask');
    ok('Switch on asks first', /Switch it on for everybody\?.*Yes, switch on Not now/.test(block(C)) && !docs[LOCK], block(C));
    await lockBtn(C, 'no');
    ok('…Not now: still off, nothing written', /Off: everyone/.test(block(C)) && !docs[LOCK] && !C.writes.length);
    await lockBtn(C, 'ask');
    await lockBtn(C, 'on');
    ok('…Yes: on, with who and when, and only the setting was written', docs[LOCK].on === true && docs[LOCK].by === 'asha.verma@example.com' && Date.now() - docs[LOCK].up < 60000 && C.writes.join() === LOCK && /On: someone whose account has one brand.*Switched on \d+ \w+ \d{4} by asha\.verma@example\.com\. Switch off/.test(block(C)), [docs[LOCK], block(C)]);
    ok('…what was typed in the window is still there', C.$('stSetTgt').value === '20' && !shut(C));
    await save(C);
    same('…and Save saves it as always', docs[P.SP].fallbackTgt, 20);
    await open(C, 'SP');
    await lockBtn(C, 'off');
    ok('Switch off: off at once', docs[LOCK].on === false && /Off: everyone.*Switched off/.test(block(C)), block(C));
  }
  {
    const docs = DOCS(), C = await person(docs, 'admin', { refuse: p => p === LOCK, globals: { saveErrWords: () => 'Not saved: you may not change this.' } });
    await open(C, 'SP');
    await lockBtn(C, 'ask');
    await lockBtn(C, 'on');
    ok('the database refuses the switch: still off, and it is said', !docs[LOCK] && C.run('STA_LOCK.on') === false && /Off: everyone.*Not saved: you may not change this\. Nothing changed\.$/.test(block(C)), block(C));
  }
  {
    const docs = DOCS(), C = await person(docs, 'admin', refuseLock(docs));
    await open(C, 'SP');
    ok('the setting cannot be read: no button, and it is said', /could not be read/.test(block(C)) && !/data-stalock/.test(C.$('stSetBody').innerHTML), block(C));
  }
  for (const who of ['both brands ticked', 'only Ridhi']) {
    const docs = DOCS(), C = await person(docs, who);
    await open(C, 'SP');
    await lockBtn(C, 'on');
    ok(`${who}, not an admin: no switch, and pressing it from outside does nothing`, block(C) === '' && !docs[LOCK]);
  }

  console.log('\n== 5. Settings → Brands & ad targets ==');
  {
    const src = fs.readFileSync(path.join(APP, 'core/settings-page.js'), 'utf8');
    ok('its cards are the account\'s own brands (adBrands)', /const setxBrands = \(\) => \(typeof adBrands === 'function' \? adBrands\(\) : \['SP', 'CPC'\]\);/.test(src) && /const brands = setxBrands\(\);\s*box\.innerHTML = [^;]*brands\.map\(card\)/.test(src));
    const C = await person(DOCS(), 'only Ridhi');
    same('…so an account of one brand has one card there', J(C, 'adBrands()'), ['SP']);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
