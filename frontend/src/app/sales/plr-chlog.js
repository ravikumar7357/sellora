/* ================= SALES · PARENT PERFORMANCE — THE CHANGE LOG (21 Dec 2026, Vansh; the manager's sheet's "Change Log" tab) =================
 * What the team changed on a listing (A+ content, title, bullets, keywords, images, price, a coupon or deal…), when, why, and what came
 * of it. Kept in Supabase through the backend (sellora.change_log, migration 0012; routes chlog:list, POST chlog:add · edit · delete in
 * backend/src/modules/changelog/), not Firebase. Until the table is made the panel says "Change log not set up yet", never an error.
 *   - a small clock on each parent row (both views) and a "Change log" button in the bar open the side panel #plChlog;
 *   - the panel lists every change (filters: brand, ASIN, type, status), adds, edits and deletes one;
 *   - Sellora fills in what each change did: Sales, Sessions and CVR for the 7 days BEFORE against the 7 days AFTER (14 against 14 as a
 *     second choice), with Δ% green / red; "waiting (n days left)" until the days after are over; "—" with the reason (plrChEffect);
 *   - a ● in the Week by week grid in the period of a change (sales/plr-wbw.js plwMarks).
 * Tests: tests/plr-wbw-test.js (the before / after maths), tests/sellora-plr-chrome-test.js (the panel, add, the marker). */

const CHL = { rows: [], state: 'idle', err: '', f: { b: 'ALL', asin: '', type: '', status: '' }, edit: null, days: 7, open: false, busy: false, msg: '', sure: '' };
const CHL_TYPES = ['A+ content', 'Title', 'Bullets', 'Keywords', 'Images', 'Price', 'Coupon-Deal', 'Other'];
const CHL_STATUSES = ['Planned', 'Done', 'Reverted'];
const CHL_NOT_SET_UP = /not set up yet/i;

/* ---------- reading and writing through the backend ---------- */
async function chlLoad() {
  CHL.state = 'loading';
  chlDraw();
  try {
    const r = await baCallNet({ route: 'chlog:list', brand: 'ALL' });
    CHL.rows = Array.isArray(r.rows) ? r.rows : [];
    CHL.state = 'ready'; CHL.err = '';
  } catch (e) {
    const m = (e && e.message) || String(e);
    if (CHL_NOT_SET_UP.test(m)) { CHL.state = 'nosetup'; CHL.err = ''; } else { CHL.state = 'error'; CHL.err = m; }
    CHL.rows = [];
  }
  chlDraw();
  chlRedrawPage();
}
async function chlPost(action, body) {
  if (typeof API === 'undefined' || !API || !API.url) throw new Error('The backend is not configured on this page.');
  const url = new URL(API.url);
  url.searchParams.set('route', 'chlog:' + action);       // a NEW route: reached by its name
  let idToken = '';
  try { if (typeof auth !== 'undefined' && auth.currentUser) idToken = await auth.currentUser.getIdToken(); } catch (e) { /* the backend says so */ }
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, redirect: 'follow',
    body: JSON.stringify(Object.assign({ key: API.writeKey || API.key, idToken }, body)) });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('The backend did not answer with data: ' + text.slice(0, 120)); }
  if (!data.ok) {
    if (data.setup === false || CHL_NOT_SET_UP.test(data.error || '')) { CHL.state = 'nosetup'; throw new Error('Change log not set up yet.'); }
    throw new Error(data.error || 'The change log did not answer.');
  }
  return data;
}

/* ---------- which changes belong to a row ---------- */
// a parent's changes: logged on the parent itself, or on one of its sizes (by ASIN or by the parent recorded with it)
function chlRowsFor(brand, parent, asins) {
  if (!CHL.rows.length) return [];
  const set = new Set(asins || []);
  return CHL.rows.filter(c => c.brand === brand && (c.asin === parent || c.parent_asin === parent || set.has(c.asin)));
}
const chlCountFor = (brand, parent, asins) => chlRowsFor(brand, parent, asins).length;
function chlRedrawPage() {
  if (typeof PLR === 'undefined' || !PLR.ready || typeof plrVisible !== 'function' || !plrVisible()) return;
  if (typeof PLW !== 'undefined') PLW.rowsV = '';
  if (typeof plrSoon === 'function') plrSoon();
}

