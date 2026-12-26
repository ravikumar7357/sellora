/* ================= ADS · TODAY: THE BIGGEST KEYWORDS, ONE JOB A LINE (26 Dec 2026, step 4 of the plan "Sellora Advertising: final plan") =================
 * A few keywords and targets take half of the ad spend, and each was one line of hundreds inside a card. This section, under the cards of Today, lists
 * them one by one: ACoS and orders, how much goes to small searches, the bid now and new, the click price, and the money above the target ACoS, with
 * Add to bulk file, Done, Postpone and Remove on each.
 *
 * NO NEW RULE. A line is a change that a card of this page already holds (today.js tdyChanges, kept while it counts what is ready: TDY.N.by, jobs): a bid
 * to lower, or a keyword to pause. One keyword is one line, whichever cards name it. Put in the file or ticked as done from here it is the same item in the
 * shared review list, so the card counts one fewer; put away here, it is put away as on Search Term Analysis.
 *
 * THE FIGURES, all of the 30 days with final figures that Search Term Analysis goes by (search-terms.js, staModel):
 *   above target    ad spend, less ad sales × target ACoS; all of the spend where nothing sold. Lines stand by it, the most first; under TJ.MIN: no line.
 *   small searches  the ad spend of the keyword's ad group, less that of the ad group's search terms that are listed. The backend lists a search term from
 *                   3 clicks or one order on, one row for each ad group and term whichever of its keywords found it (dec.ts decFoldSt_), so what is left went
 *                   to searches with fewer than 3 clicks and no order. It is the keyword's own share where it is the only one with spend in its ad group; else
 *                   the line says that it is the ad group's. Not known (—) when the two reports are not of the same days, or do not fit each other.
 *   click price     of the last 7 days from TJ.CLICKS clicks on, else of the 30 days. Over TJ.MORE times the bid, the line says to look at the placement
 *                   first: a cut of the bid alone does little there.
 *   Top of Search   the bid with that placement's raise; with "up and down" bids Amazon may double it once more there (its own rule: up to 100%).
 *   half            the fewest keywords and targets that take half of the ad spend.
 * Main functions: tdjMake (after the count), tdjPaint, tdjPress; pure: tdjList, tdjHalf, tdjSmall, tdjPrice, tdjTop, tdjAbove. */

const TJ = { SHOW: 8, STEP: 20, MIN: 1, CLICKS: 10, MORE: 1.5 };
// Which card's change stands on the line when several hold one for the same keyword: the keyword's own verdict before that of one of its searches.
const TJ_FROM = ['lower', 'tacos', 'burn', 'combine'];
// its: the changes by keyword (pathKey → { it, id: the action }) as last counted; N: that count (TDY.N); M: the model they were made from; n: how many lines are shown; on: the lines as drawn; busy: being saved; at: where the focus was, { k, act, t }
const TJB = { its: null, N: null, M: null, n: TJ.SHOW, on: [], busy: new Set(), at: null };

