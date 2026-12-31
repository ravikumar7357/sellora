/* ================= ADS · CAMPAIGNS: THE VALUES THAT CAN BE CHANGED, AND THE EDIT PANEL (30 Dec 2026; vishesh: "give more flexibility to edit and take action in campaigns via Sellora") =================
 * Screen: Advertising › Optimise › Campaigns. Step 2 of the page's edits (step 1, the switch and the ticks: ads/campaigns-edit.js).
 *   A VALUE IN THE TABLE   a campaign's daily budget, an ad group's default bid and a target's bid are buttons. A press opens a small box beside it: the value now, the new one (typed, or
 *                          −10%, +10%, +20% of the one now), and Send to review.
 *   THE EDIT PANEL         "Edit" under a campaign's name: on or paused, the daily budget, how Amazon may move its bids, and the extra bid by placement, all in one place (the page kit's side
 *                          panel). What was changed is written out under them, and goes together: to the review list, or into one bulk file.
 * NOTHING HERE REACHES AMAZON. Each value is a review item of its kind (budget, strat, agbid, agstate: ads/camp-kinds.js; bid, pause and plc: the kinds Search Term Analysis and Placement
 * make), with the figures on screen as its reason. Apply to Amazon stands in the box and in the panel, LOCKED (pkLockSet). A value that already has a change open, from any page, shows it
 * and is not asked a second time (campsOpenOn).
 * Main functions: campsOpenOn, campsField, campsValueHtml, campsPopOpen, campsPopSend, campsPanelOpen, campsPanelItems, campsPanelDo. Test: tests/sellora-campaigns-panel-test.js. */

/* ---------- what is open already ---------- */
// Every open change by the thing it changes (search-terms.js staRlTouch: 'b|SP|c1' the budget of campaign c1, …), read once for each state of the list.
const CAMPS_OPEN = { m: null, at: '' };
function campsOpenOn(key) {
  const open = ST_RL.items.filter(x => x && STA_OPEN_ST.includes(x.status)), at = open.map(x => x.id + x.status).join();
  if (!CAMPS_OPEN.m || CAMPS_OPEN.at !== at) {
    CAMPS_OPEN.m = new Map();
    CAMPS_OPEN.at = at;
    open.forEach(x => { let t = null; try { t = staRlTouch(x); } catch (e) { t = null; } ((t && t.set) || []).forEach(k => { if (!CAMPS_OPEN.m.has(k)) CAMPS_OPEN.m.set(k, x); }); });
  }
  return (key && CAMPS_OPEN.m.get(key)) || null;
}
// The line under a value that has a change open: what it will be, and the way to the list.
function campsOpenHtml(x) {
  if (!x) return '';
  const c = staRlChange(x);
  return `<small class="camps-wait" title="${campsEsc(staKindName(x))}: ${campsEsc(staRlWhy(x))}"><span>→ ${campsEsc(c.to || x.what || '')} ${x.hand ? 'done by hand' : 'waiting'}</span> <button type="button" class="sta-linkbtn" data-openrl="${campsEsc(staRlPage(x))}">Open the list</button></small>`;
}