/* ---------- the panel ---------- */
const chlEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
function chlOpen(pre) {
  CHL.open = true;
  if (pre) { CHL.f = Object.assign({ b: 'ALL', asin: '', type: '', status: '' }, pre); CHL.edit = null; }
  const p = $('plChlog');
  if (typeof plwWowSet === 'function') plwWowSet(false);
  if (p && p.hidden) { p.hidden = false; if (typeof plrPanelIn === 'function') plrPanelIn(p); }
  if (CHL.state === 'idle' || CHL.state === 'error') chlLoad(); else chlDraw();
  const x = p && p.querySelector('[data-chl="close"]');
  if (x) x.focus();
}
function chlClose() {
  CHL.open = false;
  const p = $('plChlog');
  if (p) p.hidden = true;
}
function chlFiltered() {
  const f = CHL.f, a = f.asin.trim().toUpperCase();
  return CHL.rows.filter(c => (f.b === 'ALL' || c.brand === f.b) && (!a || c.asin.includes(a) || String(c.parent_asin || '').includes(a))
    && (!f.type || c.change_type === f.type) && (!f.status || c.status === f.status));
}
// what a change did: the figures before and after, from the page's own model (no request)
function chlEffect(c) {
  if (typeof PLR === 'undefined' || !PLR.ready) return null;
  const D = plrModelD();
  if (!D) return null;
  const cube = typeof plwCube === 'function' ? plwCube('week', D.brands) : null;
  const X = plrExtras();
  return plrChEffect(c, { D, X, cube, today: X.today, days: CHL.days, items: plrChItems(D, cube, c) });
}
function chlFig(label, x, f) {
  if (!x) return '';
  const fmt = v => (v == null ? '<span class="ui-dim">—</span>' : f === 'pct' ? vinsPct(v) : f === 'money' ? vinsMoney(v) : vinsInt(v));
  const d = x.d == null ? (x.why ? `<span class="ui-dim chl-why" title="${chlEsc(x.why)}">${/^waiting/.test(x.why) ? chlEsc(x.why.replace(/:.*\)/, ')')) : '—'}</span>` : '<span class="ui-dim">—</span>')
    : `<b class="plw-${x.d >= 0.000001 ? 'up' : x.d <= -0.000001 ? 'dn' : 'flat'}">${vinsChg(x.d)}</b>`;
  return `<tr><th scope="row">${label}</th><td class="num"${x.why && x.before == null ? ` title="${chlEsc(x.why)}"` : ''}>${fmt(x.before)}</td><td class="num"${x.why && x.after == null ? ` title="${chlEsc(x.why)}"` : ''}>${fmt(x.after)}</td><td class="num">${d}</td></tr>`;
}
function chlItemHtml(c) {
  const ef = chlEffect(c), sure = CHL.sure === c.id;
  const badge = { Planned: 'is-warn', Done: 'is-ok', Reverted: 'is-bad' }[c.status] || '';
  const eff = ef ? `<table class="chl-eff" aria-label="Before and after"><thead><tr><th></th><th class="num">${ef.days} days before</th><th class="num">${ef.days} days after</th><th class="num">Δ</th></tr></thead><tbody>`
    + chlFig('Sales', ef.sales, 'money') + chlFig('Sessions', ef.sessions, 'int') + chlFig('CVR', ef.cvr, 'pct') + `</tbody></table><p class="chl-note muted">${chlEsc(ef.note)}</p>` : '<p class="muted chl-note">The figures are still loading.</p>';
  return `<li class="chl-item" data-chl-id="${chlEsc(c.id)}"><div class="chl-ih"><b>${chlEsc(c.change_date)}</b><span class="ui-badge">${chlEsc(c.change_type)}</span><span class="ui-badge ${badge}">${chlEsc(c.status)}</span>`
    + `<span class="chl-asin">${chlEsc(BRAND_NAME[c.brand] || c.brand)} · ${chlEsc(c.asin)}${c.parent_asin && c.parent_asin !== c.asin ? ' (parent ' + chlEsc(c.parent_asin) + ')' : ''}</span></div>`
    + `<p class="chl-what">${chlEsc(c.what)}</p>${c.why ? `<p class="chl-sub"><span>Why:</span> ${chlEsc(c.why)}</p>` : ''}${c.notes ? `<p class="chl-sub"><span>Result / notes:</span> ${chlEsc(c.notes)}</p>` : ''}`
    + eff + `<div class="chl-acts"><button type="button" class="ghost" data-chl="edit" data-id="${chlEsc(c.id)}">Edit</button>`
    + `<button type="button" class="ghost${sure ? ' danger' : ''}" data-chl="delete" data-id="${chlEsc(c.id)}">${sure ? 'Sure? Delete' : 'Delete'}</button>`
    + `${c.created_by ? `<span class="muted">by ${chlEsc(c.created_by)}</span>` : ''}</div></li>`;
}
function chlFormHtml() {
  const c = CHL.edit === 'new' ? Object.assign({ brand: CHL.f.b === 'ALL' ? 'SP' : CHL.f.b, asin: CHL.f.asin || '', parent_asin: CHL.f.parent || '', change_date: typeof sdToday === 'function' ? sdToday() : '', change_type: 'Title', what: '', why: '', status: 'Planned', notes: '' })
    : CHL.rows.find(x => x.id === CHL.edit);
  if (!c) return '';
  const opt = (list, cur) => list.map(x => `<option${x === cur ? ' selected' : ''}>${chlEsc(x)}</option>`).join('');
  return `<form class="chl-form" id="chlForm" novalidate><h3>${CHL.edit === 'new' ? 'Add a change' : 'Edit the change'}</h3>`
    + `<div class="chl-g"><label>Brand<select name="brand"><option value="SP"${c.brand === 'SP' ? ' selected' : ''}>Ridhi</option><option value="CPC"${c.brand === 'CPC' ? ' selected' : ''}>CPC</option></select></label>`
    + `<label>Date<input type="date" name="change_date" required value="${chlEsc(c.change_date)}"></label>`
    + `<label>Parent or child ASIN<input name="asin" required maxlength="10" autocomplete="off" value="${chlEsc(c.asin)}" placeholder="B0…"></label>`
    + `<label>Change type<select name="change_type">${opt(CHL_TYPES, c.change_type)}</select></label>`
    + `<label>Status<select name="status">${opt(CHL_STATUSES, c.status)}</select></label></div>`
    + `<label>What changed<textarea name="what" rows="2" required maxlength="2000">${chlEsc(c.what)}</textarea></label>`
    + `<label>Why (the hypothesis)<textarea name="why" rows="2" maxlength="2000">${chlEsc(c.why || '')}</textarea></label>`
    + `<label>Result / notes<textarea name="notes" rows="2" maxlength="4000">${chlEsc(c.notes || '')}</textarea></label>`
    + `<input type="hidden" name="parent_asin" value="${chlEsc(c.parent_asin || '')}">`
    + `<div class="chl-acts"><button type="submit"${CHL.busy ? ' disabled' : ''}>${CHL.busy ? 'Saving…' : 'Save'}</button><button type="button" class="ghost" data-chl="cancel">Cancel</button></div></form>`;
}
function chlDraw() {
  const p = $('plChlog');
  if (!p || !CHL.open) return;
  const f = CHL.f;
  const opt = (list, cur, all) => `<option value="">${all}</option>` + list.map(x => `<option${x === cur ? ' selected' : ''}>${chlEsc(x)}</option>`).join('');
  let body;
  if (CHL.state === 'loading' || CHL.state === 'idle') body = '<p class="muted chl-state"><span class="spin"></span> Reading the change log…</p>';
  else if (CHL.state === 'nosetup') body = '<div class="chl-state"><b>Change log not set up yet</b><span class="muted">The table is made by migration 0012_change_log.sql on Supabase. Once it has been run, changes can be kept here.</span></div>';
  else if (CHL.state === 'error') body = `<div class="chl-state is-error"><b>The change log could not be read</b><span class="muted">${chlEsc(CHL.err)}</span><button type="button" class="ghost" data-chl="retry">Try again</button></div>`;
  else {
    const list = chlFiltered();
    body = (CHL.edit ? chlFormHtml() : '')
      + (list.length ? `<ul class="chl-list">${list.map(chlItemHtml).join('')}</ul>`
        : `<div class="chl-state"><b>No changes ${CHL.rows.length ? 'match the filters' : 'logged yet'}</b><span class="muted">${CHL.rows.length ? 'Clear a filter to see the others.' : 'Add the first one: what changed on a listing and why. Sellora fills in the figures before and after.'}</span></div>`);
  }
  const ready = CHL.state === 'ready';
  p.innerHTML = `<div class="chl-h"><div><h2 id="chlH">Change log</h2><p class="muted">What changed on a listing, why, and what it did: ${CHL.days} days before against ${CHL.days} days after.</p></div>`
    + '<button type="button" class="plrx-x" data-chl="close" aria-label="Close the change log (Esc)">✕</button></div>'
    + `<div class="chl-f"><select data-chl-f="b" aria-label="Brand"><option value="ALL">Both brands</option><option value="SP"${f.b === 'SP' ? ' selected' : ''}>Ridhi</option><option value="CPC"${f.b === 'CPC' ? ' selected' : ''}>CPC</option></select>`
    + `<input data-chl-f="asin" type="search" placeholder="ASIN" aria-label="ASIN" value="${chlEsc(f.asin)}">`
    + `<select data-chl-f="type" aria-label="Change type">${opt(CHL_TYPES, f.type, 'Every type')}</select>`
    + `<select data-chl-f="status" aria-label="Status">${opt(CHL_STATUSES, f.status, 'Every status')}</select>`
    + `<span class="sdx-seg" role="group" aria-label="Days before and after">${[7, 14].map(n => `<button type="button" aria-pressed="${CHL.days === n}" data-chl-days="${n}">${n} vs ${n}</button>`).join('')}</span>`
    + `${ready && !CHL.edit ? '<button type="button" data-chl="add">Add a change</button>' : ''}</div>`
    + `<div class="chl-msg ${CHL.msgBad ? 'err' : 'muted'}" role="status">${chlEsc(CHL.msg)}</div><div class="chl-b">${body}</div>`;
}
function chlFormRead(form) {
  const v = n => String((form.elements[n] || {}).value || '').trim();
  return { brand: v('brand'), asin: v('asin').toUpperCase(), parent_asin: v('parent_asin').toUpperCase() || null, change_date: v('change_date'), change_type: v('change_type'),
    what: v('what'), why: v('why') || null, status: v('status'), notes: v('notes') || null };
}
function chlSay(msg, bad) { CHL.msg = msg || ''; CHL.msgBad = !!bad; }
async function chlSave(form) {
  const c = chlFormRead(form);
  if (!/^[A-Z0-9]{10}$/.test(c.asin)) { chlSay('The ASIN is 10 letters and digits (B0…).', true); chlDraw(); return; }
  if (!c.what) { chlSay('Say what changed.', true); chlDraw(); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.change_date)) { chlSay('Pick the date of the change.', true); chlDraw(); return; }
  // the parent of a size, from Listing Health (the panel opened from a parent row knows it already)
  if (!c.parent_asin && typeof plrParentMap === 'function') { const p = plrParentMap()[c.brand + '|' + c.asin]; if (p) c.parent_asin = p; }
  CHL.busy = true; chlSay('Saving…'); chlDraw();
  try {
    if (CHL.edit === 'new') {
      const r = await chlPost('add', { change: c });
      CHL.rows.unshift(r.row);
      chlSay('Added.');
    } else {
      const r = await chlPost('edit', { id: CHL.edit, change: c });
      CHL.rows = CHL.rows.map(x => (x.id === r.row.id ? r.row : x));
      chlSay('Saved.');
    }
    CHL.rows.sort((a, b) => (a.change_date < b.change_date ? 1 : a.change_date > b.change_date ? -1 : String(b.created_at).localeCompare(String(a.created_at))));
    CHL.edit = null;
  } catch (e) { chlSay((e && e.message) || String(e), true); }
  CHL.busy = false;
  chlDraw();
  chlRedrawPage();
}
async function chlDelete(id) {
  if (CHL.sure !== id) { CHL.sure = id; chlDraw(); return; }
  CHL.sure = ''; chlSay('Deleting…'); chlDraw();
  try { await chlPost('delete', { id }); CHL.rows = CHL.rows.filter(x => x.id !== id); chlSay('Deleted.'); }
  catch (e) { chlSay((e && e.message) || String(e), true); }
  chlDraw();
  chlRedrawPage();
}

