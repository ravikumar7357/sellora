/* OUR OWN TEST (never touched by the sync): a read of somebody's rights that FAILED is never shown as "No access yet" (2 Jan 2027), in a stub
 * page with a database that answers, refuses, is down or never answers, and a clock that runs at once (no backend, no Firebase).
 *   node tests/sellora-access-read-test.js
 * Covers: 1. the start of a session (core/auth.js, core/access.js): tried again by itself with growing pauses, then said plainly with
 *            Try again; nobody gets a right from a failed read, nor from the visit before; only a real answer says "No access yet"
 *         2. the Access page (core/admin-access.js, core/access-design.js): the same words, and no save while the list or the roles are not read
 * In a browser, with real clicks: tests/sellora-settings-chrome-test.js and tests/sellora-login-chrome-test.js. */
'use strict';
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const CORE = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'core', f), 'utf8').replace(/\r\n/g, '\n');
const DOWN = () => new Error('ERP data 503: no connection to the server');
const REFUSED = () => Object.assign(new Error('ERP data 400: permission denied'), { code: 'permission-denied' });
const cls = init => { const s = new Set(init || []); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, on) => ((on === undefined ? !s.has(c) : on) ? s.add(c) : s.delete(c)) }; };
const tick = async (n = 40) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

// One page. db(path, n): the n-th read of that path: a record, null (no such record), an Error (thrown) or 'never' (no answer at all).
function page(db) {
  const els = {}, asked = [], waits = [], timers = [];
  const $ = id => els[id] || (els[id] = { id, classList: cls(['permsAgain', 'noAccess', 'appView'].includes(id) ? ['hide'] : []), dataset: {}, style: {}, options: [], textContent: '', value: '', disabled: false, hidden: false,
    setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const read = (p, got) => { asked.push(p); const v = db(p, asked.filter(x => x === p).length); if (v === 'never') return new Promise(() => {}); return v instanceof Error ? Promise.reject(v) : Promise.resolve(got(v)); };
  const auth = { currentUser: null };
  let heard = null;
  const stub = {
    $, auth, db: {}, document: { querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }, window: { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), open() {} },
    location: { hash: '#st', hostname: 'erp.example.com', reload() {} }, history: { pushState() {}, replaceState() {} }, localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 1400, LH_LISTING_TABS: [],
    onAuthStateChanged: (a, f) => { heard = f; }, doc: (d, ...x) => ({ path: x.join('/') }), getDoc: ref => read(ref.path, v => ({ exists: () => !!v, data: () => v })),
    signInWithEmailAndPassword() {}, signOut() {}, sendEmailVerification() {}, showMsg() {}, loadSettings: async () => { asked.push('settings'); }, API: {}, API_ERR: '', readErrWhy: String,
    // the clock: a pause is noted and over at once; the limits for a slow or missing answer run only when run() is called
    setTimeout: (f, ms) => { if (ms === 2500 || ms === 15000) { timers.push({ f, ms }); return timers.length; } waits.push(ms); Promise.resolve().then(f); return 0; },
    clearTimeout: n => { if (n && timers[n - 1]) timers[n - 1].f = null; },
  };
  ['ensureDash', 'loadNiches', 'ensureAge', 'ensureHealth', 'ensureLrules', 'ensureAudit', 'ensureBsr', 'ensureWeekly', 'ensurePpcn', 'ensureTrends', 'ensureSt', 'ensurePlc', 'ensureDeals', 'ensureSales', 'ensureProfit',
    'ensureSa', 'ensurePlaudit', 'ensureOpt', 'ensureImg', 'ensureLerr', 'ensureBasket', 'ensureTiktok', 'ensureCarousel'].forEach(n => { stub[n] = () => {}; });
  const C = new Function(...Object.keys(stub), CORE('auth.js') + '\n' + CORE('access.js') + '\n' + CORE('nav.js') + '\n;return { ME: () => ME, tabNow: () => TAB_NOW, tabOk: t => TAB_OK(t) };')(...Object.values(stub));
  const on = id => !$(id).classList.contains('hide');
  const notice = () => (!on('noAccess') ? '' : on('noAccessNone') ? 'No access yet' : $('permsHead').textContent + ' | ' + $('permsText').textContent + (on('permsAgain') ? ' [Try again]' : ''));
  const signIn = (email) => { auth.currentUser = email ? { email, emailVerified: true } : null; return heard(auth.currentUser); };
  const menu = () => ['tabDash', 'tabSt', 'tabSales', 'tabReimb'].filter(on);
  return { $, C, on, asked, waits, notice, signIn, menu, perms: () => asked.filter(p => p.startsWith('perms/')).length, run: ms => { timers.filter(t => t.f && t.ms === ms).forEach(t => { const f = t.f; t.f = null; f(); }); } };
}
const GAVE_UP = 'Sellora can’t reach its database right now | Nobody’s access has changed, and your sign-in works as before. Try again in a minute. [Try again]';

(async () => {
  console.log('== 1. the start of a session ==');
  {
    const P = page(p => (p.startsWith('perms/') ? { tabs: ['st'] } : null));
    await P.signIn('asha@example.com');
    eq('an answer at once: the page opens, asked once, no notice', [P.C.tabNow(), P.perms(), P.waits, P.notice()], ['st', 1, [], '']);
  }
  {
    const P = page(p => (p.startsWith('perms/') ? null : null));
    await P.signIn('none@example.com');
    eq('a real answer without any rights: "No access yet", asked once', [P.notice(), P.perms(), P.menu()], ['No access yet', 1, []]);
    const Q = page(p => (p.startsWith('perms/') ? { tabs: [] } : null));
    await Q.signIn('none@example.com');
    eq('…the same for a record with nothing in it', [Q.notice(), Q.perms()], ['No access yet', 1]);
  }
  {
    const P = page((p, n) => (p.startsWith('perms/') ? (n < 3 ? DOWN() : { tabs: ['st', 'sales'] }) : null));
    await P.signIn('asha@example.com');
    eq('down twice, then back: the page opens by itself, on the address it was opened with, after pauses that grow', [P.C.tabNow(), P.perms(), P.waits, P.notice()], ['st', 3, [1000, 3000], '']);
  }
  {
    let down = true;
    const P = page(p => (p.startsWith('perms/') ? (down ? DOWN() : { tabs: ['st'], brands: ['SP'] }) : null));
    await P.signIn('asha@example.com');
    eq('down all the time: four tries, then it is said plainly, with Try again', [P.perms(), P.waits, P.notice()], [4, [1000, 3000, 8000], GAVE_UP]);
    eq('…no right from a failed read, no menu, no address opens a page, and nothing else is read', [P.C.ME().tabs, P.C.ME().admin, P.menu(), P.C.tabOk('st'), P.asked.filter(p => !p.startsWith('perms/'))], [[], false, [], false, []]);
    down = false;
    P.$('permsAgain').onclick();
    await tick();
    eq('Try again, and the database answers: the page opens with that person\'s rights', [P.C.tabNow(), P.C.ME().tabs, P.C.ME().brands, P.notice(), P.asked.includes('settings')], ['st', ['st'], ['SP'], '', true]);
  }
  {
    const P = page(p => (p.startsWith('perms/') ? REFUSED() : null));
    await P.signIn('asha@example.com');
    ok('refused (permission denied): one more try, then its own words, never "No access yet", nor "can’t reach"', P.perms() === 2 && /^Sellora could not check your access \| Nobody’s access has changed\..*Sign out and in again.*\[Try again\]$/.test(P.notice()), [P.perms(), P.notice()]);
    eq('…and no right from it', [P.C.ME().tabs, P.menu()], [[], []]);
  }
  {
    const P = page(p => (p.startsWith('perms/admin') ? { admin: true } : p.startsWith('perms/') ? DOWN() : null));
    await P.signIn('admin@example.com');
    ok('an admin signs in', P.C.ME().admin && P.menu().length === 4);
    await P.signIn(null);
    await P.signIn('asha@example.com');
    eq('…signs out, and the next person\'s read fails: nothing of the admin\'s is left', [P.C.ME().admin, P.C.ME().tabs, P.C.ME().approve, !!P.C.ME().adsApply, P.menu(), P.notice()], [false, [], false, false, [], GAVE_UP]);
  }
  {
    const P = page(p => (p.startsWith('perms/') ? 'never' : null));
    P.signIn('asha@example.com');
    await tick();
    P.run(2500);
    eq('no answer at all: after a moment the page says what it waits for, with an empty menu', [P.notice(), P.menu()], ['Checking what you may open… | ', []]);
    for (let i = 0; i < 4; i++) { P.run(15000); await tick(); }
    eq('…and it does not wait for ever', [P.perms(), P.notice()], [4, GAVE_UP]);
  }
  {
    const P = page((p, n) => (p === 'perms/one@example.com' ? (n === 1 ? 'never' : { admin: true }) : p.startsWith('perms/') ? { tabs: ['sales'] } : null));
    P.signIn('one@example.com');
    await tick();
    await P.signIn(null);
    await P.signIn('two@example.com');
    P.run(15000);
    await tick();
    eq('somebody else signed in while the first was still being asked for: only the second one\'s answer counts', [P.C.ME().email, P.C.ME().admin, P.C.ME().tabs, P.asked.filter(p => p === 'perms/one@example.com').length], ['two@example.com', false, ['sales'], 1]);
  }

  console.log('== 2. the Access page ==');
  {
    const AX = CORE('access-design.js'), cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not in the source: ' + (i < 0 ? a : b)); return s.slice(i, j); };
    const list = (perms, mount) => {
      const els = {}, waits = [], $ = id => els[id] || (els[id] = { classList: cls(['ro']), hidden: id === 'acx-unread', textContent: 'Loading…', innerHTML: '', value: '', querySelectorAll: () => [] });
      let n = 0;
      const stub = { $, document: { getElementById: $ }, ME: { admin: true }, db: {}, collection: () => 'perms', accessSummary: () => '', fillAccessForm() {}, accessRemove() {}, readErrWhy: String,
        getDocsFromServer: async () => { const v = perms(++n); if (v instanceof Error) throw v; return v; }, setTimeout: (f, ms) => { if (ms < 15000) { waits.push(ms); Promise.resolve().then(f); } return 0; }, clearTimeout() {}, mount };
      const C = new Function(...Object.keys(stub), 'let ACCESS_ROWS = [];\n' + cut(CORE('access.js'), 'const PERMS_WAIT', '// The notice in place of every screen') + cut(AX, 'let ACX_READ', 'function acxMount')
        + cut(CORE('admin-access.js'), 'async function loadAccessList', "/* The FBA Replenishment app's sections.") + cut(AX, 'const acxCanEdit', 'async function acxWrite')
        + '\nfunction acxMount(rows) { ACX_READ = true; $("acx-unread").hidden = true; mount(rows); }\nreturn { loadAccessList, can: () => acxCanEdit(), why: () => acxNoEdit().message };')(...Object.values(stub));
      return { C, $, waits, says: () => ($('acx-unread').hidden ? '' : $('acx-unreadHead').textContent + ' | ' + $('acx-unreadText').textContent + ($('acx-unreadAgain').hidden ? '' : ' [Try again]')), tries: () => n };
    };
    const rows = [{ id: 'pat@example.com', data: () => ({ tabs: ['st'] }) }];
    let down = true, got = null;
    const L = list(() => (down ? DOWN() : rows), r => { got = r; });
    ok('before the list is read nothing can be changed', !L.C.can());
    await L.C.loadAccessList();
    eq('the list cannot be read: four tries, then the same words with Try again, and no more "Loading…"', [L.tries(), L.waits, L.says(), L.$('acx-source').textContent], [4, [1000, 3000, 8000], GAVE_UP, 'Not up to date']);
    ok('…the buttons that change anything stay away, and a save would be refused in words', L.$('acx-root').classList.contains('ro') && !L.C.can() && /could not be read, so nothing was changed/.test(L.C.why()), L.C.why());
    down = false;
    L.$('acx-unreadAgain').onclick();
    await tick();
    eq('Try again, and it is read: the words go, the people are there, changes are possible', [L.says(), got && got.map(r => r.email), L.C.can()], ['', ['pat@example.com'], true]);
    down = true;
    await L.C.loadAccessList();
    ok('read once, then not any more: no change on an old list', !L.C.can() && L.$('acx-root').classList.contains('ro') && L.says() === GAVE_UP);
    const R = list(() => REFUSED(), () => {});
    await R.C.loadAccessList();
    ok('refused (permission denied): one more try, its own words, nothing can be changed', R.tries() === 2 && /^Sellora could not check your access/.test(R.says()) && !R.C.can(), R.says());
    ok('every write of the page asks first whether it may (the four of them)', (AX.match(/if \(!acxCanEdit\(\)\) throw acxNoEdit\(\);/g) || []).length === 4);
    ok('in the page as it is delivered the buttons are off until the list is read', /<div id="acx-root" class="acx ro">/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8')));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
