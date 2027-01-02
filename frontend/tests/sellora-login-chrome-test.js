/* OUR OWN TEST: the sign-in screen ("Ribbon ride", 24 Dec 2026) in a real browser, with real clicks and keys.
 *   the page as people get it (tests/sellora-variation-harness.js: the build, a stand-in backend, headless Chrome, outside addresses
 *   blocked) over a Firebase stand-in where NOBODY IS SIGNED IN YET: made-up accounts, a sign-in kept in localStorage ("this browser")
 *   or sessionStorage ("this tab"), and a list of everything the page asked of it. Nothing reaches Firebase, no mail is sent.
 * Checks: what shows before and after Firebase's first answer · the messages · Show · Enter · a sign-in that is still going · the app
 * after it · a reload · signing out · "Keep me signed in" on and off · "Forgot password?" · the confirm-your-email box as before ·
 * the layouts from a small phone to a big screen, light and dark the same · the parcels moving, and standing still when asked.
 * LOGIN_SHOTS=<folder> keeps the pictures. In CI (`CI` set) a missing Chrome fails the test; elsewhere it says SKIP.
 *   node tests/sellora-login-chrome-test.js */
'use strict';
const path = require('path'), os = require('os');
const { canRun, start, sleep } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 900) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// The Firebase stand-in with a real sign-in: this text takes the place of the harness's always-signed-in account.
const SIGN_IN = `
const PEOPLE = { 'asha@example.com': { pw: 'right-one', emailVerified: true }, 'new@example.com': { pw: 'right-one', emailVerified: false }, 'none@example.com': { pw: 'right-one', emailVerified: true } };
const err = code => Object.assign(new Error('Firebase: Error (' + code + ').'), { code });
const person = e => (e ? { email: e, emailVerified: PEOPLE[e].emailVerified, uid: e, getIdToken: async () => 'tok', reload: async () => {} } : null);
const KEY = 'standin-user', hear = [];
let keep = sessionStorage.getItem(KEY) ? sessionStorage : localStorage;      // as Firebase: a sign-in found in the tab stays in the tab
let USER = person(sessionStorage.getItem(KEY) || localStorage.getItem(KEY));
const AUTH = { get currentUser() { return USER; } };
window.__AUTH = { calls: [], wait: 0, slowStart: 0 };
const tell = () => hear.forEach(f => f(USER));
export const getAuth = () => AUTH;
export const indexedDBLocalPersistence = { type: 'LOCAL' }, browserSessionPersistence = { type: 'SESSION' };
export const setPersistence = async (a, p) => { window.__AUTH.calls.push('keep ' + p.type); keep = p.type === 'SESSION' ? sessionStorage : localStorage; };
export const signInWithEmailAndPassword = async (a, e, pw) => {
  window.__AUTH.calls.push('sign in ' + e);
  if (window.__AUTH.wait) await new Promise(r => setTimeout(r, window.__AUTH.wait));
  if (!PEOPLE[e] || PEOPLE[e].pw !== pw) throw err('auth/invalid-credential');
  USER = person(e); keep.setItem(KEY, e); setTimeout(tell, 0);
};
export const signOut = async () => { window.__AUTH.calls.push('sign out'); USER = null; localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); tell(); };
export const sendEmailVerification = async () => { window.__AUTH.calls.push('confirm mail'); };
export const sendPasswordResetEmail = async (a, e) => { window.__AUTH.calls.push('reset ' + e); if (e === 'often@example.com') throw err('auth/too-many-requests'); if (!PEOPLE[e]) throw err('auth/user-not-found'); };
export const onAuthStateChanged = (a, cb) => { hear.push(cb); setTimeout(() => cb(USER), 600); return () => {}; };
`;
const OURS = ['getAuth', 'signInWithEmailAndPassword', 'signOut', 'sendEmailVerification', 'sendPasswordResetEmail', 'onAuthStateChanged'];
function fb(text) {
  let out = text.replace(/^const USER = .*$/m, SIGN_IN);
  if (out === text) throw new Error('the harness\'s stand-in account was not found');
  const head = out.slice(0, out.indexOf(SIGN_IN) + SIGN_IN.length);
  let rest = out.slice(head.length);
  for (const n of OURS) { const cut = rest.replace(new RegExp(`^export const ${n} = .*$`, 'm'), ''); if (cut === rest) throw new Error('not in the harness\'s stand-in: ' + n); rest = cut; }
  return head + rest;
}
const DOCS = { 'perms/asha@example.com': { admin: true }, 'perms/new@example.com': { tabs: ['new', 'health'] } };   // none@example.com: no rights at all

