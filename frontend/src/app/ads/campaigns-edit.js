/* ================= ADS · CAMPAIGNS: WHAT CAN BE CHANGED THERE (30 Dec 2026; vishesh: "give more flexibility to edit and take action in campaigns via Sellora") =================
 * Screen: Advertising › Optimise › Campaigns, the CAMPAIGN level (ads/campaigns.js draws the page and calls in here). Step 1 of the page's edits:
 *   THE SWITCH   each campaign's State is a switch: On or Paused, as Amazon's record (adEntities) has it. A press asks for the other state.
 *   THE TICKS    a tick on each campaign, one over the column for the page of rows; the ticked ones get one bar: Pause, or Turn on, then Send to review
 *                or Add to bulk file. Ticks are kept while the page is open (a search, a chip, another page of rows), by brand and campaign.
 *   THE CHIPS    All · On · Paused · Above target ACoS · Changes waiting: which campaigns show. They change no figure; the totals row says so.
 * NOTHING HERE REACHES AMAZON. A change is a review item of the kind every page uses for a campaign's state (core/page-kit.js pkStateItem: 'stock',
 * pause-cp / enable-cp, reason 'camp'), so the review list, its Undo, "Done by hand", the bulk file's row (with the campaign's portfolio and end date,
 * or not at all: search-terms.js staCampRow) and PPC History treat it as they treat Today's and Inventory Guard's. Apply to Amazon stands in the bar,
 * LOCKED (pkLockSet: a place with no Apply of its own yet, so it stays shut also on the day the lock opens, until Apply is written for it).
 * A campaign that already has such a change open, from any page, shows it under its switch, and is not asked a second time.
 * The other values (daily budget, bidding, placement %, an ad group's and a target's bid and state) and the edit panel: ads/campaigns-panel.js. What is sent from there goes through
 * campsSendItems and campsBulkItems here.
 * Main functions: campsSwitchHtml, campsTickHtml, campsChipsHtml, campsShows, campsFlip, campsSelBar, campsBarDo. Test: tests/sellora-campaigns-edit-test.js. */

// The ticks (keys of campaigns: 'SP:123'), the bar's choice ('pause' | 'on' | 'budget' | '': the first that has a campaign), by how much a budget moves there (%), whether a save is on its way,
// and how many changes went out from this page.
const CAMPS_ED = { sel: new Set(), act: '', pct: 10, busy: false, sent: 0 };
// The chips over the campaigns: [key (in the address: show=), words].
const CAMPS_SHOWS = [['all', 'All'], ['on', 'On'], ['paused', 'Paused'], ['above', 'Above target ACoS'], ['waiting', 'Changes waiting']];
// (each chip's dot is one of the colours the other pages' chips have: styles.css button.sta-chip.a-…)
const CAMPS_DOT = { on: 'exact', paused: 'pkeep', above: 'reduce', waiting: 'review' };
const campsShowName = k => (CAMPS_SHOWS.find(x => x[0] === k) || CAMPS_SHOWS[0])[1];

// A campaign's state in Amazon's record, as last read: 'enabled' | 'paused' | '' (not in it: archived since, or the record is not read).
function campsStateOf(r) {
  let E = null;
  try { E = staEnt(r.b); } catch (e) { E = null; }
  const rec = E && E.cp && E.cp[r.id], s = rec ? pkState(rec[1]) : '';
  return s === 'enabled' || s === 'paused' ? s : '';
}
// A change of this campaign's state that is still open in the review list (waiting, approved, out in a file, or done by hand and not yet in Amazon's
// record), whichever page asked for it. null: none.
function campsWaitOf(r) {
  return ST_RL.items.find(x => x && STA_OPEN_ST.includes(x.status) && x.kind === 'stock' && x.brand === r.b && String(x.cid) === String(r.id)
    && /^(pause|enable)-cp$/.test((x.stock || {}).act || '')) || null;
}
// Does a chip show this campaign?
function campsShows(r, k) {
  if (k === 'on') return campsStateOf(r) === 'enabled';
  if (k === 'paused') return campsStateOf(r) === 'paused';
  if (k === 'above') { const t = campsAcosTone(r.b, r.f); return t === 'warn' || t === 'bad'; }
  if (k === 'waiting') return !!campsWaitOf(r) || ['b', 's', 'p|tos', 'p|ros', 'p|pp'].some(p => { const [a, pk] = p.split('|'); return campsOpenOn(`${a}|${r.b}|${r.id}${pk ? '|' + pk : ''}`); });
  return true;
}
// The chips, with how many campaigns of the level each shows (after the search, so a count is the rows a press gives). '' at every other level.
function campsChipsHtml(L) {
  if (!L || L.level !== 'cp') return '';
  const q = staLow(CAMPS.q), rows = L.rows.filter(r => !q || staLow(r.name).includes(q) || staLow(staBrandName(r.b)).includes(q));
  return `<span class="camps-chips" role="group" aria-label="Which campaigns show">${CAMPS_SHOWS.map(([k, t]) => {
    const n = k === 'all' ? rows.length : rows.filter(r => campsShows(r, k)).length, on = CAMPS.show === k;
    return `<button type="button" class="sta-chip camps-chip${on ? ' on' : ''}${CAMPS_DOT[k] ? ' a-' + CAMPS_DOT[k] : ''}" data-a="${CAMPS_DOT[k] || ''}" data-campsshow="${k}" aria-pressed="${on}">${campsEsc(t)}<span>${staInt(n)}</span></button>`;
  }).join('')}</span>`;
}

