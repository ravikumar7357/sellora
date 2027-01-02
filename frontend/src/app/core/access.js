/* ================= CORE · ACCESS: who is signed in, and which tabs and brands they may see =================
 * Screens: the sidebar menu (which tab buttons show), the "no access" notice (noAccess), and the brand
 * pickers on the four advertising tabs.
 * Does: holds ME, the signed-in account's permissions, read from Firestore perms/{email} by loadMyPerms.
 * applyPerms then shows and hides the tab buttons and menu groups, trims the ad brand pickers and opens
 * the first tab the account may see. myBrands / adBrands answer "which brands?" for the catalogue tabs
 * (always both) and for the advertising tabs (only the ticked ones).
 * A READ THAT FAILED IS NOT "NO ACCESS" (2 Jan 2027, after an hour in which the database refused every read and people with access were
 * told to ask for it): permsAsk asks again by itself, permsNotRead says what happened, with Try again. Until there is a real
 * answer this account may open nothing, and nothing is taken from an earlier visit.
 * Main functions: myBrands, adBrands, applyBrandPicker, permsAsk, permsWhy, permsNotRead, loadMyPerms, applyPerms. */

/* ---------- who is signed in, and what may they see ---------- */
/*
 * Access lives in perms/{email} = { admin, tabs: [...] }, and the FIRESTORE RULES are what actually
 * enforce it. What follows only builds the menu — hiding a button stops nobody who knows how to open
 * a console, so the rules gate every collection on the same permissions. Treat this as the polite
 * half of the mechanism, never the whole of it.
 *
 * Default is DENY: an account with no perms doc sees nothing. Adding a user in the Firebase console
 * is no longer the same thing as granting them the whole app.
 */
// The signed-in account: email, admin flag, the approve right, the tabs granted and the ad brands ticked.
let ME = { email: '', admin: false, approve: false, tabs: [], brands: [] };

/**
 * The brands this account may see. Empty means both — the common case, and the safe default when
 * nobody has thought about it.
 *
 * ⚠️ This is a DISPLAY restriction. The stored documents hold both brands together, so anyone who
 *    can read the tab can still read the other brand's figures straight from Firestore. It keeps
 *    the wrong brand off the screen; it is not isolation. Real isolation needs the data split into
 *    per-brand documents, which is a bigger change.
 */
/**
 * The brands this business sells under. BOTH, always.
 *
 * The brand ticks in Access are an ADVERTISING restriction ONLY (Ravi, 2026-08-23) — everything
 * else, the catalogue tabs, Listing Health, BSR, the Deal Calendar, shows both brands to everyone
 * who can open the tab at all. Anything that must honour the restriction calls `adBrands()`.
 */
function myBrands() { return ['SP', 'CPC']; }

/**
 * The brands this account may see ADVERTISING figures for.
 *
 * THE ONLY PLACE `perms.brands` IS HONOURED. A new ad tab that reaches for myBrands() instead will
 * compile, run, and quietly show both brands to an account restricted to one — so the four ad tabs
 * (PPC & Organic, Ad Console, Search Terms, Placement) and their nightly refreshes all come here.
 */
function adBrands() {
  if (ME.admin || !ME.brands.length) return ['SP', 'CPC'];
  return ME.brands.filter(b => b === 'SP' || b === 'CPC');
}
/** The brand a page shows for this account when b ('SP', 'CPC' or 'ALL') is asked for by a pick or an address: b itself when the
 *  account may see it, its own brand when it has one only, else both. */
function adBrandPick(b) {
  const may = adBrands();
  return may.includes(b) ? b : may.length === 1 ? may[0] : 'ALL';
}
// The same answer under the name the Ad Console and Placement tabs call it by.
const tBrands = () => adBrands();
/** Trim a brand <select> to what this account may see, and lock it when only one is left. */
function applyBrandPicker(id) {
  const el = $(id);
  if (!el) return;
  const allowed = adBrands();
  if (allowed.length === 2) return;
  [...el.options].forEach(opt => { if (opt.value === 'ALL' || !allowed.includes(opt.value)) opt.remove(); });
  if (el.options.length === 1) el.disabled = true;
  el.value = allowed[0];
}

/* ---------- asking the database who may open what ---------- */
const PERMS_WAIT = [1000, 3000, 8000];   // the pauses before it is asked again: four times in all
const PERMS_LONG = 15000;                // no answer after this long counts as a failed one
const PERMS_SLOW = 2500;                 // the first answer is still not here: the page says what it waits for
// Was the signed-in account's own record read? Until then the menu is empty and the notice never says "No access yet" (applyPerms).
let PERMS_READ = false;
let PERMS_RUN = 0;                       // which sign-in the answer is for: an older one that is still asking stops
// The database answered, and refused: this is no outage, so one more try is enough (a sign-in that had just run out).
const permsRefused = e => !!e && (e.code === 'permission-denied' || e.code === 'unauthenticated' || /permission denied|insufficient permissions|not an ERP sign-in/i.test(String(e.message || '')));
/**
 * Ask until there is an answer: ask() is the read. still() false: nobody waits for it any more, so it stops (and throws).
 * again(e): called before each pause, to say that it is being tried again. Throws the last error when every try failed.
 */
