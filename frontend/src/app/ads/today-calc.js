/* ================= ADS · TODAY, THE SUMS: the actions, their order and the money (23 Dec 2026, step 7 of the plan) =================
 * Pure: everything comes in, nothing is read or drawn here (tests/ads-today-test.js runs it without a page). The page is
 * ads/today.js.
 *
 * NO NEW RULE. Every action is a suggestion another page already makes, with that page's own rows:
 *   from the Overview's Recommendation (ads-health.js checks, the last 30 days): ads on products out of stock, ad spend above sales,
 *   campaigns above their brand's target ACoS, search terms and campaigns with no order, listings out of search, stock running low, campaigns
 *   with room to grow, paused ads that were selling;
 *   from Search Term Analysis (staModel): Competing paths and Worth scaling; from N-Gram Analysis: the Waste patterns; from
 *   Placement: the adjustments to lower and to raise (all three over the settled 30 days, every sale in).
 *
 * THE MONEY AT STAKE at the top is the Overview's own "Spend by Opportunity": what the Recommendation's waste suggestions name, each campaign
 * counted once — the largest of them in it (ADSH.stakeOf). The Consolidate, word and placement actions show their own money and
 * are left out of the sum: they look at the same spend again, over other days.
 *
 * THE ORDER. The money being lost first, the most of it on top; then what can grow, by the ad sales it has now; then the ones with
 * no money of their own. TDY_MAX actions at most.
 *
 * SNOOZED AND DISMISSED (ads-marks.js). A whole action is put away per brand: snoozed, it is gone until its day; dismissed, the rows it
 * had then are gone, and it comes back when it has new ones. A single suggestion put away on Search Term Analysis or Inventory
 * Guard also leaves the action it is part of. The count and the money are always those of the rows left.
 * Main functions: tdyRowsOf, tdyBuild, tdyStake, tdyBrief (the list as it is saved for the menu's count), tdyBriefLeft (less what was put away since). */

const TDY_MAX = 15;      // actions at most (the plan: "up to 15 actions")
const TDY_FIRST = 3;     // the ones shown as cards
const TDY_SHOW = 5;      // cards and rows shown before "Show n more"
// The kinds, in the words of the Overview's Actions at a Glance (chosen by Vishesh on 22 Dec 2026). One place, so step 11 can
// rename them here.
const TDY_GROUPS = [['down', 'Reduce / Pause'], ['up', 'Scale'], ['join', 'Consolidate']];

