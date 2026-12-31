/* ================= ADS · THE KINDS OF CHANGE A CAMPAIGN'S OWN SETTINGS NEED (30 Dec 2026; vishesh: "give more flexibility to edit and take action in campaigns via Sellora") =================
 * Screen: none of its own. Advertising › Campaigns makes these changes (ads/campaigns-edit.js, ads/campaigns-panel.js); the review list, the bulk file, its undo and PPC History show them.
 * Until now a review item could pause a campaign, change a keyword's bid or a placement; it could not say "this campaign's daily budget" or "this ad group's default bid". Four kinds more:
 *   budget   a campaign's daily budget                      x.budget  { from, to }   dollars
 *   strat    how Amazon may move the campaign's bids        x.strat   { from, to }   Amazon's words: LEGACY_FOR_SALES · AUTO_FOR_SALES · MANUAL
 *   agbid    an ad group's default bid                      x.agbid   { from, to }   dollars
 *   agstate  an ad group on or paused                       x.agstate { from, to }   ENABLED · PAUSED
 * search-terms.js asks here (staMoreKind) in each of the places that treats a kind of its own: the name, now → after, a new value typed in the review list, the bulk file's row and the row
 * that puts it back, whether Amazon's record shows it, and what it touches (two changes of one thing clash). A campaign's row is written by staCampRow only, so it always has the campaign's
 * portfolio and end date, or there is no row and it says why.
 * NOTHING HERE REACHES AMAZON, and there is no call for it either: once Apply opens, a change of these kinds is left alone by it until its call is written and tried (staApiCall: null).
 * Main names: CMK, cmkItem, CMK_STRAT. Test: tests/sellora-campaigns-panel-test.js. */

const CMK_STRAT = { LEGACY_FOR_SALES: 'Down only', AUTO_FOR_SALES: 'Up and down', MANUAL: 'Fixed bids' };
const cmkUsd = v => (v > 0 ? staMoney(v) : '—');
const cmkStrat = s => CMK_STRAT[s] || String(s || '—');
const cmkSt = s => (s === 'PAUSED' ? 'Paused' : 'Enabled');
const cmkNear = (a, b) => a != null && Math.abs(Number(a) - Number(b)) < 0.005;
// What Amazon's record holds of the campaign or the ad group behind a change now: a value, or null.
const cmkCp = (x, E, i) => { const c = E && E.cp && E.cp[x.cid]; return c && c[i] != null && c[i] !== '' ? c[i] : null; };
const cmkAg = (x, E, i) => { const g = E && E.ag && E.ag[x.ag]; return g && g[i] != null && g[i] !== '' ? g[i] : null; };
// An ad group's row in the bulk file.
const cmkAgRow = (x, cols) => (!x.cid || !x.ag ? { skip: 'No ad-group ID on record.' }
  : { row: Object.assign({ 'Product': 'Sponsored Products', 'Entity': 'Ad Group', 'Operation': 'Update', 'Campaign ID': x.cid, 'Ad Group ID': x.ag }, cols) });
// A sum of money moved by hand in Amazon to another value than Sellora's: that is the change too, with the value that Amazon shows (as a bid's: search-terms.js staHandSeen).
const cmkMoved = (k, v, now, what) => (now != null && v.from > 0 && (v.to > v.from ? now > v.from + 0.004 : now < v.from - 0.004)
  ? { asked: { [k]: v, what: what.was }, [k]: { from: v.from, to: Number(now) }, what: what.now(v.from, Number(now)) } : null);
const cmkSay = { budget: (f, t) => `Daily budget ${cmkUsd(f)} → ${cmkUsd(t)}`, agbid: (f, t) => `Default bid ${cmkUsd(f)} → ${cmkUsd(t)}`, strat: (f, t) => `Bidding ${cmkStrat(f)} → ${cmkStrat(t)}` };
/** Per kind: ok(x) has it its values · name(x) · change(x) { now, to, sub, edit } · patch(x, v): a value typed in the review list · row(x) / back(x): the bulk file's row, and the one that puts it back
 *  · seen(x, E): Amazon's record shows it · hand(x, E, read): the same for one done by hand in Amazon (read: the record is newer than the change) · set / live / stop: what it touches (staRlTouch). */
