/* OUR OWN TEST: the sign-in screen ("Ribbon ride", 24 Dec 2026) without a browser.
 *   1. the markup and the styles, read from the source: every piece once, no field with a name="", every rule kept under
 *      #loginView, nothing of the old screen left;
 *   2. what the form does (core/auth.js, the real file) on stand-ins: the messages, the sign-in, "Show", "Keep me signed in"
 *      and "Forgot password?", with made-up accounts. Nothing reaches Firebase.
 * The real clicks, the layouts and the moving parcels are in tests/sellora-login-chrome-test.js.
 *   node tests/sellora-login-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const FRONT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(FRONT, f), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

console.log('== 1. the markup and the styles ==');
{
  const html = read('src/index.html'), css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, ''), AUTH = read('src/app/core/auth.js');
  const at = html.indexOf('<div id="loginView"'), end = html.indexOf('<!-- ============ APP'), login = html.slice(at, end).replace(/<!--[\s\S]*?-->/g, '');
  const ids = ['loginView', 'loginForm', 'email', 'pass', 'passShow', 'keepIn', 'resetLink', 'loginErr', 'loginBtn'];
  ok('every piece of the form is on the page once, inside the sign-in screen', at > 0 && ids.every(id => html.split(`id="${id}"`).length === 2 && login.includes(`id="${id}"`)), ids.filter(id => html.split(`id="${id}"`).length !== 2));
  ok('the screen starts hidden (no flash of it on a refresh: core/auth.js shows it once Firebase has answered)', /<div id="loginView" class="hide">/.test(login) && /id="bootView"/.test(html));
  ok('no field has a name="": a form the browser sends by itself would put nothing typed into the address', !/\sname=/.test(login));
  ok('the browser may fill in the right boxes: username, current-password', /id="email" type="email" autocomplete="username"/.test(login) && /id="pass" type="password" autocomplete="current-password"/.test(login));
  ok('each of the three boxes has its label', ['email', 'pass', 'keepIn'].every(id => login.includes(`<label for="${id}"`)));
  ok('only "Sign in" sends the form; "Show" and "Forgot password?" are plain buttons', (login.match(/type="submit"/g) || []).length === 1 && /id="loginBtn" type="submit"/.test(login) && /id="passShow" type="button"/.test(login) && /id="resetLink" type="button"/.test(login));
  const refs = [...login.matchAll(/(?:href="|url\()#([\w-]+)/g)].map(m => m[1]);
  ok('the drawing uses only pieces that are on the page', refs.length > 40 && refs.every(id => html.includes(`id="${id}"`)), refs.filter(id => !html.includes(`id="${id}"`)));
  const drawn = [...login.matchAll(/\sid="([\w-]+)"/g)].map(m => m[1]).filter(id => !ids.includes(id));
  ok('…and every name in it starts with si-, so none can meet a name of another screen', drawn.length > 10 && drawn.every(id => /^si-/.test(id)), drawn.filter(id => !/^si-/.test(id)));
  ok('ten parcels ride', (login.match(/class="siride"/g) || []).length === 10);
  // every class of this screen, in every rule that names it: under #loginView
  const names = [...new Set([...login.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(' ')).filter(c => c !== 'hide'))];
  const loose = css.split('}').map(r => r.slice(r.lastIndexOf('{', r.lastIndexOf('{') - 1) + 1).split('{')[0]).flatMap(s => s.split(',')).filter(s => names.some(n => new RegExp('\\.' + n + '(?![\\w-])').test(s)) && !/#loginView/.test(s));
  ok('every class of the screen is its own (si…), and every rule about it stays under #loginView', names.length > 8 && names.every(n => /^si[a-z]+$/.test(n)) && !loose.length, { names: names.filter(n => !/^si[a-z]+$/.test(n)), loose });
  ok('nothing of the old screen is left: no canvas, no aurora, no drifting dots', !/sellFx|fx-aurora|--fx-(dot|line)|core\/fx\.js/.test(html + css + read('src/app/ORDER')) && !fs.existsSync(path.join(FRONT, 'src/app/core/fx.js')));
  ok('the parcels stand still for a person who asked for less motion', /@media \(prefers-reduced-motion:reduce\)\{#loginView \.siride\{animation:none\}\}/.test(css));
  ok('"Sign in" has its font, asked for with the others', /family=Inter\+Tight:wght@700/.test(html) && /#loginView h1\{[^}]*'Inter Tight'/.test(css));
  const names2 = ['sendPasswordResetEmail', 'setPersistence', 'indexedDBLocalPersistence', 'browserSessionPersistence'];
  ok('what core/auth.js asks of Firebase is brought in by core/setup.js', names2.every(n => AUTH.includes(n) && new RegExp(`import \\{[^}]*\\b${n}\\b[^}]*\\}\\s*from "https://www\\.gstatic\\.com/firebasejs/[\\d.]+/firebase-auth\\.js"`).test(read('src/app/core/setup.js'))));
}

/* ---------- 1b. the line before the sign-in screen: the small script right after #bootView, on a stand-in page ---------- */
console.log('== 1b. Sellora cannot start ==');
{
  const html = read('src/index.html'), from = html.indexOf('<script>', html.indexOf('id="bootView"')), code = html.slice(from + 8, html.indexOf('</script>', from));
  ok('the script comes before the app, and asks for nothing from outside', from > 0 && from < html.indexOf('<script type="module">') && !/https?:|import/.test(code));
  const boot = () => {
    const on = {}, timers = [], hid = new Set(), view = { innerHTML: 'Loading Sellora…', classList: { contains: c => hid.has(c) } }, again = {}, B = { reloads: 0, timers, view, hid, again };
    const document = { readyState: 'loading', getElementById: id => (id === 'bootView' ? view : again), addEventListener: (ev, fn) => { on[ev] = fn; }, removeEventListener: ev => { delete on[ev]; } };
    const window = { addEventListener: (ev, fn, capture) => { on['window ' + ev] = capture ? fn : null; } };
    new Function('document', 'window', 'location', 'setTimeout', code)(document, window, { reload: () => { B.reloads++; } }, (fn, ms) => timers.push([fn, ms]));
    B.arrive = () => ['interactive', 'complete'].forEach(s => { document.readyState = s; if (on.readystatechange) on.readystatechange(); });
    B.failed = target => on['window error']({ target });
    return B;
  };
  const stuck = B => /Could not load Sellora\. .*try again/.test(B.view.innerHTML) && /<button id="bootAgain" type="button">Try again</.test(B.view.innerHTML);
  let B = boot();
  eq('the page is still coming in: no clock runs yet (a slow line is not a blocked one)', B.timers.length, 0);
  B.arrive();
  eq('it is in: one clock of 20 seconds, and the line unchanged so far', [B.timers.map(t => t[1]), B.view.innerHTML], [[20000], 'Loading Sellora…']);
  B.timers[0][0]();
  ok('20 seconds and no answer: it says it could not load, with a button', stuck(B), B.view.innerHTML);
  B.again.onclick();
  eq('the button loads the page again', B.reloads, 1);
  B = boot(); B.arrive(); B.hid.add('hide'); B.timers[0][0]();
  eq('Sellora started in time (the line is gone): nothing is said', B.view.innerHTML, 'Loading Sellora…');
  B = boot(); B.failed({ tagName: 'SCRIPT', type: '' }); B.failed({ tagName: 'IMG' }); B.failed(null);
  eq('a picture or a side script that fails is not the app failing', B.view.innerHTML, 'Loading Sellora…');
  B.failed({ tagName: 'SCRIPT', type: 'module' });
  ok('the app\'s own script could not be loaded: said at once', stuck(B));
}

