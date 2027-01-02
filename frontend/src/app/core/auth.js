/* ================= CORE · AUTH: sign-in, sign-out, email confirmation, and the start of a session =================
 * Screens: the login view (loginView), the "confirm your email address" box at the top of the app view
 * (verifyBox), and the start of every session — startSession (onAuthStateChanged) at the end is where the
 * app comes to life after sign-in.
 * Does: wires the login view (Sign in, Show, Keep me signed in, Forgot password?) and Sign out; decides
 * whether a signed-in account must confirm its email address (vfNeeded) and wires that box (vfWire); on
 * every sign-in loads the account's permissions, builds the menu, reads the backend address and key
 * (Firestore config/api) and then the settings.
 * Main functions: loginSay, loginShow, loginKeep, vfInvented, vfNeeded, vfWire, and startSession. */

/* ---------- auth ---------- */
// The login view's one message, over the button: red, or blue when it is good news. No text takes it away.
function loginSay(text, good) {
  $('loginErr').textContent = text || '';
  $('loginErr').classList.toggle('sigood', !!good);
  $('loginErr').classList.toggle('hide', !text);
}
// "Show" / "Hide": the password in plain letters, or as dots.
function loginShow(on) {
  $('pass').type = on ? 'text' : 'password';
  $('passShow').textContent = on ? 'Hide' : 'Show';
  $('passShow').setAttribute('aria-label', on ? 'Hide password' : 'Show password');
}
/* "Keep me signed in". Ticked, as the screen opens: Firebase remembers the sign-in in this browser until somebody signs out, as it
 * always did here, and nothing is asked of it. Not ticked: it remembers it for this tab only, so the sign-in ends when the tab is closed.
 * That choice stays with the tab (a reload finds it too), so a later sign-in in the same tab with the tick ON puts Firebase's own first
 * choice back. It has to be that one (indexedDB): with browserLocalPersistence a second open tab would sign the first one out. */
const LOGIN_TAB = 'selloraSignInTab';   // sessionStorage: this tab's last sign-in was for the tab only
async function loginKeep(keep) {
  let tab = false;
  try { tab = sessionStorage.getItem(LOGIN_TAB) === '1'; } catch (e) { /* no storage: nothing was kept for the tab */ }
  if (keep && !tab) return;
  await setPersistence(auth, keep ? indexedDBLocalPersistence : browserSessionPersistence);
  try { if (keep) sessionStorage.removeItem(LOGIN_TAB); else sessionStorage.setItem(LOGIN_TAB, '1'); } catch (e) { /* as above */ }
}
// Sign in with the typed email and password (the button, or Enter in either box). An empty box is named; a wrong pair gets one
// plain sentence; anything else shows the raw message from Firebase.
$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const email = $('email').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) { loginSay('Enter your work email, like you@company.com.'); $('email').focus(); return; }
  if (!$('pass').value) { loginSay('Enter your password.'); $('pass').focus(); return; }
  loginSay('');
  $('loginBtn').disabled = true;
  try {
    await loginKeep($('keepIn').checked);
    await signInWithEmailAndPassword(auth, email, $('pass').value);
    loginShow(false);   // never left readable for whoever signs out later
  } catch (e) {
    loginSay(/invalid|wrong|not-found/i.test(e.code || '') ? 'Wrong email or password.' : (e.message || String(e)));
  }
  $('loginBtn').disabled = false;
});
$('passShow').onclick = () => loginShow($('pass').type === 'password');
// Typing takes an old message away.
['email', 'pass'].forEach(id => $(id).addEventListener('input', () => loginSay('')));
/* "Forgot password?": Firebase mails a link to choose a new one, as on the ERP's sign-in screen (the accounts are the same, so the new
 * password is for both). The answer never says whether the address has an account. */
