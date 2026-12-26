/* ================= ADS · POSTPONE AND REMOVE: one place for both buttons (23 Dec 2026, step 7 of the Advertising plan) =================
 * Screens: Today (ads/today.js), Search Term Analysis (search-terms.js) and Inventory Guard (inv-guard.js). In the style of Sales
 * Alerts' two buttons (sales/sales-alerts.js); its file, its marks and its page are not touched.
 * THE WORDS (24 Dec 2026): the two buttons said Snooze and Dismiss, as Sales Alerts' still do. Only what people read changed: the
 * marks are saved as 'snooze' and 'dismiss' as before, and the code keeps those names, so what was put away before stays put away.
 *
 * WHAT THEY DO. Both ask first, in a small window (mkAsk, 26 Dec 2026): Postpone until which day, and either one why, in a few words
 * that can stay empty. Postpone: the suggestion leaves its list, then comes back by itself on that day (MK_DAYS days on, unless another
 * is picked). Remove: it leaves for good.
 * Both only put a suggestion away: no figure changes, nothing goes to Amazon, and every one can be brought back ("n postponed or
 * removed · Show", or the Postponed chip on Today). Remove stands beside keywords, products and campaigns, so its hover text and its
 * name for a screen reader say that it only leaves the list. Who did it and when is kept with it, and everybody sees the same.
 *
 * WHERE THEY ARE KEPT. One document of the shared store, history/adsmarks, which every signed-in account may read and write (the
 * "history" documents: Sales Alerts keeps its own the same way), so no new table and no new permission. When it cannot be written
 * the marks stay in this browser, and the page says so.
 *   { marks: { <id>: [act, at, until, by, page, brand, label, rows, why] }, up }
 *   id     the page and a short hash of what is put away (mkId): the hash keeps names out of the keys
 *   act    'snooze' | 'dismiss' | '' (undone); at, until: ms (until: 0 for dismiss); by: the person's first name
 *   page   'today' | 'st' | 'ig'; brand 'SP' | 'CPC'; label: what it was, for the list
 *   rows   Today only: the rows an action had when it was removed (mkHash of each, joined by a comma): it comes back when it
 *          has new ones
 *   why    the reason given ('' or not there: none; a page still open with the older code reads the rest as before)
 * Main functions: mkLoad, mkAsk, mkPut, mkUndo, mkOf, mkAny, mkId, mkTxt, mkTxtHtml, mkBtnsHtml, mkOpen (the list with its Undo buttons), mkOn. */