/* ---------- the switch ---------- */
// What the State cell of a campaign holds: its switch and the state in words, and under them a change that is open. '' where Amazon's record has no
// state for it (the page then writes what it wrote before).
function campsSwitchHtml(r) {
  const st = campsStateOf(r);
  if (!st) return '';
  const on = st === 'enabled', w = campsWaitOf(r), to = on ? 'Pause' : 'Turn on';
  const wait = w ? `<small class="camps-wait" title="${campsEsc(staKindName(w))}: ${campsEsc(staRlWhy(w))}">${(w.stock || {}).act === 'pause-cp' ? 'Pause' : 'Turn on'} ${w.hand ? 'done by hand' : 'waiting'}`
    + ` · <button type="button" class="sta-linkbtn" data-openrl="camp">Open the list</button></small>` : '';
  return `<span class="camps-swbox"><button type="button" class="camps-sw${on ? ' is-on' : ''}" role="switch" aria-checked="${on}" data-campssw="${campsEsc(r.key)}"${w ? ' disabled' : ''}`
    + ` aria-label="${campsEsc(r.name)}: ${on ? 'on' : 'paused'}. ${w ? 'A change is open in the review list' : to + ': sends the change to the review list'}"`
    + ` title="${w ? 'A change of this campaign is open in the review list' : to + ' this campaign: the change goes to the review list, nothing is sent to Amazon'}"><i aria-hidden="true"></i></button>`
    + `<span class="camps-swl${on ? ' is-on' : ''}">${on ? 'On' : 'Paused'}</span></span>${wait}`;
}
// The review item that pauses ('pause-cp') or turns on ('enable-cp') one campaign, with the figures on screen as its reason.
function campsStateItem(r, act) {
  const f = r.f, R = campsRates(f), w = campsWin(), W = (CAMPS.ix || {}).win || {};
  const why = `${act === 'pause-cp' ? 'Paused' : 'Turned on'} on Campaigns: ${staMoney0(f.sp)} spend, ${staMoney0(f.s)} sales${R.acos == null ? '' : ', ACoS ' + staPct(R.acos)}${W.from ? ' · ' + staRange(W.from, W.to) : ''}`;
  const it = pkStateItem(r.b, { cid: r.id, cn: r.name }, act, { reason: 'camp', card: 'camp', why });
  it.ev = { c: Math.round(f.c || 0), sp: Math.round((f.sp || 0) * 100) / 100, o: Math.round(f.o || 0), s: Math.round((f.s || 0) * 100) / 100, win: w === '30' ? 'settled' : w };
  return it;
}
const campsActOf = r => (campsStateOf(r) === 'enabled' ? 'pause-cp' : 'enable-cp');
// Sends changes to the review list and says so, with Undo for 30 seconds (core/page-kit.js pkSaySent). untick: the ticks of the campaigns sent come off. CAMPS_ED.sent counts what went.
async function campsSendItems(items, btn, untick) {
  if (CAMPS_ED.busy || !items.length) return '';
  CAMPS_ED.busy = true;
  const sw = !!(btn && btn.dataset && (btn.dataset.campssw || btn.dataset.campssw2)), saved = sw ? () => {} : staSaving(btn);
  if (sw) btn.disabled = true;      // (a switch has no room for "Saving…": it is off until the page is drawn again)
  try {
    await staRlHave();
    const go = items.filter(x => !(staRlTouch(x).set || []).some(k => campsOpenOn(k)));      // (someone may have asked for it a moment ago)
    if (!go.length) return pkMsg('Nothing sent: that change is in the review list already.', true);
    const R = await pkReviewItems(go);
    CAMPS_ED.sent = (CAMPS_ED.sent || 0) + R.added.length;
    if (untick) R.added.forEach(it => CAMPS_ED.sel.delete(campsKey(it.brand, it.cid)));
    staRlBadge();
    return pkSaySent({ msg: R.msg, added: R.added, bad: R.bad, view: 'camp' }, () => { renderCamps(); campsPanelDraw(); });
  } catch (e) {
    return pkMsg('Could not send to review: ' + saveErrWhy(e), true);
  } finally {
    CAMPS_ED.busy = false;
    saved();
    renderCamps();
  }
}
// Changes straight into a bulk file, each kept in the review list as downloaded.
async function campsBulkItems(items, btn, untick) {
  if (CAMPS_ED.busy || !items.length) return '';
  CAMPS_ED.busy = true;
  const saved = staSaving(btn);
  try {
    await staRlHave();
    await staPfWait();
    const msg = await pkBulkItems(items, 'campaigns');
    CAMPS_ED.sent = (CAMPS_ED.sent || 0) + items.length;
    if (untick) items.forEach(it => CAMPS_ED.sel.delete(campsKey(it.brand, it.cid)));
    staRlBadge();
    return pkMsg(msg, /could not|not downloaded/i.test(msg));
  } catch (e) {
    return pkMsg('Not in a bulk file: ' + String((e && e.message) || e), true);
  } finally {
    CAMPS_ED.busy = false;
    saved();
    renderCamps();
  }
}
const campsSend = (rows, act, btn) => campsSendItems(rows.map(r => campsStateItem(r, act || campsActOf(r))), btn, true);
// A press on one campaign's switch: the other state, asked for through the review list.
function campsFlip(key, btn) {
  const r = CAMPS.ix && CAMPS.ix.cp.get(key);
  if (!r || !campsStateOf(r)) return Promise.resolve('');
  return campsSend([r], '', btn);
}

