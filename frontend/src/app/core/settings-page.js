/* ================= CORE · SETTINGS PAGE: Account menu → Settings (21 Dec 2026) =================
 * Screens: Settings (settingsCard) — a section menu on the left (setxNav), one section at a time, a search box on top (setxQ).
 * Opened by openSetPage (core/settings.js) from the Account menu's Settings and Access, and by the address: #settings/profile,
 * #settings/access, #settings/ads, #settings/data, #settings/ai — so a link opens the section, and Back / Forward move between
 * sections and back to the screen before (setxHash, the hashchange handler; core/access.js opens it after sign-in).
 * The sections, and where each figure comes from:
 *   Profile       the name and e-mail of the sign-in (read only); the theme, Light / Dark / System (core/theme.js, its saved key
 *                 selloraTheme, through window.selloraTheme); motion ✨ on / off (the ✨ button itself, #fxBtn: selloraDashFx).
 *   Access        the Access screen as it was (accessCard: admin-access.js, access-design.js, the accessSave handler in
 *                 core/settings.js — the same saving to perms/{email} and the factory database's copy). Admins and access viewers
 *                 only: anyone else has no Access item in the menu, and a link to it says so.
 *   Brands & ad targets  per brand, target ACoS and break-even ACoS: the same Firestore document and save as Advertising →
 *                 Search Terms → Lists & settings (adsSettings/{brand}, core/ads-targets.js). Changing them needs the database's
 *                 own right (Search Terms or Listing Audit, or admin); anyone else sees them read only. A refused save says
 *                 "Saving is not allowed yet: ask Ravi to add the adsSettings rule", never a raw error.
 *   Data & refresh  each source, when it was last updated and how often it refreshes, green / amber / grey / red as on
 *                 Variation Insights' "Where the figures come from" (its vinsStale rule): orders (the Sales Dashboard's orders
 *                 history, SD.at), stock (the saved stock, stockSnap), catalog (Variation Insights' catalogue read, VINS.L),
 *                 listings (the listing cache's passes, lmBrandTimes), sales reports / PPC (the live snapshot's stamp, SD_LIVE).
 *                 Reads only what the Dashboard already reads; nothing new from Amazon.
 *   AI            Claude ready yes / no, the monthly limit and what is used so far: the backend's one cheap status answer
 *                 (the status task → ready, monthUsd, limitUsd; through listing/listing-ai.js aiStatusNow, the one door to the AI). No Claude call.
 * Every section has its loading (skeleton), empty, error and no-access state; a figure that cannot be had shows "—" with the
 * reason beside it. Keyboard: / goes to the search, Esc clears it, ↑ ↓ move along the section menu, ← → along the theme choice.
 * Main functions: setxShow, setxHash, setxFilter, setxProfileDraw, setxAdsLoad, setxDataLoad, setxDataRows, setxAiLoad. */

const SETX_SECS = ['profile', 'access', 'ads', 'data', 'ai'];
const SETX = { sec: 'profile', q: '', ads: null, adsBusy: null, data: null, ai: null, aiBusy: null, accAt: 0 };
// A section name, else Profile ('settings' and anything unknown included).
function setxSecOf(s) { s = String(s || ''); return SETX_SECS.includes(s) ? s : 'profile'; }
const setxEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const setxShown = () => !!$('settingsCard') && !$('settingsCard').classList.contains('hide');
const setxMe = () => (typeof ME !== 'undefined' && ME) || { email: '', admin: false, tabs: [] };
const setxMayAccess = () => !!(setxMe().admin || setxMe().accessView);
// The database's own rule for adsSettings/{brand}: can('st') || can('audit') (an admin can do everything).
const setxMayAds = () => { const m = setxMe(); return !!(m.admin || (m.tabs || []).includes('st') || (m.tabs || []).includes('audit')); };
const setxBrands = () => (typeof adBrands === 'function' ? adBrands() : ['SP', 'CPC']);
const setxBrandName = b => ({ SP: 'Ridhi', CPC: 'CPC' }[b] || b);
const setxSleep = ms => new Promise(res => setTimeout(res, ms));
// A promise, or its answer after ms at the latest (undefined then): a slow source never holds the section.
const setxCap = (p, ms) => Promise.race([Promise.resolve(p).catch(() => undefined), setxSleep(ms)]);
// "—" with the reason: shown beside it (small) and on hover.
const setxNa = why => `<span class="setx-na" title="${setxEsc(why)}">—</span><small class="setx-why">${setxEsc(why)}</small>`;
// A whole-section state: an icon, a title, a line, and maybe a button.
function setxState(kind, title, line, btn) {
  const ic = { lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    err: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>', empty: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>' }[kind] || '';
  return `<div class="setx-state is-${kind}"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><b>${setxEsc(title)}</b>`
    + (line ? `<p>${setxEsc(line)}</p>` : '') + (btn || '') + '</div>';
}
// The skeleton of a card of n rows, while a section loads.
const setxSkel = n => `<div class="setx-card setx-skelcard" aria-busy="true" aria-label="Loading">${Array.from({ length: n }, () =>
  '<div class="setx-row"><div class="setx-l"><span class="pk-skel"></span></div><div class="setx-v"><span class="pk-skel"></span></div></div>').join('')}</div>`;