/* ---------- the values ---------- */
const CAMPS_BID = { min: 0.02, max: 1000 }, CAMPS_BUD = { min: 1, max: 10000 };
// A row by its key: of the tab on screen first, so that its figures are of the days on screen; else the other tab's (a campaign that only one of the two reports has).
const campsGet = (kind, key) => { const own = CAMPS.ix && CAMPS.ix[kind].get(key), par = CPAR.ix && CPAR.ix[kind] && CPAR.ix[kind].get(key); return (cparOn() ? par || own : own || par) || null; };
// The days a row's figures are of: { from, to, ev: how the review list names them }.
function campsDays(r) {
  if (cparOn() && CPAR.ix && r && CPAR.ix[r.kind] && CPAR.ix[r.kind].get(r.key) === r) { const D = cparDays(); return { from: D.from || '', to: D.to || '', ev: cparWin() + 'd' }; }
  const W = (CAMPS.ix || {}).win || {}, w = campsWin();
  return { from: W.from || '', to: W.to || '', ev: w === '30' ? 'settled' : staCal(w) ? w : staWinN(w) + 'd' };
}
// The campaign and ad group behind a row, for a review item.
function campsWho(r) {
  const c = r.kind === 'cp' ? r : campsGet('cp', r.cp), g = r.kind === 'ag' ? r : r.kind === 'tg' ? campsGet('ag', r.ag) : null;
  return { b: r.b, cid: c ? c.id : '', cn: c ? c.name : '', ag: g ? g.id : '', agn: g ? g.name : '' };
}
// The figures on screen as a change's reason ("Set on Campaigns: $127 spend, $500 sales, ACoS 25.5% · 14 Oct – 12 Nov"), and as the list's own line.
function campsWhy(r, verb) {
  const f = r.f, R = campsRates(f), W = campsDays(r);
  return `${verb} on Campaigns: ${staMoney0(f.sp)} spend, ${staMoney0(f.s)} sales${R.acos == null ? '' : ', ACoS ' + staPct(R.acos)}${W.from ? ' · ' + staRange(W.from, W.to) : ''}`;
}
function campsEv(r) {
  const f = r.f;
  return { c: Math.round(f.c || 0), sp: staR2(f.sp || 0), o: Math.round(f.o || 0), s: staR2(f.s || 0), win: campsDays(r).ev };
}
// A keyword's or target's review item, in the shape Search Term Analysis gives it (so both pages know it is in the list).
function campsTgItem(r, kind, more) {
  const w = campsWho(r), hit = staEntOf(r.b, r.agId, r.name, r.mt) || {};
  return Object.assign({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), v: 2, brand: r.b, kind, reason: 'camp', key: '', pathKey: 'p:' + r.b + '|' + r.agId + '|' + staLow(r.name) + '|' + staLow(r.mt),
    term: '', target: staPathLabel(r.name, r.mt), kw: r.name, mt: r.mt, kid: hit.id || '', cid: w.cid, ag: r.agId, cn: w.cn, agn: w.agn, ev: campsEv(r),
    status: 'review', by: staWho(ME.email), byEmail: ME.email || '', at: Date.now(), trail: [ppchEvent('added', { reason: 'camp' })] }, more);
}
/** One value of a row that can be changed. f: 'budget' (a campaign), 'agbid' (an ad group), 'bid' (a target). → { now, lim, title, set: what it touches, make(to): the review item }, or null (not in Amazon's record). */
function campsField(f, r) {
  let E = null;
  try { E = staEnt(r.b); } catch (e) { E = null; }
  if (!E) return null;
  const w = campsWho(r);
  if (f === 'budget' && r.kind === 'cp') {
    const now = Number((E.cp[r.id] || [])[2]) || 0;
    return now > 0 ? { now, lim: CAMPS_BUD, title: 'Daily budget', set: `b|${r.b}|${r.id}`, make: to => cmkItem('budget', w, now, to, { why: campsWhy(r, 'Set'), ev: campsEv(r) }) } : null;
  }
  if (f === 'agbid' && r.kind === 'ag') {
    const now = Number((E.ag[r.id] || [])[2]) || 0;
    return now > 0 ? { now, lim: CAMPS_BID, title: 'Default bid', set: `d|${r.b}|${r.id}`, make: to => cmkItem('agbid', w, now, to, { why: campsWhy(r, 'Set'), ev: campsEv(r) }) } : null;
  }
  if (f === 'bid' && r.kind === 'tg') {
    const hit = staEntOf(r.b, r.agId, r.name, r.mt), now = hit && hit.bid > 0 ? Number(hit.bid) : 0;
    return now > 0 ? { now, lim: CAMPS_BID, title: 'Bid', set: `t|${r.b}|${r.agId}|${staLow(r.name)}|${staLow(r.mt)}`,
      make: to => campsTgItem(r, 'bid', { bid: { from: now, to, dir: to > now ? 'up' : 'down', base: 'bid', cpc: r.f.c > 0 ? staR2(r.f.sp / r.f.c) : null }, what: `${staMoney(now)} → ${staMoney(to)}`, why: campsWhy(r, 'Set') }) } : null;
  }
  return null;
}
// The row a value's button stands in.
const campsRowOf = (f, key) => campsGet(f === 'budget' ? 'cp' : f === 'agbid' ? 'ag' : 'tg', key);
// A value as the table shows it: a button, and under it a change that is open. '' where it can't be changed (the page then writes what it wrote before).
function campsValueHtml(f, r) {
  const F = campsField(f, r);
  if (!F) return '';
  const w = campsOpenOn(F.set);
  return `<button type="button" class="camps-val" data-campsval="${f}" data-k="${campsEsc(r.key)}"${w ? ' disabled' : ''} aria-label="${campsEsc(F.title)} of ${campsEsc(r.name)}: ${staMoney(F.now)}. ${w ? 'A change is open in the review list' : 'Change it'}"`
    + ` title="${w ? 'A change of it is open in the review list' : 'Change it: the change goes to the review list, nothing is sent to Amazon'}"><span>${staMoney(F.now)}</span></button>${campsOpenHtml(w)}`;
}