const MK_DAYS = 7;                              // how long Postpone lasts unless another day is picked, as Snooze on Sales Alerts
const MK_PICKS = [[1, 'Tomorrow'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']];      // the days offered at once
const MK_FAR = 90;                              // … and the furthest one that can be picked
const MK_WHY = { snooze: ['Waiting for stock', 'A deal is running', 'Just changed it', 'Too early to judge'], dismiss: ['Already handled', 'Wanted this way', 'Does not fit this product'] };
const MK_WHY_LEN = 120;
const MK_DOC = ['history', 'adsmarks'];
const MK_LS = 'adsMarks';                       // this browser's copy: only the marks the shared store did not take
const MK_KEEP = 45 * 86400000;                  // a mark that is over (undone, or its day has come) is cleared after this long
const MK_TIDY = 300;                            // … once there are this many of them
const MK = { m: new Map(), st: 'idle', p: null, where: '', subs: [], back: null, ask: null };

/* ---------- pure (tests/ads-today-test.js) ---------- */
// A short, stable id for any text (cyrb53): the same text always gives the same one.
function mkHash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const mkId = (page, key) => page + '_' + mkHash(key);
// Is a mark still in force?
const mkLive = (x, now) => !!x && (x[0] === 'dismiss' || (x[0] === 'snooze' && x[2] > now));
// The marks to keep: in force, or over for less than MK_KEEP.
const mkTidy = (marks, now) => Object.fromEntries(Object.entries(marks || {}).filter(([, x]) => Array.isArray(x) && (mkLive(x, now) || now - Math.max(x[1] || 0, x[2] || 0) < MK_KEEP)));
// "Postponed until 30 Dec" · "Removed on 23 Dec", with who.
const mkDay = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const mkTxt = x => (x[0] === 'snooze' ? 'Postponed until ' + mkDay(x[2]) : 'Removed on ' + mkDay(x[1])) + (x[3] ? ' by ' + x[3] : '');
// … and why, where there is room for it.
const mkTxtWhy = x => mkTxt(x) + (x[8] ? ' · ' + x[8] : '');
// The same where it stands beside the keyword, product or campaign itself: "Suggestion removed on 23 Dec by Ravi", so that nobody reads it as deleted.
function mkTxtHtml(x, tag, cls) {
  const t = staEsc('Suggestion ' + mkTxt(x).replace(/^./, c => c.toLowerCase()));
  return `<${tag}${cls ? ` class="${cls}"` : ''} title="${t}${x[8] ? ': ' + staEsc(x[8]) : ''}. Only the suggestion left its list, nothing was deleted at Amazon">${t}</${tag}>`;
}

/* ---------- reading ---------- */
const mkAny = () => MK.m.size > 0;
// The mark in force on a page's suggestion, or null.
function mkOf(page, key) {
  const x = MK.m.get(mkId(page, key));
  return mkLive(x, Date.now()) ? x : null;
}
// f runs after every change of the marks (each page draws itself again).
const mkOn = f => { MK.subs.push(f); };
const mkSay = () => MK.subs.forEach(f => adsKit(f));
const mkLsGet = () => { try { return JSON.parse(localStorage.getItem(MK_LS) || 'null') || {}; } catch (e) { return {}; } };
const mkLsSet = v => { try { if (Object.keys(v).length) localStorage.setItem(MK_LS, JSON.stringify(v)); else localStorage.removeItem(MK_LS); } catch (e) { /* this visit only */ } };

// The marks, read once a visit (again: after ten minutes, when a page that shows them opens). Never an error for the page.
function mkLoad() {
  if (MK.p) return MK.p;
  if (MK.st === 'ready' && Date.now() - MK.at < 600000) return Promise.resolve();
  const had = MK.m.size, t0 = Date.now();
  MK.p = (async () => {
    const mine = mkLsGet();
    let all = mine;
    try {
      const s = await getDoc(doc(db, MK_DOC[0], MK_DOC[1]));
      const shared = (s.exists() && s.data().marks) || {};
      // (a mark kept in this browser only goes before the shared one when it is the newer of the two)
      all = Object.assign({}, shared);
      Object.entries(mine).forEach(([id, x]) => { if (!all[id] || (Array.isArray(x) && x[1] > all[id][1])) all[id] = x; });
      MK.where = 'fs';
      const now = Date.now(), over = Object.values(shared).filter(x => !mkLive(x, now)).length;
      if (over > MK_TIDY) mkClean();
    } catch (e) { MK.where = 'local'; }
    MK.m.forEach((x, id) => { if (x[1] >= t0) all[id] = x; });   // put away while this was being read
    MK.m = new Map(Object.entries(all).filter(([, x]) => Array.isArray(x)));
    MK.st = 'ready';
    MK.at = Date.now();
  })().finally(() => { MK.p = null; if (had || MK.m.size) mkSay(); });
  return MK.p;
}
// The marks that have been over for long, out of the shared document (read again first, so nobody's new one is lost).
function mkClean() {
  runTransaction(db, async tx => {
    const ref = doc(db, MK_DOC[0], MK_DOC[1]), s = await tx.get(ref);
    if (s.exists()) tx.set(ref, { marks: mkTidy(s.data().marks, Date.now()), up: Date.now() });
  }).catch(() => { /* next time */ });
}

/* ---------- writing ---------- */
const mkWho = () => { try { return ppchPerson() || staWho(ME.email); } catch (e) { return ''; } };
// On the page at once; then in the shared store, or in this browser when that is refused (said once).
async function mkSave(patch) {
  Object.entries(patch).forEach(([id, x]) => MK.m.set(id, x));
  mkSay();
  try {
    await setDoc(doc(db, MK_DOC[0], MK_DOC[1]), { marks: patch, up: Date.now() }, { merge: true });
    MK.where = 'fs';
    const mine = mkLsGet();
    Object.keys(patch).forEach(id => delete mine[id]);
    mkLsSet(mine);
  } catch (e) {
    MK.where = 'local';
    mkLsSet(Object.assign(mkLsGet(), patch));
    pkMsg('Kept in this browser only: the shared copy could not be saved (' + saveErrWhy(e) + ').', true);
  }
}
/** Put suggestions away. act: 'snooze' | 'dismiss'; list: [{ page, key, brand, label, rows? }]; o: { until (ms, for snooze; none: MK_DAYS days on), why }. Says it, with an Undo. */
function mkPut(act, list, o) {
  if (!list.length) return Promise.resolve();
  const now = Date.now(), by = mkWho(), patch = {}, until = (o && o.until) || now + MK_DAYS * 86400000, why = String((o && o.why) || '').trim().slice(0, MK_WHY_LEN);
  list.forEach(x => {
    patch[mkId(x.page, x.key)] = [act, now, act === 'snooze' ? until : 0, by, x.page, x.brand || '', String(x.label || '').slice(0, 140), x.rows || ''].concat(why ? [why] : []);
  });
  // (one action of Today is put away once per brand: still one thing to the person)
  const p = mkSave(patch), [what, one] = mkWhat(list);
  mkToast(act === 'snooze' ? `${what} postponed until ${mkDay(until)}.` : `${one ? 'Suggestion ' : ''}${what} removed.`, Object.keys(patch));
  return p;
}
// What is put away, in words: [“its name” or "5 suggestions", is it one?].
function mkWhat(list) {
  const names = [...new Set(list.map(x => String(x.say || x.label || '')))];
  return names.length === 1 ? [`“${names[0].slice(0, 60)}”`, true] : [`${names.length} suggestions`, false];
}
function mkUndo(ids) {
  const now = Date.now(), patch = {};
  ids.forEach(id => { const x = MK.m.get(id); if (x) patch[id] = ['', now, 0, mkWho(), x[4], x[5], x[6], '']; });
  if (!Object.keys(patch).length) return Promise.resolve();
  const p = mkSave(patch);
  mkToast(Object.keys(patch).length === 1 ? 'Back in the list.' : `${Object.keys(patch).length} back in the list.`, []);
  return p;
}
// The page kit's line at the foot of the screen, with an Undo for what was just put away.
function mkToast(text, ids) {
  pkMsg(text);
  const t = $('pkToast'), ok = t && ids.length && t.querySelector ? t.querySelector('[data-pktoastx]') : null;
  if (!ok) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sta-linkbtn';
  b.textContent = 'Undo';
  b.addEventListener('click', () => mkUndo(ids));
  ok.before(b);
}

/* ---------- the two buttons under one suggestion ----------
 * at: the attributes that tell the page's own click handler what was pressed (act → text). In a table's narrow cell only the two
 * pictures show (styles.css, .pkg .mk-btn), the words on hover and to a screen reader (its name: aria-label, then the hover text). */
const MK_IC = { snooze: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3 2.5 5.5M19 3l2.5 2.5"/>', dismiss: '<path d="m6 6 12 12M18 6 6 18"/>' };
const mkBtnsHtml = at => `<div class="mk-btns">${[['snooze', 'Postpone', 'Postpone: the suggestion leaves its list until the day you pick'],
  ['dismiss', 'Remove', 'Remove: only the suggestion leaves its list, nothing is deleted at Amazon. Undo it under “postponed or removed”']]
  .map(([k, t, tip]) => `<button type="button" class="mk-btn" ${at(k)} title="${tip}" aria-label="${t} this suggestion"><svg viewBox="0 0 24 24" aria-hidden="true">${MK_IC[k]}</svg><span>${t}</span></button>`).join('')}</div>`;

/* ---------- the small window that asks: until which day, and why ----------
 * MK.ask: { act, list, from: the button pressed, go: run once it is put away, note: what Remove means on that page, day: 'YYYY-MM-DD' of this computer, why }. */
const mkIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mkIn = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
// The start of a day as it was typed or picked, in ms; 0: not a day from tomorrow to MK_FAR days on.
function mkFrom(day) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(day || '')), t = m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : 0;
  return t >= mkIn(1).getTime() && t <= mkIn(MK_FAR).getTime() ? t : 0;
}
function mkAsk(act, list, o) {
  if (!list.length) return;
  const el = mkAskEl();
  MK.ask = Object.assign({ act, list, day: mkIso(mkIn(MK_DAYS)), why: '' }, o || {});
  mkAskDraw();
  el.classList.remove('hide');
  setTimeout(() => { try { el.querySelector('[data-mkok]').focus(); } catch (e) { /* no focus in a test */ } }, 0);
}
function mkAskEl() {
  let el = $('mkAsk');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'mkAsk';
  el.className = 'modal sta-modal mk-ask hide';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'mkAskT');
  ($('staModals') || document.body).appendChild(el);
  el.addEventListener('click', e => {
    const at = s => e.target.closest(s);
    let b;
    if (e.target === el || at('[data-mkno]')) mkAskClose();
    else if (at('[data-mkok]')) mkAskOk();
    else if ((b = at('[data-mkpick]'))) { MK.ask.day = b.dataset.mkpick; mkAskSync(); }
    else if ((b = at('[data-mkwhy]'))) { MK.ask.why = MK.ask.why === b.dataset.mkwhy ? '' : b.dataset.mkwhy; mkAskSync(); }
  });
  el.addEventListener('input', e => {
    const d = e.target.closest('[data-mkday]'), w = d ? null : e.target.closest('[data-mkreason]');
    if (d) { MK.ask.day = d.value; mkAskSync(true); }
    if (w) { MK.ask.why = w.value; mkAskSync(true); }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('input')) { e.preventDefault(); mkAskOk(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el.classList.contains('hide')) mkAskClose(); });
  return el;
}
const mkAskBtn = A => (A.act === 'dismiss' ? 'Remove' : mkFrom(A.day) ? 'Postpone until ' + mkDay(mkFrom(A.day)) : 'Postpone');
function mkAskDraw() {
  const A = MK.ask, sn = A.act === 'snooze', chip = (at, v, t, on) => `<button type="button" class="mk-pick" ${at}="${staEsc(v)}" aria-pressed="${on}">${staEsc(t)}</button>`;
  $('mkAsk').innerHTML = `<div class="modalbox"><div class="sta-mh"><div><b id="mkAskT">${sn ? 'Postpone' : 'Remove'} ${staEsc(mkWhat(A.list)[0])}</b>`
    + `<small>${sn ? 'It leaves the list, and comes back by itself on the day you pick.' : staEsc(A.note || 'Only the suggestion leaves its list. Nothing is deleted at Amazon.')}</small></div>`
    + '<button type="button" class="sta-x" data-mkno="1" title="Close" aria-label="Close">✕</button></div><div class="sta-mb">'
    + (!sn ? '' : `<div class="mk-q" role="group" aria-label="Until when"><b>Until when</b><div class="mk-picks">${MK_PICKS.map(([n, t]) => chip('data-mkpick', mkIso(mkIn(n)), t, A.day === mkIso(mkIn(n)))).join('')}</div>`
      + `<label class="mk-day">or on <input type="date" data-mkday="1" value="${staEsc(A.day)}" min="${mkIso(mkIn(1))}" max="${mkIso(mkIn(MK_FAR))}"></label></div>`)
    + `<div class="mk-q" role="group" aria-label="Why"><b>Why <span>(can stay empty)</span></b><div class="mk-picks">${MK_WHY[A.act].map(t => chip('data-mkwhy', t, t, A.why === t)).join('')}</div>`
    + `<input type="text" data-mkreason="1" maxlength="${MK_WHY_LEN}" value="${staEsc(A.why)}" placeholder="Or a few words of your own" aria-label="Why, in a few words"></div></div>`
    + `<div class="sta-mf"><small>Everybody on the team sees it, and can bring it back.</small><div class="btns"><button type="button" class="ghost" data-mkno="1">Cancel</button><button type="button" data-mkok="1">${mkAskBtn(A)}</button></div></div></div>`;
}
// The window as it is after a press: what is picked, and the words on the button. typed: leave the field that is being typed in alone.
function mkAskSync(typed) {
  const A = MK.ask, el = $('mkAsk');
  if (!A || !el.querySelectorAll) return;
  el.querySelectorAll('[data-mkpick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mkpick === A.day)));
  el.querySelectorAll('[data-mkwhy]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mkwhy === A.why)));
  const d = el.querySelector('[data-mkday]'), w = el.querySelector('[data-mkreason]'), ok = el.querySelector('[data-mkok]');
  if (d && !typed) d.value = A.day;
  if (w && !typed) w.value = A.why;
  if (ok) { ok.textContent = mkAskBtn(A); ok.disabled = A.act === 'snooze' && !mkFrom(A.day); }
}
function mkAskOk() {
  const A = MK.ask, until = A && A.act === 'snooze' ? mkFrom(A.day) : 0;
  if (!A || (A.act === 'snooze' && !until)) { mkAskSync(); return; }      // (left open past midnight, "Tomorrow" is over: the button says so)
  mkAskClose(true);
  if (A.go) A.go();
  mkPut(A.act, A.list, { until, why: A.why });
}
function mkAskClose(done) {
  const A = MK.ask;
  MK.ask = null;
  $('mkAsk').classList.add('hide');
  if (!done && A) mkBack(A.from);
}
// The focus back on the button that was pressed; the page can be drawn anew meanwhile: then on the one that says the same.
function mkBack(b) {
  try {
    const same = !b || b.isConnected ? b : [...document.querySelectorAll(`${b.tagName}.${b.classList[0]}`)].find(x => [...b.attributes].every(a => !/^data-/.test(a.name) || x.getAttribute(a.name) === a.value));
    if (same) same.focus({ preventScroll: true });
  } catch (e) { /* it is gone */ }
}

/* ---------- "n postponed or removed · Show": the list, each with its Undo ---------- */
const mkShowBtn = (page, n) => `<span class="mk-hid">${staInt(n)} postponed or removed <button type="button" class="sta-linkbtn" data-mkshow="${page}">Show</button></span>`;
// The marks in force of a page, the newest first: [{ id, x }].
const mkList = page => { const now = Date.now(); return [...MK.m].filter(([, x]) => x[4] === page && mkLive(x, now)).map(([id, x]) => ({ id, x })).sort((p, q) => q.x[1] - p.x[1]); };
const MK_PAGE = { st: 'Search Term Analysis', ig: 'Inventory Guard', today: 'Today' };
function mkDlgEl() {
  let el = $('mkDlg');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'mkDlg';
  el.className = 'modal sta-modal mk-dlg hide';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'mkDlgT');
  ($('staModals') || document.body).appendChild(el);
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-mkx]')) { mkClose(); return; }
    const u = e.target.closest('[data-mkundo]');
    if (u) mkUndo(u.dataset.mkundo === 'all' ? mkList(el.dataset.page).map(y => y.id) : [u.dataset.mkundo]);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el.classList.contains('hide')) mkClose(); });
  mkOn(() => { if (!el.classList.contains('hide')) mkDraw(); });
  return el;
}
function mkDraw() {
  const el = $('mkDlg'), list = mkList(el.dataset.page), shown = list.slice(0, 200);
  el.innerHTML = '<div class="modalbox"><div class="sta-mh"><div><b id="mkDlgT">Postponed and removed</b>'
    + `<small>${MK_PAGE[el.dataset.page] || ''} · everybody sees the same list${MK.where === 'local' ? ' · kept in this browser only for now' : ''}</small></div>`
    + '<button type="button" class="sta-x" data-mkx="1" title="Close" aria-label="Close">✕</button></div>'
    + `<div class="sta-mb">${list.length ? `<ul class="mk-list">${shown.map(({ id, x }) => `<li><div><b>${staEsc(x[6] || 'Suggestion')}</b><small>${staEsc((x[5] ? staBrandName(x[5]) + ' · ' : '') + mkTxtWhy(x))}</small></div>`
      + `<button type="button" class="ghost sm" data-mkundo="${staEsc(id)}">Undo</button></li>`).join('')}</ul>${list.length > shown.length ? `<p class="sta-dash">${staInt(list.length - shown.length)} more, older.</p>` : ''}`
      : '<p class="muted">Nothing is postponed or removed.</p>'}</div>`
    + `<div class="sta-mf"><small>Postponed ones come back by themselves on their day. Nothing was deleted at Amazon.</small><div class="btns">${list.length > 1 ? '<button type="button" class="ghost" data-mkundo="all">Undo all</button>' : ''}<button type="button" class="ghost" data-mkx="1">Close</button></div></div></div>`;
}
function mkOpen(page, from) {
  const el = mkDlgEl();
  el.dataset.page = page;
  MK.back = from || null;
  mkDraw();
  el.classList.remove('hide');
  setTimeout(() => { try { el.querySelector('.sta-x').focus(); } catch (e) { /* no focus in a test */ } }, 0);
}
function mkClose() {
  $('mkDlg').classList.add('hide');
  try { if (MK.back && MK.back.isConnected) MK.back.focus(); } catch (e) { /* drawn anew */ }
}
if (typeof document !== 'undefined' && document && document.addEventListener) {
  document.addEventListener('click', e => { const b = e.target && e.target.closest ? e.target.closest('[data-mkshow]') : null; if (b) mkOpen(b.dataset.mkshow, b); });
}
// Search Term Analysis draws itself again after a change (its lists are made from the marks).
mkOn(() => { if (!$('paneSt').classList.contains('hide') && !adsKit(() => adsLoadShown('st'))) renderSt(); });   // under its loading screen it draws itself later