/* ---------- pure (tests/ads-today-jobs-test.js) ---------- */
// What a keyword's spend is above the target ACoS (tgt: in %, null: none set, then only one with no sales counts).
const tdjAbove = (g, tgt) => (!(g.s > 0) ? g.sp || 0 : tgt == null ? 0 : Math.max(0, (g.sp || 0) - g.s * tgt / 100));
// The ad groups: Map(brand|ad group → { sp: spend of its keywords and targets, n: how many of them spent, listed: spend of its listed search terms }).
function tdjSmall(gs, rows) {
  const m = new Map(), of = x => { const k = x.brand + '|' + x.ag; return m.get(k) || m.set(k, { sp: 0, n: 0, listed: 0 }).get(k); };
  gs.forEach(g => { if (g.sp > 0) { const a = of(g); a.sp += g.sp; a.n++; } });
  rows.forEach(r => { of(r).listed += r.sp || 0; });
  return m;
}
// The share that went to small searches: { v: 0 to 1, own: the keyword's own, not that of an ad group of several }; null: not known. a: its ad group in tdjSmall. (A cent or two
// over is rounding; more: the reports do not fit.)
function tdjShare(a) {
  if (!a || !(a.sp > 0) || a.listed > a.sp * 1.01 + 0.05) return null;
  return { v: Math.max(0, (a.sp - a.listed) / a.sp), own: a.n === 1 };
}
// { p: the price of a click, w: over which days, x: how many times the bid (only over the last 7 days) }; null: no click.
function tdjPrice(g, bid) {
  const r = g.r7, seven = !!r && r.c >= TJ.CLICKS && r.sp > 0;
  if (!seven && !(g.cpc > 0)) return null;
  const p = seven ? r.sp / r.c : g.cpc;
  return { p, w: seven ? '7 days' : '30 days', x: seven && bid > 0 ? p / bid : null };
}
// { pct: the raise for Top of Search, dyn: up and down bids, max: the highest bid there }; null: no raise, or the campaign is not known. cp: its row in Amazon's record.
function tdjTop(cp, bid) {
  if (!cp || !(bid > 0)) return null;
  const pct = Number(cp[4]) || 0, dyn = cp[3] === 'AUTO_FOR_SALES';
  return pct > 0 || dyn ? { pct, dyn, max: bid * (1 + pct / 100) * (dyn ? 2 : 1) } : null;
}
// The fewest that take half of the spend: { n, of: all with spend, keys: Set of them }.
function tdjHalf(gs) {
  const l = gs.filter(g => g.sp > 0).sort((p, q) => q.sp - p.sp), half = l.reduce((t, g) => t + g.sp, 0) / 2, keys = new Set();
  let t = 0;
  for (const g of l) { if (t >= half) break; t += g.sp; keys.add(g.pathKey); }
  return { n: keys.size, of: l.length, keys };
}
// Is it a change that takes money off: a lower bid, or a pause?
const tdjCut = it => !!it && (it.kind === 'pause' || (it.kind === 'bid' && !!it.bid && it.bid.dir !== 'up'));
/** The lines, the most money above target first. gs: keywords and targets (staModel tgAll); its: Map(pathKey → { it, id }), the changes that are ready; open: Map(pathKey → item),
 *  those on their way; o: { tgt(g), cp(g), small(g): tdjShare, off(g): put away, cool(g): changed lately }. */
function tdjList(gs, its, open, o) {
  const out = [];
  gs.forEach(g => {
    const go = its.get(g.pathKey), on = open.get(g.pathKey), it = on || (go && go.it);
    const tgt = o.tgt(g), above = tdjAbove(g, tgt);
    // (one put away is asked for first: its card leaves it out too, and the section says how many there are)
    if (!(above >= TJ.MIN) || (!on && o.off(g)) || !tdjCut(it) || (!on && o.cool(g))) return;
    const bid = (g.ent && g.ent.bid) || 0;
    out.push({ k: g.pathKey, g, it, id: on ? on.tdy || '' : go.id, on: on || null, tgt, above, bid, price: tdjPrice(g, bid), top: tdjTop(o.cp(g), bid), small: o.small(g) });
  });
  return out.sort((p, q) => q.above - p.above || (p.k < q.k ? -1 : 1));
}