async function permsAsk(ask, still, again) {
  for (let n = 0; ; n++) {
    let t = 0;
    try {
      const got = await Promise.race([ask(), new Promise((res, rej) => { t = setTimeout(() => rej(Object.assign(new Error('no answer'), { code: 'deadline-exceeded' })), PERMS_LONG); })]);
      clearTimeout(t);
      return got;
    } catch (e) {
      clearTimeout(t);
      if (!still() || n >= (permsRefused(e) ? 1 : PERMS_WAIT.length)) throw e;
      again(e);
      await new Promise(res => setTimeout(res, PERMS_WAIT[n]));
      if (!still()) throw e;
    }
  }
}
/** What happened, in words: { head, text }. The same on the start of a session and on the Access page. */
function permsWhy(e) {
  return permsRefused(e)
    ? { head: 'Sellora could not check your access', text: 'Nobody’s access has changed. Sellora’s database did not accept this sign-in. Sign out and in again; if that does not help, tell your Sellora admin.' }
    : { head: 'Sellora can’t reach its database right now', text: 'Nobody’s access has changed, and your sign-in works as before. Try again in a minute.' };
}
// The notice in place of every screen: still trying (e is the last error; none yet: the first answer is slow), or given up, with Try again.
function permsNotRead(e, trying) {
  const why = e ? permsWhy(e) : { head: 'Checking what you may open…' };
  $('permsHead').textContent = why.head;
  $('permsText').textContent = !trying ? why.text : e ? 'Nobody’s access has changed. Trying again…' : '';
  $('permsAgain').classList.toggle('hide', !!trying);
  applyPerms();
}

// Read perms/{email} into ME: true when the database answered (no document: an account granted nothing), false when it did not, even
// after a few tries, or when somebody else has signed in meanwhile.
async function loadMyPerms(user) {
  const run = ++PERMS_RUN, still = () => run === PERMS_RUN;
  PERMS_READ = false;
  ME = { email: (user.email || '').toLowerCase(), admin: false, approve: false, tabs: [], brands: [], accessView: false };
  // The owner is always an admin so the account can never lock itself out. Keep this in step with
  // OWNER_EMAIL in firestore.rules — the rules are what actually grant it.
  const owner = ME.email === 'ravi@thefabricrush.com';
  const slow = owner ? 0 : setTimeout(() => { if (still()) permsNotRead(null, true); }, PERMS_SLOW);
  try {
    const snap = await permsAsk(() => getDoc(doc(db, 'perms', ME.email)), () => still() && !owner, e => { clearTimeout(slow); permsNotRead(e, true); });
    clearTimeout(slow);
    if (!still()) return false;
    if (snap.exists()) {
      const data = snap.data();
      ME.admin = data.admin === true;
      ME.approve = data.approve === true;
      ME.tabs = Array.isArray(data.tabs) ? data.tabs : [];
      ME.brands = Array.isArray(data.brands) ? data.brands : [];
      /* ACCESS VIEWER (3 Nov): may open the Access page and see everyone's access, change nothing */
      ME.accessView = data.accessView === true;
      /* APPLY AT AMAZON (19 Nov): may change ads at Amazon from Sellora once config/adsApply is on. Never implied by a
         tab; an admin has it. The backend checks the same field before any change (perms/<email>.adsApply). */
      ME.adsApply = data.adsApply === true;
    }
  } catch (e) {
    clearTimeout(slow);
    if (!still()) return false;
    if (!owner) { permsNotRead(e, false); return false; }
  }
  PERMS_READ = true;
  if (owner) ME.admin = true;
  // An admin can always approve; otherwise it is granted explicitly.
  if (ME.admin) {
    ME.tabs = TABS.slice();
    ME.approve = true;
    ME.adsApply = true;
  }
  return true;
}

/* THE REIMBURSEMENT MENU ON A LOCAL TEST COPY ONLY (24 Nov 2026). While the module is built on sample data, a copy of Sellora
 * run on this computer (hostname localhost, 127.0.0.1, 0.0.0.0 or empty — the same host test as clTestSite in
 * listing/create-listing.js, without its test-site half) shows every tab of the Reimbursement menu group to any signed-in
 * account, so it can be looked at without first ticking 'reimb' on the Access page. Only the menu: what those tabs may read or
 * save still follows firestore.rules (reimbCases needs can('reimb') there), whatever this says. On the dev and live sites
 * nothing changes — 'reimb' must be ticked like any other right — and no other tab is touched on any host.
 * loc: for the tests (window.location otherwise). */
