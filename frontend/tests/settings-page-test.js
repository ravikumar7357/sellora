/* OUR OWN TEST (never touched by the sync): the Settings page and New Product's costing defaults (21 Dec 2026), in a sandbox on
 * stand-ins (no backend, no Firebase, no Amazon, no Claude).   node tests/settings-page-test.js
 * Covers:
 *   1. the markup: the costing fields left Settings and sit, with the same ids, in New Product's Defaults panel (beside Calculate);
 *      Settings has its five sections, each with its #settings/<section> link; the Access card moved into the Access section
 *   2. the costing save (research/fee-tables.js): the SAME document and keys (settings/default ← readSettings), only for the New
 *      Product right or an admin (the database rule), "Saving…" meanwhile, a clear saved / failed message; Reset to defaults puts
 *      Sellora's starting values back and writes nothing (research/costing-defaults.js)
 *   3. the ad targets (core/ads-targets.js): read and save adsSettings/{brand} as Search Terms does (fallbackTgt / fallbackBe, every
 *      other field kept, up and by), the same check (break-even above the target), a refused save in plain words, never a raw error;
 *      a refused read falls back to Search Terms' copy in this browser; no file under src/app/ads/ is needed for any of it
 *   4. the Settings page (core/settings-page.js): the section from the address, Data & refresh's rows (green / amber / grey / red,
 *      each source's own time), the times in words, the rights (Access, ad targets)
 *   5. the theme (core/theme.js): Light / Dark / System through window.selloraTheme, the same saved key, System = no choice saved
 *   6. the deep link after sign-in (core/access.js) and the CSS (tokens, every time a --mv-* variable, nothing moving with ✨ off) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 500) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const SRC = path.join(__dirname, '..', 'src'), APP = path.join(SRC, 'app');
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const HTML = read(path.join(SRC, 'index.html')), CSS = read(path.join(SRC, 'styles.css'));
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); return i < 0 || j < 0 ? '' : s.slice(i, j); };

/* ---------- a small stand-in DOM ---------- */
function makeEl(id) {
  const cls = new Set(), attr = {};
  return {
    id, value: '', innerHTML: '', textContent: '', hidden: false, disabled: false, dataset: {}, style: {}, className: '', listeners: {}, onclick: null, tabIndex: 0,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } },
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, setAttribute(k, v) { attr[k] = String(v); }, getAttribute: k => (k in attr ? attr[k] : null),
    removeAttribute(k) { delete attr[k]; }, querySelector: () => null, querySelectorAll: () => [], focus() {}, closest: () => null, appendChild() {}, getClientRects: () => [1],
    parentElement: { scrollWidth: 0, clientWidth: 0 },
  };
}
function sandbox(extra) {
  const els = {}, store = {};
  const $ = id => els[id] || (els[id] = makeEl(id));
  const ctx = Object.assign({
    $, els, store, console, JSON, Math, Date, Number, String, Object, Array, Promise, Set, Map, Error, isFinite, parseFloat, setTimeout: (f) => 0, clearTimeout() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { documentElement: makeEl('html'), querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, contains: () => true, activeElement: null },
    window: { addEventListener() {}, dispatchEvent() {} }, location: { hash: '' }, history: { pushState() {}, replaceState() {} },
  }, extra || {});
  return vm.createContext(ctx);
}
const run = (ctx, files, tail) => vm.runInContext(files.map(f => `/* ${f} */\n` + read(path.join(APP, f))).join('\n;\n') + '\n;\n' + (tail || ''), ctx);