/* ---------- from the count of today.js ---------- */
// The changes that the cards hold, once all of them are counted (today.js, tdyCount).
function tdjMake() {
  if (!TDY.T || !TDY.N || TJB.N === TDY.N || !tdyCounted(TDY.T)) return;
  const its = new Map();
  TJ_FROM.forEach(id => { const x = TDY.N.by.get(id); ((x && x.jobs) || []).forEach(it => { if (it.pathKey && !its.has(it.pathKey)) its.set(it.pathKey, { it, id }); }); });
  TJB.its = its;
  TJB.N = TDY.N;
  TJB.M = staModel('ALL', '30');
}
// The lines of the brands picked, as the review list and the marks stand now: { list, half, off: how many are put away }.
function tdjNow() {
  const M = TJB.M, bs = tdyBrands(), gs = M.tgAll.filter(g => bs.includes(g.brand) && !g.bad), open = new Map(), fit = {};
  ST_RL.items.forEach(x => { if (STA_OPEN_ST.includes(x.status) && x.pathKey && (x.kind === 'bid' || x.kind === 'pause')) open.set(x.pathKey, x); });
  if (!M.tdjSmall) M.tdjSmall = tdjSmall(M.tgAll, M.rows);
  // (both reports of the same final days, or the share is not known)
  bs.forEach(b => { const p = staTermsOf(b, '30'), q = staTgtsOf(b, '30'); fit[b] = !!(p.settled && q.settled && (p.rows || []).length && p.from && p.from === q.from && p.to === q.to); });
  let off = 0;
  const away = g => { if (!staMarkOf(g)) return false; off++; return true; };
  const list = tdjList(gs, TJB.its, open, { tgt: g => (g.brandTerm ? STA.BRAND_TGT : g.ln.tgt), cp: g => ((staEnt(g.brand) || {}).cp || {})[g.cid],
    small: g => (fit[g.brand] ? tdjShare(M.tdjSmall.get(g.brand + '|' + g.ag)) : null), off: away,
    // (changed since the lines were made: its cards leave it out at the next count, for STA.COOLDOWN days)
    cool: g => Date.now() - staLastChange(g.pathKey) < STA.COOLDOWN * 86400000 });
  return { list, half: tdjHalf(gs), off };
}