const CMK = {
  budget: {
    ok: x => !!x.budget && x.budget.to > 0,
    name: x => (x.budget.from > 0 && x.budget.to < x.budget.from ? 'Lower budget' : 'Raise budget'),
    change: x => ({ now: cmkUsd(x.budget.from), to: cmkUsd(x.budget.to), sub: 'daily budget of the campaign', edit: { val: x.budget.to, min: 1, max: 10000, step: 0.01, unit: '$', what: 'Daily budget' } }),
    patch: (x, v) => ({ budget: { from: x.budget.from, to: v }, what: cmkSay.budget(x.budget.from, v) }),
    row: x => staCampRow(x.brand, x.cid, '', { cols: { 'Daily Budget': x.budget.to }, say: 'change its budget' }),
    back: x => (x.budget.from > 0 ? staCampRow(x.brand, x.cid, '', { cols: { 'Daily Budget': x.budget.from }, say: 'put its budget back' }) : { skip: 'the old budget is not on record' }),
    seen: (x, E) => cmkNear(cmkCp(x, E, 2), x.budget.to),
    hand: (x, E, read) => (cmkNear(cmkCp(x, E, 2), x.budget.to) ? {} : read ? cmkMoved('budget', x.budget, cmkCp(x, E, 2), { was: x.what || '', now: cmkSay.budget }) : null),
    set: x => (x.cid ? `b|${x.brand || ''}|${x.cid}` : ''),
    nums: x => ({ bf: x.budget.from, bt: x.budget.to }), hist: 'budget',
  },
  strat: {
    ok: x => !!x.strat && !!x.strat.to,
    name: () => 'Change bidding',
    change: x => ({ now: cmkStrat(x.strat.from), to: cmkStrat(x.strat.to), sub: 'how Amazon may move the campaign\'s bids' }),
    row: x => (STA_STRATEGY_BULK[x.strat.to] ? staCampRow(x.brand, x.cid, '', { cols: { 'Bidding Strategy': STA_STRATEGY_BULK[x.strat.to] }, say: 'change its bidding' }) : { skip: 'Amazon\'s bulk sheet has no word for this kind of bidding.' }),
    back: x => (STA_STRATEGY_BULK[x.strat.from] ? staCampRow(x.brand, x.cid, '', { cols: { 'Bidding Strategy': STA_STRATEGY_BULK[x.strat.from] }, say: 'put its bidding back' }) : { skip: 'the old bidding is not on record' }),
    seen: (x, E) => cmkCp(x, E, 3) === x.strat.to,
    hand: (x, E) => (cmkCp(x, E, 3) === x.strat.to ? {} : null),
    set: x => (x.cid ? `s|${x.brand || ''}|${x.cid}` : ''), hist: 'camp',
  },
  agbid: {
    ok: x => !!x.agbid && x.agbid.to > 0,
    name: x => (x.agbid.from > 0 && x.agbid.to < x.agbid.from ? 'Lower default bid' : 'Raise default bid'),
    change: x => ({ now: cmkUsd(x.agbid.from), to: cmkUsd(x.agbid.to), sub: 'default bid of the ad group', edit: { val: x.agbid.to, min: 0.02, max: 1000, step: 0.01, unit: '$', what: 'Default bid' } }),
    patch: (x, v) => ({ agbid: { from: x.agbid.from, to: v }, what: cmkSay.agbid(x.agbid.from, v) }),
    row: x => cmkAgRow(x, { 'Ad Group Default Bid': x.agbid.to }),
    back: x => (x.agbid.from > 0 ? cmkAgRow(x, { 'Ad Group Default Bid': x.agbid.from }) : { skip: 'the old default bid is not on record' }),
    seen: (x, E) => cmkNear(cmkAg(x, E, 2), x.agbid.to),
    hand: (x, E, read) => (cmkNear(cmkAg(x, E, 2), x.agbid.to) ? {} : read ? cmkMoved('agbid', x.agbid, cmkAg(x, E, 2), { was: x.what || '', now: cmkSay.agbid }) : null),
    set: x => (x.ag ? `d|${x.brand || ''}|${x.ag}` : ''), up: x => x.agbid.to > (x.agbid.from || 0),
    nums: x => ({ bf: x.agbid.from, bt: x.agbid.to }), hist: 'bid',
  },
  agstate: {
    ok: x => !!x.agstate && !!x.agstate.to,
    name: x => (x.agstate.to === 'PAUSED' ? 'Pause ad group' : 'Turn on ad group'),
    change: x => ({ now: cmkSt(x.agstate.from), to: cmkSt(x.agstate.to), sub: 'ad group' }),
    row: x => cmkAgRow(x, { 'State': x.agstate.to === 'PAUSED' ? 'paused' : 'enabled' }),
    back: x => cmkAgRow(x, { 'State': x.agstate.to === 'PAUSED' ? 'enabled' : 'paused' }),
    seen: (x, E) => String(cmkAg(x, E, 3) || '').toUpperCase() === x.agstate.to,
    hand: (x, E) => (String(cmkAg(x, E, 3) || '').toUpperCase() === x.agstate.to ? {} : null),
    set: x => (x.ag ? `g|${x.brand || ''}|${x.ag}` : ''), stop: x => (x.agstate.to === 'PAUSED' ? `ag|${x.brand || ''}|${x.ag}` : ''), up: x => x.agstate.to !== 'PAUSED', upCp: 1,
    hist: 'state',
  },
};
/** A review item of one of these kinds. r: { b, cid, ag, cn, agn }; from, to: the values; o: { why, ev, reason }. */
function cmkItem(kind, r, from, to, o) {
  const x = { id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), v: 2, brand: r.b, kind, reason: o.reason || 'camp', key: `${kind}|${r.b}|${r.ag || r.cid}`, pathKey: '',
    term: '', target: r.ag ? r.agn || '' : r.cn || '', kw: '', mt: '', kid: '', cid: r.cid || '', ag: r.ag || '', cn: r.cn || '', agn: r.agn || '', [kind]: { from: from == null ? null : from, to },
    why: o.why || '', status: 'review', by: staWho(ME.email), byEmail: ME.email || '', at: Date.now(), trail: [ppchEvent('added', { reason: o.reason || 'camp' })] };
  if (o.ev) x.ev = o.ev;
  x.what = kind === 'agstate' ? CMK.agstate.name(x) : cmkSay[kind](from, to);
  return x;
}