// "3 min ago" · "5 h ago" · "21 Dec, 14:05"; the full time on hover.
function setxAgo(ms, now) {
  const t0 = now == null ? Date.now() : now, m = Math.round((t0 - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (m < 48 * 60) return Math.round(m / 60) + ' h ago';
  const d = new Date(ms);
  return d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ', '
    + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
const setxFull = ms => { try { return new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return new Date(ms).toISOString(); } };
const setxMoney = v => '$' + (Math.round(Number(v) * 100) / 100).toFixed(2).replace(/\.00$/, '');

/* ================= THE PAGE: which section, the menu, the address ================= */
// Draw one section (or the search results while there is a search) and load what it needs.
function setxShow(sec) {
  SETX.sec = setxSecOf(sec);
  setxNavSync();
  setxFilter();
  setxLoad(SETX.sec);
}
// Load (or draw again) what one section shows.
function setxLoad(sec) {
  if (sec === 'profile') setxProfileDraw();
  if (sec === 'access') setxAccessDraw();
  if (sec === 'ads') setxAdsLoad();
  if (sec === 'data') setxDataLoad();
  if (sec === 'ai') setxAiLoad();
}
// The menu: the section on screen marked (aria-current), Access only for those who may open it.
function setxNavSync() {
  $('settingsCard').classList.toggle('is-access', !SETX.q && SETX.sec === 'access' && setxMayAccess());
  document.querySelectorAll('#setxNav .setx-link').forEach(a => {
    if (a.dataset.sec === 'access') a.hidden = !setxMayAccess();
    const on = !SETX.q && a.dataset.sec === SETX.sec;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    // a phone: the menu is one row that scrolls sideways — the section picked comes into view
    if (on && a.parentElement.scrollWidth > a.parentElement.clientWidth) {
      const nav = a.parentElement, l = a.offsetLeft - nav.offsetLeft;
      if (l < nav.scrollLeft || l + a.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = Math.max(0, l - 16);
    }
  });
}
// Write #settings/<section> into the address (how: 'push' one Back step, 'replace' in place, 'none' leave it).
function setxHash(sec, how) {
  if (how === 'none' || typeof TAB_HASH === 'undefined' || TAB_HASH === 'off') return;
  const want = '#settings/' + setxSecOf(sec);
  if (location.hash === want) return;
  try { history[how === 'replace' || TAB_HASH === 'replace' ? 'replaceState' : 'pushState'](null, '', want); } catch (e) { /* a sandboxed page */ }
}
// The address names a Settings section? → that section ('' when it does not).
function setxFromHash(h) {
  const m = /^settings(?:\/([a-z]+))?$/.exec(String(h == null ? '' : h));
  return m ? setxSecOf(m[1]) : '';
}

/* ================= THE SEARCH: sections and their fields ================= */
// With a search: every section with a match, and in it only the rows that match (all of them when its title matches). The
// Access section shows one row then ("Open Access"): its own screen has its own search. Without: the one section picked.
function setxFilter() {
  const q = SETX.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
  const hit = el => { if (!el) return false; const s = (el.textContent + ' ' + (el.dataset.q || '')).toLowerCase(); return words.every(w => s.includes(w)); };
  let shown = 0;
  document.querySelectorAll('#setxMain > .setx-sec').forEach(sec => {
    const name = sec.dataset.sec, link = document.querySelector(`#setxNav .setx-link[data-sec="${name}"]`);
    const allowed = name !== 'access' || setxMayAccess();
    if (!q) {
      sec.hidden = name !== SETX.sec;
      sec.querySelectorAll('.setx-row').forEach(r => { r.hidden = r.id === 'setxAccessFind'; });
      if (link) link.classList.remove('is-dim');
      return;
    }
    const head = hit(sec.querySelector('.setx-sh'));
    let n = 0;
    sec.querySelectorAll('.setx-row').forEach(r => {
      const inAccess = name === 'access';
      const on = allowed && (inAccess ? r.id === 'setxAccessFind' && (head || hit(r)) : head || hit(r));
      r.hidden = !on;
      if (on) n++;
    });
    const on = allowed && (head || n > 0);
    sec.hidden = !on;
    if (link) link.classList.toggle('is-dim', !on);
    if (on) shown++;
  });
  // the Access screen itself only on its own section, for those who may, with no search
  const acc = !q && SETX.sec === 'access';
  $('accessCard').classList.toggle('hide', !(acc && setxMayAccess()));
  $('setxAccessNo').hidden = !(acc && !setxMayAccess());
  const none = $('setxNone');
  none.hidden = !q || shown > 0;
  if (q && !shown) none.innerHTML = setxState('empty', `No settings match “${SETX.q.trim()}”`, 'Try another word, or press Esc to clear the search.');
  setxNavSync();
}
// Start a search: every section's figures are loaded, so their fields can be found.
function setxSearch(v) {
  const was = SETX.q;
  SETX.q = String(v || '');
  if (SETX.q && !was) SETX_SECS.filter(s => s !== 'access').forEach(setxLoad);
  setxFilter();
}

/* ================= PROFILE ================= */
function setxProfileDraw() {
  const user = typeof auth !== 'undefined' && auth && auth.currentUser;
  const shown = user ? String(user.displayName || '').trim() : '';
  const name = shown || (typeof dashWho === 'function' ? dashWho() : '');
  $('setxName').innerHTML = name ? setxEsc(name) + (shown ? '' : '<small class="setx-why">From your e-mail address: your sign-in has no name</small>')
    : setxNa('Your sign-in has no name');
  const mail = setxMe().email || (user && user.email) || '';
  $('setxMail').innerHTML = mail ? setxEsc(mail) : setxNa('Not signed in');
  setxThemeSync();
  setxFxSync();
}
// The theme choice: the radio on, and only it in the Tab order.
function setxThemeSync() {
  const T = window.selloraTheme, mode = T ? T.mode() : 'system';
  document.querySelectorAll('#setxTheme [data-pick]').forEach(b => {
    const on = b.dataset.pick === mode;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    b.disabled = !T;
  });
}
function setxThemePick(mode, focus) {
  if (!window.selloraTheme) return;
  window.selloraTheme.set(mode);
  setxThemeSync();
  if (focus) { const b = document.querySelector(`#setxTheme [data-pick="${mode}"]`); if (b) b.focus(); }
}
// Motion ✨: on unless switched off — the ✨ button's own saved choice.
const setxFxOn = () => { try { return localStorage.getItem('selloraDashFx') !== '0'; } catch (e) { return true; } };
function setxFxSync() { const b = $('setxFx'); if (b) b.setAttribute('aria-checked', String(setxFxOn())); }
function setxFxFlip() {
  const btn = $('fxBtn');
  if (btn) btn.click();                                          // the ✨ button's own code: its saved key, the Dashboard, the menu
  else {
    try { localStorage.setItem('selloraDashFx', setxFxOn() ? '0' : '1'); } catch (e) { /* private window */ }
    try { if (typeof rvSync === 'function') rvSync(); } catch (e) { /* reveal.js not loaded */ }
  }
  setTimeout(setxFxSync, 0);
}

/* ================= ACCESS ================= */
// The Access screen, freshly loaded each time it is opened (as the old Access page was); a link to it without the right says so.
function setxAccessDraw() {
  if (!setxMayAccess()) {
    $('setxAccessNo').innerHTML = setxState('lock', 'Access is for admins', 'Only an admin or an Access viewer can see who can open what. Ask an admin if you need a screen you cannot open.');
    return;
  }
  if (SETX.q) return;
  accessTabBoxes();
  loadAccessList();
}

/* ================= BRANDS & AD TARGETS ================= */
function setxAdsLoad(force) {
  if (SETX.adsBusy) return;
  if (SETX.ads && !force) { setxAdsDraw(); return; }
  SETX.ads = null;
  setxAdsDraw();
  SETX.adsBusy = adtLoad(setxBrands())
    .then(r => { SETX.ads = r; }, e => { SETX.ads = { fail: String((e && e.message) || e || 'failed') }; })
    .then(() => { SETX.adsBusy = null; setxAdsDraw(); });
}
function setxAdsDraw() {
  const box = $('setxAdsBody');
  if (!box) return;
  const A = SETX.ads, may = setxMayAds();
  if (!A) { box.innerHTML = setxSkel(2) + setxSkel(2); setxFilter(); return; }
  if (A.fail) {
    box.innerHTML = setxState('err', 'The ad targets could not be read', A.fail, '<button type="button" class="ghost" data-setx="ads-retry">Try again</button>');
    setxFilter();
    return;
  }
  const notes = [];
  if (A.where === 'local') {
    notes.push(`<div class="setx-note is-warn">${A.denied
      ? 'The database does not let this page read the targets yet (the adsSettings rule is not in the live Firebase rules). Shown: what Search Terms keeps in this browser.'
      : 'The targets could not be read from the database (' + setxEsc(A.err) + '). Shown: what Search Terms keeps in this browser.'}</div>`);
  }
  if (!may) notes.push('<div class="setx-note">View only. Changing the targets needs the Search Terms or Listing Audit right, or admin.</div>');
  const card = b => {
    const v = A[b] || {}, dis = may ? '' : ' disabled';
    const saved = v.up ? `Last saved ${setxEsc(setxAgo(v.up))}${v.by ? ' by ' + setxEsc(v.by) : ''}` : (A[b] ? '' : 'Not set yet: profit verdicts stay off for products without a unit cost.');
    return `<div class="setx-card setx-brand" data-b="${b}">
      <div class="setx-bh"><b>${setxEsc(setxBrandName(b))}</b><small id="setxAdsAt${b}">${saved}</small></div>
      <div class="setx-row" data-q="${setxEsc(setxBrandName(b))} target acos ad advertising goal">
        <div class="setx-l"><label for="setxTgt${b}">Target ACoS</label><small>What Sellora aims for. Blank: worked out from break-even.</small></div>
        <div class="setx-v"><span class="setx-num"><input id="setxTgt${b}" type="number" inputmode="decimal" min="1" max="100" step="1" value="${v.tgt != null ? v.tgt : ''}" placeholder="Not set"${dis}><i>%</i></span></div></div>
      <div class="setx-row" data-q="${setxEsc(setxBrandName(b))} break-even breakeven acos loss ad advertising">
        <div class="setx-l"><label for="setxBe${b}">Break-even ACoS</label><small>Above this a sale loses money. Blank: worked out from the target.</small></div>
        <div class="setx-v"><span class="setx-num"><input id="setxBe${b}" type="number" inputmode="decimal" min="1" max="150" step="1" value="${v.be != null ? v.be : ''}" placeholder="Not set"${dis} aria-describedby="setxAdsMsg${b}"><i>%</i></span></div></div>
      ${may ? `<div class="setx-act"><span id="setxAdsMsg${b}" class="setx-msg" role="status" aria-live="polite"></span><button type="button" data-setx="ads-save" data-b="${b}">Save ${setxEsc(setxBrandName(b))}</button></div>` : `<span id="setxAdsMsg${b}" hidden></span>`}
    </div>`;
  };
  const brands = setxBrands();
  box.innerHTML = notes.join('') + (brands.length ? brands.map(card).join('')
    : setxState('empty', 'No brands on this account', 'Ask an admin to add Ridhi or CPC to your access.'));
  setxFilter();
}
async function setxAdsSave(b, btn) {
  const tgtEl = $('setxTgt' + b), beEl = $('setxBe' + b), msg = $('setxAdsMsg' + b);
  const say = (text, tone) => { msg.textContent = text; msg.className = 'setx-msg' + (tone ? ' is-' + tone : ''); };
  [tgtEl, beEl].forEach(el => el.removeAttribute('aria-invalid'));
  const bad = adtCheck(tgtEl.value, beEl.value);
  if (bad) { beEl.setAttribute('aria-invalid', 'true'); beEl.focus(); say(bad, 'bad'); return; }
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Saving…';
  say('', '');
  try {
    // (what the page read from the database: only a target changed here is written. This browser's copy is no such reading)
    const r = await adtSave(b, tgtEl.value, beEl.value, SETX.ads && SETX.ads.where === 'fs' ? SETX.ads[b] || {} : undefined);
    if (SETX.ads && !SETX.ads.fail) SETX.ads[b] = r;
    tgtEl.value = r.tgt != null ? r.tgt : '';
    beEl.value = r.be != null ? r.be : '';
    if ($('setxAdsAt' + b)) $('setxAdsAt' + b).textContent = 'Last saved just now' + (r.by ? ' by ' + r.by : '');
    say('Saved ✅', 'ok');
  } catch (e) {
    say(String((e && e.message) || e), 'bad');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

/* ================= DATA & REFRESH ================= */
// The sources, how often each refreshes, and when it counts as late (hours; vinsStale's oldH: about twice the refresh).
const SETX_DATA = [
  { k: 'orders', name: 'Orders', every: 'Refreshes every 6 h', oldH: 12, q: 'orders sales history' },
  { k: 'stock', name: 'Stock', every: 'Refreshes every 3 h', oldH: 6, q: 'stock inventory fba units' },
  { k: 'catalog', name: 'Catalog', every: 'Refreshes daily at 06:00', oldH: 30, q: 'catalog catalogue products skus' },
  { k: 'listings', name: 'Listings', every: 'Light pass every 5–10 min · full pass daily at 18:00', oldH: 1, q: 'listings listing cache lm light full' },
  { k: 'reports', name: 'Sales reports / PPC', every: 'Refreshes every 15 min', oldH: 1, q: 'sales reports ppc ads advertising live' },
];
const setxMs = v => { if (v == null || v === '') return 0; if (typeof v === 'number') return v > 0 ? v : 0; if (v.toDate) { try { return v.toDate().getTime(); } catch (e) { return 0; } } const t = Date.parse(v); return isFinite(t) ? t : 0; };
// Each source as a row: { k, name, every, at (ms, 0 = unknown), oldH, bad, none, why, note, busy } — read from what the page holds.
// D: what this section has loaded (stock per brand, and which reads are still running).
function setxDataRows(D, now) {
  D = D || {};
  // the other screens' state, each read only if that screen's file has set it up
  const g = name => { try { return name === 'SD' ? (typeof SD !== 'undefined' ? SD : undefined) : name === 'VINS' ? (typeof VINS !== 'undefined' ? VINS : undefined)
    : name === 'LM' ? (typeof LM !== 'undefined' ? LM : undefined) : name === 'SD_LIVE' ? (typeof SD_LIVE !== 'undefined' ? SD_LIVE : undefined)
    : name === 'SD_LIVE_MS' ? (typeof SD_LIVE_MS !== 'undefined' ? SD_LIVE_MS : undefined) : undefined; } catch (e) { return undefined; } };
  const brands = D.brands || setxBrands();
  const out = [];
  // orders: the Sales Dashboard's orders history (its nightly 'daily' cache, SD.at)
  {
    const SDv = g('SD'), at = SDv ? setxMs(SDv.at) : 0;
    out.push({ k: 'orders', at, busy: !at && D.salesBusy, why: at ? '' : 'Not read in this visit: the Sales Dashboard’s orders history loads with the Dashboard or Sales Dashboard',
      note: 'The Sales Dashboard’s orders history' });
  }
  // stock: the saved stock per brand (stockSnap), the oldest brand counts
  {
    const S = D.stock || {}, got = brands.map(b => S[b]).filter(Boolean);
    const errs = got.filter(x => x.err), ats = got.map(x => x.at).filter(Boolean);
    const all = got.length === brands.length && ats.length === brands.length;
    out.push({ k: 'stock', at: all ? Math.min(...ats) : ats.length ? Math.min(...ats) : 0, busy: D.stockBusy && !got.length,
      bad: errs.length > 0 && errs.length === got.length && got.length > 0, why: errs.length ? errs.map(x => x.err).join(' · ') : got.length && !ats.length ? 'None saved yet' : '',
      note: brands.map(b => setxBrandName(b) + (S[b] && S[b].at ? ' ' + setxAgo(S[b].at, now) : S[b] && S[b].err ? ': could not be read' : '')).join(' · ') });
  }
  // catalog: Variation Insights' catalogue read (VINS.L.src.cat<brand>), when Sellora last read it
  {
    const V = g('VINS'), L = V && V.L, cat = L ? L.brands.map(b => L.src['cat' + b]).filter(Boolean) : [];
    const bad = cat.filter(x => x.err), ats = cat.filter(x => !x.err).map(x => setxMs(x.at)).filter(Boolean);
    out.push({ k: 'catalog', at: ats.length ? Math.min(...ats) : 0, busy: !L && D.invBusy, bad: cat.length > 0 && bad.length === cat.length,
      why: bad.length ? bad.map(x => x.err).join(' · ') : L ? '' : 'Not read in this visit: the catalogue loads with the Dashboard’s inventory figures or Variation Insights',
      note: 'When Sellora last read it' });
  }
  // listings: the listing cache's passes per brand (lmBrandTimes: update = the newest pass, full = the last full pass)
  {
    const LMv = g('LM'), has = LMv && LMv.meta && typeof lmBrandTimes === 'function';
    const t = has ? brands.map(b => lmBrandTimes(b)) : [];
    const ups = t.map(x => x.update).filter(Boolean), fulls = t.map(x => x.full).filter(Boolean);
    const full = fulls.length === t.length && t.length ? Math.min(...fulls) : 0;
    out.push({ k: 'listings', at: ups.length === t.length && t.length ? Math.min(...ups) : 0, busy: !has && D.lmBusy,
      why: has ? (ups.length ? '' : 'No pass has read every brand yet') : 'The listing cache has not arrived in this visit',
      fullAt: full, fullOld: !!full && (now == null ? Date.now() : now) - full > 30 * 3600000,
      note: has ? 'Full pass ' + (full ? setxAgo(full, now) : 'not known') : 'The listing cache' });
  }
  // sales reports / PPC: the live snapshot's stamp (SD_LIVE: the last days whole, with their ad figures, every 15 min)
  {
    const live = g('SD_LIVE'), liveMs = g('SD_LIVE_MS'), at = setxMs(live) || (live ? Number(liveMs) || 0 : 0);
    out.push({ k: 'reports', at, busy: !at && D.salesBusy, why: at ? '' : 'Not read in this visit: the live sales figures load with the Dashboard or Sales Dashboard',
      note: 'The live snapshot: sales and ad figures of the last days' });
  }
  const base = SETX_DATA.map(s => Object.assign({}, s, out.find(o => o.k === s.k)));
  // green / amber / grey / red, by Variation Insights' own rule when it is loaded (vinsStale), else the same rule here
  const marked = typeof vinsStale === 'function'
    ? vinsStale(base.map(r => ({ name: r.name, at: r.at || '', oldH: r.oldH, bad: !!r.bad, none: !r.at && !r.bad })), now)
    : base.map(r => { const h = r.at ? ((now == null ? Date.now() : now) - r.at) / 3600000 : null; return { old: !!r.bad || (h != null && h > r.oldH), none: !r.bad && !r.at }; });
  return base.map((r, i) => {
    const m = marked[i] || {};
    const state = r.busy ? 'busy' : r.bad ? 'bad' : !r.at ? 'none' : m.old || r.fullOld ? 'old' : 'ok';
    return Object.assign(r, { state });
  });
}
const SETX_STATE_WORD = { ok: 'Up to date', old: 'Older than expected', bad: 'Could not be read', none: 'Not known', busy: 'Reading…' };
function setxDataDraw() {
  const box = $('setxDataBody');
  if (!box) return;
  const D = SETX.data;
  if (!D) { box.innerHTML = setxSkel(5); setxFilter(); return; }
  const rows = setxDataRows(D), now = Date.now();
  const row = r => {
    const when = r.state === 'busy' ? '<span class="pk-skel setx-skin"></span>'
      : r.at ? `<span class="setx-when" title="${setxEsc(setxFull(r.at))}">${setxEsc(setxAgo(r.at, now))}</span>` : setxNa(r.why || 'Not known');
    return `<div class="setx-row setx-src is-${r.state}" data-q="${setxEsc(r.q)}">
      <i class="setx-dot" aria-hidden="true"></i>
      <div class="setx-l"><b>${setxEsc(r.name)}</b><small>${setxEsc(r.every)}</small>${r.note ? `<small class="setx-src-n">${setxEsc(r.note)}</small>` : ''}</div>
      <div class="setx-v">${when}<small class="setx-st">${SETX_STATE_WORD[r.state]}${r.state === 'old' && r.fullOld && r.k === 'listings' ? ' (the full pass)' : ''}</small>`
      + (r.at && r.why ? `<small class="setx-why">${setxEsc(r.why)}</small>` : '') + '</div></div>';
  };
  const late = rows.filter(r => r.state === 'old' || r.state === 'bad').length;
  box.innerHTML = `<div class="setx-card">${rows.map(row).join('')}</div>`
    + `<div class="setx-foot"><small>${late ? late + ' of ' + rows.length + ' sources are late or could not be read.' : 'Green: up to date · amber: older than expected · red: could not be read · grey: not known in this visit.'}</small>`
    + `<button type="button" class="ghost" data-setx="data-retry"${rows.some(r => r.state === 'busy') ? ' disabled' : ''}>Check again</button></div>`;
  setxFilter();
}
// Read what the rows need — what the Dashboard reads anyway (the Sales Dashboard's loader, the listing cache, the saved stock),
// each at most 15 s, the rows drawn again as each one lands. Kept for a minute; Check again reads again.
function setxDataLoad(force) {
  if (SETX.data && !force && Date.now() - SETX.data.t < 60000) { setxDataDraw(); return; }
  const brands = setxBrands();
  const D = SETX.data = { t: Date.now(), brands, stock: {}, stockBusy: true, lmBusy: true, salesBusy: true, invBusy: false };
  setxDataDraw();
  const done = k => { if (SETX.data === D) { D[k] = false; if (setxShown()) setxDataDraw(); } };
  const may = t => typeof TAB_OK === 'function' && TAB_OK(t);
  // the saved stock, per brand
  Promise.all(brands.map(async b => {
    try {
      const s = await stockSnap(b), d = s && s.exists() ? s.data() : null;
      D.stock[b] = { at: d && d.at ? setxMs(d.at) : 0, none: !d };
    } catch (e) { D.stock[b] = { at: 0, err: String((e && e.message) || e || 'failed').slice(0, 120) }; }
  })).then(() => done('stockBusy'));
  // the listing cache
  setxCap(typeof lmSettled === 'function' ? lmSettled() : null, 15000).then(() => done('lmBusy'));
  // the Sales Dashboard's orders history and live snapshot (its own loader, only for an account that may see it)
  setxCap((async () => {
    if (typeof ensureSales === 'function' && (may('sales') || may('dash'))) await ensureSales();
    if (typeof SD_BUSY !== 'undefined' && SD_BUSY && SD_BUSY.then) await SD_BUSY;
  })(), 15000).then(() => done('salesBusy'));
  // the catalogue: read with the Dashboard's inventory figures — wait for that read when it is running, never start it here
  try {
    if (typeof DASH !== 'undefined' && DASH.st && DASH.st.inv && DASH.st.inv.s === 'loading') {
      D.invBusy = true;
      setxCap((async () => { for (let i = 0; i < 60 && DASH.st.inv && DASH.st.inv.s === 'loading'; i++) await setxSleep(250); })(), 15000).then(() => done('invBusy'));
    }
  } catch (e) { /* the Dashboard is not loaded */ }
}

/* ================= AI ================= */
function setxAiLoad(force) {
  if (SETX.aiBusy) return;
  if (SETX.ai && !force && Date.now() - SETX.ai.t < 60000) { setxAiDraw(); return; }
  SETX.ai = null;
  setxAiDraw();
  SETX.aiBusy = (async () => {
    const t = Date.now();
    for (let i = 0; i < 300 && !(typeof API !== 'undefined' && API && API.url) && !(typeof API_ERR !== 'undefined' && API_ERR); i++) await setxSleep(50);
    if (!(typeof API !== 'undefined' && API && API.url)) {
      return { t, why: 'The backend address has not arrived' + (typeof API_ERR !== 'undefined' && API_ERR ? ': ' + API_ERR : ' (config/api)') };
    }
    if (typeof aiStatusNow !== 'function') return { t, why: 'The AI part of the page is not loaded' };
    const r = await aiStatusNow();          // listing/listing-ai.js: the one door to the backend's AI
    if (!r || r.ok !== true) return { t, why: String((r && (r.reason || r.error)) || 'The backend gave no AI status') };
    const num = v => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));
    return { t, ok: true, ready: r.ready === true, used: num(r.monthUsd), limit: num(r.limitUsd) };
  })().then(x => { SETX.ai = x; }, e => { SETX.ai = { t: Date.now(), why: String((e && e.message) || e) }; })
    .then(() => { SETX.aiBusy = null; setxAiDraw(); });
}
function setxAiDraw() {
  const box = $('setxAiBody');
  if (!box) return;
  const A = SETX.ai;
  if (!A) { box.innerHTML = setxSkel(3); setxFilter(); return; }
  const retry = '<div class="setx-foot"><small>Asked ' + setxEsc(setxAgo(A.t)) + '.</small><button type="button" class="ghost" data-setx="ai-retry">Check again</button></div>';
  const row = (q, label, sub, v) => `<div class="setx-row" data-q="${q}"><div class="setx-l"><b>${label}</b><small>${sub}</small></div><div class="setx-v">${v}</div></div>`;
  if (!A.ok) {
    box.innerHTML = `<div class="setx-card">${row('claude ready ai key', 'Claude ready', 'Whether the backend can ask Claude', setxNa(A.why))}`
      + row('monthly limit budget ai cost', 'Monthly limit', 'The most AI may cost in a month', setxNa(A.why))
      + row('used spent so far month ai cost', 'Used so far', 'This month', setxNa(A.why)) + '</div>' + retry;
    setxFilter();
    return;
  }
  const pct = A.used != null && A.limit ? Math.min(100, Math.round(A.used / A.limit * 100)) : null;
  box.innerHTML = `<div class="setx-card">`
    + row('claude ready ai key', 'Claude ready', 'Whether the backend can ask Claude',
      A.ready ? '<span class="setx-chip is-ok">Yes</span>' : '<span class="setx-chip is-warn">No</span><small class="setx-why">The backend has no Claude key set, so the ✨ buttons stay hidden</small>')
    + row('monthly limit budget ai cost', 'Monthly limit', 'The most AI may cost in a month',
      A.limit != null ? setxEsc(setxMoney(A.limit)) : setxNa('The backend’s answer did not include it'))
    + row('used spent so far month ai cost', 'Used so far', 'This month',
      A.used != null ? `<span>${setxEsc(setxMoney(A.used))}${pct != null ? ` <small class="setx-why">${pct}% of the limit</small>` : ''}</span>`
        + (pct != null ? `<span class="setx-bar${pct >= 90 ? ' is-bad' : pct >= 70 ? ' is-warn' : ''}" role="progressbar" aria-label="AI used this month" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>` : '')
        : setxNa('The backend’s answer did not include it'))
    + '</div>' + retry;
  setxFilter();
}

/* ================= EVENTS ================= */
// The section menu: a click opens the section (one Back step); ↑ ↓ Home End move along it.
$('setxNav').addEventListener('click', e => {
  const a = e.target.closest('.setx-link');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;       // a new tab: the browser's own
  e.preventDefault();
  if (SETX.q) { SETX.q = ''; $('setxQ').value = ''; }
  openSetPage(a.dataset.sec);
});
$('setxNav').addEventListener('keydown', e => {
  const links = [...document.querySelectorAll('#setxNav .setx-link')].filter(a => !a.hidden);
  const i = links.indexOf(document.activeElement);
  if (i < 0) return;
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: links.length - 1 }[e.key];
  if (to == null) return;
  e.preventDefault();
  links[(to + links.length) % links.length].focus();
});
// The search box: filters as you type; Esc clears it (and leaves it when already empty).
$('setxQ').addEventListener('input', e => setxSearch(e.target.value));
$('setxQ').addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (e.target.value) { e.target.value = ''; setxSearch(''); } else e.target.blur();
});
// "/" anywhere on the Settings page (not while typing): to the search box.
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || !setxShown()) return;
  const t = e.target, tag = t && t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  e.preventDefault();
  $('setxQ').focus();
});
// The page's buttons: Try again / Check again, a brand's Save, "Open Access" in a search.
$('settingsCard').addEventListener('click', e => {
  const a = e.target.closest('a.setx-btn[data-sec]');
  if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); SETX.q = ''; $('setxQ').value = ''; openSetPage(a.dataset.sec); return; }
  const b = e.target.closest('[data-setx]');
  if (!b) return;
  const act = b.dataset.setx;
  if (act === 'ads-retry') setxAdsLoad(true);
  if (act === 'ads-save') setxAdsSave(b.dataset.b, b);
  if (act === 'data-retry') setxDataLoad(true);
  if (act === 'ai-retry') setxAiLoad(true);
});
// Enter in a target field saves that brand.
$('setxAdsBody').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.matches('input')) return;
  const card = e.target.closest('.setx-brand'), btn = card && card.querySelector('[data-setx="ads-save"]');
  if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
});
// The theme choice: a click picks; ← → (and ↑ ↓) move and pick, as a radio group does.
$('setxTheme').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) setxThemePick(b.dataset.pick); });
$('setxTheme').addEventListener('keydown', e => {
  const order = ['light', 'dark', 'system'], cur = order.indexOf(window.selloraTheme ? window.selloraTheme.mode() : 'system');
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  setxThemePick(order[(cur + step + order.length) % order.length], true);
});
window.addEventListener('sellora-theme', setxThemeSync);
$('setxFx').addEventListener('click', setxFxFlip);
if ($('fxBtn')) $('fxBtn').addEventListener('click', () => setTimeout(setxFxSync, 0));
// Back / Forward: to a Settings section (#settings/data), or from Settings back to the screen before (core/nav.js does not
// open the screen it thinks is already open).
window.addEventListener('hashchange', () => {
  if (typeof TAB_HASH === 'undefined' || TAB_HASH !== 'push') return;
  const h = tabFromHash(), sec = setxFromHash(h);
  if (sec) { openSetPage(sec, 'none'); return; }
  if (setxShown() && typeof TAB_OK === 'function' && TAB_OK(h)) showTab(h);
});