/* ---------- 2. the form ---------- */
const AUTH = read('src/app/core/auth.js');
const err = (code, message) => Object.assign(new Error(message || 'Firebase: Error (' + code + ').'), { code });
// A sign-in screen: o.signIn / o.reset answer for Firebase, o.tab: this tab's storage (kept by a test over two "loads")
function screen(o = {}) {
  const els = {}, calls = [];
  const cl = init => { const s = new Set(init); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, on) => ((on === undefined ? !s.has(c) : on) ? s.add(c) : s.delete(c)) }; };
  const $ = id => els[id] || (els[id] = { id, on: {}, attr: {}, classList: cl(id === 'loginErr' || id === 'loginView' ? ['hide'] : []), style: {}, value: '', textContent: '', checked: true, disabled: false,
    type: id === 'pass' ? 'password' : '', addEventListener(ev, fn) { this.on[ev] = fn; }, setAttribute(k, v) { this.attr[k] = v; }, focus() { $.focused = id; } });
  const tab = o.tab || new Map();
  const stub = {
    $, auth: { it: 'auth' }, db: {}, TAB_HASH: '', location: { reload() {} }, ME: {}, API: null, API_ERR: '',
    sessionStorage: { getItem: k => (tab.has(k) ? tab.get(k) : null), setItem: (k, v) => tab.set(k, v), removeItem: k => tab.delete(k) },
    signInWithEmailAndPassword: async (a, email, pw) => { calls.push(['signIn', email, pw]); if (o.signIn) await o.signIn(email, pw); },
    setPersistence: async (a, p) => { calls.push(['keep', p]); if (o.keep) await o.keep(p); }, indexedDBLocalPersistence: 'browser', browserSessionPersistence: 'tab',
    sendPasswordResetEmail: async (a, email) => { calls.push(['reset', email]); if (o.reset) await o.reset(email); },
    signOut: () => calls.push(['signOut']), sendEmailVerification: async () => {}, onAuthStateChanged() {}, doc() {}, getDoc: async () => ({ exists: () => false }), loadMyPerms: async () => {}, applyPerms() {}, showMsg() {}, loadSettings: async () => {},
  };
  new Function(...Object.keys(stub), AUTH)(...Object.values(stub));
  const send = async () => { let stopped = false; const p = $('loginForm').on.submit({ preventDefault() { stopped = true; } }); const during = $('loginBtn').disabled, says = $('loginBtn').textContent; await p; return { stopped, during, says }; };
  const msg = () => ($('loginErr').classList.contains('hide') ? '' : ($('loginErr').classList.contains('sigood') ? 'blue: ' : 'red: ') + $('loginErr').textContent);
  const type = (email, pw) => { $('email').value = email; $('pass').value = pw; };
  return { $, calls, send, msg, type, tab, focused: () => $.focused, reset: () => $('resetLink').onclick() };
}