$('resetLink').onclick = async () => {
  const email = $('email').value.trim();
  if (!email) { loginSay('Type your work email above first, then press "Forgot password?" again.'); $('email').focus(); return; }
  $('resetLink').disabled = true;
  loginSay('Sending…', true);
  const sent = () => loginSay('If there is an account for ' + email + ', a link to set a new password is on its way. Check the spam folder too.', true);
  try {
    await sendPasswordResetEmail(auth, email);
    sent();
  } catch (e) {
    const code = String(e.code || '');
    if (/user-not-found/.test(code)) sent();
    else loginSay(/invalid-email/.test(code) ? 'Enter your work email, like you@company.com.'
      : /too-many-requests/.test(code) ? 'Too many tries. Wait a few minutes, then press "Forgot password?" again.'
        : 'Could not send it: ' + (e.message || e));
  }
  $('resetLink').disabled = false;
};
// Sign out; onAuthStateChanged below then shows the login view again.
$('logoutBtn').onclick = () => signOut(auth);

/* The address this app invents for a phone-and-PIN vendor. No mailbox exists for it, so it can never
 * be confirmed. Vendors have no access here at all, but the test is kept identical to the other app
 * so the two cannot drift into disagreeing about who is let in. */
const VF_MADE_UP = '@vendors-tfr.app';
/* An address this app INVENTED from a cellphone: 'p' + ten digits + a domain, built on more than one
 * — @vendors-tfr.app for a vendor, @thefabricrush.com for staff who sign in with a PIN. No mailbox
 * exists behind any of them, so nobody can ever answer one. The shape is what makes it invented. */
const vfInvented = e => /^p\d{10}@/.test(String(e || '').trim().toLowerCase());
// Must this account still confirm its email address? Not when it is confirmed already, invented, or a vendor's.
function vfNeeded(user) {
  if (!user || user.emailVerified) return false;
  const e = String(user.email || '').trim().toLowerCase();
  if (!e || vfInvented(e) || e.indexOf(VF_MADE_UP) >= 0) return false;
  return true;
}

// Wire the confirm-email box: "Sign out", "Send the email" and "I have confirmed it".
function vfWire() {
  const msg = $('verifyMsg');
  $('verifyOut').onclick = () => signOut(auth);
  // --- send the confirmation email ---
  $('verifySend').onclick = async () => {
    const user = auth.currentUser;
    if (!user) return;
    $('verifySend').disabled = true;
    msg.style.color = '';
    msg.textContent = 'Sending…';
    try {
      await sendEmailVerification(user);
      msg.textContent = 'Sent to ' + user.email + '. Open the link, then press "I have confirmed it". '
        + 'Look in the spam folder too — it arrives from Firebase, not from us.';
    } catch (e) {
      msg.style.color = 'var(--bad-ink)';
      msg.textContent = /too-many-requests/.test(e.code || '')
        ? 'One has already gone out. Wait a minute, then look again — including in the spam folder.'
        : 'Could not send it: ' + (e.message || e);
    }
    $('verifySend').disabled = false;
  };
  // --- "I have confirmed it": ask Firebase again, and reload the page once the address is confirmed ---
  $('verifyAgain').onclick = async () => {
    const user = auth.currentUser;
    if (!user) return;
    $('verifyAgain').disabled = true;
    msg.style.color = '';
    msg.textContent = 'Checking…';
    try {
      /* Confirming happens in another tab; a reload is what brings the new answer back to this one. */
      await user.reload();
      if (auth.currentUser && auth.currentUser.emailVerified) { location.reload(); return; }
      msg.style.color = 'var(--bad-ink)';
      msg.textContent = 'Not confirmed yet. Open the link in the email first — then press this again.';
    } catch (e) {
      msg.style.color = 'var(--bad-ink)';
      msg.textContent = 'Could not check: ' + (e.message || e);
    }
    $('verifyAgain').disabled = false;
  };
}
vfWire();