(async () => {
  /* =================== 1. the markup =================== */
  console.log('== 1. the markup: the costing fields moved to New Product → Defaults; the new Settings page ==');
  const setCard = between(HTML, '<div id="settingsCard"', '<!-- Signed in, but nothing granted. -->');
  const paneNew = between(HTML, '<div id="paneNew"', '<!-- /paneNew -->');
  const drawer = between(paneNew, '<aside id="cdDrawer"', '</aside>');
  const KEYS = ['profit', 'tacos', 'return', 'oh', 'salary', 'ship', 'duty', 'fx', 'factoh', 'pm'];
  ok('no costing field is left on the Settings page (s_*, the two tables, Save settings, the note)', setCard && !/id="s_|id="catRows"|id="tierRows"|id="saveSettings"|id="multNote"|id="addCat"|id="addTier"/.test(setCard));
  ok('every costing field is in New Product\'s Defaults panel, with the same id and a label pointing at it', KEYS.every(k => drawer.includes(`<label for="s_${k}">`) && drawer.includes(`id="s_${k}"`)), KEYS.filter(k => !drawer.includes(`id="s_${k}"`)));
  ok('…and both tables, their + Add buttons, the warning about the fees, the multiplier note, the message line', ['catRows', 'tierRows', 'addCat', 'addTier', 'catWarn', 'multNote', 'setMsg'].every(id => drawer.includes(`id="${id}"`))
    && /Fees are blank on purpose/.test(drawer));
  ok('each id once in the whole page (the move made no copies)', KEYS.map(k => 's_' + k).concat(['catRows', 'tierRows', 'saveSettings', 'setMsg', 'multNote', 'accessCard']).every(id => HTML.split(`id="${id}"`).length === 2));
  ok('"Defaults" sits right beside Calculate, opens the panel (aria-controls / aria-expanded), and the panel is a labelled modal dialog',
    /<button id="nGo"[^>]*>Calculate<\/button>\n\s*<button id="cdOpen"[^>]*aria-haspopup="dialog" aria-controls="cdDrawer" aria-expanded="false"[^>]*>Defaults<\/button>/.test(paneNew)
    && /<aside id="cdDrawer" class="cd-drawer" role="dialog" aria-modal="true" aria-labelledby="cdTitle"/.test(paneNew));
  ok('the panel\'s buttons: Reset to defaults and Save as team default; the fields in one fieldset (read only in one step)', />Reset to defaults<\/button>/.test(drawer) && /<button id="saveSettings" type="button">Save as team default<\/button>/.test(drawer)
    && /<fieldset id="cdBody"/.test(drawer));
  const secs = ['profile', 'access', 'ads', 'data', 'ai'];
  ok('Settings: a section menu with a real link per section (#settings/profile … #settings/ai) and a section for each', secs.every(s => setCard.includes(`href="#settings/${s}" data-sec="${s}"`) && setCard.includes(`data-sec="${s}" aria-labelledby=`)));
  ok('…the Access item hidden until the rights are known (admins only), a search box with its label', /href="#settings\/access" data-sec="access" hidden>/.test(setCard) && /<input id="setxQ" type="search"[^>]*aria-label=/.test(setCard));
  ok('the Access card (the whole Access screen) now lives inside the Access section', between(setCard, '<section id="setxAccess"', '</section>').includes('<div id="accessCard"'));
  ok('Profile: name and e-mail (read only), the theme as a radio group Light / Dark / System, motion as a switch', /id="setxName"/.test(setCard) && /id="setxMail"/.test(setCard)
    && /role="radiogroup"/.test(setCard) && ['light', 'dark', 'system'].every(m => setCard.includes(`role="radio" data-pick="${m}"`)) && /id="setxFx"[^>]*role="switch"/.test(setCard));
  ok('the Account menu keeps Settings and Access (no new item, no new id)', /id="openSettings"/.test(HTML) && /id="openAccess"/.test(HTML));

  /* =================== 2. the costing save and reset =================== */
  console.log('== 2. the costing defaults: the same document and keys, the same right as the database rule ==');
  {
    const writes = [];
    let refuse = null;
    const ctx = sandbox({
      db: {}, doc: (db, ...p) => ({ path: p.join('/') }), setDoc: async (ref, v) => { if (refuse) throw refuse; writes.push([ref.path, JSON.parse(JSON.stringify(v))]); },
      saveErrWords: e => 'the database refused (' + (e.code || e.message) + ').', serverTimestamp: () => 'now',
      setxMs: v => +v || 0, setxAgo: ms => 'at ' + ms, setxFull: ms => 'full ' + ms, NREF: null, ME: { email: 'x@y.z', admin: false, tabs: ['new'] },
    });
    // the costing defaults of core/rights-mirror.js (DEFAULTS, KEYS, DEF_CATS, DEF_TIERS, SET), without its Firebase set-up
    const rm = read(path.join(APP, 'core/rights-mirror.js'));
    vm.runInContext(rm.slice(rm.indexOf('const DEFAULTS = '), rm.indexOf('let API = null;')), ctx);
    run(ctx, ['research/costing-maths.js', 'research/fee-tables.js', 'research/costing-defaults.js'],
      'globalThis.readSettings = () => { const s = {}; KEYS.forEach(k => { const n = parseFloat($("s_" + k).value); s[k] = isNaN(n) ? DEFAULTS[k] : n; }); s.cats = readCats(); s.tiers = readTiers(); return s; };');
    const $ = ctx.$;
    ctx.$('catRows').querySelectorAll = () => [];
    ctx.$('tierRows').querySelectorAll = () => [];
    ctx.$('n_cat').options = [];
    // the reading, the real one (core/settings.js), with the real "was it read" (core/save-errors.js)
    vm.runInContext(read(path.join(APP, 'core/save-errors.js')).replace(/function saveErrWords[^]*$/, ''), ctx);
    const st = read(path.join(APP, 'core/settings.js')), la = st.indexOf('async function loadSettings() {');
    vm.runInContext(st.slice(la, st.indexOf('\n}', la) + 2), ctx);
    vm.runInContext('drawCats = drawTiers = noteMult = fillNewDefaults = () => {};', ctx);   // (the tables are drawn by the browser test)
    const load = async answer => { ctx.getDoc = answer; await vm.runInContext('loadSettings()', ctx); };
    const who = () => [$('cdWho').hidden, $('cdWho').textContent, $('cdWho').classList.contains('is-bad')];
    await $('saveSettings').onclick();
    ok('Save before the saved defaults have arrived: nothing is written, and it says so', !writes.length && /^Nothing was saved: /.test($('setMsg').textContent), $('setMsg').textContent);
    await load(async () => { throw new Error('the network is gone'); });
    ok('they cannot be read: the fields hold Sellora\'s starting values, and the panel says that they are not the team\'s', $('s_profit').value === vm.runInContext('DEFAULTS', ctx).profit
      && !who()[0] && /did not load\. These are Sellora’s starting values/.test(who()[1]) && who()[2], who());
    await $('saveSettings').onclick();
    ok('…and Save writes nothing: "Nothing was saved", red, the button still usable', !writes.length && /^Nothing was saved: the team’s saved defaults did not load/.test($('setMsg').textContent)
      && /is-bad/.test($('setMsg').className) && $('saveSettings').disabled !== true, $('setMsg').textContent);
    await load(async () => ({ exists: () => false, data: () => undefined }));
    eq('nothing saved yet (a new database): no name to show, and a first save may be made', [who(), vm.runInContext("listWasRead('settings/default')", ctx)], [[true, '', false], true]);
    await load(async () => ({ exists: () => true, data: () => ({ profit: 22, tacos: 16, by: 'asha@example.com', at: 5 }) }));
    eq('read: who saved them last, and when', who(), [false, 'Last saved at 5 by asha@example.com.', false]);
    ok('…the name and the time stay out of the numbers', vm.runInContext("!('by' in SET) && !('at' in SET) && SET.profit === 22", ctx));
    await load(async () => ({ exists: () => true, data: () => ({ profit: 22 }) }));
    eq('saved by old Sellora, which names nobody: no line', who(), [true, '', false]);
    KEYS.forEach(k => { $('s_' + k).value = ''; });
    $('s_profit').value = '25';
    $('s_fx').value = 'abc';
    await $('saveSettings').onclick();
    eq('Save writes settings/default once', writes.map(w => w[0]), ['settings/default']);
    const saved = writes[0] && writes[0][1];
    ok('…with every key of before (profit … pm, cats, tiers), a typed number kept and a non-number back to its default (the old validation)', saved && KEYS.every(k => k in saved) && 'cats' in saved && 'tiers' in saved
      && saved.profit === 25 && saved.fx === 90 && Object.keys(saved).length === KEYS.length + 4, saved);
    ok('…and who saved it, and when; the panel says the same at once', saved && saved.by === 'x@y.z' && saved.at === 'now' && /^Last saved at \d+ by x@y\.z\.$/.test(who()[1]), [saved, who()]);
    ok('…and says so in the line by the buttons (green; it clears itself)', $('setMsg').textContent === 'Saved as the team default ✅' && $('setMsg').className === 'cd-msg is-ok', [$('setMsg').textContent, $('setMsg').className]);
    ok('…the button is back to "Save as team default", not left disabled', $('saveSettings').textContent === 'Save as team default' && $('saveSettings').disabled === false);
    refuse = Object.assign(new Error('nope'), { code: 'permission-denied' });
    await $('saveSettings').onclick();
    ok('a refused save: "Not saved: " and the reason in words, red, kept on screen; nothing written', $('setMsg').textContent === 'Not saved: the database refused (permission-denied).' && /is-bad/.test($('setMsg').className) && writes.length === 1, $('setMsg').textContent);
    refuse = null;
    ctx.ME = { email: 'x@y.z', admin: false, tabs: ['sales', 'audit'] };
    await $('saveSettings').onclick();
    ok('without the New Product right (and not an admin): nothing sent, "View only: nothing was saved."', writes.length === 1 && $('setMsg').textContent === 'View only: nothing was saved.');
    eq('who may change them = the rule settings/{doc}: can(\'new\') || isAdmin()', [{ admin: true, tabs: [] }, { admin: false, tabs: ['new'] }, { admin: false, tabs: ['audit'] }, { admin: false, tabs: [] }]
      .map(m => { ctx.ME = m; return vm.runInContext('cdCanEdit()', ctx); }), [true, true, false, false]);
    // Reset to defaults
    ctx.ME = { admin: false, tabs: ['new'] };
    let drawn = {};
    ctx.drawCats = c => { drawn.cats = c; };
    ctx.drawTiers = t => { drawn.tiers = t; };
    ctx.noteMult = () => { drawn.note = true; };
    vm.runInContext('drawCats = globalThis.drawCats; drawTiers = globalThis.drawTiers; noteMult = globalThis.noteMult;', ctx);
    $('s_profit').value = '31';
    const before = writes.length;
    vm.runInContext('cdReset()', ctx);
    ok('Reset to defaults: Sellora\'s starting values back in every field (DEFAULTS) and both tables (DEF_CATS, DEF_TIERS), the note redrawn',
      KEYS.every(k => String($('s_' + k).value) === String(vm.runInContext('DEFAULTS', ctx)[k])) && drawn.cats === vm.runInContext('DEF_CATS', ctx) && drawn.tiers === vm.runInContext('DEF_TIERS', ctx) && drawn.note);
    ok('…writes nothing, and says Save is still needed', writes.length === before && /Nothing is saved yet: press Save as team default/.test($('setMsg').textContent));
    ctx.ME = { admin: false, tabs: [] };
    $('s_profit').value = '31';
    vm.runInContext('cdReset()', ctx);
    ok('…and does nothing for an account without the right', $('s_profit').value === '31');
    vm.runInContext('cdRights()', ctx);
    ok('read only: the whole fieldset disabled, no Save, no Reset, the note says who may', $('cdBody').disabled === true && $('saveSettings').hidden === true && $('cdReset').hidden === true
      && $('cdRo').hidden === false && /New Product right or admin/.test($('cdRo').textContent));
    const fee = read(path.join(APP, 'research/fee-tables.js'));
    ok('the save itself is unchanged where it matters: settings/default gets SET (= readSettings()) whole, with who and when', /SET = readSettings\(\);[^]*?await setDoc\(doc\(db, 'settings', 'default'\), \{ \.\.\.SET, by, at: serverTimestamp\(\) \}\);/.test(fee));
    const set = read(path.join(APP, 'core/settings.js'));
    ok('loading is unchanged: settings/default over DEFAULTS, the s_* fields, both tables, the New Product form (fillNewDefaults)', /getDoc\(doc\(db, 'settings', 'default'\)\)/.test(set) && /KEYS\.forEach\(k => \$\('s_' \+ k\)\.value = SET\[k\]\);/.test(set) && /fillNewDefaults\(\);/.test(set));
    const np = read(path.join(APP, 'research/new-product.js'));
    ok('…and New Product still starts from them and Calculate still reads the fields (fillNewDefaults, readSettings)', /function fillNewDefaults\(\) \{\n {2}\$\('n_margin'\)\.value = SET\.profit;/.test(np) && /const settings = \{ \.\.\.readSettings\(\) \};/.test(np));
  }

  /* =================== 3. the ad targets =================== */
  console.log('== 3. Brands & ad targets: the same document and save as Search Terms (adsSettings/{brand}) ==');
  {
    const docs = { 'adsSettings/SP': { brandTerms: ['ridhi'], blocked: ['cheap'], ig: { low: 14 }, fallbackTgt: 20, fallbackBe: 35, up: 5, by: 'a@b.c' } };
    let deny = false;
    const writes = [];
    const refused = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    const ctx = sandbox({
      db: {}, doc: (db, ...p) => ({ path: p.join('/') }), ME: { email: 'tester@example.com' }, saveErrWords: e => 'words for ' + (e.code || e.message),
      getDoc: async ref => { if (deny) throw refused(); const v = docs[ref.path]; return { exists: () => v !== undefined, data: () => JSON.parse(JSON.stringify(v)) }; },
      setDoc: async (ref, v) => { if (deny) throw refused(); writes.push(ref.path); docs[ref.path] = v; },
      // as the ERP's database does it (vendor/erp-data/build.js): no second look when somebody else saved in between, each write on what is there then
      runTransaction: async (db, fn) => {
        const put = [];
        await fn({ get: ref => ctx.getDoc(ref), set: (ref, v) => { put.push([ref, () => v]); }, update: (ref, v) => { put.push([ref, () => Object.assign({}, docs[ref.path], v)]); } });
        for (const [ref, v] of put) await ctx.setDoc(ref, v());
      },
    });
    run(ctx, ['core/ads-targets.js']);
    const A = await vm.runInContext('adtLoad(["SP", "CPC"])', ctx);
    eq('reading: each brand\'s target and break-even (null when not set), when and by whom; where = the database', [A.where, A.SP.tgt, A.SP.be, A.SP.by, A.CPC], ['fs', 20, 35, 'a@b.c', null]);
    const r = await vm.runInContext('adtSave("SP", "22", "40")', ctx);
    const d = docs['adsSettings/SP'];
    ok('saving writes adsSettings/SP once, the two targets as numbers, every other field kept (brand terms, lists, Inventory Guard)', writes.join() === 'adsSettings/SP' && d.fallbackTgt === 22 && d.fallbackBe === 40
      && d.brandTerms[0] === 'ridhi' && d.blocked[0] === 'cheap' && d.ig.low === 14, d);
    ok('…stamped as Search Terms stamps it: up (ms) and by (the e-mail)', d.up > 1e12 && d.by === 'tester@example.com' && r.tgt === 22 && r.be === 40);
    await vm.runInContext('adtSave("CPC", "", "30")', ctx);
    eq('a blank target is kept as null (as Search Terms: "Blank: from break-even"); a brand with no document gets one', [docs['adsSettings/CPC'].fallbackTgt, docs['adsSettings/CPC'].fallbackBe], [null, 30]);
    let err = '';
    try { await vm.runInContext('adtSave("SP", "40", "30")', ctx); } catch (e) { err = e.message; }
    ok('Search Terms\' own check: break-even not above the target → refused with its words, nothing written', err === 'Break-even must be above the target.' && writes.length === 2, err);
    deny = true;
    err = '';
    try { await vm.runInContext('adtSave("SP", "22", "40")', ctx); } catch (e) { err = e.message; }
    eq('the database refusing (permission-denied): the plain words, never the raw error', err, 'Saving is not allowed yet: ask Ravi to add the adsSettings rule');
    ctx.store.staSettings = JSON.stringify({ SP: { fallbackTgt: 18, fallbackBe: 33 } });
    const L = await vm.runInContext('adtLoad(["SP", "CPC"])', ctx);
    eq('a refused READ: Search Terms\' copy in this browser (staSettings), said so (where local, denied)', [L.where, L.denied, L.SP.tgt, L.SP.be, L.CPC], ['local', true, 18, 33, null]);
    ok('…and that copy is only read, never written here', ctx.store.staSettings === JSON.stringify({ SP: { fallbackTgt: 18, fallbackBe: 33 } }));
    eq('the check: blank or 0 counts as not set; equal is refused', ['20|35', '35|20', '20|20', '|20', '0|5', '20|'].map(x => vm.runInContext(`adtCheck(${JSON.stringify(x.split('|')[0])}, ${JSON.stringify(x.split('|')[1])})`, ctx)),
      ['', 'Break-even must be above the target.', 'Break-even must be above the target.', '', '', '']);
    deny = false;
    ctx.STS = { where: 'fs', SP: null, stamp: 0 };
    ctx.STA_SET_DEF = { SP: { brandTerms: ['ridhi'], fallbackTgt: null } };
    await vm.runInContext('adtSave("SP", "24", "41")', ctx);
    ok('a Search Terms page already loaded in this tab gets the new values (its STS), so both screens agree', ctx.STS.SP && ctx.STS.SP.fallbackTgt === 24 && ctx.STS.stamp === 1);
    /* a colleague saves while this save is under way, or since this page was read */
    const plain = ctx.getDoc, save = (...a) => vm.runInContext(`adtSave(${a.map(x => JSON.stringify(x)).join(', ')})`, ctx), put = v => { docs['adsSettings/SP'] = Object.assign({ brandTerms: ['ridhi'], blocked: ['cheap'], ig: { low: 14 }, fallbackTgt: 20, fallbackBe: 35, fallbackTacos: 9, up: 5, by: 'a@b.c' }, v); };
    put({});
    let meanwhile = () => { docs['adsSettings/SP'] = Object.assign({}, docs['adsSettings/SP'], { blocked: ['cheap', 'free'], ig: { low: 21 } }); };
    ctx.getDoc = async ref => { const s = await plain(ref), v = s.exists() ? s.data() : undefined; if (meanwhile) { const m = meanwhile; meanwhile = null; m(); } return { exists: s.exists, data: () => v }; };
    await save('SP', '22', '35', { tgt: 20, be: 35 });
    ctx.getDoc = plain;
    eq('a word list and a limit saved by a colleague at the same moment are still there after the save, and so is the new target',
      (x => [x.blocked, x.ig.low, x.fallbackTgt, x.fallbackBe, x.fallbackTacos])(docs['adsSettings/SP']), [['cheap', 'free'], 21, 22, 35, 9]);
    put({ fallbackBe: 45 });
    eq('only the target was changed here: the break-even a colleague saved since stays theirs, and comes back to the page', (x => [x.tgt, x.be, docs['adsSettings/SP'].fallbackBe])(await save('SP', '22', '35', { tgt: 20, be: 35 })), [22, 45, 45]);
    put({ fallbackBe: 24 });
    const held = JSON.stringify(docs['adsSettings/SP']);
    err = '';
    try { await save('SP', '30', '35', { tgt: 20, be: 35 }); } catch (e) { err = e.message; }
    ok('…and when the two would no longer fit: said, nothing written', /^Somebody else changed these targets meanwhile/.test(err) && JSON.stringify(docs['adsSettings/SP']) === held, err);
    /* an account of one brand */
    const ACC = read(path.join(APP, 'core/access.js')).replace(/\r\n/g, '\n');
    vm.runInContext(/function adBrands\(\) \{[\s\S]*?\n\}/.exec(ACC)[0], ctx);
    const at = writes.length, as = async (me, b) => { ctx.ME = Object.assign({ email: 'tester@example.com' }, me); try { await save(b, '21', '40', {}); return 'saved'; } catch (e) { return e.message; } };
    eq('an account of one brand: its own is saved, the other brand\'s is refused and not written', [await as({ brands: ['CPC'] }, 'CPC'), /^Your account is for the other brand/.test(await as({ brands: ['CPC'] }, 'SP')), writes.slice(at).join(), JSON.stringify(docs['adsSettings/SP']) === held],
      ['saved', true, 'adsSettings/CPC', true]);
    eq('both brands, none ticked, or an admin: as before', [await as({ brands: ['SP', 'CPC'] }, 'SP'), await as({ brands: [] }, 'CPC'), await as({ admin: true, brands: ['CPC'] }, 'SP')], ['saved', 'saved', 'saved']);
    const src = read(path.join(APP, 'core/ads-targets.js'));
    ok('the same document and field names as ads/search-terms.js (adsSettings/{brand}, fallbackTgt, fallbackBe, up, by) — read from its source, not edited',
      ['doc(db, \'adsSettings\', b)', 'runTransaction(', 'fallbackTgt', 'fallbackBe', 'up:', 'by:'].every(s => src.includes(s))
      && /setDoc\(doc\(db, 'adsSettings', b\), clean\)/.test(read(path.join(APP, 'ads/search-terms.js'))) && /fallbackTgt: tgt > 0 \? tgt : null, fallbackBe: be > 0 \? be : null/.test(read(path.join(APP, 'ads/search-terms.js'))));
  }

  /* =================== 4. the Settings page =================== */
  console.log('== 4. the Settings page: the address, Data & refresh, the rights ==');
  {
    const ctx = sandbox({ ME: { email: 'tester@example.com', admin: false, tabs: ['sales'], brands: [] }, TAB_HASH: 'off', tabFromHash: () => '' });
    run(ctx, ['core/settings-page.js']);
    eq('the section from the address', ['settings', 'settings/profile', 'settings/access', 'settings/ads', 'settings/data', 'settings/ai', 'settings/nope', 'dash', 'settingsx', ''].map(h => vm.runInContext(`setxFromHash(${JSON.stringify(h)})`, ctx)),
      ['profile', 'profile', 'access', 'ads', 'data', 'ai', 'profile', '', '', '']);
    eq('a section name, else Profile', ['access', 'ai', 'settings', 'x', undefined].map(s => vm.runInContext(`setxSecOf(${JSON.stringify(s)})`, ctx)), ['access', 'ai', 'profile', 'profile', 'profile']);
    eq('Access only for an admin or an Access viewer; ad targets for the database\'s own right (st or audit, or admin)',
      [{ admin: true, tabs: [] }, { accessView: true, tabs: [] }, { tabs: ['st'] }, { tabs: ['audit'] }, { tabs: ['sales'] }].map(m => { ctx.ME = Object.assign({ admin: false, accessView: false }, m); return [vm.runInContext('setxMayAccess()', ctx), vm.runInContext('setxMayAds()', ctx)]; }),
      [[true, true], [true, false], [false, true], [false, true], [false, false]]);
    const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
    eq('the times in words', [NOW - 20e3, NOW - 5 * 60e3, NOW - 3 * 3600e3, NOW - 47 * 3600e3].map(t => vm.runInContext(`setxAgo(${t}, ${NOW})`, ctx)), ['just now', '5 min ago', '3 h ago', '47 h ago']);
    ok('…older than two days: the day and the time', /^\d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/.test(vm.runInContext(`setxAgo(${NOW - 5 * 864e5}, ${NOW})`, ctx)));
    // Data & refresh on stand-in sources
    const H = 3600e3;
    Object.assign(ctx, {
      SD: { at: new Date(NOW - 2 * H).toISOString() }, SD_LIVE: new Date(NOW - 10 * 60e3).toISOString(), SD_LIVE_MS: NOW - 9 * 60e3,
      VINS: { L: { brands: ['SP', 'CPC'], src: { catSP: { at: NOW - 40 * H, err: '' }, catCPC: { at: NOW - 5 * H, err: '' } } } },
      LM: { meta: {} }, lmBrandTimes: b => ({ full: NOW - (b === 'SP' ? 20 : 31) * H, update: NOW - 8 * 60e3 }),
    });
    const rows = vm.runInContext(`setxDataRows({ brands: ['SP', 'CPC'], stock: { SP: { at: ${NOW - 2 * H} }, CPC: { at: ${NOW - 7 * H} } } }, ${NOW})`, ctx);
    const by = Object.fromEntries(rows.map(r => [r.k, r]));
    eq('five sources, in order, each with how often it refreshes', rows.map(r => r.name + ' · ' + r.every), ['Orders · Refreshes every 6 h', 'Stock · Refreshes every 3 h', 'Catalog · Refreshes daily at 06:00',
      'Listings · Light pass every 5–10 min · full pass daily at 18:00', 'Sales reports / PPC · Refreshes every 15 min']);
    eq('each source\'s own time: orders = the Sales Dashboard\'s history (SD.at), stock = the oldest brand, catalog = the oldest brand, listings = the newest pass, reports = the live stamp',
      rows.map(r => Math.round((NOW - r.at) / 60e3)), [120, 420, 2400, 8, 10]);
    eq('green within about twice the refresh, amber after: orders ok, stock 7 h > 6 h old, catalog 40 h > 30 h old, listings old (CPC\'s full pass 31 h ago), reports ok',
      rows.map(r => r.state), ['ok', 'old', 'old', 'old', 'ok']);
    ok('the listings row names the full pass', by.listings.fullOld === true && /^Full pass /.test(by.listings.note));
    ctx.VINS = { L: null };
    ctx.SD = { at: '' };
    ctx.SD_LIVE = '';
    delete ctx.LM;
    const none = vm.runInContext(`setxDataRows({ brands: ['SP'], stock: { SP: { at: 0, err: 'this account cannot read it' } } }, ${NOW})`, ctx);
    eq('nothing known: grey with the reason; a read that failed: red with its words', none.map(r => r.state + ': ' + (r.why || '').slice(0, 40)),
      ['none: Not read in this visit: the Sales Dashbo', 'bad: this account cannot read it', 'none: Not read in this visit: the catalogue lo', 'none: The listing cache has not arrived in thi', 'none: Not read in this visit: the live sales f']);
    const busy = vm.runInContext(`setxDataRows({ brands: ['SP'], stock: {}, stockBusy: true, lmBusy: true, salesBusy: true, invBusy: true }, ${NOW})`, ctx);
    eq('while a read is still running: "Reading…" (a skeleton), not "—"', busy.map(r => r.state), ['busy', 'busy', 'busy', 'busy', 'busy']);
    // the same rule as Variation Insights when it is loaded (vinsStale)
    const calc = read(path.join(APP, 'sales/variation-calc.js'));
    const m = calc.match(/\nfunction vinsStale\([^]*?\n\}\n/);
    vm.runInContext('const VINS_OLD_H = 36;\n' + (m ? m[0] : ''), ctx);
    Object.assign(ctx, { SD: { at: new Date(NOW - 13 * H).toISOString() }, SD_LIVE: new Date(NOW - 2 * H).toISOString(), VINS: { L: { brands: ['SP'], src: { catSP: { at: NOW - H, err: '' } } } }, LM: { meta: {} } });
    const vs = vm.runInContext(`setxDataRows({ brands: ['SP'], stock: { SP: { at: ${NOW - H} } } }, ${NOW})`, ctx);
    eq('with Variation Insights\' own rule loaded (vinsStale, each source\'s oldH): orders 13 h > 12 h amber, reports 2 h > 1 h amber', [!!m, vs[0].state, vs[1].state, vs[2].state, vs[4].state], [true, 'old', 'ok', 'ok', 'old']);
    const pg = read(path.join(APP, 'core/settings-page.js'));
    ok('Data & refresh reads only what the page already reads (stockSnap, lmSettled, ensureSales, VINS.L) — no Amazon refresh, no write', /stockSnap\(b\)/.test(pg) && /lmSettled\(\)/.test(pg) && /ensureSales\(\)/.test(pg)
      && !/setDoc|updateDoc|addDoc|deleteDoc|baCallNet\(\{ (?:route|sales|ads)/.test(pg.replace(/adtSave[^\n]*/g, '')));
    ok('…and never starts Variation Insights\' load (it waits for the Dashboard\'s when one is running)', !/vinsLoad\(/.test(pg));
    ok('AI: the one cheap status call, through listing-ai.js (aiStatusNow), no Claude call', /await aiStatusNow\(\)/.test(pg) && !/aiAsk\(/.test(pg)
      && /async function aiStatusNow\(\) \{\n {2}let reply;\n {2}try \{ reply = await aiGet\(\{ ai: 'ask', task: 'status' \}\);/.test(read(path.join(APP, 'listing/listing-ai.js'))));
    ok('every "—" carries its reason (setxNa), beside it and on hover', /const setxNa = why => `<span class="setx-na" title="\$\{setxEsc\(why\)\}">—<\/span><small class="setx-why">\$\{setxEsc\(why\)\}<\/small>`/.test(pg));
  }

  /* =================== 5. the theme =================== */
  console.log('== 5. the theme: Light / Dark / System, the same saved key ==');
  {
    const attrs = {}, events = [];
    const root = Object.assign(makeEl('html'), { setAttribute(k, v) { attrs[k] = v; }, getAttribute: k => (k in attrs ? attrs[k] : null), removeAttribute(k) { delete attrs[k]; } });
    const btn = makeEl('themeBtn');
    const ctx = sandbox({
      document: { documentElement: root, getElementById: id => (id === 'themeBtn' ? btn : null), body: root },
      CustomEvent: function (t) { this.type = t; }, requestAnimationFrame: f => f(),
    });
    ctx.window = { matchMedia: () => ({ matches: false, addEventListener() {} }), dispatchEvent: e => events.push(e.type) };
    ctx.store.selloraTheme = 'dark';
    run(ctx, ['core/theme.js']);
    const T = ctx.window.selloraTheme;
    ok('window.selloraTheme is there; a saved dark choice reads "dark"', !!T && T.mode() === 'dark');
    T.set('light');
    ok('Light: data-theme light, saved under the SAME key (selloraTheme)', attrs['data-theme'] === 'light' && ctx.store.selloraTheme === 'light');
    T.set('system');
    ok('System: no choice saved (the key removed, the attribute gone): the page follows the computer, as before any choice', !('data-theme' in attrs) && !('selloraTheme' in ctx.store) && T.mode() === 'system');
    T.set('purple');
    ok('anything else does nothing', !('data-theme' in attrs) && !('selloraTheme' in ctx.store));
    ok('every change tells the page (sellora-theme), so the top-bar button and Settings show the same', events.filter(t => t === 'sellora-theme').length >= 3);
    ok('the sun / moon button still flips and saves as before', (() => { (btn.listeners.click || [])[0](); return attrs['data-theme'] === 'dark' && ctx.store.selloraTheme === 'dark'; })());
    const pg = read(path.join(APP, 'core/settings-page.js'));
    ok('motion ✨ in Settings is the ✨ button itself (its code and its key selloraDashFx); no new key anywhere', /if \(btn\) btn\.click\(\);/.test(pg) && /'selloraDashFx'/.test(pg)
      && !/localStorage\.setItem\('(?!selloraDashFx)/.test(pg));
  }

  /* =================== 6. the deep link and the CSS =================== */
  console.log('== 6. the deep link after sign-in, the CSS ==');
  {
    const acc = read(path.join(APP, 'core/access.js'));
    ok('a #settings/<section> address after sign-in: the first screen underneath without touching the address, then that section in place',
      /const setAsk = typeof setxFromHash === 'function' \? setxFromHash\(asked\) : '';\n\s*TAB_HASH = setAsk \? 'off' : 'replace';\n\s*showTab\(TAB_OK\(asked\) \? asked : first\);\n\s*if \(setAsk\) \{ TAB_HASH = 'replace'; openSetPage\(setAsk, 'replace'\); \}/.test(acc));
    const set = read(path.join(APP, 'core/settings.js'));
    ok('the Account menu: Settings opens Profile, Access opens the Access section (one page)', /\$\('openSettings'\)\.onclick = \(\) => openSetPage\('profile'\);/.test(set) && /\$\('openAccess'\)\.onclick = \(\) => openSetPage\('access'\);/.test(set));
    ok('the Access save is untouched: perms/{email} and the factory database\'s copy', /await setDoc\(doc\(db, 'perms', email\)/.test(set) && /await permMirror\(email, rights\)/.test(set));
    const order = read(path.join(APP, 'ORDER')).split('\n').map(s => s.trim());
    ok('the new files are joined right after the ones they extend', order.indexOf('core/ads-targets.js') === order.indexOf('core/settings.js') + 1 && order.indexOf('core/settings-page.js') === order.indexOf('core/ads-targets.js') + 1
      && order.indexOf('research/costing-defaults.js') === order.indexOf('research/fee-tables.js') + 1);
    const block = CSS.slice(CSS.indexOf('/* ============ SETTINGS (21 Dec 2026'));
    const RV = new Function(read(path.join(APP, 'core/reveal.js')).match(/\nconst RV_MS = \{[^]*?\n\};/)[0] + '\nreturn RV_MS;')();
    const times = [...block.matchAll(/var\(--mv-(\w+),(\d+)ms\)/g)];
    ok('every time in the new CSS is a --mv-* variable with RV_MS\'s own number as its fall-back', times.length >= 8 && times.every(t => RV[t[1]] === Number(t[2])), times.map(t => t[0]));
    ok('…and no other time is written there', ![...block.matchAll(/(?:transition|animation)\s*:[^;}]*/g)].map(x => x[0].replace(/var\(--mv-\w+,\d+ms\)/g, '')).some(d => /\d\s*m?s\b/.test(d)));
    ok('✨ off (html.sb-still): nothing in Settings or the panel moves', /html\.sb-still \.setx \*,html\.sb-still \.cd-drawer,html\.sb-still \.cd-scrim\{transition:none\}/.test(block));
    ok('colours from the app\'s tokens only (light and dark follow): no fixed colour, no !important', !/#[0-9a-fA-F]{3,6}\b|rgba?\(/.test(block) && !/!important/.test(block));
    ok('a phone: the section menu becomes one row that scrolls sideways, the rows stack, the panel takes the whole width', /@media \(max-width:760px\)\{\n\s*\.setx-top/.test(block) && /\.setx-nav\{position:static;flex-direction:row;[^}]*overflow-x:auto/.test(block) && /\.cd-drawer\{width:100vw;border-left:0\}/.test(block));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL crashed: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