// The list alone, for the filters as they are now (the boxes above it stay as they are, with the cursor in them).
function chlListDraw() {
  const p = $('plChlog'), list = p && p.querySelector('.chl-b');
  if (!list || CHL.state !== 'ready' || CHL.edit) return;
  const rows = chlFiltered();
  list.innerHTML = rows.length ? `<ul class="chl-list">${rows.map(chlItemHtml).join('')}</ul>` : '<div class="chl-state"><b>No changes match the filters</b><span class="muted">Clear a filter to see the others.</span></div>';
}

/* ---------- the controls ---------- */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', e => {
    const o = e.target.closest && e.target.closest('[data-chl-open]');
    if (o) {
      e.stopPropagation();
      const [b, parent] = o.dataset.chlOpen.split('|');
      chlOpen({ b, asin: parent, parent });
      return;
    }
    if (e.target.closest && e.target.closest('#plChlogBtn')) { chlOpen(null); return; }
    const p = $('plChlog');
    if (!p || p.hidden || !e.target.closest) return;
    const a = e.target.closest('#plChlog [data-chl], #plChlog [data-chl-days]');
    if (!a) return;
    if (a.dataset.chlDays) { CHL.days = +a.dataset.chlDays; chlDraw(); return; }
    const what = a.dataset.chl;
    if (what === 'close') chlClose();
    else if (what === 'retry') chlLoad();
    else if (what === 'add') { CHL.edit = 'new'; chlSay(''); chlDraw(); const i = p.querySelector('#chlForm [name="what"]'); if (i) i.focus(); }
    else if (what === 'edit') { CHL.edit = a.dataset.id; chlSay(''); chlDraw(); }
    else if (what === 'cancel') { CHL.edit = null; chlSay(''); chlDraw(); }
    else if (what === 'delete') chlDelete(a.dataset.id);
  }, true);
  document.addEventListener('input', e => {
    const f = e.target.closest && e.target.closest('#plChlog [data-chl-f]');
    if (!f) return;
    CHL.f[f.dataset.chlF] = f.value;
    clearTimeout(CHL.typeT);
    if (f.type === 'search') CHL.typeT = setTimeout(chlListDraw, 250);   // a typed ASIN: the list once, a quarter of a second after the last key
    else chlListDraw();
  });
  document.addEventListener('submit', e => {
    if (!e.target || e.target.id !== 'chlForm') return;
    e.preventDefault();
    chlSave(e.target);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && CHL.open && $('plChlog') && !$('plChlog').hidden) { e.stopPropagation(); chlClose(); } }, true);
}