/* ---------- the ticks and their bar ---------- */
const campsTicked = r => CAMPS_ED.sel.has(r.key);
// Only a campaign whose state Amazon's record holds can be ticked: the bar would have nothing to ask for another.
function campsTickHtml(r) {
  const can = !!campsStateOf(r);
  return `<label class="camps-tick"${can ? '' : ' title="Not in Amazon\'s record as last read: nothing to change here"'}><input type="checkbox" data-campstick="${campsEsc(r.key)}"${campsTicked(r) ? ' checked' : ''}${can ? '' : ' disabled'}`
    + ` aria-label="Tick ${campsEsc(r.name)}"></label>`;
}
// The tick over the column: every campaign on this page of rows.
function campsTickAllHtml(page) {
  const keys = (page || []).filter(r => campsStateOf(r)).map(r => r.key), all = keys.length > 0 && keys.every(k => CAMPS_ED.sel.has(k));
  return `<label class="camps-tick camps-tickall" title="Tick every campaign on this page of rows"><input type="checkbox" data-campstickall="${campsEsc(keys.join(' '))}"${all ? ' checked' : ''}${keys.length ? '' : ' disabled'}`
    + ` aria-label="Tick every campaign on this page of rows"></label>`;
}
// After the page is drawn again, the keyboard goes back to the control that was pressed (sel: where it is now).
function campsFocus(sel) {
  const pane = $('paneCamp'), el = pane && pane.querySelector ? pane.querySelector(sel) : null;
  if (el && el.focus) el.focus({ preventScroll: true });
}
function campsTick(keys, on) {
  keys.forEach(k => { if (on) CAMPS_ED.sel.add(k); else CAMPS_ED.sel.delete(k); });
  renderCamps();
}
// The ticked campaigns that are in the brands and window on screen (a tick of a brand that is not shown waits until it is).
function campsSelRows() {
  const IX = CAMPS.ix;
  return IX ? [...CAMPS_ED.sel].map(k => IX.cp.get(k)).filter(Boolean) : [];
}
// What the bar can ask for: the ticked campaigns that are on (pause) and the ones that are paused (on), those whose daily budget is known (budget, by CAMPS_ED.pct), and which of them have no
// such change open yet (fresh).
const CAMPS_PCTS = [-30, -20, -10, 10, 20, 30, 50];
const campsBudTo = r => { const F = campsField('budget', r); return F ? Math.max(CAMPS_BUD.min, Math.min(CAMPS_BUD.max, Math.round(F.now * (1 + CAMPS_ED.pct / 100) * 100) / 100)) : 0; };
function campsBarPlan() {
  const sel = campsSelRows(), pause = sel.filter(r => campsStateOf(r) === 'enabled'), on = sel.filter(r => campsStateOf(r) === 'paused'), budget = sel.filter(r => campsField('budget', r));
  const by = { pause, on, budget }, act = by[CAMPS_ED.act] && by[CAMPS_ED.act].length ? CAMPS_ED.act : pause.length ? 'pause' : on.length ? 'on' : '';
  const rows = by[act] || [], open = r => (act === 'budget' ? campsOpenOn(`b|${r.b}|${r.id}`) : campsWaitOf(r));
  return { sel, pause, on, budget, act, rows, fresh: rows.filter(r => !open(r)) };
}
// The bar's changes as review items.
function campsBarItems(P, all) {
  if (P.act === 'budget') return P.fresh.filter(r => Math.abs(campsBudTo(r) - campsField('budget', r).now) >= 0.005).map(r => campsField('budget', r).make(campsBudTo(r)));
  return (all ? P.rows : P.fresh).map(r => campsStateItem(r, P.act === 'pause' ? 'pause-cp' : 'enable-cp'));
}
// Draw the bar (L: the level on screen; null or another level: no bar).
function campsSelBar(L) {
  const bar = $('campsSelBar');
  if (!bar) return;
  const P = L && L.level === 'cp' ? campsBarPlan() : { sel: [] };
  bar.classList.toggle('hide', !P.sel.length);
  if (!P.sel.length) { bar.innerHTML = ''; return; }
  const sp = P.sel.reduce((t, r) => t + (r.f.sp || 0), 0), open = P.rows.length - P.fresh.length, n = campsBarItems(P).length, file = P.act === 'budget' ? n : P.rows.length;
  const pick = (k, t, list) => `<button type="button" class="segbtn${P.act === k ? ' on' : ''}" data-campsbar="${k}" aria-pressed="${P.act === k}"${list.length ? '' : ' disabled'}>${t} <b>${staInt(list.length)}</b></button>`;
  bar.innerHTML = `<span class="camps-seltxt"><b>${staInt(P.sel.length)} selected</b> · ${staMoney0(sp)} spend${open ? ` · ${staInt(open)} already in the review list` : ''}</span>`
    + `<span class="seg camps-selact" role="group" aria-label="What to do with the ticked campaigns">${pick('pause', 'Pause', P.pause)}${pick('on', 'Turn on', P.on)}${pick('budget', 'Budget', P.budget)}</span>`
    + (P.act === 'budget' ? `<select id="campsBarPct" class="camps-pct" data-campsbarpct="1" aria-label="Change each daily budget by">${CAMPS_PCTS.map(p => `<option value="${p}"${p === CAMPS_ED.pct ? ' selected' : ''}>${p > 0 ? '+' : '−'}${Math.abs(p)}%</option>`).join('')}</select>` : '')
    + (adsKit(() => pkLockSet()) || '')
    + `<button type="button" data-campsbar="review"${n ? '' : ' disabled'}>Send ${staInt(n)} to review</button>`
    + `<button type="button" class="ghost" data-campsbar="bulk"${file ? '' : ' disabled'} title="One file a brand, to upload in Amazon's Campaign Manager. A campaign whose portfolio and end date are not read stays out, and the page says so.">Add to bulk file</button>`
    + '<button type="button" class="ghost" data-campsbar="clear">Clear</button>';
}
// A press in the bar. what: 'pause' | 'on' | 'budget' (what to ask for) · 'review' · 'bulk' · 'clear'.
async function campsBarDo(what, btn) {
  if (what === 'clear') { CAMPS_ED.sel.clear(); CAMPS_ED.act = ''; renderCamps(); return ''; }
  if (what === 'pause' || what === 'on' || what === 'budget') { CAMPS_ED.act = what; renderCamps(); return ''; }
  if (what === 'review') return campsSendItems(campsBarItems(campsBarPlan()), btn, true);
  return what === 'bulk' ? campsBulkItems(campsBarItems(campsBarPlan(), true), btn, true) : '';
}