const accLocalHost = loc => {
  const l = loc || (typeof location !== 'undefined' ? location : null);
  return !!l && /^(localhost|127\.0\.0\.1|0\.0\.0\.0|)$/.test(l.hostname || '');
};
// The tabs of the Reimbursement menu group, read off the menu (NAV_GROUPS, core/nav.js); 'reimb' before the menu is read.
const accReimbTabs = () => ((typeof NAV_GROUPS !== 'undefined' && NAV_GROUPS.find(g => g.key === 'reimb')) || { tabs: ['reimb'] }).tabs;
const accLocalOpen = (t, loc) => accLocalHost(loc) && accReimbTabs().includes(t);

// Build the menu from ME: show the granted tab buttons, trim the ad brand pickers, drop menu groups with
// nothing left in them, and open the first tab allowed — or the "no access" notice when there is none.
function applyPerms() {
  // May this account open tab t? Nobody, until the database said what they may (PERMS_READ). An admin may; so may anyone granted it, or granted the tab it comes with — and, on a local
  // test copy only, anyone for the Reimbursement menu (accLocalOpen above).
  const allowedOwn = t => PERMS_READ && (ME.admin || ME.tabs.includes(t) || [].concat(TAB_INHERIT[t] || []).some(p => ME.tabs.includes(p)) || accLocalOpen(t));
  // The Dashboard (core/dashboard.js, 20 Nov 2026) comes with any screen: each of its cards shows only what that screen may show.
  const allowed = t => (t === 'dash' ? TABS.some(x => x !== 'dash' && !HIDDEN_TABS.includes(x) && allowedOwn(x)) : allowedOwn(t));
  // --- tab buttons ---
  TABS.forEach(t => {
    const hide = HIDDEN_TABS.includes(t) || !allowed(t);
    $('tab' + capId(t)).classList.toggle('hide', hide);
  });
  // --- ad brand pickers ---
  // The brand pickers on the FOUR ADVERTISING TABS, trimmed to what this account may see. Done once
  // here rather than in each tab's render, so an ad tab added later cannot quietly forget it.
  // The other pickers — Deal Calendar, Listing Audit, Listing Health, BSR, Age — are deliberately
  // NOT in this list: the restriction is about ad figures, not about the catalogue.
  ['tBrand', 'wBrand', 'stBrand', 'plcBrand', 'ppchBrand', 'ngBrand', 'campsBrand']
    .forEach(id => { try { applyBrandPicker(id); } catch (e) { /* that tab may not exist */ } });
  // --- menu groups, and the tab to open ---
  syncNavGroups(allowed);
  const first = TABS.find(t => !HIDDEN_TABS.includes(t) && allowed(t));
  TAB_OK = t => TABS.includes(t) && !HIDDEN_TABS.includes(t) && (allowed(t) || (t === 'lhist' && typeof LH_LISTING_TABS !== 'undefined' && LH_LISTING_TABS.some(x => ME.tabs.includes(x))));   // may the address (#img) open this tab? (core/nav.js) — #lhist: Listing History's own menu rule (listing-history.js lhMenuAccess)
  if (first) {
    $('noAccess').classList.add('hide');
    // The tab the address names (#img: a refresh, a deep link, the page before sign-in) when this account may see it, else the first.
    const asked = tabFromHash();
    // #settings/<section> (core/settings-page.js): the first screen underneath, the address left as it is, then that section
    const setAsk = typeof setxFromHash === 'function' ? setxFromHash(asked) : '';
    TAB_HASH = setAsk ? 'off' : 'replace';
    showTab(TAB_OK(asked) ? asked : first);
    if (setAsk) { TAB_HASH = 'replace'; openSetPage(setAsk, 'replace'); }
    TAB_HASH = 'push';                            // from now on each screen opened is a Back / Forward step
  } else {
    // Signed in but granted nothing: say so plainly instead of showing an empty shell that looks broken. Not known yet, because the
    // read failed: the other notice (permsNotRead).
    TABS.forEach(t => $('pane' + capId(t)).classList.add('hide'));
    $('settingsCard').classList.add('hide');
    $('noAccess').classList.remove('hide');
    $('noAccessNone').classList.toggle('hide', !PERMS_READ);
    $('noAccessWait').classList.toggle('hide', PERMS_READ);
    $('noAccessWho').textContent = ME.email;
    $('pageTitle').textContent = '';
  }
}

