/* ================= RESEARCH · COSTING DEFAULTS: the New Product drawer (moved here from Settings, 21 Dec 2026) =================
 * Screens: New Product — the Defaults button beside Calculate (cdOpen) opens a panel from the right (cdDrawer) with the costing
 * defaults that used to be the Settings screen: Target profit %, TACoS, Return loss, Amazon OH, Emp. salary, Shipping %, Duty &
 * tax %, USD → INR, Factory overhead %, P.M markup, the referral % by category and the FBA size tiers.
 * NOTHING ABOUT THE DATA CHANGED: the same fields (s_<key>, catRows, tierRows), the same document and keys (Firestore
 * settings/default; old Sellora reads the same one), loaded by loadSettings (core/settings.js), read back by readSettings, saved
 * by the Save handler (research/fee-tables.js), and the form still starts from them (fillNewDefaults) and Calculate still reads the
 * fields as they are (readSettings), exactly as before.
 * Does: opens and closes the panel (Esc, ✕, the shade, Defaults again; focus stays inside while open and goes back to Defaults
 * after); who may change it is the database rule's own (settings/{doc}: write if the New Product right or an admin) — anyone else
 * sees the fields read only (the whole fieldset disabled, no Save, no Reset); Reset to defaults puts Sellora's starting values
 * back in the fields (DEFAULTS, DEF_CATS, DEF_TIERS) and saves nothing; the line by the buttons says what happened (cdSay).
 * Motion: a slide in RV_MS.open (core/reveal.js, --mv-open), none with ✨ off.
 * Under the title (2 Jan 2027): who saved these numbers last and when, or, when they could not be read, that the fields hold
 * Sellora's starting values (cdWho); Save then refuses (research/fee-tables.js), so those never replace the team's numbers.
 * Main functions: cdCanEdit, cdShow, cdSay, cdWho, cdReset. */

// May this account change the team's costing defaults? The database's rule: can('new') || isAdmin().
const cdCanEdit = () => !!(typeof ME !== 'undefined' && ME && (ME.admin || (Array.isArray(ME.tabs) && ME.tabs.includes('new'))));
const CD = { open: false, t: 0, back: null, sayT: 0, who: undefined };
const CD_RO = 'View only. Changing the team’s costing defaults needs the New Product right or admin: ask an admin under Settings → Access.';

// The line beside the buttons: tone 'ok' (green, clears itself), 'bad' (red, stays), 'info' (plain).
function cdSay(text, tone) {
  const el = $('setMsg');
  if (!el) return;
  clearTimeout(CD.sayT);
  el.textContent = text || '';
  el.className = 'cd-msg' + (tone ? ' is-' + tone : '');
  if (tone === 'ok') CD.sayT = setTimeout(() => { if (el.textContent === text) { el.textContent = ''; el.className = 'cd-msg'; } }, 4000);
}
// Who saved the team's numbers last: w = { by, at } from settings/default, null when it could not be read. Called without w to
// write the line again (its "3 min ago" grows old). Saves from before 2 Jan 2027, and from old Sellora, name nobody: no line.
function cdWho(w) {
  if (w !== undefined) CD.who = w;
  const el = $('cdWho');
  if (!el || CD.who === undefined) return;
  const at = CD.who ? setxMs(CD.who.at) : 0, by = CD.who ? String(CD.who.by || '') : '';
  el.textContent = !CD.who ? 'The team’s saved defaults did not load. These are Sellora’s starting values. Reload the page to try again.'
    : by || at ? 'Last saved' + (at ? ' ' + setxAgo(at) : '') + (by ? ' by ' + by : '') + '.' : '';
  el.title = at ? setxFull(at) : '';
  el.classList.toggle('is-bad', !CD.who);
  el.hidden = !el.textContent;
}
// What this account may do here: everything, or look.
function cdRights() {
  const can = cdCanEdit();
  if ($('cdBody')) $('cdBody').disabled = !can;
  if ($('cdDrawer')) $('cdDrawer').classList.toggle('is-ro', !can);     // no buttons: no button bar
  ['saveSettings', 'cdReset'].forEach(id => { if ($(id)) $(id).hidden = !can; });
  if ($('cdRo')) { $('cdRo').hidden = can; $('cdRo').textContent = can ? '' : CD_RO; }
}
// The slide's length: RV_MS.open with ✨ on, else none (reveal.js is read when the panel moves, never while the page loads).
function cdMs() {
  try { return typeof rvOn === 'function' && rvOn() && typeof RV_MS !== 'undefined' ? RV_MS.open : 0; } catch (e) { return 0; }
}
const cdFocusables = () => [...$('cdDrawer').querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
  .filter(el => !el.disabled && !el.hidden && el.getClientRects().length);
// Open or close the panel.
function cdShow(on) {
  const dr = $('cdDrawer'), sc = $('cdScrim'), btn = $('cdOpen');
  if (!dr || !!on === CD.open) return;
  CD.open = !!on;
  clearTimeout(CD.t);
  if (btn) btn.setAttribute('aria-expanded', String(CD.open));
  document.documentElement.classList.toggle('cd-lock', CD.open);
  if (CD.open) {
    cdRights();
    cdWho();
    CD.back = document.activeElement;
    dr.hidden = false;
    sc.hidden = false;
    void dr.offsetWidth;                                   // the closed position drawn first, so the slide has somewhere to start
    dr.classList.add('is-open');
    sc.classList.add('is-open');
    const first = cdCanEdit() ? $('s_profit') : $('cdClose');
    try { (first || dr).focus({ preventScroll: true }); } catch (e) { /* old browser */ }
  } else {
    dr.classList.remove('is-open');
    sc.classList.remove('is-open');
    CD.t = setTimeout(() => { if (!CD.open) { dr.hidden = true; sc.hidden = true; } }, cdMs());
    const back = CD.back && document.contains(CD.back) ? CD.back : btn;
    try { if (back) back.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
  }
}
// Reset to defaults: Sellora's starting values back in the fields and both tables. Nothing is written until Save.
function cdReset() {
  if (!cdCanEdit()) return;
  KEYS.forEach(k => { $('s_' + k).value = DEFAULTS[k]; });
  drawCats(DEF_CATS);
  drawTiers(DEF_TIERS);
  noteMult();
  cdSay('Sellora’s starting values are back in the fields. Nothing is saved yet: press Save as team default to keep them.', 'info');
}

$('cdOpen').addEventListener('click', () => cdShow(!CD.open));
$('cdClose').addEventListener('click', () => cdShow(false));
$('cdScrim').addEventListener('click', () => cdShow(false));
$('cdReset').addEventListener('click', cdReset);
// Esc closes; Tab and Shift+Tab go round inside the panel while it is open.
$('cdDrawer').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); cdShow(false); return; }
  if (e.key !== 'Tab') return;
  const f = cdFocusables();
  if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
});
// A field or a table changed: say what that means (Calculate already uses the fields; the team only after Save).
$('cdBody').addEventListener('input', () => cdSay('Changed. Calculate uses these now; press Save as team default to share them.', 'info'));
// Another screen opened (the menu, a link, Back): the panel goes with New Product.
window.addEventListener('hashchange', () => { if (CD.open && $('paneNew').classList.contains('hide')) cdShow(false); });