/* ---------- the small box beside a value ---------- */
const CAMPS_POP = { f: '', key: '', by: null };
const campsPopRow = () => campsRowOf(CAMPS_POP.f, CAMPS_POP.key);
// A typed value, or why it can't be used: { v } or { why }.
function campsValueOf(raw, F) {
  const v = Math.round(Number(raw) * 100) / 100;
  if (String(raw == null ? '' : raw).trim() === '' || !isFinite(v)) return { why: 'Type an amount.' };
  if (v < F.lim.min || v > F.lim.max) return { why: `From ${staMoney(F.lim.min)} to ${staMoney(F.lim.max)}.` };
  if (Math.abs(v - F.now) < 0.005) return { why: 'That is what it is now.' };
  return { v };
}
const campsPct = (now, v) => { const p = Math.round((v / now - 1) * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%'; };
function campsPopSay(raw) {
  const r = campsPopRow(), F = r && campsField(CAMPS_POP.f, r), out = $('campsPopSay'), go = $('campsPopGo');
  if (!F || !out) return;
  const V = campsValueOf(raw, F);
  out.textContent = V.why || `${staMoney(F.now)} → ${staMoney(V.v)}, ${campsPct(F.now, V.v)}`;
  if (go) go.disabled = !!V.why;
}
function campsPopHtml(r, F) {
  const step = p => Math.max(F.lim.min, Math.min(F.lim.max, Math.round(F.now * (1 + p / 100) * 100) / 100));
  return `<div class="camps-poph"><b>${campsEsc(F.title)}</b><button type="button" class="sta-x" data-campspop="close" aria-label="Close">✕</button></div>`
    + `<p class="camps-popn">${campsEsc(r.name)}<br>Now ${staMoney(F.now)}</p>`
    + `<div class="camps-popv"><label><span aria-hidden="true">$</span><input id="campsPopIn" type="number" inputmode="decimal" step="0.01" min="${F.lim.min}" max="${F.lim.max}" value="${F.now.toFixed(2)}" aria-label="New ${campsEsc(F.title.toLowerCase())} in dollars"></label>`
    + `<span class="camps-pops" role="group" aria-label="From the one now">${[-10, 10, 20].map(p => `<button type="button" class="ghost sm" data-campspop="set" data-v="${step(p).toFixed(2)}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</span></div>`
    + '<p id="campsPopSay" class="camps-popsay" role="status" aria-live="polite">Type the new amount, or pick a step.</p>'
    + `<div class="camps-popb"><button type="button" id="campsPopGo" data-campspop="go" disabled>Send to review</button>${adsKit(() => pkLockSet(undefined, ' sm')) || ''}</div>`;
}
// Beside its button: under it, or over it near the foot of the window; never past an edge.
function campsPopPlace() {
  const p = $('campsPop'), b = CAMPS_POP.by;
  if (!p || !b || !b.getBoundingClientRect || typeof window === 'undefined' || !window.innerWidth) return;
  const r = b.getBoundingClientRect(), w = p.offsetWidth || 300, h = p.offsetHeight || 220, W = document.documentElement.clientWidth || window.innerWidth;
  p.style.left = Math.round(Math.max(8, Math.min(r.left, W - w - 8))) + 'px';
  p.style.top = Math.round(r.bottom + 6 + h <= window.innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
}
function campsPopOpen(f, key, by) {
  const r = campsRowOf(f, key), F = r && campsField(f, r), p = $('campsPop');
  if (!F || !p || campsOpenOn(F.set)) return false;
  Object.assign(CAMPS_POP, { f, key, by: by || null });
  p.innerHTML = campsPopHtml(r, F);
  p.classList.remove('hide');
  campsPopPlace();
  const i = $('campsPopIn');
  if (i && i.focus) { i.focus({ preventScroll: true }); if (i.select) i.select(); }
  return true;
}
function campsPopClose(back) {
  const p = $('campsPop');
  if (!p || !CAMPS_POP.f) return;
  const { f, key } = CAMPS_POP;
  Object.assign(CAMPS_POP, { f: '', key: '', by: null });
  p.classList.add('hide');
  p.innerHTML = '';
  if (back) campsFocus(`[data-campsval="${f}"][data-k="${key}"]`);
}
async function campsPopSend(btn) {
  const r = campsPopRow(), F = r && campsField(CAMPS_POP.f, r);
  if (!F) return '';
  const V = campsValueOf(($('campsPopIn') || {}).value, F);
  if (V.why) { campsPopSay(($('campsPopIn') || {}).value); return ''; }
  const n = CAMPS_ED.sent || 0, msg = await campsSendItems([F.make(V.v)], btn);
  if ((CAMPS_ED.sent || 0) > n) campsPopClose(true);      // (it went: the box closes; if it could not be saved it stays, with what was typed)
  return msg;
}

/* ---------- an ad group's and a target's state ---------- */
// The same switch as a campaign's, for the other levels: an ad group on or paused, a target that runs (a paused target is turned on in Amazon: no kind of change here does that).
function campsSmallSwitch(r) {
  let E = null;
  try { E = staEnt(r.b); } catch (e) { E = null; }
  const ag = r.kind === 'ag', hit = ag ? null : staEntOf(r.b, r.agId, r.name, r.mt), st = pkState(ag ? ((E && E.ag[r.id]) || [])[3] : (hit || {}).st);
  if (st !== 'enabled' && st !== 'paused') return '';
  const on = st === 'enabled', w = campsOpenOn(ag ? `g|${r.b}|${r.id}` : `t|${r.b}|${r.agId}|${staLow(r.name)}|${staLow(r.mt)}`), mine = w && (ag || w.kind === 'pause'), can = ag || on;
  const wait = mine ? campsOpenHtml(w) : '', why = w ? 'A change of it is open in the review list' : !can ? 'Turn a target on again in Campaign Manager' : `${on ? 'Pause' : 'Turn on'} it: the change goes to the review list, nothing is sent to Amazon`;
  return `<span class="camps-swbox"><button type="button" class="camps-sw${on ? ' is-on' : ''}" role="switch" aria-checked="${on}" data-campssw2="${campsEsc(r.key)}"${w || !can ? ' disabled' : ''} aria-label="${campsEsc(r.name)}: ${on ? 'on' : 'paused'}. ${why}" title="${why}"><i aria-hidden="true"></i></button>`
    + `<span class="camps-swl${on ? ' is-on' : ''}">${on ? 'On' : 'Paused'}</span></span>${wait}`;
}
function campsFlip2(key, btn) {
  const IX = CAMPS.ix, r = IX && (IX.ag.get(key) || IX.tg.get(key));
  if (!r || !/data-campssw2="[^"]*"(?! disabled)/.test(campsSmallSwitch(r))) return Promise.resolve('');
  if (r.kind === 'tg') return campsSendItems([campsTgItem(r, 'pause', { what: 'Pause', why: campsWhy(r, 'Paused') })], btn);
  const on = pkState((staEnt(r.b).ag[r.id] || [])[3]) === 'enabled';
  return campsSendItems([cmkItem('agstate', campsWho(r), on ? 'ENABLED' : 'PAUSED', on ? 'PAUSED' : 'ENABLED', { why: campsWhy(r, on ? 'Paused' : 'Turned on'), ev: campsEv(r) })], btn);
}

/* ---------- the edit panel ---------- */
const CAMPS_PN = { key: '', v: {} };      // the campaign, and the values changed so far (only those that differ): st · budget · strat · tos · ros · pp
const CAMPS_PN_PLC = ['tos', 'ros', 'pp'], CAMPS_PN_PLC_T = { tos: 'Top of search', ros: 'Rest of search', pp: 'Product pages' };
function campsPanelNow(r) {
  let c = null;
  try { c = staEnt(r.b).cp[r.id] || null; } catch (e) { c = null; }
  return c ? { st: pkState(c[1]), budget: Number(c[2]) || 0, strat: String(c[3] || ''), tos: Number(c[4]) || 0, ros: Number(c[5]) || 0, pp: Number(c[6]) || 0 } : null;
}
// What is open already on one of the panel's values.
const campsPanelWait = (r, k) => (k === 'st' ? campsWaitOf(r) : campsOpenOn(k === 'budget' ? `b|${r.b}|${r.id}` : k === 'strat' ? `s|${r.b}|${r.id}` : `p|${r.b}|${r.id}|${k}`));
// One value typed or picked: kept when it differs from the one now and can be used. → '' or why not.
function campsPanelSet(k, raw) {
  const r = campsGet('cp', CAMPS_PN.key), N = r && campsPanelNow(r), V = CAMPS_PN.v;
  if (!N) return '';
  delete V[k];
  let why = '';
  if (k === 'budget') { const o = campsValueOf(raw, { now: N.budget, lim: CAMPS_BUD }); if (o.v) V.budget = o.v; else if (!/what it is now/.test(o.why)) why = 'Daily budget: ' + o.why; }
  else if (CAMPS_PN_PLC.includes(k)) {
    const v = Math.round(Number(raw));
    if (String(raw).trim() === '' || !isFinite(v) || v < 0 || v > 900) why = `${CAMPS_PN_PLC_T[k]}: from 0% to 900%.`; else if (v !== N[k]) V[k] = v;
  } else if (raw !== N[k]) V[k] = raw;
  CAMPS_PN.bad = Object.assign({}, CAMPS_PN.bad, { [k]: why });
  return why;
}
// The panel's changes as review items, one for each value.
function campsPanelItems() {
  const r = campsGet('cp', CAMPS_PN.key), N = r && campsPanelNow(r), V = CAMPS_PN.v;
  if (!N) return [];
  const w = campsWho(r), o = { why: campsWhy(r, 'Set'), ev: campsEv(r) }, out = [], free = k => V[k] != null && !campsPanelWait(r, k);
  if (free('st')) out.push(campsStateItem(r, V.st === 'paused' ? 'pause-cp' : 'enable-cp'));
  if (free('budget')) out.push(cmkItem('budget', w, N.budget, V.budget, o));
  if (free('strat')) out.push(cmkItem('strat', w, N.strat, V.strat, o));
  CAMPS_PN_PLC.filter(free).forEach(k => {
    const m = PLX_META[k], pct = n => (n > 0 ? '+' : '') + Math.round(n) + '%';
    out.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), v: 2, brand: r.b, kind: 'plc', reason: 'camp', key: `plc|${r.b}|${r.id}|${k}`, pathKey: '', term: '', target: m.name, kw: '', mt: '', kid: '', cid: r.id, ag: '', cn: r.name, agn: '',
      ev: o.ev, plc: { pk: k, name: m.name, amz: m.amz, bulk: m.bulk, ix: m.ix, from: N[k], to: V[k], strategy: V.strat || N.strat }, what: `${m.name} ${pct(N[k])} → ${pct(V[k])}`, why: o.why,
      status: 'review', by: staWho(ME.email), byEmail: ME.email || '', at: Date.now(), trail: [ppchEvent('added', { reason: 'camp' })] });
  });
  return out;
}
const campsItemTxt = x => { const c = staRlChange(x), n = x.kind === 'plc' ? x.plc.name : { stock: 'State', budget: 'Daily budget', strat: 'Bidding' }[x.kind] || staKindName(x); return `${n} ${c.now} → ${c.to}`; };
// The foot of the panel: what goes, and where.
function campsPanelFoot() {
  const xs = campsPanelItems(), bad = Object.values(CAMPS_PN.bad || {}).filter(Boolean), n = xs.length, dis = n && !bad.length ? '' : ' disabled';
  return `<p class="camps-pnl" role="status" aria-live="polite">${bad.length ? `<span class="sta-bad">${campsEsc(bad[0])}</span>` : n ? `<b>${n} change${n === 1 ? '' : 's'}:</b> ${xs.map(x => campsEsc(campsItemTxt(x))).join(' · ')}` : 'Nothing changed yet.'}</p>`
    + `<div class="camps-pnb"><button type="button" data-campspn="review"${dis}>Send ${n || ''} to review</button><button type="button" class="ghost" data-campspn="bulk"${dis}>Add to bulk file</button>${adsKit(() => pkLockSet()) || ''}</div>`;
}
// When Amazon was last asked for these values: they can have been changed there since.
function campsPanelRead(r) {
  const at = String(((((ST.ent || {}).d || {})[r.b]) || {}).at || (ST.ent || {}).at || '');
  return at ? `<p class="camps-pnread">Budget, bidding and on or paused as Amazon had them ${campsEsc(pkWhen(staReadMs(at)))}</p>` : '';
}
function campsPanelAct(r, N) {
  const V = CAMPS_PN.v, val = k => (V[k] != null ? V[k] : N[k]), wait = k => campsPanelWait(r, k), off = k => (wait(k) ? ' disabled' : '');
  const line = (t, body, k, tip) => `<div class="camps-pnr"><span class="camps-pnt"><b>${t}</b>${tip ? `<small>${tip}</small>` : ''}</span><span class="camps-pnv">${body}${k ? campsOpenHtml(wait(k)) : ''}</span></div>`;
  const seg = (k, list) => `<span class="seg" role="group">${list.map(([v, t, tip]) => `<button type="button" class="segbtn${val(k) === v ? ' on' : ''}" data-campspnset="${k}" data-v="${v}" aria-pressed="${val(k) === v}"${tip ? ` title="${tip}"` : ''}${off(k)}>${t}</button>`).join('')}</span>`;
  const known = !!CMK_STRAT[N.strat];
  return line('On or paused', N.st === 'enabled' || N.st === 'paused' ? seg('st', [['enabled', 'On'], ['paused', 'Paused']]) : `<span class="sta-dash">${campsEsc(N.st || '—')}</span>`, 'st')
    + line('Daily budget', N.budget > 0 ? `<label class="camps-pni"><span aria-hidden="true">$</span><input type="number" inputmode="decimal" step="0.01" min="1" max="10000" value="${Number(val('budget')).toFixed(2)}" data-campspnin="budget" aria-label="Daily budget in dollars"${off('budget')}></label>` : '<span class="sta-dash">—</span>', 'budget', `now ${staMoney(N.budget)}`)
    + line('Bidding', known ? seg('strat', [['LEGACY_FOR_SALES', 'Down only', 'Amazon lowers a bid when a sale is less likely'], ['AUTO_FOR_SALES', 'Up and down', 'Amazon raises or lowers a bid by how likely a sale is'], ['MANUAL', 'Fixed', 'Amazon uses your bids as they are']])
      : `<span class="sta-dash" title="Not one of the three kinds that can be set here">${campsEsc(N.strat || '—')}</span>`, 'strat', 'how Amazon may move the bids')
    + CAMPS_PN_PLC.map(k => line(CAMPS_PN_PLC_T[k], `<label class="camps-pni"><span aria-hidden="true">+</span><input type="number" inputmode="numeric" step="1" min="0" max="900" value="${val(k)}" data-campspnin="${k}" aria-label="Extra bid on ${CAMPS_PN_PLC_T[k].toLowerCase()} in percent"${off(k)}><span aria-hidden="true">%</span></label>`, k, `extra bid, now ${N[k]}%`)).join('')
    + campsPanelRead(r)
    + `<div id="campsPnFoot" class="camps-pnf">${campsPanelFoot()}</div>`;
}
function campsPanelWhere(r) {
  const IX = CAMPS.ix, ags = [...r.kids].map(k => campsGet('ag', k)).filter(Boolean).sort((a, z) => z.f.sp - a.f.sp), pf = ((IX && IX.cp.get(r.key)) || r).pf, tgts = g => ((IX && IX.ag.get(g.key)) || g).kids.size,
    href = g => '#camp?' + new URLSearchParams(Object.assign(IX && IX.hasPf && pf ? { pf } : {}, { cp: r.key }, g ? { ag: g.key } : {})).toString();
  return `<ul class="camps-pnag">${ags.slice(0, 8).map(g => `<li><a href="${campsEsc(href(g))}" data-campspn="go">${campsEsc(g.name)}</a> <small>${staMoney0(g.f.sp)} spend${tgts(g) ? ` · ${staInt(tgts(g))} target${tgts(g) === 1 ? '' : 's'}` : ''}</small></li>`).join('')}</ul>`
    + `<p><a class="sta-linkbtn" href="${campsEsc(href())}" data-campspn="go">Open its ad groups${ags.length > 8 ? `, all ${staInt(ags.length)}` : ''}: default bids, and each on or paused</a></p>`;
}
function campsPanelOpen(key) {
  const r = campsGet('cp', key), N = r && campsPanelNow(r);
  if (!N || typeof pkDrawerOpen !== 'function') return false;
  campsPopClose();
  Object.assign(CAMPS_PN, { key, v: {}, bad: {} });
  const R = campsRates(r.f), W = campsDays(r);
  pkDrawerOpen({ key: 'camp:' + key, title: r.name, sub: `${campsEsc(staBrandName(r.b))} · whole campaign: ${staMoney0(r.f.sp)} spend · ${staMoney0(r.f.s)} sales${R.acos == null ? '' : ' · ACoS ' + staPct(R.acos)}${W.from ? ' · ' + campsEsc(staRange(W.from, W.to)) : ''}`,
    act: campsPanelAct(r, N), where: campsPanelWhere(r), history: pkHistoryHtml(x => x.brand === r.b && String(x.cid) === String(r.id), 'No change by Sellora in this campaign yet.'),
    titles: { act: 'Change this campaign', where: 'Its ad groups', history: 'Changes made from Sellora' } });
  return true;
}
// Drawn again after a change went out, or was taken back while it is open.
function campsPanelDraw() {
  const r = campsGet('cp', CAMPS_PN.key), N = r && campsPanelNow(r);
  if (!N || !pkDrawerIsOpen('camp:' + CAMPS_PN.key)) return;
  pkDrawerSet('act', campsPanelAct(r, N));
  pkDrawerSet('history', pkHistoryHtml(x => x.brand === r.b && String(x.cid) === String(r.id), 'No change by Sellora in this campaign yet.'));
}
const campsPanelFootDraw = () => { const f = $('campsPnFoot'); if (f) f.innerHTML = campsPanelFoot(); };
async function campsPanelDo(what, btn) {
  const xs = campsPanelItems();
  if (!xs.length || Object.values(CAMPS_PN.bad || {}).some(Boolean)) return '';
  const n = CAMPS_ED.sent || 0, msg = what === 'bulk' ? await campsBulkItems(xs, btn) : await campsSendItems(xs, btn);
  if ((CAMPS_ED.sent || 0) > n) CAMPS_PN.v = {};
  campsPanelDraw();
  return msg;
}