const tdyN = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many || one + 's'}`;
const tdyCpKey = r => r.brand + '|' + r.cid;
// Units on their way between Amazon's warehouses are not known: a SKU at 0 may not be out of stock.
const TDY_NOFC = 'FC transfer not known';
/* Each action: g its kind, w the word on its card, ic its picture, hot (a red edge: money going where nothing can come back), kind:
 * 'waste' money being lost · 'gain' ad sales it has now · 'plain' none; stake: part of the money at stake; t(n, X) its title, s its line,
 * tags(X) the reasons on its card ([words, 'bad' | '']), l what its money is; file: does it make changes for the bulk file; go: the
 * page to open. X = { rows, top, W: the ACoS range of the rows' brands in words, oos, … }. */
const TDY_KINDS = {
  oosSpend: { g: 'down', w: 'Pause', ic: 'pause', hot: 1, kind: 'waste', stake: 1, file: 1, t: n => `Ads on ${tdyN(n, 'out-of-stock SKU')}`, s: 'Still spending with no stock', l: 'spent in 30 days',
    tags: X => [['Stock 0', 'bad']].concat(X.fcNo ? [[TDY_NOFC, '']] : [], X.oos ? [[`Restock ${X.oos} first`, '']] : []), go: b => ['invguard', { box: 'oos', brand: b }] },
  tacos: { g: 'down', w: 'Reduce', ic: 'down', kind: 'waste', stake: 1, file: 1, t: n => `Bids on ${tdyN(n, 'product')}`, s: 'Ads cost more than the sales', l: 'above their sales, 4 weeks',
    tags: () => [['Ads cost more than sales', 'bad']], go: b => ['st', { view: 'burn', sub: 'target', brand: b }] },
  lower: { g: 'down', w: 'Reduce', ic: 'down', kind: 'waste', stake: 1, file: 1, t: n => `Bids on ${tdyN(n, 'campaign')}`, s: 'ACoS above the good range', l: 'above the range, 30 days',
    tags: X => [[`ACoS above ${X.W.top}`, 'bad'], [X.W.each ? `Target: ${X.W.each}` : `Good range ${X.W.range}`, '']], go: b => ['st', { view: 'burn', sub: 'target', brand: b }] },
  burn: { g: 'down', w: 'Reduce', ic: 'find', kind: 'waste', stake: 1, file: 1, t: n => `Check ${tdyN(n, 'search term')}`, s: 'No order in 30 days', l: 'spent in 30 days',
    tags: () => [['No order in 30 days', 'bad']], go: b => ['st', { view: 'burn', brand: b }] },
  pause: { g: 'down', w: 'Pause', ic: 'pause', hot: 1, kind: 'waste', stake: 1, file: 1, t: n => `Stop ${tdyN(n, 'campaign')}`, s: 'No sale in 30 days', l: 'spent in 30 days',
    tags: () => [['No sale in 30 days', 'bad']], go: b => ['camp', { brand: b }] },
  sup: { g: 'down', w: 'Fix listing', ic: 'fix', hot: 1, kind: 'waste', stake: 1, t: n => `Fix ${tdyN(n, 'listing')}`, s: 'Out of Amazon search, ads still spending', l: 'spent in 30 days',
    tags: () => [['Out of Amazon search', 'bad']], go: () => ['lerr', {}] },
  words: { g: 'down', w: 'Reduce', ic: 'word', kind: 'waste', file: 1, t: n => `Block ${tdyN(n, 'word')}`, s: 'Cost money across many searches', l: 'spent on them, 30 days',
    tags: () => [['Costly across many searches', 'bad']], go: b => ['ngram', { cls: 'waste', brand: b }] },
  plcDown: { g: 'down', w: 'Reduce', ic: 'down', kind: 'waste', file: 1, t: n => `Lower ${tdyN(n, 'placement')}`, s: 'Above break-even, or no order', l: 'above break-even, 30 days',
    tags: () => [['Above break-even', 'bad']], go: b => ['plc', { act: 'lower', brand: b }] },
  combine: { g: 'join', w: 'Consolidate', ic: 'join', kind: 'waste', file: 1, t: n => `Consolidate ${tdyN(n, 'search term')}`, s: 'One product bids on them more than once', l: 'overlap cost, 30 days',
    tags: X => [['Bid on more than once', 'bad']].concat(X.prov ? [[`No target ACoS for ${X.prov}`, '']] : []), go: b => ['st', { view: 'paths', brand: b }] },
  oos: { g: 'down', w: 'Restock', ic: 'box', kind: 'plain', t: n => `Restock ${tdyN(n, 'SKU')}`, s: 'Out of stock, and their ads were selling', l: 'ad sales in 30 days',
    tags: () => [['Stock 0', 'bad']], go: b => ['invguard', { box: 'oos', brand: b }] },
  low: { g: 'down', w: 'Restock', ic: 'box', kind: 'plain', t: n => `Send stock for ${tdyN(n, 'SKU')}`, s: 'Running out in under 15 days', l: '',
    tags: X => (X.top && X.top.days ? [[`${tdyN(X.top.days, 'day')} left`, 'bad']] : []), go: b => ['invguard', { box: 'low', brand: b }] },
  raise: { g: 'up', w: 'Scale', ic: 'up', kind: 'gain', file: 1, t: n => `Raise ${tdyN(n, 'campaign')}`, s: 'Room to grow, with stock in hand', l: 'ad sales in 30 days',
    tags: X => [[X.W.one ? `ACoS under ${X.W.low}` : 'Well under target ACoS', 'ok'], ['Stock in hand', '']], go: b => ['st', { view: 'scale', brand: b }] },
  scale: { g: 'up', w: 'Scale', ic: 'up', kind: 'gain', file: 1, t: n => `Scale ${tdyN(n, 'search term')}`, s: 'Selling under their target ACoS', l: 'ad sales in 30 days',
    tags: () => [['Under target ACoS', 'ok']], go: b => ['st', { view: 'scale', brand: b }] },
  plcUp: { g: 'up', w: 'Scale', ic: 'up', kind: 'gain', file: 1, t: n => `Raise ${tdyN(n, 'placement')}`, s: 'Well under their target ACoS', l: 'ad sales in 30 days',
    tags: () => [['Well under target ACoS', 'ok']], go: b => ['plc', { act: 'raise', brand: b }] },
  resume: { g: 'up', w: 'Scale', ic: 'play', kind: 'gain', t: n => `Turn ${tdyN(n, 'paused ad')} back on`, s: 'They were selling in range, with stock', l: 'ad sales in 30 days',
    tags: () => [['Was selling in range', 'ok'], ['Stock in hand', '']], go: b => ['st', { view: 'cp', brand: b }] },
};
const TDY_ORDER = Object.keys(TDY_KINDS);

/* ---------- a suggestion's rows, all in one shape ----------
 * { k: its key (what a dismissed action remembers), b: brand, v: its money, per: { 'brand|campaign': $ } for the money at stake, n: its
 * name, d: the row behind it, at: [[page, key]] the marks of the other pages that put it away too, days, parts: a row made of several
 * suggestions ([{ v, at }], Competing paths: its weaker paths) goes when all of them are put away } */
const TDY_ROW = {
  lower: r => ({ k: 'cp:' + tdyCpKey(r), v: r.over, per: { [tdyCpKey(r)]: r.over }, n: r.name || r.cid }),
  pause: r => ({ k: 'cp:' + tdyCpKey(r), v: r.sp, per: { [tdyCpKey(r)]: r.sp }, n: r.name || r.cid }),
  raise: r => ({ k: 'cp:' + tdyCpKey(r), v: r.s, n: r.name || r.cid }),
  burn: r => ({ k: `t:${r.brand}|${r.ag}|${r.lt}`, v: r.sp, per: { [tdyCpKey(r)]: r.sp }, n: r.t, at: [['st', `t:${r.brand}|${r.ag}|${r.lt}|down`]] }),
  oosSpend: r => ({ k: `sku:${r.brand}|${r.sku}`, v: r.sp, per: r.per, n: r.sku, at: [['ig', `${r.brand}|${String(r.a || '').toUpperCase()}|oos`]] }),
  sup: r => ({ k: `sku:${r.brand}|${r.sku}`, v: r.sp, per: r.per, n: r.sku }),
  oos: r => ({ k: `sku:${r.brand}|${r.sku}`, v: r.s, n: r.sku, at: [['ig', `${r.brand}|${String(r.a || '').toUpperCase()}|oos`]] }),
  low: r => ({ k: `sku:${r.brand}|${r.sku}`, v: 0, n: r.sku, days: r.days, at: [['ig', `${r.brand}|${String(r.a || '').toUpperCase()}|low`]] }),
  resume: r => ({ k: `ad:${r.brand}|${r.ag || r.cid}|${r.sku || r.a}`, v: r.s, n: r.sku || r.a }),
  tacos: r => {
    // the money above sales, shared over the product's campaigns by its 30-day spend in them (as the Recommendation does)
    const per = {}, tot = r.ks.reduce((t, k) => t + r.per[k], 0);
    if (tot > 0) r.ks.forEach(k => { per[k] = r.ex * r.per[k] / tot; }); else per['a|' + r.brand + '|' + r.a] = r.ex;
    return { k: `a:${r.brand}|${r.a}`, v: r.ex, per, n: r.a };
  },
};
// The Recommendation's suggestions (ads-health.js checks) as { id: rows }.
function tdyRowsOf(found) {
  const out = {};
  (found || []).forEach(f => {
    const mk = f.st === 'found' && TDY_ROW[f.id];
    if (mk) out[f.id] = (f.full || []).map(r => Object.assign({ b: r.brand, d: r, per: null, at: null }, mk(r)));
  });
  return out;
}

// The order of two actions: the money being lost, what can grow, the ones without money; the most first.
const tdyRank = (p, q, i, j) => { const r = k => ({ waste: 0, gain: 1, plain: 2 })[TDY_KINDS[k].kind]; return r(i) - r(j) || q.v - p.v || TDY_ORDER.indexOf(i) - TDY_ORDER.indexOf(j); };
// Each campaign counted once: the largest of the actions' money in it, added up (ads-health.js stakeOf over the rows left).
function tdyStake(acts) {
  const best = {};
  acts.filter(a => a.K.stake).forEach(a => {
    const per = {};
    a.rows.forEach(r => Object.entries(r.per || {}).forEach(([k, v]) => { if (v > 0) per[k] = (per[k] || 0) + v; }));
    Object.entries(per).forEach(([k, v]) => { if (!(best[k] >= v)) best[k] = v; });
  });
  return Object.values(best).reduce((t, v) => t + v, 0);
}

/** The page's list. R: { id: rows } (tdyRowsOf, and the other pages' rows in the same shape); o: { words(brands) → the ACoS range they are judged by, in words (atgWords, and each: "Ridhi 16%"), money: { id: rows
 *  → $ } for a kind whose rows overlap, mark(page, key) → the mark in force or null, hash(text) }.
 *  → { list: the actions to do, away: the ones put away ({ id, b, x: the mark, n }), stake } */
function tdyBuild(R, o) {
  const mark = o.mark || (() => null), hash = o.hash || String, list = [], away = [];
  TDY_ORDER.forEach(id => {
    // products out of stock are one action: with ads still spending on them, the ones to restock are said on that card
    if (id === 'oos' && (R.oosSpend || []).length) return;
    const K = TDY_KINDS[id];
    const put = at => (at || []).some(([p, k]) => mark(p, k));
    let rows = (R[id] || []).filter(r => !put(r.at)).map(r => {
      if (!r.parts) return r;
      const parts = r.parts.filter(p => !put(p.at));
      return parts.length === r.parts.length ? r : Object.assign({}, r, { parts, v: parts.reduce((t, p) => t + p.v, 0) });
    }).filter(r => !r.parts || r.parts.length);
    if (!rows.length) return;
    [...new Set(rows.map(r => r.b))].forEach(b => {
      const x = mark('today', b + '|' + id);
      if (!x) return;
      const mine = rows.filter(r => r.b === b), had = x[0] === 'dismiss' ? new Set(String(x[7] || '').split(',')) : null;
      const left = had ? mine.filter(r => !had.has(hash(r.k))) : [];
      if (left.length < mine.length) away.push({ id, b, K, x, n: mine.length - left.length, title: K.t(mine.length - left.length) });
      rows = rows.filter(r => r.b !== b || left.includes(r));
    });
    if (!rows.length) return;
    rows = rows.slice().sort((p, q) => (id === 'low' ? (p.days || 0) - (q.days || 0) : (q.v || 0) - (p.v || 0)));
    const brandsOf = rs => [...new Set(rs.map(r => r.b))], brands = brandsOf(rows);
    const line = rs => {
      const oos = (R.oos || []).slice().sort((p, q) => q.v - p.v)[0] || rs[0];
      const X = { rows: rs, top: rs[0], W: o.words(brandsOf(rs)), fcNo: rs.some(r => r.d && r.d.fcNo), oos: id === 'oosSpend' && oos ? oos.n : '', prov: rs.filter(r => r.prov).length };
      return { n: rs.length, v: o.money && o.money[id] ? o.money[id](rs) : rs.reduce((t, r) => t + (r.v || 0), 0), tags: K.tags(X) };
    };
    // by: an action of both brands, as it is for each of them alone (what is left of a kept list when one is put away)
    list.push(Object.assign({ id, K, g: K.g, rows, brands, title: K.t(rows.length), by: brands.length > 1 ? brands.map(b => Object.assign({ b }, line(rows.filter(r => r.b === b)))) : null }, line(rows)));
  });
  list.sort((p, q) => tdyRank(p, q, p.id, q.id));
  return { list: list.slice(0, TDY_MAX), away, stake: tdyStake(list) };
}

/* ---------- the list as it is kept for everybody (history/adstoday) ----------
 * Only what the page's first look and the menu's count need: per action i its id, n its count, v its money, b the brands in it,
 * t its tags; p, for one of both brands: [brand, n, v, t] of each alone. */
const tdyTagTxt = tags => tags.map(x => x.join('~')).join('|');
const tdyBrief = T => T.list.map(a => Object.assign({ i: a.id, n: a.n, v: Math.round(a.v), b: a.brands.join(','), t: tdyTagTxt(a.tags) }, a.by ? { p: a.by.map(y => [y.b, y.n, Math.round(y.v), tdyTagTxt(y.tags)]) } : null));
// The saved list, less what was put away since it was made: an action goes when every brand in it is; put away for one of two, what the
// other has in it is left.
function tdyBriefLeft(brief, at, mark) {
  let cut = false;
  const out = (brief || []).filter(x => x && TDY_KINDS[x.i]).map(x => {
    const bs = String(x.b || '').split(','), left = bs.filter(b => { const m = mark('today', b + '|' + x.i); return !(m && m[1] > at); });
    if (left.length === bs.length || !left.length) return left.length ? x : null;
    const y = left.length === 1 && Array.isArray(x.p) ? x.p.find(z => Array.isArray(z) && z[0] === left[0]) : null;
    if (!y || !(y[1] > 0) || !Number.isFinite(y[2])) return x;      // (a list from before the two were kept apart)
    cut = true;
    return { i: x.i, n: y[1], v: y[2], b: y[0], t: String(y[3] || '') };
  }).filter(Boolean);
  return cut ? out.sort((p, q) => tdyRank(p, q, p.i, q.i)) : out;
}
// The money at stake of a saved list, less what was put away: not known (0, so the headline leaves it out) once one of the actions it adds up
// was, since it counts each campaign once over all of them.
const tdyStakeLeft = (kept, mark) => ((kept.list || []).some(x => x && TDY_KINDS[x.i] && TDY_KINDS[x.i].stake && String(x.b || '').split(',').some(b => { const m = mark('today', b + '|' + x.i); return !!m && m[1] > kept.when; })) ? 0 : kept.stake);