(async () => {
  console.log('== 2. signing in ==');
  {
    const S = screen({ signIn: (e, p) => { if (p !== 'right') throw err('auth/invalid-credential'); } });
    let r = await S.send();
    eq('nothing typed: the email is asked for, the cursor put there, Firebase not asked, the page not left', [S.msg(), S.focused(), S.calls, r.stopped], ['red: Enter your work email, like you@company.com.', 'email', [], true]);
    S.type('asha', 'right'); await S.send();
    eq('"asha" is not an email address: the same words', [S.msg(), S.calls], ['red: Enter your work email, like you@company.com.', []]);
    S.type('asha@example.com', ''); await S.send();
    eq('no password: it is asked for', [S.msg(), S.focused(), S.calls], ['red: Enter your password.', 'pass', []]);
    S.$('pass').on.input();
    eq('typing takes the message away', S.msg(), '');
    S.type('  asha@example.com ', 'wrong'); r = await S.send();
    eq('a wrong password: "Wrong email or password.", the button free again', [S.msg(), S.$('loginBtn').disabled, r.during], ['red: Wrong email or password.', false, true]);
    S.type(' asha@example.com ', 'right'); r = await S.send();
    eq('the right one: signed in with the address without its spaces, the message gone, the button held meanwhile', [S.msg(), S.calls.at(-1), r.during, S.$('loginBtn').disabled], ['', ['signIn', 'asha@example.com', 'right'], true, false]);
    eq('the button says so while it is going, then "Sign in" again', [r.says, S.$('loginBtn').textContent], ['Signing in…', 'Sign in']);
    ok('with the tick on, Firebase is asked for nothing but the sign-in, as before', S.calls.every(c => c[0] === 'signIn') && !S.tab.size, S.calls);
  }
  for (const [code, want] of [['auth/wrong-password', 'red: Wrong email or password.'], ['auth/user-not-found', 'red: Wrong email or password.'], ['auth/invalid-email', 'red: Wrong email or password.'],
    ['auth/too-many-requests', 'red: Firebase: Error (auth/too-many-requests).'], ['auth/network-request-failed', 'red: Firebase: Error (auth/network-request-failed).']]) {
    const S = screen({ signIn: () => { throw err(code); } });
    S.type('asha@example.com', 'x'); await S.send();
    eq(`Firebase says ${code}: the words it always had`, S.msg(), want);
  }

  console.log('== 3. Show ==');
  {
    const S = screen(), b = S.$('passShow');
    b.onclick();
    eq('Show: plain letters, the button says Hide', [S.$('pass').type, b.textContent, b.attr['aria-label']], ['text', 'Hide', 'Hide password']);
    S.type('asha@example.com', 'right'); await S.send();
    eq('signed in: back to dots, so the next person at this computer cannot read it after a sign-out', [S.$('pass').type, b.textContent], ['password', 'Show']);
    b.onclick(); b.onclick();
    eq('Show, then Hide: dots', [S.$('pass').type, b.textContent, b.attr['aria-label']], ['password', 'Show', 'Show password']);
  }

  console.log('== 4. Keep me signed in ==');
  {
    const tab = new Map(), S = screen({ tab });
    S.type('asha@example.com', 'right'); S.$('keepIn').checked = false; await S.send();
    eq('not ticked: Firebase is told to keep it for this tab only, before the sign-in', S.calls, [['keep', 'tab'], ['signIn', 'asha@example.com', 'right']]);
    const S2 = screen({ tab });   // the same tab, reloaded, signed out, and now with the tick
    S2.type('asha@example.com', 'right'); await S2.send();
    eq('the same tab later, ticked: back to being remembered in the browser', S2.calls, [['keep', 'browser'], ['signIn', 'asha@example.com', 'right']]);
    const S3 = screen({ tab }); S3.type('asha@example.com', 'right'); await S3.send();
    eq('…and after that nothing is asked again', S3.calls, [['signIn', 'asha@example.com', 'right']]);
    const bad = screen({ keep: () => { throw err('auth/internal-error', 'no room to keep it'); } });
    bad.type('asha@example.com', 'right'); bad.$('keepIn').checked = false; await bad.send();
    eq('it cannot be kept for the tab only: said, and NOT signed in for longer than was asked', [bad.msg(), bad.calls.map(c => c[0]), bad.$('loginBtn').disabled], ['red: no room to keep it', ['keep'], false]);
  }

  console.log('== 5. Forgot password? ==');
  {
    const SENT = 'blue: If there is an account for asha@example.com, a link to set a new password is on its way. Check the spam folder too.';
    const S = screen();
    await S.reset();
    eq('no email typed: it is asked for, no mail', [S.msg(), S.focused(), S.calls], ['red: Type your work email above first, then press "Forgot password?" again.', 'email', []]);
    S.type(' asha@example.com ', ''); await S.reset();
    eq('Firebase is asked to send one link to that address', [S.calls, S.msg(), S.$('resetLink').disabled], [[['reset', 'asha@example.com']], SENT, false]);
    const none = screen({ reset: () => { throw err('auth/user-not-found'); } }); none.type('asha@example.com', ''); await none.reset();
    eq('an address with no account: the very same words, so nobody can find out who has one', none.msg(), SENT);
    for (const [code, want] of [['auth/invalid-email', 'red: Enter your work email, like you@company.com.'], ['auth/too-many-requests', 'red: Too many tries. Wait a few minutes, then press "Forgot password?" again.'],
      ['auth/network-request-failed', 'red: Could not send it: Firebase: Error (auth/network-request-failed).']]) {
      const E = screen({ reset: () => { throw err(code); } }); E.type('asha@example.com', ''); await E.reset();
      eq(`${code}: said, and it can be pressed again`, [E.msg(), E.$('resetLink').disabled], [want, false]);
    }
  }

  console.log('== who must confirm an e-mail address (vfNeeded) ==');
  {
    const from = AUTH.indexOf("const VF_MADE_UP"), to = AUTH.indexOf('// Wire the confirm-email box');
    const { vfInvented, vfNeeded } = new Function(AUTH.slice(from, to) + '\nreturn { vfInvented, vfNeeded };')();
    const need = (email, emailVerified) => vfNeeded({ email, emailVerified: !!emailVerified });
    eq('p + ten digits, made by the app from a phone number (no mailbox): never asked, at either domain, in any case',
      ['p9876543210@thefabricrush.com', 'p9876543210@vendors-tfr.app', ' P9876543210@TheFabricRush.com '].map(e => need(e)), [false, false, false]);
    eq('a real address is still asked until it is confirmed', [need('asha@example.com'), need('asha@example.com', true)], [true, false]);
    eq('nine or eleven digits, letters among them, or something before the p: a real address, asked',
      ['p987654321@example.com', 'p98765432100@example.com', 'p98765a3210@example.com', 'xp9876543210@example.com', 'pdddddddddd@example.com'].map(e => [vfInvented(e), need(e)]), Array(5).fill([false, true]));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