/* ---------- presses and keys (the box and the panel stand outside the table) ---------- */
document.addEventListener('click', e => {
  const t = e.target && e.target.closest ? e.target : null;
  if (!t) return;
  const pop = t.closest('[data-campspop]'), set = t.closest('[data-campspnset]'), pn = t.closest('[data-campspn]');
  if (pop) {
    const k = pop.dataset.campspop;
    if (k === 'close') campsPopClose(true);
    if (k === 'set') { $('campsPopIn').value = pop.dataset.v; campsPopSay(pop.dataset.v); }
    if (k === 'go' && !pop.disabled) campsPopSend(pop);
    return;
  }
  if (set && !set.disabled) {
    campsPanelSet(set.dataset.campspnset, set.dataset.v);
    set.parentElement.querySelectorAll('.segbtn').forEach(b => { const on = b === set; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    campsPanelFootDraw();
    return;
  }
  if (pn) { const k = pn.dataset.campspn; if (k === 'go') pkDrawerClose(); else if (!pn.disabled) campsPanelDo(k, pn); return; }
  if (CAMPS_POP.f && !t.closest('#campsPop') && !t.closest('[data-campsval]')) campsPopClose();
});
document.addEventListener('input', e => {
  const t = e.target && e.target.closest ? e.target : null;
  if (!t) return;
  if (t.id === 'campsPopIn') campsPopSay(t.value);
  const p = t.closest('[data-campspnin]');
  if (p) { campsPanelSet(p.dataset.campspnin, p.value); campsPanelFootDraw(); }
});
document.addEventListener('keydown', e => {
  if (!CAMPS_POP.f) return;
  if (e.key === 'Escape') { e.preventDefault(); campsPopClose(true); }
  if (e.key === 'Enter' && e.target && e.target.id === 'campsPopIn') { e.preventDefault(); const b = $('campsPopGo'); if (b && !b.disabled) campsPopSend(b); }
});
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('scroll', () => { if (CAMPS_POP.f) { if (CAMPS_POP.by && CAMPS_POP.by.isConnected) campsPopPlace(); else campsPopClose(); } }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (CAMPS_POP.f) campsPopPlace(); });
}