(async () => {
  const S = await start({ out: process.env.LOGIN_SHOTS || path.join(os.tmpdir(), 'sellora-login-chrome'), docs: DOCS, fb });
  const { ev, until, txt, click, send, shot } = S;
  const shown = id => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return !!e && !e.closest('.hide') && e.getClientRects().length > 0; })()`);
  const onLogin = () => until(`document.getElementById('loginView') && !document.getElementById('loginView').classList.contains('hide')`, 20000, 'the sign-in screen');
  const onApp = () => until(`!document.getElementById('appView').classList.contains('hide')`, 20000, 'the app');
  const open = async (url = '/') => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: S.BASE + url }); };
  const press = async (key, code, vk, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); await sleep(60); };
  const enter = () => press('Enter', 'Enter', 13, '\r');
  const type = async (sel, words) => { await click(sel); await ev(`document.querySelector(${JSON.stringify(sel)}).select()`); if (words) await send('Input.insertText', { text: words }); else await press('Delete', 'Delete', 46); };
  const msg = async () => ((await shown('loginErr')) ? ((await ev(`document.getElementById('loginErr').classList.contains('sigood')`)) ? 'blue: ' : 'red: ') + (await txt('#loginErr')) : '');
  const calls = () => ev(`window.__AUTH.calls.splice(0)`);
  const active = () => ev('document.activeElement.id');
  try {
    console.log('== opening the page, nobody signed in ==');
    await open('/#img');
    await until(`typeof window.__AUTH === 'object'`, 20000, 'the page');
    eq('until Firebase answers: "Loading Sellora…", not the sign-in screen', [await txt('#bootView'), await shown('bootView'), await shown('loginView'), await shown('appView')], ['Loading Sellora…', true, false, false]);
    await onLogin();
    eq('then the sign-in screen, and nothing else', [await shown('bootView'), await shown('loginView'), await shown('appView')], [false, true, false]);
    eq('its words', (await ev(`document.getElementById('loginView').innerText`)).replace(/\s+/g, ' ').trim(), 'Sellora Sign in Amazon ads and sales for Ridhi Work email Password Show Keep me signed in Forgot password? Sign in');
    ok('"Keep me signed in" is ticked', await ev(`document.getElementById('keepIn').checked`));
    await shot('computer');

    console.log('== the layouts ==');
    const boxes = () => ev(`(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top + scrollY), r: Math.round(b.right), b: Math.round(b.bottom + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; };
      return { card: r('.sicard'), art: r('.siart'), btn: r('#loginBtn'), w: innerWidth, h: innerHeight, wide: document.documentElement.scrollWidth, page: document.documentElement.scrollHeight }; })()`);
    for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1024, 768], [821, 700]]) {
      await S.size(w, h); await sleep(150);
      const b = await boxes();
      ok(`${w} × ${h}: the card on the right over the drawing, which fills the window; nothing sideways; the card whole`, b.card.w === 470 && b.w - b.card.r >= 24 && b.w - b.card.r <= 116 && b.art.w === b.w && b.art.h >= b.h && b.wide <= b.w && b.card.t >= 0 && b.card.b <= b.page, b);
    }
    for (const [w, h, name] of [[820, 1180, 'a tablet'], [430, 932, 'a big phone'], [390, 844, 'a phone'], [360, 640, 'a small phone'], [320, 568, 'the smallest']]) {
      await S.size(w, h, true); await sleep(150);
      const b = await boxes();
      ok(`${w} × ${h} (${name}): the drawing on top, the card over its edge, as wide as the screen and down to the bottom; nothing sideways`, b.art.h === 320 && b.card.w === b.w && b.card.t === 292 && b.card.b === b.page && b.page >= b.h && b.wide <= b.w && b.btn.l >= 24 && b.btn.r <= b.w - 24, b);
      if (w === 390) await shot('phone', true);
    }
    await S.size(1366, 900);

    console.log('== light and dark ==');
    const look = () => ev(`(() => { const c = (s, p) => getComputedStyle(document.querySelector(s))[p]; return [c('#loginView', 'backgroundColor'), c('.sicard', 'backgroundColor'), c('#loginView h1', 'color'), c('#email', 'backgroundColor'), c('#email', 'color'), c('#loginBtn', 'backgroundColor'), c('#loginBtn', 'color'), c('#loginView', 'colorScheme'), c('.silogo svg', 'width')]; })()`);
    const light = await look();
    await S.theme('dark');
    const dark = await look();
    await ev(`document.documentElement.removeAttribute('data-theme')`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await sleep(200);
    const osDark = await look();
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    eq('the same one look in light, in dark, and on a computer set to dark', [dark, osDark], [light, light]);
    eq('…the design\'s colours', light.slice(0, 7), ['rgb(207, 232, 255)', 'rgb(255, 255, 255)', 'rgb(6, 18, 58)', 'rgb(255, 255, 255)', 'rgb(6, 18, 58)', 'rgb(28, 95, 229)', 'rgb(255, 255, 255)']);

    console.log('== the parcels ==');
    const where = () => ev(`[...document.querySelectorAll('.siride')].map(e => getComputedStyle(e).transform)`);
    const moving = () => ev(`document.getAnimations().filter(a => a.animationName === 'siRide' && a.playState === 'running').length`);
    const p1 = await where(); await sleep(500); const p2 = await where();
    ok('ten parcels ride the ribbon', (await moving()) === 10 && p1.length === 10 && p1.every((t, i) => t !== p2[i]), { p1, p2 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(200);
    const still = await where();
    ok('less motion asked for on the computer: they stand still, each in a place of its own', (await moving()) === 0 && new Set(still).size === 10 && still[1] === 'matrix(1, 0, 0, 1, 1009, 414)', still);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

    console.log('== the messages ==');
    await click('#loginBtn');
    eq('"Sign in" with nothing typed: the email is asked for, the cursor is in its box', [await msg(), await active()], ['red: Enter your work email, like you@company.com.', 'email']);
    await type('#email', 'asha@example.com');
    eq('typing takes the message away', await msg(), '');
    await click('#loginBtn');
    eq('no password: it is asked for', [await msg(), await active()], ['red: Enter your password.', 'pass']);
    eq('…and Firebase was asked nothing so far', await calls(), []);
    await type('#pass', 'wrong-one');
    await click('#loginBtn');
    await until(`!document.getElementById('loginErr').classList.contains('hide')`, 5000, 'the answer');
    eq('a wrong password: "Wrong email or password."', [await msg(), await calls(), await shown('appView')], ['red: Wrong email or password.', ['sign in asha@example.com'], false]);
    ok('…and nothing typed is in the address', (await ev('location.href')) === S.BASE + '/#img', await ev('location.href'));
    await shot('wrong password');

    console.log('== Show ==');
    await click('#passShow');
    eq('Show: plain letters, the button says Hide', [await ev(`document.getElementById('pass').type`), await txt('#passShow')], ['text', 'Hide']);
    await click('#passShow');
    eq('Hide: dots again', [await ev(`document.getElementById('pass').type`), await txt('#passShow')], ['password', 'Show']);
    await click('#passShow');

    console.log('== signing in ==');
    await type('#pass', 'right-one');
    await ev(`window.__AUTH.wait = 700`);
    await enter(); await enter();
    ok('Enter in the password box signs in; while it is going the button cannot be pressed, and a second Enter sends nothing', await ev(`document.getElementById('loginBtn').disabled`));
    eq('…and it says "Signing in…" meanwhile', await txt('#loginBtn'), 'Signing in…');
    await onApp();
    eq('the app, and the screen the address named (#img), no sign-in screen; Firebase asked once, for the sign-in alone', [await shown('loginView'), await ev('location.hash'), await calls()], [false, '#img', ['sign in asha@example.com']]);
    eq('the password is dots again behind it', await ev(`document.getElementById('pass').type`), 'password');
    eq('nothing of the drawing moves once it is hidden', await moving(), 0);
    ok('no confirm-your-email box for a confirmed address', !(await shown('verifyBox')));
    await open('/#img'); await onApp();
    ok('a reload: still signed in', !(await shown('loginView')));
    await ev(`document.getElementById('logoutBtn').click()`);
    await onLogin();
    eq('Sign out: the sign-in screen again', [await shown('appView'), await calls()], [false, ['sign out']]);

    console.log('== Keep me signed in ==');
    await click('.sirow label');
    ok('a click on its words takes the tick off', !(await ev(`document.getElementById('keepIn').checked`)));
    await type('#email', 'asha@example.com'); await type('#pass', 'right-one'); await press('Tab', 'Tab', 9);
    await click('#email'); await enter();
    await onApp();
    eq('Enter in the email box signs in too; without the tick the sign-in is kept for this tab only', [await calls(), await ev(`[localStorage.getItem('standin-user'), sessionStorage.getItem('standin-user')]`)], [['keep SESSION', 'sign in asha@example.com'], [null, 'asha@example.com']]);
    await open('/'); await onApp();
    ok('…a reload of the tab keeps it', !(await shown('loginView')));
    await ev(`document.getElementById('logoutBtn').click()`); await onLogin(); await calls();
    await type('#email', 'asha@example.com'); await type('#pass', 'right-one'); await click('#loginBtn');
    await onApp();
    eq('the next sign-in in that tab, with the tick: remembered in the browser again', [await calls(), await ev(`[localStorage.getItem('standin-user'), sessionStorage.getItem('standin-user')]`)], [['keep LOCAL', 'sign in asha@example.com'], ['asha@example.com', null]]);
    await ev(`document.getElementById('logoutBtn').click()`); await onLogin(); await calls();

    console.log('== Forgot password? ==');
    const SENT = e => `blue: If there is an account for ${e}, a link to set a new password is on its way. Check the spam folder too.`;
    await open('/'); await onLogin();
    await click('#resetLink');
    eq('no email typed: it is asked for, no mail', [await msg(), await active(), await calls()], ['red: Type your work email above first, then press "Forgot password?" again.', 'email', []]);
    await type('#email', 'asha@example.com'); await click('#resetLink'); await sleep(100);
    eq('one link is asked for, and the screen says so', [await msg(), await calls()], [SENT('asha@example.com'), ['reset asha@example.com']]);
    await shot('forgot password');
    await type('#email', 'nobody@example.com'); await click('#resetLink'); await sleep(100);
    eq('an address with no account: the very same words', await msg(), SENT('nobody@example.com'));
    await type('#email', 'often@example.com'); await click('#resetLink'); await sleep(100);
    eq('too many tries: said', await msg(), 'red: Too many tries. Wait a few minutes, then press "Forgot password?" again.');
    await S.size(320, 568, true); await sleep(150);
    ok('a long message fits the smallest phone', await ev('document.documentElement.scrollWidth <= innerWidth'));
    await S.size(1366, 900);

    console.log('== what comes after the sign-in, as before ==');
    await type('#email', 'new@example.com'); await type('#pass', 'right-one'); await enter();
    await onApp();
    await until(`!document.getElementById('verifyBox').classList.contains('hide')`, 10000, 'the confirm-your-email box');
    ok('an address that is not confirmed: the confirm-your-email box, with the address', (await txt('#verifyWho')) === 'new@example.com' && /Confirm your email address/.test(await txt('#verifyHead')));
    await click('#verifyOut'); await onLogin();
    ok('…its Sign out comes back here', await shown('loginView'));
    await type('#email', 'none@example.com'); await type('#pass', 'right-one'); await enter();
    await onApp();
    ok('an account with no rights gets into the app\'s own notice, not an empty page', (await ev(`document.getElementById('appView').innerText.trim().length`)) > 40);

    eq('no error on the page', S.errs, []);

    console.log('== Sellora cannot start ==');
    await ev(`document.getElementById('logoutBtn').click()`); await onLogin();
    const COULD_NOT = 'Could not load Sellora. Check your internet connection, then try again.';
    const boot = () => ev(`document.getElementById('bootView').innerText.replace(/\\s+/g, ' ').trim()`);
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*/fb.js'] });
    await open('/');
    await until(`document.getElementById('bootAgain')`, 10000, 'the message');
    eq('Google\'s sign-in files are blocked: said at once, with a button, and no other screen', [await boot(), await shown('bootView'), await shown('loginView'), await shown('appView')], [COULD_NOT + ' Try again', true, false, false]);
    await shot('could not load');
    await S.size(320, 568, true); await sleep(150);
    ok('…and it fits the smallest phone', await ev('document.documentElement.scrollWidth <= innerWidth'));
    await S.size(1366, 900);
    await send('Network.setBlockedURLs', { urls: [] });
    await click('#bootAgain'); await onLogin();
    ok('they are back: "Try again" opens the sign-in screen', !(await shown('bootView')));
    // no failure, only no answer: the 20 seconds cut to 50 ms for this check, while the stand-in answers after 600 ms
    const cut = await send('Page.addScriptToEvaluateOnNewDocument', { source: 'const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 20000 ? 50 : ms, ...a);' });
    await open('/');
    await until(`document.getElementById('bootAgain')`, 10000, 'the message');
    eq('no answer in the time allowed: the same words', await boot(), COULD_NOT + ' Try again');
    await onLogin();
    eq('…and when the answer comes after all, the sign-in screen opens by itself', [await shown('bootView'), await shown('loginView')], [false, true]);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: (cut.result || cut).identifier });
    ok('nothing outside this computer was asked but the pages\' own libraries (blocked here)', S.blocked.every(u => /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)\//.test(u)), [...new Set(S.blocked)].slice(0, 8));
  } catch (e) { ok('the run finished', false, e.stack || e.message); await shot('where it stopped').catch(() => {}); }
  S.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 400);
})();