// Runs at page load with the remembered account, and after every sign-in and sign-out: shows the login
// view or the app view, and on sign-in starts the session — permissions, menu, email check, backend
// address and key, settings.
async function startSession(user) {
  $('bootView').classList.add('hide');            // the first answer has come: no more "Loading Sellora…"
  if (!user) TAB_HASH = 'off';                    // signed out: the address keeps its #tab for after the sign-in (core/nav.js)
  $('loginView').classList.toggle('hide', !!user);
  $('appView').classList.toggle('hide', !user);
  if (!user) { PERMS_RUN++; return; }               // a read still asking for the account that left stops

  // --- permissions and menu ---
  // Permissions FIRST — the menu is built from them, and everything below needs to know whether
  // this account is allowed to read it at all.
  // Not read (the database did not answer): the notice says so, with Try again; nothing below may run on a guess.
  if ((await loadMyPerms(user)) === false) return;
  applyPerms();

  // --- email confirmation ---
  /* AN ADDRESS IS NOT PROOF OF ANYTHING UNTIL SOMEBODY ANSWERS IT. Access here is granted by typing
   * one, so until it has been confirmed it proves only that somebody typed it. An admin is warned
   * rather than stopped: the account that grants access must not be the one that cannot get in. */
  const vfWanted = vfNeeded(user);
  const vfBlocked = vfWanted && !ME.admin && ME.tabs.length > 0;
  const vfShow = vfWanted && (vfBlocked || ME.admin || ME.tabs.length > 0);
  $('verifyBox').classList.toggle('hide', !vfShow);
  if (vfShow) {
    $('verifyWho').textContent = user.email || '';
    $('verifyHead').textContent = ME.admin
      ? 'Your own email address is not confirmed'
      : 'Confirm your email address';
  }
  if (vfBlocked) {   // nothing loads on the way past
    ME.tabs = [];
    applyPerms();
    return;
  }

  if (!ME.tabs.length && !ME.admin) return;      // nothing granted: the notice is already showing

  // --- the backend's address and key: Firestore config/api = { url, key, writeKey } ---
  try {
    const snap = await getDoc(doc(db, 'config', 'api'));
    // Trim both: a stray space/newline pasted into the Firestore fields is invisible but would
    // break the key match (or the URL) with a confusing "Unauthorized".
    if (snap.exists()) {
      const cfg = snap.data();
      API = { url: String(cfg.url || '').trim(), key: String(cfg.key || '').trim(), writeKey: String(cfg.writeKey || '').trim() };
    } else {
      API_ERR = 'its address is not saved yet; ask your Sellora admin';
      showMsg('⚠️ Backend not configured — its address is not saved yet; ask your Sellora admin.', true);
    }
  } catch (e) {
    // KEPT, not just shown. showMsg puts this at the top of the page, and every tab that later
    // fails says only "Backend not configured" — so the one sentence that explains why was on
    // screen for a moment and then scrolled away from the person reading the error.
    API_ERR = e.code === 'permission-denied'
      ? 'this account may not read the backend\'s address; ask your Sellora admin for access to a page that uses the backend'
      : readErrWhy(e);
    showMsg('⚠️ Backend not configured — ' + API_ERR, true);
  }
  // --- settings (core/settings.js): the costing numbers, category fees and size tiers, New Product defaults ---
  await loadSettings();
  // --- the Sellora sync (listing/listing-sync.js): one open browser keeps Seller Central, the shop page and Sellora in step ---
  if (typeof lyStart === 'function' && (ME.admin || ['health', 'lrules', 'img', 'lerr', 'opt'].some(tab => ME.tabs.includes(tab)))) {
    // the app opened on an Advertising page: its figures first, the sync (dozens of reads for the Listing screens) right after them
    (typeof adsSettled === 'function' ? adsSettled() : Promise.resolve()).then(lyStart);
  }
}
onAuthStateChanged(auth, startSession);
// Try again, on the notice that the database could not be reached (core/access.js permsNotRead): the session starts from the top.
$('permsAgain').onclick = () => { $('permsAgain').classList.add('hide'); $('permsText').textContent = 'Trying again…'; startSession(auth.currentUser); };