/* ---------- drawing ---------- */
const tdjBid = v => staMoney(v);
const tdjName = g => staPathLabel(g.kw, g.mt);
// Where a change stands that is on its way (its own words in the review list: search-terms.js staRlChip).
function tdjWay(x) {
  const [t, act] = x.status === 'approved' ? ['In the bulk file', 'data-tdyfile="1" title="Open the bulk file"'] : x.status === 'review' ? ['In the review list', 'data-tdj="list" title="Open the review list"']
    : [x.hand ? 'Done by hand' : x.status === 'applying' ? 'Being applied' : 'Downloaded', ''];
  return act ? `<button type="button" class="tdy-tag is-ok" ${act}>${t}</button>` : `<span class="tdy-tag is-ok" title="Sellora looks for it in Amazon's record, which it reads every day">${t}</span>`;
}
function tdjBidHtml(j) {
  const it = j.it, p = j.price, t = j.top, much = !!p && p.x != null && p.x > TJ.MORE;
  const now = it.bid && it.bid.base === 'bid' && it.bid.from > 0 ? it.bid.from : j.bid;      // (a cut can be worked out from the click price: what is shown is the bid)
  const main = it.kind === 'pause' ? '<b>Pause</b>' : `<b>${now > 0 ? tdjBid(now) + ' → ' : ''}${tdjBid(it.bid.to)}</b>`;
  const price = !p ? '' : `<small${much ? ' class="tdj-much"' : ''}>Click price ${tdjBid(p.p)}${much ? `, ${p.x.toFixed(1)} times the bid` : p.w === '7 days' ? '' : ' (30 days)'}</small>`;
  const top = !t ? '' : `<small title="${t.pct ? `The campaign raises bids by ${staInt(t.pct)}% for Top of Search.` : 'The campaign has no raise of its own for Top of Search.'}${t.dyn ? ' It bids up and down, so Amazon may add up to 100% more there.' : ''}">Top of Search${t.pct ? ` +${staInt(t.pct)}%` : ''}${t.dyn ? ', up and down' : ''}: up to ${tdjBid(t.max)}</small>`;
  const see = much && TAB_OK('plc') ? `<a href="${staEsc(pkHref('plc', { brand: j.g.brand, q: j.g.cn }))}">Look at the placement first</a>` : '';
  return main + price + top + see;
}
function tdjRowHtml(j) {
  const g = j.g, nm = staEsc(`${tdjName(g)}, ${g.cn}`), d = TJB.busy.has(j.k) ? ' disabled' : '', at = act => `data-tdj="${act}" data-k="${staEsc(j.k)}"`;
  const btns = j.on ? tdjWay(j.on) : `<button type="button" class="tdy-go" ${at('add')}${d} aria-label="Add to bulk file: ${nm}">Add to bulk file</button>`
    + `<button type="button" class="tdy-soft" ${at('done')}${d} title="Changed it in Amazon yourself? Sellora follows it" aria-label="Done, changed in Amazon yourself: ${nm}">Done</button>`
    + mkBtnsHtml(act => at(act) + d).replace(/ this suggestion"/g, () => `: ${nm}"`);      // (a function: a "$&" in a campaign's name is no pattern)
  return `<tr data-tdjk="${staEsc(j.k)}"><th scope="row"><span>${staEsc(tdjName(g))}</span><small>${staEsc(staBrandName(g.brand) + ' · ' + g.cn)}</small></th>`
    + `<td data-l="ACoS"><b>${g.s > 0 ? staPct(g.acos) : 'No sale'}</b><small>${g.o > 0 ? staInt(g.o) + ' order' + (g.o === 1 ? '' : 's') : staInt(g.c) + ' clicks'}</small></td>`
    + `<td data-l="Small searches"><b>${j.small ? Math.round(j.small.v * 100) + '%' : '—'}</b><small>${!j.small ? 'not known' : j.small.own ? 'of its spend' : 'of its ad group'}</small></td>`
    + `<td data-l="Bid now and new">${tdjBidHtml(j)}</td>`
    + `<td data-l="Above target"><b class="tdj-over">${staMoney0(j.above)}</b><small>of ${staMoney0(g.sp)} spent</small></td>`
    + `<td class="tdj-act"><div class="tdy-btns">${btns}</div></td></tr>`;
}
const TJ_TIPS = { small: 'The part of the ad spend that went to searches with fewer than 3 clicks and no order: too small to judge one by one. A lower bid on the keyword is what reduces it. In an ad group with several keywords it is the part of the whole ad group',
  bid: 'The bid now and the one Sellora suggests, what a click cost over the last 7 days, and the highest bid on Top of Search', above: 'Its ad spend, less what the target ACoS allows for its sales' };
// The section, filled where Today keeps its place (#tdyJobs). Nothing while the changes are being counted for the first time, and nothing when there is no line.
function tdjPaint() {
  const el = $('tdyJobs');
  tdjMake();
  if (!el || !TJB.its || !TJB.M) return;
  tdjHeld(el);
  const X = tdjNow(), rows = X.list.slice(0, TJB.n), left = X.list.length - rows.length;
  TJB.on = rows;
  if (!rows.length) { el.innerHTML = X.off ? `<p class="tdy-na">Biggest keywords: ${mkShowBtn('st', X.off)}</p>` : ''; return; }
  const inHalf = X.list.filter(j => X.half.keys.has(j.k)).length, tip = k => ` title="${staEsc(TJ_TIPS[k])}"`;
  const half = X.half.of < 2 ? '' : `${tdyN(X.half.n, 'keyword or target', 'keywords and targets')} of ${staInt(X.half.of)} ${X.half.n === 1 ? 'takes' : 'take'} half of the ad spend. ${inHalf ? `${staInt(inHalf)} of them ${inHalf === 1 ? 'has' : 'have'} a change here` : 'None of them has a change here'}.`;
  el.innerHTML = '<div class="tdy-sec"><h3>Biggest keywords, one by one</h3><small>30 days, most money above target first</small></div>' + tdyLock()
    + `<div class="card tdj-card"><table class="tdj"><thead><tr><th scope="col">Keyword or target</th><th scope="col">ACoS</th><th scope="col"${tip('small')}>Small searches</th><th scope="col"${tip('bid')}>Bid now and new</th><th scope="col"${tip('above')}>Above target</th><th scope="col"><span class="tdj-sr">What to do</span></th></tr></thead>`
    + `<tbody>${rows.map(tdjRowHtml).join('')}</tbody></table>`
    + `<div class="tdy-more"><span>${staInt(rows.length)} of ${staInt(X.list.length)}${X.off ? ' · ' + mkShowBtn('st', X.off) : ''}</span>${left ? `<button type="button" class="tdy-link" data-tdj="more">Show ${staInt(Math.min(left, TJ.STEP))} more</button>` : rows.length > TJ.SHOW ? '<button type="button" class="tdy-link" data-tdj="less">Show fewer</button>' : ''}</div></div>`
    + (half ? `<p class="tdy-na">${half}</p>` : '');
  tdjBack();
}
// The focus stays on its line when the section is drawn anew: by a change of somebody else, by the count, or by the line's own button (which draws it up to
// three times: at once, with Today, and after the count). Only where nothing else has the focus meanwhile.
const TJ_HOLD = 5000;      // ms
const tdjLoose = () => !document.activeElement || document.activeElement === document.body;
function tdjHeld(el) {
  const b = document.activeElement, tr = b && b.closest && el.contains && el.contains(b) ? b.closest('tr[data-tdjk]') : null;
  if (tr) TJB.at = { k: tr.dataset.tdjk, act: b.dataset.tdj || '', t: Date.now() };
  else if (!tdjLoose()) TJB.at = null;
}
function tdjBack() { if (TJB.at && Date.now() - TJB.at.t < TJ_HOLD && tdjLoose()) tdjFocus(TJB.at.k, TJB.at.act); }
// On a button of a line: the one that was pressed, else its first. → whether there is one.
function tdjFocus(k, act) {
  try {
    const tr = [...$('tdyJobs').querySelectorAll('tr[data-tdjk]')].find(x => x.dataset.tdjk === k), on = ':not([disabled])';
    const b = tr && ((act && tr.querySelector(`[data-tdj="${act}"]${on}`)) || tr.querySelector('button' + on));
    if (!b) return false;
    b.focus({ preventScroll: true });
    return true;
  } catch (e) { return false; /* no focus in a test */ }
}

/* ---------- the buttons ---------- */
function tdjPress(b) {
  const act = b.dataset.tdj, j = TJB.on.find(x => x.k === b.dataset.k);
  if (act === 'more' || act === 'less') {
    const from = TJB.on.length;
    TJB.n = act === 'more' ? TJB.n + TJ.STEP : TJ.SHOW;
    tdjPaint();
    if (act === 'less') tdyFocus('[data-tdj="more"]'); else TJB.on.slice(from).some(x => tdjFocus(x.k));      // back on the link; on the first new line that has a button
    return;
  }
  if (act === 'list') { staRlOpen('all'); return; }
  if (!j || TJB.busy.has(j.k)) return;
  if (act === 'done') tdyDlgOpen(j.id, b, true, j);
  else if (act === 'snooze' || act === 'dismiss') mkAsk(act, [{ page: 'st', key: staMarkKey(j.g), brand: j.g.brand, label: `${tdjName(j.g)} · ${j.g.cn}` }], { from: b });
  else if (act === 'add') return tdjAdd(j);
}
// A copy of a line's change, to be saved: its own id, so that one taken back before keeps its own history.
const tdjItem = j => Object.assign({}, j.it, { id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at: Date.now(), trail: (j.it.trail || []).slice() });
// Into the bulk file at once: the line already shows the change, so no window comes first.
async function tdjAdd(j) {
  TJB.busy.add(j.k);
  tdjPaint();
  try {
    await ppchNeedPerson();      // (asked first on a shared login: somebody else can be quicker meanwhile)
    const it = tdjItem(j), nm = `“${tdjName(j.g).slice(0, 60)}”`;
    if (tdyFree([it]).length) pkMsg((await tdySave([it], j.id)) ? `${nm} clashes with a change already waiting: it is in the review list for you to pick.` : `${nm} added to the bulk file.`);
    else pkMsg(`${nm} was put on the review list, or marked as done, by somebody meanwhile.`);
  } catch (e) { pkMsg('Could not add it: ' + saveErrWhy(e), true); }
  TJB.busy.delete(j.k);
  if (tdjLoose()) TJB.at = { k: j.k, act: 'add', t: Date.now() };      // (its button was switched off while it was saved, so the focus is nowhere)
  STM = null;
  staRlBadge();
  tdjPaint();
  tdyAfterChange();
}
