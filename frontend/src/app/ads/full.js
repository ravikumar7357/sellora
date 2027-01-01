/* ================= ADS · CAMPAIGN BUILDER, FULL: a campaign set by hand (31 Dec 2026) =================
 * The second way of the Build tab (ads/builder.js: CB.way 'full'; the first, Quick, is the four goals). One page with every choice of Amazon's own form, in Amazon's names and order, for people who
 * launch at Amazon: settings, ad group and products, keywords, bidding; beside them what is still to fill in, what to look at, what the file holds, and the buttons.
 * The maths: ads/full-calc.js. The file, and what Amazon would refuse: ads/launch-file.js.
 *
 * WHAT A PERSON TYPES STAYS AS IT IS: no figure of a day changes it. It is kept in this browser as it is typed (fuKeep), so a closed page loses nothing, and by "Save draft" for the whole team
 * (the shared review list, status 'draft', as Quick's). Red points stop the file, yellow ones do not, and whoever approves the launch reads them too (its why).
 * IT STARTS FROM something that is there, too: a copy of a campaign at Amazon ("Copy a campaign", fuCopyIn: beside what is on screen), of one launched here, or Quick's build ("Open these in Full":
 * fuQuickIn, which leaves Quick as it is). A build may hold several campaigns (fuCampsHtml); they go out in one file.
 * AMAZON'S SUGGESTED BIDS (fuAskBids) are asked only when somebody presses the button: a question to Amazon through new Sellora's backend (?route=ads:bids, backend ask-amazon.ts). They stand
 * beside the bids; no bid changes until "Use" is pressed, and then the old ones can be put back.
 * CATEGORIES to target are picked from those Amazon suggests for the products of the ad group (fuAskCats, ?route=ads:cats), asked on a press too: the file needs Amazon's number of a category.
 * NOTHING GOES TO AMAZON FROM HERE: "Send to review" and "Download bulk file" are the builder's own (cbDo).
 *
 * THE ORDER OF THE PARTS IS ONE LIST (FU_PARTS): Amazon's form may have another one; to change it, change the list.
 * On a phone one part is open at a time, a line at the bottom says what it costs and leads to the checks, and a bid opens from below.
 * Main functions: fuDraw (the page), fuBuild (what is on screen, worked out), fuClick / fuChange / fuInput / fuKey (its controls, called by cbWire), fuJob (the launch for cbDo), fuDraftSave, fuDraftOpen, fuOffer. */

// ed: the bid that is open { k: 'kw' (keyword i, match type m) | 'pg' (product i) | 'ct' (category i) | 'au' (automatic group m), v (what is typed) }; pick: 'find' | 'list' | '' how products are looked for; q, fam: the search, the product whose sizes are listed; say: what the last add did;
// all, allp: every keyword, every product shown; rows: the file's rows shown; part: the part open on a phone; from: when what is on screen was typed, when it came from this browser's copy; saved: { t, team }
// the last save; on: the form is on screen (not a question, nor what was sent); gsure: "Remove this ad group" was pressed once; list: the pasted list that is open (its text); px: a new product target is "expanded"; nw: whose negatives are on screen, the campaign's 'c' or the ad group's 'g'; nmt: the
// match type a new negative gets; press, late: a button of the mouse is down, the page waits to be drawn (fuLate); sure: "Start again" was pressed once; ask: the draft that waits while an unsaved campaign is on screen, or 'next': next waits, { brand, camps, note, go: what it is, in words }.
// ct: product targeting is on Categories; cats: the categories Amazon suggests { key (fuCatKey), busy, err, l: [{ id, t, path, n }] or null (not asked) }.
// amz: Amazon's suggested bids { key: what they were asked for (fuAmzKey), busy, err, m: Map 'exact|word' → [low, middle, high] or null (none), was: the bids before "Use them all", wasG: of which ad group }.
// cop: "Copy a campaign" is open, cq: its search; note: what was copied and what not { t, s }; csure: "Remove this campaign" was pressed once.
const FU = { ed: null, pick: '', q: '', fam: '', say: null, all: false, allp: false, rows: false, part: 'set', from: 0, saved: null, sure: false, ask: '', pts: false, gsure: false, list: null, px: false, nw: 'c', nmt: 'negativePhrase', on: false, press: false, late: false, cop: false, cq: '', note: null, csure: false, next: null, amz: null, ct: false, cats: null, t: 0 };
const FU_LS = 'cbFull';
const FU_SHOW = 100;     // keywords listed before "Show all"
// (a window made narrow or a phone turned: the parts are drawn for it: fuPress)
const fuPhone = () => { try { return !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches); } catch (e) { return false; } };

/* ---------- kept in this browser, as it is typed ---------- */
function fuKept() {
  try {
    const d = JSON.parse(localStorage.getItem(FU_LS) || 'null'), F = d && d.me === String(ME.email || '') ? fuUnpack(d.f) : null;
    return F && fuHeld(F) ? { at: Number(d.at) || 0, F: Object.assign(F, { id: String(d.id || ''), up: Number(d.up) || 0, at: Number(d.at) || 0 }) } : null;
  } catch (e) { return null; }
}
const fuForget = () => { clearTimeout(FU.t); try { localStorage.removeItem(FU_LS); } catch (e) { /* nothing is kept then */ } };
function fuKeepNow() {
  const F = CB.f;
  clearTimeout(FU.t);
  if (!F || !fuHeld(F)) return;
  try { localStorage.setItem(FU_LS, JSON.stringify({ me: String(ME.email || ''), at: F.at, id: F.id, up: F.up, f: fuPack(F) })); FU.saved = { t: F.at, team: false }; } catch (e) { FU.saved = null; }
}
// Something was changed: kept a moment later.
function fuTouch() { const F = CB.f; F.at = Date.now(); FU.sure = false; clearTimeout(FU.t); FU.t = setTimeout(fuKeepNow, 500); }
window.addEventListener('pagehide', () => { if (CB.f && CB.f.at && FU.saved && FU.saved.t < CB.f.at) fuKeepNow(); });

/* ---------- what is on screen ---------- */
const fuBrands = () => (CB.brand === 'ALL' ? adBrands() : [CB.brand]);
function fuFresh(b) { const s = igSet(b); return fuNew(b, s.bid, s.budget); }
function fuPut(F, from) {
  CB.f = F;
  ['#fuKw', '#fuTxt', '#fuNeg', '#fuNegA', '#fuPg'].forEach(s => { const el = $('cbBody').querySelector(s); if (el) el.value = ''; });
  Object.assign(FU, { ed: null, pick: '', q: '', fam: '', say: null, all: false, allp: false, rows: false, part: 'set', from: from || 0, sure: false, gsure: false, list: null, ask: '', next: null, cop: false, cq: '', note: null, csure: false, pts: false, saved: from ? { t: from, team: false } : null });
  if (F) staPfLoad();
}
// Full opens: on what this browser kept (of another brand than the one in the bar: fuDraw asks), else on an empty form. Both brands on screen: which one is asked (fuBrandHtml).
function fuBegin() {
  if (CB.f && adBrands().includes(CB.f.brand)) return;
  const bs = fuBrands(), had = fuKept();
  if (had && adBrands().includes(had.F.brand)) fuPut(had.F, fuSafe(had.F) ? 0 : had.at); else fuPut(bs.length === 1 ? fuFresh(bs[0]) : null);
}
// What each word did in the days on screen: Map brand|key → { o, c, sp, s }. (The builder's own words are only those that sold.)
function fuTerms(M) {
  if (M.terms) return M.terms;
  const m = M.terms = new Map();
  M.S.rows.forEach(r => { if (r.asin || r.bad || !(r.tk || r.tl)) return; const k = r.brand + '|' + (r.tk || r.tl); cbSum(m.get(k) || m.set(k, cbZero()).get(k), r); });
  return m;
}
const fuFig = (M, b, t) => fuTerms(M).get(b + '|' + staWordKey(t)) || null;
// The parent of an ASIN.
const fuPk = (b, a) => { const pm = (ST.ag[b] || {}).parent || {}, r = ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).find(x => String(x.asin || '').toUpperCase() === a); return pm[a] || (r && String(r.parent || '').toUpperCase()) || a; };
/** The build on screen, worked out: { F, c, g, b, M, pk, prod, L (its launch), sizes: Map SKU → size, faults, points, rows, cost, start, names, ok }. */
function fuBuild() {
  const F = CB.f, M = cbListings(cbModel()), b = F.brand, c = fuC(F), g = fuG(F), names = M.names[b] || new Set(), start = lnfStart('');
  // the product a campaign is for: its first one
  const of = l => { const p = l.flatMap(x => x.groups.flatMap(y => y.prods))[0]; return p ? fuPk(b, p.asin) : ''; }, pk = of(F.camps), prod = pk ? cbName(M, b, pk) : '', mine = of([c]) || pk, own = x => of([x]);
  cbPace();
  const age = cbStockAge(b), sizes = new Map();
  F.camps.forEach(x => x.groups.forEach(y => y.prods.forEach(p => { if (!sizes.has(p.sku)) sizes.set(p.sku, cbSizeOf(b, p.asin, p.sku, age)); })));
  const used = new Set(names);
  F.camps.forEach(x => { if (lnfTyped(x.n)) used.add(lnfLow(x.n)); });
  const L = fuLaunch(F, { prod, pk, name: x => (own(x) ? lnfName(cbName(M, b, own(x)), own(x), x.auto ? 'Auto' : 'Manual', '', used) : '') }), faults = lnfFaults(L, names), R = faults.length ? { rows: [] } : lnfRows(L);
  const P = ((ST.pf || {}).d || {})[b], pfOk = P && P.pf && staPfOk(P) ? id => !!P.pf[id] : null;
  const points = fuPoints(F, { faults, running: M.run[b], taken: M.taken, sizes, stockOld: age == null || age > CBC.STOCK_DAYS, rows: (R.rows || []).length, start, pfOk, many: F.camps.length > 1 ? L.camps.map(x => x.n) : null });
  const like = mine ? cbLike(M, b, mine) : () => false;
  return { F, c, g, b, M, pk, prod, L, sizes, faults, points, rows: R.rows || [], cost: fuCost(M.S.tgAll, b, like), costA: c.auto ? fuCostAuto(M.S.tgAll, b, like) : null, start, names, P, pfOk, ok: !points.some(p => p.tone === 'todo' || p.tone === 'bad') };
}

/* ---------- drawing ---------- */
const FU_PARTS = ['set', 'ag', 'tgt', 'neg', 'bid'];
const FU_TITLE = { set: 'Settings', ag: 'Ad group and products', tgt: 'Keyword targeting', neg: 'Negative targeting', bid: 'Campaign bidding strategy' };
const fuS = (n, one) => cbS(n, one);
const fuSeg = (attr, list, now, label, cls) => `<div class="seg${cls ? ' ' + cls : ''}" role="group" aria-label="${label}">${list.map(([k, t]) => `<button type="button" class="segbtn${now === k ? ' on' : ''}" ${attr}="${k}" aria-pressed="${now === k}">${t}</button>`).join('')}</div>`;
const fuIn = (f, v, o) => `<input type="${o && o.type ? o.type : 'text'}" data-fu="${f}" value="${cbEsc(v)}" autocomplete="off"${o && o.at ? ' ' + o.at : ''}>`;
const fuCash = (f, v, at) => `<span class="cb-inb"><i>$</i>${fuIn(f, v > 0 ? v.toFixed(2) : '', { at: 'inputmode="decimal"' + (at ? ' ' + at : '') })}</span>`;
const fuLab = (t, inner, cls, tip) => `<label class="cb-in${cls ? ' ' + cls : ''}"${tip ? ` title="${cbEsc(tip)}"` : ''}><span>${t}</span>${inner}</label>`;
/** One part of the page. On a phone only the open one shows what is in it; the others say it in a line (say), in amber when there is something to look at (look). */
function fuPart(k, body, o) {
  const n = FU_PARTS.indexOf(k) + 1, phone = fuPhone(), open = !phone || FU.part === k, h = `<i>${n}</i><span>${o.t || FU_TITLE[k]}${open ? (o.sub ? ` <small>${o.sub}</small>` : '') : `<small class="${o.look ? 'cb-over' : ''}">${o.say || ''}</small>`}</span>`;
  return `<section class="fu-part${open ? ' is-open' : ''}" data-fusec="${k}"><div class="fu-h"><h3 class="cb-h">${phone ? `<button type="button" class="fu-hb" data-fupart="${k}" aria-expanded="${open}">${h}</button>` : h}</h3>${open && o.side ? o.side : ''}</div>${open ? body : ''}</section>`;
}
function fuSetHtml(X) {
  const { c, P, pfOk, start, L, F } = X, n = lnfTyped(c.n) || L.camps[F.ci || 0].n, list = pfOk ? Object.entries(P.pf).sort((p, q) => (staLow(p[1]) < staLow(q[1]) ? -1 : 1)) : [];
  const pf = pfOk ? `<select data-fu="pf"><option value="">No portfolio</option>${list.map(([id, t]) => `<option value="${cbEsc(id)}"${c.pf === id ? ' selected' : ''}>${cbEsc(t)}</option>`).join('')}${c.pf && !pfOk(c.pf) ? `<option value="${cbEsc(c.pf)}" selected>Not in Amazon's list</option>` : ''}</select>`
    : '<select data-fu="pf" disabled><option>Not read yet</option></select>';
  const body = `<div class="fu-row">${fuLab('Campaign name', fuIn('n', n, { at: `maxlength="${LNF.NAME_MAX}" placeholder="Type a name"` }), 'fu-wide')}`
    + fuLab('Portfolio', pf, 'fu-pf', pfOk ? '' : 'Sellora reads your portfolios from Amazon with a job that is not switched on yet, or not run today. The campaign goes in none; you can move it at Amazon.')
    + fuLab('Start date', fuIn('start', c.start > start ? c.start : start, { type: 'date', at: `min="${start}"` }), '', 'Amazon counts days in US Pacific time, so the first day possible is tomorrow there')
    + fuLab('End date', fuIn('end', c.end, { type: 'date', at: `min="${start}"` }), '', 'Empty: it runs until you stop it')
    + `${fuLab('Daily budget', fuCash('bud', c.bud))}</div><div class="fu-row"><div class="cb-in"><span>Targeting</span>${fuSeg('data-fuauto', [['1', 'Automatic targeting'], ['', 'Manual targeting']], c.auto ? '1' : '', 'Targeting')}</div></div>`
    + (pfOk ? '' : '<p class="cb-dim">Portfolios are not read yet, so the campaign goes in none. You can move it at Amazon.</p>');
  return fuPart('set', body, { sub: CB.brand === 'ALL' ? staBrandName(X.b) : '', side: `<span class="fu-side">${F.camps.length > 1 ? `<button type="button" class="sta-linkbtn${FU.csure ? ' lnd-sure' : ''}" data-fucgone="1">${FU.csure ? 'Yes, remove it' : 'Remove this campaign'}</button>` : ''}${fuSeg('data-fustate', [['paused', 'Paused'], ['enabled', 'Enabled']], c.state, 'At Amazon it starts')}</span>`, say: `${c.auto ? 'Automatic' : 'Manual'}, ${staMoney(c.bud)} a day, ${c.state === 'enabled' ? 'enabled' : 'paused'}` });
}
// A size in stock, in words; low: under the days a new campaign should have.
const fuStock = x => ({ t: x.days == null ? (x.units == null ? 'Stock not known' : `${staInt(x.units)} units`) : fuS(x.days, 'day') + ' of stock', low: x.days != null && x.days < CBC.COVER });
const fuShop = x => (x.shop === 'ok' || x.shop === 'unk' ? '' : LR_SHOP_WORD[x.shop]);
/** The campaigns of the build, over all its parts: which one is on screen, those with something to fill in or mend marked, and "Create another campaign". */
function fuCampsHtml(X) {
  const { F, L, points } = X, ci = Math.min(F.ci || 0, F.camps.length - 1), names = L.camps.map(x => x.n || 'No name'), short = fuShort(names), n = c => (c.auto ? 'automatic' : (k => fuS(k, c.groups.some(g => g.pt) ? 'target' : 'keyword'))(c.groups.reduce((t, g) => t + fuOnes(g).length + fuTgN(g), 0)));
  const bad = i => points.filter(p => p.c === i && (p.tone === 'todo' || p.tone === 'bad')).length;
  return `<div class="fu-tabs fu-camps" role="group" aria-label="Campaigns">${F.camps.length < 2 ? '' : `<span class="cb-dim">${F.camps.length} campaigns, one file:</span>` + F.camps.map((c, i) => `<button type="button" class="fu-tab${i === ci ? ' on' : ''}${bad(i) ? ' is-bad' : ''}" data-fuci="${i}" aria-pressed="${i === ci}" title="${cbEsc(names[i])}${bad(i) ? `: ${bad(i)} to fill in or mend` : ''}"><b>${cbEsc(short[i])}</b> <small>${n(c)}</small></button>`).join('')}<button type="button" class="sta-linkbtn" data-funewc="1">+ Create another campaign</button></div>`;
}
/** The ad groups of the campaign, over the two parts that belong to one: which one is on screen, and "Create another ad group". */
function fuTabsHtml(X) {
  const { c, F } = X, gi = Math.min(F.gi || 0, c.groups.length - 1), n = g => (c.auto ? fuS(g.prods.length, 'product') : fuS(fuOnes(g).length + fuTgN(g), g.pt ? 'target' : 'keyword'));
  return `<div class="fu-tabs" role="group" aria-label="Ad groups">${c.groups.length < 2 ? '' : c.groups.map((g, i) => `<button type="button" class="fu-tab${i === gi ? ' on' : ''}" data-fugi="${i}" aria-pressed="${i === gi}"><b>${cbEsc(lnfTyped(g.n) || 'No name')}</b> <small>${n(g)}</small></button>`).join('')}<button type="button" class="sta-linkbtn" data-funew="1">+ Create another ad group</button></div>`;
}
function fuAgHtml(X) {
  const { g, b, M, sizes } = X, all = FU.allp || g.prods.length <= 12 ? g.prods : g.prods.slice(0, 11);
  const chip = p => { const x = sizes.get(p.sku), s = fuStock(x), off = fuShop(x), pk = fuPk(b, p.asin), t = `${cbName(M, b, pk)} · ${p.sku} · ${p.asin}`;
    return `<li class="fu-chip${s.low || off ? ' is-low' : ''}" title="${cbEsc(t)}">${adsKit(() => pxPic([p.asin, pk], x.name, true)) || ''}<span><b>${cbEsc(x.name)}</b><small class="${s.low || off ? 'cb-over' : ''}">${off ? cbEsc(off) : s.t}</small></span><button type="button" class="cb-x" data-fudrop="${cbEsc(p.sku)}" aria-label="Take out ${cbEsc(x.name)}">${cbIc('no')}</button></li>`; };
  const how = `<span class="fu-links"><button type="button" class="sta-linkbtn" data-fupick="find" aria-expanded="${FU.pick === 'find'}">Search</button><button type="button" class="sta-linkbtn" data-fupick="list" aria-expanded="${FU.pick === 'list'}">Enter list</button></span>`;
  const body = `<div class="fu-row">${fuLab('Ad group name', fuIn('gn', g.n, { at: `maxlength="${LNF.GROUP_MAX}"` }), 'fu-mid')}${fuLab('Default bid', fuCash('gbid', g.bid))}<p class="cb-dim fu-by">For every ${X.c.auto ? 'group' : g.pt ? 'target' : 'keyword'} without a bid of its own</p></div>`
    + `<div class="fu-ph"><b>Products</b> <span class="cb-dim">${g.prods.length ? `${g.prods.length} picked` : 'What the ad shows'}</span>${how}</div>`
    + '<!--same-->' + (g.prods.length ? `<ul class="fu-chips">${all.map(chip).join('')}${all.length < g.prods.length ? `<li><button type="button" class="ghost" data-fuallp="1">Show all ${g.prods.length}</button></li>` : ''}</ul>` : '')
    + (FU.pick === 'list' ? fuListHtml() : FU.pick === 'find' || !g.prods.length ? `<div id="fuFind">${fuFindHtml(X)}</div>` : '');
  const low = g.prods.filter(p => { const x = sizes.get(p.sku); return fuStock(x).low || fuShop(x); }).length, more = X.c.groups.length > 1, sec = X.c.groups.find(x => x !== g && x.prods.length);
  const side = more ? `<button type="button" class="sta-linkbtn${FU.gsure ? ' lnd-sure' : ''}" data-fugone="1">${FU.gsure ? 'Yes, remove it' : 'Remove this ad group'}</button>` : '';
  return fuPart('ag', body.replace('<!--same-->', !g.prods.length && sec ? `<button type="button" class="ghost fu-same" data-fusame="1">Same products as ${cbEsc(lnfTyped(sec.n) || 'the other ad group')}</button>` : ''), { side, say: `${cbEsc(g.n)}, ${g.prods.length ? fuS(g.prods.length, 'product') : 'no product yet'}${low ? `, ${low} to look at` : ''}`, look: low || !g.prods.length });
}
// Every product of the brand that Sellora knows, the best sellers first, with the text it is found by. Once a model.
function fuFams(M, b) {
  M.fuIx = M.fuIx || {};
  if (M.fuIx[b] && M.fuIx[b].listed === M.listed) return M.fuIx[b].l;
  const l = [];
  M.fam.forEach((as, k) => {
    if (!k.startsWith(b + '|')) return;
    const pk = k.slice(b.length + 1), one = a => staLow([a, staTitle(a)].concat([...(M.skus.get(b + '|' + a) || [])]).join(' ')), sz = [...as].filter(a => cbSkuOf(M, b, a)).map(a => ({ a, per: cbPer(a), text: one(a) })).sort((p, q) => q.per - p.per || (p.a < q.a ? -1 : 1));
    if (sz.length) l.push({ pk, name: cbName(M, b, pk), sz, per: sz.reduce((t, x) => t + x.per, 0), text: staLow([pk, cbName(M, b, pk)].join(' ')) });
  });
  l.sort((p, q) => q.per - p.per || (p.pk < q.pk ? -1 : 1));
  M.fuIx[b] = { listed: M.listed, l };
  return l;
}
/** The products a search finds: [{ pk, name, sz: [the sizes that fit], all: how many sizes it has }]. Every word typed must be in the product's name or in the size's title, SKU or ASIN. */
function fuSearch(M, b, q) {
  const words = staLow(q).split(/\s+/).filter(Boolean), out = [];
  fuFams(M, b).forEach(f => { const sz = f.sz.filter(x => words.every(w => f.text.includes(w) || x.text.includes(w))); if (sz.length) out.push({ pk: f.pk, name: f.name, sz, all: f.sz.length }); });
  return out;
}
const FU_FAMS = 6;
function fuFindHtml(X) {
  const { M, b, g } = X, wait = !staTitlesIn(), l = wait ? [] : fuSearch(M, b, FU.q), has = new Set(g.prods.map(p => p.asin)), age = cbStockAge(b);
  const size = a => { const x = cbSizeOf(b, a, cbSkuOf(M, b, a), age), s = fuStock(x), off = fuShop(x), on = has.has(a); return `<li><span><b>${cbEsc(x.name)}</b><small>${cbEsc(x.sku)} · <span class="${s.low || off ? 'cb-over' : ''}">${off ? cbEsc(off) : s.t}</span></small></span><button type="button" class="sta-btn sm" data-fuadd1="${cbEsc(a)}"${on ? ' disabled' : ''} aria-label="Add ${cbEsc(x.name)}">${on ? 'In' : 'Add'}</button></li>`; };
  const fam = f => { const left = f.sz.filter(x => !has.has(x.a)), open = FU.fam === f.pk, n = f.sz.length;
    return `<li class="fu-fam${open ? ' on' : ''}"><div class="fu-f1">${cbPic(M, b, f.pk)}<span class="cb-wn"><button type="button" class="cb-openb" data-fufam="${cbEsc(f.pk)}" aria-expanded="${open}"><b>${cbEsc(f.name)}</b> ${open ? '▴' : '▾'}</button><small>${cbEsc(f.pk)} · ${n < f.all ? `${n} of ${fuS(f.all, 'size')}` : fuS(n, 'size')}</small></span>`
      + `<button type="button" class="sta-btn sm" data-fuaddf="${cbEsc(f.pk)}"${left.length ? '' : ' disabled'} aria-label="Add ${left.length === 1 ? 'the size' : `${left.length} sizes`} of ${cbEsc(f.name)}">${!left.length ? 'In' : left.length === 1 ? 'Add' : `Add ${left.length === f.all ? 'all ' : ''}${left.length}`}</button></div>${open ? `<ul class="fu-szs">${f.sz.slice(0, 60).map(x => size(x.a)).join('')}</ul>` : ''}</li>`; };
  return `<input type="search" id="fuQ" value="${cbEsc(FU.q)}" placeholder="Search your products by name, colour, SKU or ASIN" aria-label="Search your products" autocomplete="off"><div id="fuHits">${wait ? pkLoading('Reading the listings…') : l.length ? `<ul class="fu-fams">${l.slice(0, FU_FAMS).map(fam).join('')}</ul>${l.length > FU_FAMS ? `<p class="cb-dim">${staInt(l.length - FU_FAMS)} more. Type more of the name to find one.</p>` : ''}` : pkEmpty('No product matches.')}</div>`;
}
const fuListHtml = () => '<div class="fu-list"><label class="cb-in"><span>SKUs or ASINs, one on a line</span><textarea id="fuTxt" rows="4" autocapitalize="none" spellcheck="false"></textarea></label><button type="button" class="ghost" data-fulist="1">Add them</button></div>'
  + (FU.say && FU.say.k === 'prod' ? `<p class="fu-say" role="status">${cbEsc(FU.say.t)}</p>` : '');
const fuSay = k => (FU.say && FU.say.k === k ? `<p class="fu-say${FU.say.bad ? ' is-bad' : ''}" role="status">${cbEsc(FU.say.t)}</p>` : '');
function fuKwHtml(X) {
  const { F, g, b, M, c, points } = X, run = M.run[b], days = M.days[b] || 30, tgt = M.tgt(b), n = g.kw.reduce((t, k) => t + FU_MT.filter(m => k.b[m] != null).length, 0), list = FU.all ? g.kw : g.kw.slice(0, FU_SHOW);
  if (c.auto) return fuAutoHtml(X);
  const kind = fuSeg('data-fupt', [['', 'Keyword targeting'], ['1', 'Product targeting']], g.pt ? '1' : '', 'What this ad group targets');
  if (g.pt) return fuPagesHtml(X, kind);
  const fig = k => { const w = fuFig(M, b, k.t); return { w, acos: w && w.s > 0 ? w.sp / w.s * 100 : null, cpc: w && w.c > 0 ? w.sp / w.c : 0 }; };
  const am = fuAmz(X), sug = (m, t) => (am ? am.m.get(`${m}|${t}`) : null) || null;
  const sq = (k, i, m, f) => {
    const v = k.b[m], on = v != null, r = on && m === 'exact' && run ? run.get(staWordKey(k.t)) : null, name = `${LNF_MATCH[m]} for ${k.t}`, ed = FU.ed && FU.ed.k === 'kw' && FU.ed.i === i && FU.ed.m === m;
    return `<td class="fu-sqc" data-l="${LNF_MATCH[m]}">${on ? `<button type="button" class="fu-sq on${r ? ' is-run' : ''}${v ? '' : ' is-def'}" data-fusq="${i}|${m}" aria-label="${cbEsc(`${name}: ${staMoney(v || g.bid)}${v ? '' : ', the default bid'}${r ? ', runs already' : ''}. Change it`)}"${ed ? ' aria-expanded="true"' : ''}>${staMoney(v || g.bid)}${r ? '<small>runs already</small>' : ''}${sug(m, k.t) ? `<small class="fu-am">Amazon ${staMoney(sug(m, k.t)[1])}</small>` : ''}</button>`
      : `<button type="button" class="fu-sq" data-fuon="${i}|${m}" aria-label="Add ${cbEsc(name)}">+ add</button>`}${ed ? fuEdHtml(X, k.t, `${LNF_MATCH[m]} match`, `Take ${m} out`, f) : ''}</td>`;
  };
  const like = m => (X.cost[m] > 0 ? X.cost[m] : 0), row = (k, i) => {
    const f = fig(k), w = f.w, l = like('exact') || like('phrase') || like('broad');
    return `<tr><td class="fu-w"><b>${cbEsc(k.t)}</b></td><td class="fu-f" data-l="Last ${days} days">${w && (w.o > 0 || w.c > 0) ? `<b class="${w.o > 0 ? (f.acos != null && atgR(f.acos) <= tgt ? 'cb-good' : 'cb-over') : ''}">${fuS(w.o, 'order')}</b> · ${w.o > 0 ? `ACoS ${staPct(f.acos)}` : `${fuS(w.c, 'click')}, ${staMoney(w.sp)}`}` : 'New to you'}${f.cpc || l ? `<small class="fu-pay"><i> · </i>${f.cpc ? `you pay ${staMoney(f.cpc)}` : `like words: ${staMoney(l)}`} a click</small>` : ''}</td>`
      + `<td class="num fu-cpc" data-l="Your cost per click">${f.cpc ? staMoney(f.cpc) : l ? `<small>like words: ${staMoney(l)}</small>` : '—'}</td>${FU_MT.map(m => sq(k, i, m, f)).join('')}<td class="cb-xc"><button type="button" class="cb-x" data-fukw="${i}" aria-label="Take out ${cbEsc(k.t)}" title="Take it out">${cbIc('no')}</button></td></tr>`;
  };
  const body = `<div class="fu-add"><label class="cb-in fu-wide"><span>Add keywords</span><input type="text" id="fuKw" placeholder="Type a keyword and press Enter, or paste a list" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" class="ghost" data-fukwadd="1">Add</button>`
    + `<div class="cb-in"><span>Match type</span><div class="seg" role="group" aria-label="Match types a new keyword gets">${FU_MT.map(m => `<button type="button" class="segbtn${F.mt.includes(m) ? ' on' : ''}" data-fumt="${m}" aria-pressed="${F.mt.includes(m)}">${LNF_MATCH[m]}</button>`).join('')}</div></div>`
    + `${fuLab('Bid', `<select data-fu="from"><option value="now"${F.from === 'now' ? ' selected' : ''}>What you pay now</option><option value="def"${F.from === 'def' ? ' selected' : ''}>The default bid</option></select>`, '', 'The bid a new keyword starts with. What you pay now: your own cost a click for it in the days on screen; a word you never paid for starts with what such words cost you.')}<button type="button" class="sta-linkbtn" data-fupaste="1" aria-expanded="${FU.list != null}">Paste a list</button></div>${FU.list != null ? `<div class="fu-list fu-paste"><label class="cb-in"><span>One keyword on a line. A list from Excel can bring its match type and bid along.</span><textarea id="fuList" rows="8" autocapitalize="none" spellcheck="false">${cbEsc(FU.list)}</textarea></label><div id="fuPv">${fuPvHtml(X)}</div></div>` : ''}${fuSay('kw')}${n ? fuAmzHtml(X) : ''}`
    + (g.kw.length ? `<table class="xl fu-kw"><thead><tr><th>Keyword</th><th>Your last ${days} days</th><th class="num fu-cpc">Your cost per click</th>${FU_MT.map(m => `<th class="fu-sqc">${LNF_MATCH[m]}</th>`).join('')}<th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>${list.length < g.kw.length ? `<button type="button" class="ghost fu-more" data-fuall="1">Show all ${staInt(g.kw.length)} words</button>` : ''}`
      : '<p class="cb-dim fu-none">No keyword yet. Each word gets a square for broad, phrase and exact, with its bid in it.</p>');
  const look = points.filter(p => p.part === 'tgt' && p.tone !== 'ok').length;
  return fuPart('tgt', body, { side: kind, sub: (X.c.groups.length > 1 ? `in ${cbEsc(lnfTyped(g.n) || 'this ad group')}${g.kw.length ? ', ' : ''}` : '') + (g.kw.length ? `${fuS(g.kw.length, 'word')}, ${fuS(n, 'keyword')}` : ''), say: g.kw.length ? `${fuS(n, 'keyword')}${look ? `, ${look} to look at` : ''}` : 'No keyword yet', look: look || !g.kw.length });
}
// What a pasted list would do, before it does: what goes in, what is there, what is wrong.
function fuPvHtml(X) {
  const { F, g } = X, T = fuTable(FU.list), at = new Map(g.kw.map(k => [k.t, k.b])), mts = r => (r.mt ? [r.mt] : F.mt), had = T.rows.filter(r => mts(r).length && mts(r).every(m => (at.get(r.t) || {})[m] != null)), go = T.rows.filter(r => !had.includes(r)), few = l => l.slice(0, 3).map(cbEsc).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  const own = go.some(r => r.mt), as = own ? 'each with its own match type' : F.mt.length ? `as ${F.mt.length === 3 ? 'broad, phrase and exact' : F.mt.join(' and ')}` : '', bids = go.filter(r => r.bid).length;
  const li = (tone, b, s) => `<li class="fu-pt is-${tone}"><i aria-hidden="true"></i><span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span></li>`;
  return `<ul class="fu-pts">${go.length ? li('ok', `${staInt(go.length)} go${go.length === 1 ? 'es' : ''} in`, [as, bids ? `${bids === go.length ? '' : `${bids} `}with the bid of the list` : ''].filter(Boolean).join(', ')) : ''}${had.length ? li('warn', `${staInt(had.length)} ${had.length === 1 ? 'is' : 'are'} in it already`, 'Left as they are') : ''}`
    + `${T.long.length ? li('bad', `${T.long.length} ${T.long.length === 1 ? 'is' : 'are'} too long`, `Amazon takes ${STA.KW.words} words and ${STA.KW.chars} characters: ${few(T.long)}`) : ''}${T.odd.length ? li('bad', `${T.odd.length} stay${T.odd.length === 1 ? 's' : ''} out`, T.odd.slice(0, 3).map(o => `${cbEsc(o.t)}: ${cbEsc(o.why)}`).join('; ')) : ''}</ul>`
    + `<div class="cb-btns"><button type="button" class="ghost" data-fupaste="1">Close</button><button type="button" data-fupasted="1"${go.length && (own || F.mt.length) ? '' : ' disabled'}>Add ${go.length ? `${staInt(go.length)} word${go.length === 1 ? '' : 's'}` : 'words'}</button></div>`;
}
/** Searches and products where the ad stays away: of the whole campaign, or of the ad group on screen. */
const fuNegOf = F => (FU.nw === 'g' ? fuG(F) : fuC(F));
function fuNegHtml(X) {
  const { c, g } = X, o = FU.nw === 'g' ? g : c, all = (x => x.neg.length)(c) + c.groups.reduce((t, x) => t + x.neg.length, 0), allA = c.negA.length + c.groups.reduce((t, x) => t + x.negA.length, 0);
  const chip = (t, s, k, i) => `<li class="fu-neg"><b>${cbEsc(t)}</b> <small>${s}</small><button type="button" class="cb-x" data-${k}="${i}" aria-label="Take out ${cbEsc(t)}, ${s}">${cbIc('no')}</button></li>`;
  const body = `<div class="fu-negs"><div><div class="fu-add"><label class="cb-in fu-wide"><span>Negative keywords</span><input type="text" id="fuNeg" placeholder="Type a word and press Enter, or paste a list" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" class="ghost" data-funegadd="1">Add</button>`
    + `<div class="cb-in"><span>Match type</span>${fuSeg('data-funmt', [['negativePhrase', 'Negative phrase'], ['negativeExact', 'Negative exact']], FU.nmt, 'Match type of a new negative keyword')}</div></div>${fuSay('neg')}${FU.say && FU.say.k === 'neg' && FU.say.long ? '<button type="button" class="ghost fu-same" data-funegex="1">Add as negative exact</button>' : ''}`
    + (o.neg.length ? `<ul class="fu-ngs">${o.neg.map((x, i) => chip(x.t, STA.NEG[x.mt].t.toLowerCase(), 'funegx', i)).join('')}</ul>` : '') + '</div>'
    + `<div><div class="fu-add"><label class="cb-in fu-wide"><span>Negative products</span><input type="text" id="fuNegA" placeholder="ASINs or Amazon links" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" class="ghost" data-funegaadd="1">Add</button></div>${fuSay('nega')}`
    + (o.negA.length ? `<ul class="fu-ngs">${o.negA.map((a, i) => chip(a, 'product', 'funegax', i)).join('')}</ul>` : '') + '</div></div>';
  return fuPart('neg', body, { sub: 'Searches and products where your ad stays away', side: fuSeg('data-funw', [['g', 'This ad group'], ['c', 'Whole campaign']], FU.nw, 'Whose negatives'), say: all || allA ? [all ? fuS(all, 'keyword') : '', allA ? fuS(allA, 'product') : ''].filter(Boolean).join(', ') : 'None', look: X.points.some(p => p.part === 'neg' && p.tone !== 'ok') });
}
/** A manual ad group that targets products: a line each, the ad on its page alone or on those like it too (Amazon: "expanded"), with its bid. */
function fuPagesHtml(X, kind) {
  const { F, g } = X, cost = X.cost.product, own = X.M.fam ? a => [...X.M.fam.entries()].some(([k, s]) => k.startsWith(X.b + '|') && s.has(a)) : () => false, list = FU.all ? g.pages : g.pages.slice(0, FU_SHOW);
  const row = (p, i) => { const t = staTitle(p.a), ed = FU.ed && FU.ed.k === 'pg' && FU.ed.i === i;
    return `<li><span class="fu-tn">${adsKit(() => pxPic([p.a], t || p.a, true)) || ''}<span><b><a href="https://www.amazon.com/dp/${cbEsc(p.a)}" target="_blank" rel="noopener">${cbEsc(p.a)}</a></b><small>${t ? cbEsc(t) : own(p.a) ? 'One of yours' : 'Not one of yours'}</small></span></span>${fuSeg('data-fupx', [[`${i}|`, 'Exact'], [`${i}|1`, 'Expanded']], `${i}|${p.x ? 1 : ''}`, `Where the ad for ${p.a} shows`)}`
      + `<span class="fu-sqc"><button type="button" class="fu-sq on${p.bid ? '' : ' is-def'}" data-fusq="pg|${i}" aria-label="${cbEsc(`${p.a}: ${staMoney(p.bid || g.bid)}${p.bid ? '' : ', the default bid'}. Change it`)}"${ed ? ' aria-expanded="true"' : ''}>${staMoney(p.bid || g.bid)}</button>${ed ? fuEdHtml(X, p.a, p.x ? 'Product, expanded' : 'Product, exact', 'Take it out', { cpc: 0, w: null, like: cost }) : ''}</span><button type="button" class="cb-x" data-fupgx="${i}" aria-label="Take out ${cbEsc(p.a)}" title="Take it out">${cbIc('no')}</button></li>`; };
  const from = fuLab('Bid', `<select data-fu="from"><option value="now"${F.from === 'now' ? ' selected' : ''}>What you pay now</option><option value="def"${F.from === 'def' ? ' selected' : ''}>The default bid</option></select>`, '', 'The bid a new target starts with. What you pay now: what a click on such product targets costs you in the days on screen.');
  const ask = typeof onNewBackend === 'function' && onNewBackend('ads:cats'), cat = FU.ct && ask;
  const line = (x, i) => { const ed = FU.ed && FU.ed.k === 'ct' && FU.ed.i === i, t = lnfCatTxt(x);
    return `<li class="fu-ct"><span class="fu-tn"><span><b>${cbEsc(x.t)}</b><small>Category${fuOver(x) ? ` in ${cbEsc(fuOver(x))}` : ''}</small></span></span><span class="fu-ref"><select data-fu="cpr-${i}" aria-label="Price of the products in ${cbEsc(x.t)}">${[['', 'Any price'], ['<', 'Under'], ['>', 'Over']].map(([k, w]) => `<option value="${cbEsc(k)}"${x.pr === k ? ' selected' : ''}>${w}</option>`).join('')}</select>${x.pr ? fuCash('cp-' + i, x.p, `aria-label="The price"`) : ''}`
      + `<select data-fu="crt-${i}" aria-label="Stars of the products in ${cbEsc(x.t)}">${[0, 1, 2, 3, 4].map(n => `<option value="${n}"${x.r === n ? ' selected' : ''}>${n ? `Over ${fuS(n, 'star')}` : 'Any stars'}</option>`).join('')}</select></span>`
      + `<span class="fu-sqc"><button type="button" class="fu-sq on${x.bid ? '' : ' is-def'}" data-fusq="ct|${i}" aria-label="${cbEsc(`${t}: ${staMoney(x.bid || g.bid)}${x.bid ? '' : ', the default bid'}. Change it`)}"${ed ? ' aria-expanded="true"' : ''}>${staMoney(x.bid || g.bid)}</button>${ed ? fuEdHtml(X, x.t, 'Category', 'Take it out', { cpc: 0, w: null, like: cost }) : ''}</span><button type="button" class="cb-x" data-fuctx="${i}" aria-label="Take out ${cbEsc(t)}" title="Take it out">${cbIc('no')}</button></li>`; };
  const body = (ask ? `<div class="fu-tk">${fuSeg('data-fuct', [['', 'Individual products'], ['1', 'Categories']], cat ? '1' : '', 'What to add')}</div>` : '') + (cat ? fuCatsHtml(X, from) : `<div class="fu-add"><label class="cb-in fu-wide"><span>Add products to target</span><input type="text" id="fuPg" placeholder="Paste ASINs or Amazon links, one or many" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" class="ghost" data-fupgadd="1">Add</button>`
    + `<div class="cb-in"><span>Your ad shows</span>${fuSeg('data-funx', [['', 'On its page (exact)'], ['1', 'On pages like it too (expanded)']], FU.px ? '1' : '', 'Where the ad for a new product shows')}</div>`
    + `${from}</div>${fuSay('pg')}`)
    + (g.pages.length || g.cats.length ? `<ul class="fu-tgs">${g.cats.map(line).join('')}${list.map(row).join('')}</ul>${list.length < g.pages.length ? `<button type="button" class="ghost fu-more" data-fuall="1">Show all ${staInt(g.pages.length)} products</button>` : ''}` : cat ? '' : '<p class="cb-dim fu-none">No product yet. Your ad shows on the pages of the products you name here.</p>')
    + (cost ? `<p class="cb-dim fu-none">Such targets cost you ${staMoney(cost)} a click now.</p>` : '') + (g.kw.length ? `<p class="cb-dim fu-none">The ${fuS(g.kw.length, 'word')} you typed for this ad group wait${g.kw.length === 1 ? 's' : ''} under Keyword targeting, and ${g.kw.length === 1 ? 'is' : 'are'} not in the file.</p>` : '');
  return fuPart('tgt', body, { t: 'Product targeting', side: kind, sub: (X.c.groups.length > 1 ? `in ${cbEsc(lnfTyped(g.n) || 'this ad group')}${fuTgN(g) ? ', ' : ''}` : '') + fuTgTxt(g), say: fuTgTxt(g) || 'No product to target yet', look: !fuTgN(g) || X.points.some(p => p.part === 'tgt' && p.tone !== 'ok') });
}
const fuTgTxt = g => [g.cats.length ? fuCatN(g.cats.length) : '', g.pages.length ? fuS(g.pages.length, 'product') : ''].filter(Boolean).join(', ');
/* ---------- the categories Amazon suggests ---------- */
// The names that stand above a category at Amazon.
const fuOver = x => { const l = String(x.path || '').split(/\s*>\s*/).filter(Boolean); if (l.length && lnfLow(l[l.length - 1]) === lnfLow(x.t)) l.pop(); return l.join(' > '); };
const fuCatKey = X => [X.b, X.g.prods.slice(0, 50).map(p => p.asin).sort().join()].join('|');
/** Categories to add: asked for the products of the ad group, each with what stands above it at Amazon and how many products it has. */
function fuCatsHtml(X, from) {
  const { g } = X, C = FU.cats && FU.cats.key === fuCatKey(X) ? FU.cats : null, l = (C && C.l) || [], has = new Set(g.cats.filter(x => !x.pr && !x.r).map(x => x.id));
  const one = c => `<li><span><b>${cbEsc(c.t)}</b><small>${[cbEsc(fuOver(c)), c.n ? fuS(c.n, 'product') : ''].filter(Boolean).join(' · ')}</small></span><button type="button" class="sta-btn sm" data-fucadd="${cbEsc(c.id)}"${has.has(c.id) ? ' disabled' : ''} aria-label="Add the category ${cbEsc(c.t)}">${has.has(c.id) ? 'In' : 'Add'}</button></li>`;
  return `<div class="fu-ask is-cat" role="status">${C && C.l && !C.err ? '' : `<button type="button" class="ghost" data-fucask="1"${(C && C.busy) || !g.prods.length ? ' disabled' : ''}>${C && C.busy ? 'Asking Amazon…' : C && C.err ? 'Ask again' : 'Show the categories'}</button>`}`
    + `<span>${C && C.err ? `<b class="cb-over">${cbEsc(C.err)}</b>` : C && C.l ? (l.length ? `Amazon suggests ${fuCatN(l.length)} for ${g.prods.length === 1 ? 'this product' : 'these products'}.` : 'Amazon suggests no category for these products.') : g.prods.length ? 'Your ad shows on the pages of a whole category. Amazon says which ones suit the products of this ad group.' : 'Add a product first: Amazon suggests the categories that suit it.'}</span></div>`
    + (l.length ? `<ul class="fu-szs fu-cats">${l.map(one).join('')}</ul><div class="fu-add fu-cfrom">${from}</div>` : '');
}
async function fuAskCats() {
  const X = fuBuild(), key = fuCatKey(X), C = FU.cats = { key, busy: true, err: '', l: null };
  renderBuilder();
  try { C.l = (await dpPost('ads:cats', { brand: X.b, asins: X.g.prods.slice(0, 50).map(p => p.asin) })).cats || []; } catch (e) { C.err = String((e && e.message) || e).slice(0, 240); }
  C.busy = false;
  if (cbFullB()) fuLater();
}
const FU_AUTOS = { close: 'Searches close to your product', loose: 'Searches loosely related to it', subs: 'Pages of products like yours', comp: 'Pages of things bought with it' };
/** An automatic campaign: Amazon's four groups, each with a switch and a bid. */
function fuAutoHtml(X) {
  const { g } = X, on = g.auto.filter(a => a.on);
  const am = fuAmz(X), sug = k => (am ? am.m.get(k + '|') : null) || null;
  const row = a => { const t = LNF_AUTO.find(x => x[0] === a.k)[2], pay = (X.costA || {})[a.k], ed = FU.ed && FU.ed.k === 'au' && FU.ed.m === a.k;
    return `<li><button type="button" class="fu-sw" role="switch" aria-checked="${a.on}" data-fuau="${a.k}" aria-label="${t}"><i></i></button><span class="fu-tn"><span><b>${t}</b><small>${FU_AUTOS[a.k]}</small></span></span><small class="fu-payn">${pay ? `you pay ${staMoney(pay)}` : ''}</small>`
      + `<span class="fu-sqc">${a.on ? `<button type="button" class="fu-sq on${a.bid ? '' : ' is-def'}" data-fusq="au|${a.k}" aria-label="${cbEsc(`${t}: ${staMoney(a.bid || g.bid)}${a.bid ? '' : ', the default bid'}. Change it`)}"${ed ? ' aria-expanded="true"' : ''}>${staMoney(a.bid || g.bid)}${sug(a.k) ? `<small class="fu-am">Amazon ${staMoney(sug(a.k)[1])}</small>` : ''}</button>${ed ? fuEdHtml(X, t, 'Automatic targeting', 'Switch it off', { cpc: pay || 0, w: null }) : ''}` : `<button type="button" class="fu-sq" data-fuau="${a.k}" aria-label="Switch ${t} on">off</button>`}</span></li>`; };
  const same = on.length === 4 && on.every(a => !a.bid);
  return fuPart('tgt', `<ul class="fu-tgs is-auto">${g.auto.map(row).join('')}</ul>` + (on.length ? fuAmzHtml(X) : '') + (g.kw.length || g.pages.length || g.cats.length ? `<p class="cb-dim fu-none">What you typed for manual targeting (${[g.kw.length ? fuS(g.kw.length, 'word') : '', fuTgTxt(g)].filter(Boolean).join(', ')}) waits here in case you go back. It is not in the file.</p>` : ''),
    { t: 'Automatic targeting', sub: "Amazon's four groups, each with its own switch and bid", say: same ? 'All four groups at the default bid' : on.length ? `${on.map(a => LNF_AUTO.find(x => x[0] === a.k)[2]).join(', ')}` : 'All four are off', look: !on.length });
}
// The bid that is open: of a keyword's match type, a product, an automatic group. null: it is not on (any more); 0: the default bid.
const fuEdL = (g, e) => (e.k === 'pg' ? g.pages : e.k === 'ct' ? g.cats : null);
function fuEdGet(g, e) { const l = fuEdL(g, e); if (l) return l[e.i] && g.pt ? l[e.i].bid : null; if (e.k === 'au') { const a = g.auto.find(x => x.k === e.m); return a && a.on ? a.bid : null; } const k = g.kw[e.i]; return k && k.b[e.m] != null ? k.b[e.m] : null; }
function fuEdSet(g, e, v) { const l = fuEdL(g, e); if (l) l[e.i].bid = v; else if (e.k === 'au') g.auto.find(x => x.k === e.m).bid = v; else g.kw[e.i].b[e.m] = v; }
function fuEdOut(g, e) { const l = fuEdL(g, e); if (l) l.splice(e.i, 1); else if (e.k === 'au') g.auto.find(x => x.k === e.m).on = false; else delete g.kw[e.i].b[e.m]; }
const fuEdOf = s => { const [a, b] = String(s).split('|'); return a === 'pg' || a === 'ct' ? { k: a, i: Number(b), m: '', v: null } : a === 'au' ? { k: 'au', i: 0, m: b, v: null } : { k: 'kw', i: Number(a), m: b, v: null }; };
const fuEdKey = e => (e.k === 'pg' || e.k === 'ct' ? `${e.k}|${e.i}` : e.k === 'au' ? `au|${e.m}` : `${e.i}|${e.m}`);
// The bid of one square, opened: to type, to move by a step, to take it out. On a phone it comes from below. t: what it is a bid of, s: its kind, out: what the left button says, f: what it costs now, what it did.
function fuEdHtml(X, t, s, out, f) {
  const { c, g } = X, v = fuEdGet(g, FU.ed) || g.bid, now = FU.ed.v != null ? fuNum(FU.ed.v) || g.bid : v, most = LNF_PLC.map(([p, , t]) => ({ t, v: fuMost(c, now, p) })).sort((p, q) => q.v - p.v)[0], w = f.w;
  const li = (t, x) => `<div><dt>${t}</dt><dd>${x}</dd></div>`, am = fuAmz(X), e = FU.ed, sug = am && e.k !== 'pg' && e.k !== 'ct' ? am.m.get(e.k === 'au' ? e.m + '|' : `${e.m}|${(g.kw[e.i] || {}).t}`) : null;
  return `<div class="fu-dim" data-fued="ok"></div><div class="fu-ed" role="dialog" aria-label="${cbEsc(`Bid of ${t}, ${s}`)}"><b>${cbEsc(t)}</b><small>${cbEsc(s)}, in ${cbEsc(g.n)}</small><div class="fu-edb">${`<span class="cb-inb"><i>$</i>${fuIn('edbid', FU.ed.v != null ? FU.ed.v : v.toFixed(2), { at: `inputmode="decimal" id="fuEd" aria-label="Bid" placeholder="${g.bid.toFixed(2)}"` })}</span>`}${[[-10, '−10%'], [10, '+10%'], [20, '+20%']].map(([p, t]) => `<button type="button" class="ghost" data-fustep="${p}">${t}</button>`).join('')}</div>`
    + `<dl>${f.like ? li('Such targets cost you', staMoney(f.like)) : li('Your cost per click now', f.cpc ? staMoney(f.cpc) : '—')}${sug ? li('Amazon suggests', `<button type="button" class="sta-linkbtn" data-fuamz1="${sug[1]}" title="Take this bid">${staMoney(sug[1])}</button> <small>${staMoney(sug[0])} to ${staMoney(sug[2])}</small>`) : ''}${li(`Most at ${most.t.charAt(0).toLowerCase() + most.t.slice(1)}`, `<span id="fuEdMost">${staMoney(most.v)}</span>`)}${w && w.o > 0 ? li(`Orders in ${X.M.days[X.b] || 30} days`, staInt(w.o)) + li('ACoS', staPct(f.acos)) : ''}</dl>`
    + `<div class="fu-eda"><button type="button" class="ghost" data-fued="out">${out}</button><button type="button" data-fued="ok">Done</button></div></div>`;
}
/* ---------- Amazon's suggested bids ---------- */
// What is bid on in the ad group on screen: [{ k: match type or automatic group, t: the keyword }].
const fuAskList = (c, g) => (c.auto ? g.auto.filter(a => a.on).map(a => ({ k: a.k, t: '' })) : fuOnes(g).map(x => ({ k: x.mt, t: x.t })));
// What Amazon's answer hangs on: the brand, the products (the first 50), the bidding. Another one of these, and the old answer is no answer any more.
const fuAmzKey = X => [X.b, X.c.strat, X.g.prods.slice(0, 50).map(p => p.asin).sort().join()].join('|');
const fuAmz = X => (FU.amz && FU.amz.key === fuAmzKey(X) ? FU.amz : null);
function fuAmzHtml(X) {
  if (typeof onNewBackend !== 'function' || !onNewBackend('ads:bids')) return '';
  const am = fuAmz(X), l = fuAskList(X.c, X.g), id = x => `${x.k}|${x.t}`, got = am ? l.filter(x => am.m.get(id(x))) : [], open = l.filter(x => !am || !am.m.has(id(x))), none = l.length - got.length - open.length, busy = am && am.busy, all = got.length > 0 && got.every(x => fuAmzNow(X, x) === am.m.get(id(x))[1]);
  const lo = got.length ? Math.min(...got.map(x => am.m.get(id(x))[1])) : 0, hi = got.length ? Math.max(...got.map(x => am.m.get(id(x))[1])) : 0, one = X.c.auto ? 'group' : 'keyword';
  return `<div class="fu-ask" role="status">${open.length || (am && am.err) ? `<button type="button" class="ghost" data-fuamz="ask"${busy || !X.g.prods.length ? ' disabled' : ''}>${busy ? 'Asking Amazon…' : got.length || none ? `Ask for the ${open.length} new` : "Amazon's suggested bids"}</button>` : ''}`
    + `<span>${am && am.err ? `<b class="cb-over">${cbEsc(am.err)}</b>` : got.length ? `Amazon suggests ${lo === hi ? staMoney(lo) : `${staMoney(lo)} to ${staMoney(hi)}`} for ${fuS(got.length, one)}.${none ? ` It has no bid for ${none}.` : ''}` : none && !open.length ? `Amazon has no suggested bid for ${none === 1 ? 'it' : 'any of them'}.` : !X.g.prods.length ? 'Add a product first: Amazon answers for the products of the ad group.' : 'What Amazon would bid for these products. Your bids stay as they are.'}</span>`
    + `${got.length && !all ? `<button type="button" class="sta-linkbtn" data-fuamz="use">Use ${got.length === 1 ? 'it' : 'them all'}</button>` : ''}${am && am.was && am.wasG === X.g ? '<button type="button" class="sta-linkbtn" data-fuamz="back">Put my bids back</button>' : ''}</div>`;
}
// The bid that stands for one of them now, and another put in its place.
const fuAmzNow = (X, x) => { const g = X.g; return X.c.auto ? (g.auto.find(a => a.k === x.k) || {}).bid : ((g.kw.find(k => k.t === x.t) || { b: {} }).b)[x.k]; };
const fuAmzSet = (X, x, v) => { const g = X.g; if (X.c.auto) { const a = g.auto.find(y => y.k === x.k); if (a) a.bid = v; } else { const k = g.kw.find(y => y.t === x.t); if (k && k.b[x.k] != null) k.b[x.k] = v; } };
async function fuAskBids() {
  const X = fuBuild(), key = fuAmzKey(X), had = fuAmz(X), am = had || { key, m: new Map() }, l = fuAskList(X.c, X.g).filter(x => !am.m.has(`${x.k}|${x.t}`)).slice(0, 500);
  if (am.busy || !l.length) return;
  Object.assign(am, { busy: true, err: '' });
  FU.amz = am;
  renderBuilder();
  try {
    const r = await dpPost('ads:bids', { brand: X.b, strat: X.c.strat, asins: X.g.prods.slice(0, 50).map(p => p.asin), list: l });
    l.forEach(x => am.m.set(`${x.k}|${x.t}`, null));
    (r.bids || []).forEach(b => am.m.set(`${b.k}|${b.t}`, [b.lo, b.mid, b.hi].map(v => Math.min(1000, Math.max(STA.MIN_BID, staR2(v))))));
  } catch (e) { am.err = String((e && e.message) || e).slice(0, 240); }
  am.busy = false;
  if (cbFullB()) fuLater();
}
const FU_STRAT = [['LEGACY_FOR_SALES', 'Amazon lowers a bid when a sale is unlikely'], ['AUTO_FOR_SALES', 'It may also raise a bid, up to double'], ['MANUAL', 'Your bid stays as it is']];
function fuBidHtml(X) {
  const { c } = X, top = fuMoney(c).top, on = LNF_PLC.filter(([k]) => c.plc[k] > 0);
  const body = `<div class="fu-strats" role="radiogroup" aria-label="Campaign bidding strategy">${FU_STRAT.map(([k, s]) => `<button type="button" class="cb-goal${c.strat === k ? ' on' : ''}" role="radio" aria-checked="${c.strat === k}" data-fustrat="${k}"><span><b>${LNF_STRAT[k]}</b><small>${s}</small></span></button>`).join('')}</div>`
    + `<p class="fu-ph"><b>Adjust bids by placement</b> <span class="cb-dim">0 to ${LNF.PLC_MAX}% on top of the bid</span></p><div class="fu-row">${LNF_PLC.map(([k, , t]) => `<div class="fu-plc">${fuLab(k === 'top' ? `${t} (first page)` : t, `<span class="fu-pct"><span class="cb-inb is-pct">${fuIn('plc-' + k, String(c.plc[k] || 0), { at: 'inputmode="numeric"' })}<i>%</i></span>${top ? `<small>up to <b>${staMoney(fuMost(c, top, k))}</b> a click</small>` : ''}</span>`)}</div>`).join('')}</div>`;
  return fuPart('bid', body, { say: `${{ LEGACY_FOR_SALES: 'Down only', AUTO_FOR_SALES: 'Up and down', MANUAL: 'Fixed bids' }[c.strat]}${on.map(([k, , t]) => `, ${t.charAt(0).toLowerCase() + t.slice(1)} +${c.plc[k]}%`).join('')}` });
}
const FU_DRAW = { set: fuSetHtml, ag: X => fuTabsHtml(X) + fuAgHtml(X), tgt: fuKwHtml, neg: fuNegHtml, bid: fuBidHtml };
const fuTime = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function fuSavedTxt(F) {
  const d = F.id ? lndDraft(F.id) : null, s = FU.saved;
  return d ? (F.at > (d.up || 0) + 2000 && s ? `Draft, changed since · kept here ${fuTime(s.t)}` : `Draft · ${lndWhoTxt(d)}`) : s ? `Kept in this browser, ${fuTime(s.t)}` : '';
}
function fuCheckHtml(X) {
  const { F, points, rows, ok, b } = X, m = fuMoneyAll(F), several = F.camps.length > 1, may = lnfMay(), can = ok && !CB.busy, warn = points.filter(p => p.tone === 'warn').length, n = points.filter(p => p.tone === 'todo' || p.tone === 'bad').length, tested = lnfTested(ST_RL.items);
  const bud = F.camps.reduce((t, x) => t + (Number(x.bud) || 0), 0), li = p => `<li class="fu-pt is-${p.tone}"><i aria-hidden="true"></i><span><b>${cbEsc(p.t)}</b>${p.s ? `<small>${cbEsc(p.s)}</small>` : ''}</span>${p.out ? `<button type="button" class="sta-linkbtn" data-fuout="${cbEsc(p.out)}" aria-label="${p.lab || 'Take out'}: ${cbEsc(p.t)}">${p.lab || 'Take out'}</button>` : ''}</li>`;
  const many = points.filter(p => p.tone === 'warn'), few = points.filter(p => p.tone !== 'warn'), show = FU.pts ? many : many.slice(0, 6), k1 = few.filter(p => p.tone !== 'ok');
  return `<aside class="fu-check" aria-label="Check and launch"><div class="fu-h"><h3 class="cb-h">Check and launch</h3><small class="cb-dim" id="fuSaved">${cbEsc(fuSavedTxt(F))}</small></div>`
    + `<div class="fu-sum"><div><small>Daily budget${several ? 's' : ''}</small><b>${staMoney(bud)}</b></div><div><small>Most you can pay a click</small><b>${m.top ? staMoney(m.most) : '—'}</b></div>${m.top ? `<p>About ${fuS(m.clicks, 'click')} a day at your average bid${several ? 's' : ` of ${staMoney(m.avg)}`}. ${m.most > m.top ? `${staMoney(m.most)} is your highest bid at ${m.at.charAt(0).toLowerCase() + m.at.slice(1)}.` : 'It is your highest bid.'}</p>` : '<p>It shows here once there is something to target.</p>'}</div>`
    + `<ul class="fu-pts">${k1.slice(0, 8).concat(show).map(li).join('')}${k1.length > 8 ? `<li class="fu-pt is-bad"><i aria-hidden="true"></i><span><b>${k1.length - 8} more to mend</b></span></li>` : ''}${show.length < many.length ? `<li><button type="button" class="sta-linkbtn" data-fupts="1">${many.length - show.length} more to look at</button></li>` : ''}${few.filter(p => p.tone === 'ok').map(li).join('')}</ul>`
    + (rows.length ? `<div class="fu-file"><div class="fu-fh"><b>Your file</b><button type="button" class="sta-linkbtn" data-furows="1" aria-expanded="${FU.rows}">${FU.rows ? 'Hide the rows' : `See all ${staInt(rows.length)} rows`}</button></div><dl>${fuCount(rows).map(([t, x]) => `<div><dt>${t}</dt><dd>${staInt(x)}</dd></div>`).join('')}</dl></div>` : '')
    + (ok && warn ? `<p class="fu-yel">The yellow ${warn === 1 ? 'point does' : 'points do'} not stop you. Whoever approves the launch sees ${warn === 1 ? 'it' : 'them'} too.</p>` : n ? `<p class="fu-yel">${n === 1 ? 'One thing' : `${n} things`} to fill in or mend before the file can be made.</p>` : '')
    + (may && !(tested && tested.status === 'done') ? `<p class="cb-dim">Amazon has not taken Sellora's test file yet. ${tested ? 'It was downloaded and waits for its upload.' : `Upload it once, before the first real launch. <button type="button" class="sta-linkbtn" data-lndtest="${b}"${CB.busy ? ' disabled' : ''}>Get the test file</button>`}</p>` : '')
    + `<div class="fu-btns cb-btns"><button type="button" class="cb-dl" data-cbdo="file"${can && may ? '' : ' disabled'}>${CB.busy === 'file' ? 'Making the file…' : 'Download bulk file'}</button><button type="button" class="ghost" data-cbdo="review"${can ? '' : ' disabled'}>${CB.busy === 'review' ? STA_SAVING : 'Send to review'}</button><button type="button" class="ghost" data-cbdraft="1"${CB.busy || !fuHeld(F) ? ' disabled' : ''} title="Kept for the whole team, under Launched">${CB.busy === 'draft' ? STA_SAVING : 'Save draft'}</button>${adsKit(() => pkLockNew(pkLockBtn()))}</div>`
    + (may ? '' : `<p class="cb-saywhy">${LNF_NO}</p>`) + adsKit(() => pkLockNew(pkLockNote(pkLockHere()))) + `<p class="cb-dim">Upload the file at Amazon: Campaign manager, Bulk operations. ${F.camps.some(x => x.state === 'enabled') ? 'An enabled campaign runs from its start date.' : several ? 'The campaigns arrive paused.' : 'The campaign arrives paused.'}</p></aside>`;
}
function fuRowsHtml(X) {
  const it = { kind: 'launch', launch: X.L }, td = v => `<td>${cbEsc(v == null ? '' : v)}</td>`, many = X.F.camps.length > 1;
  return `<section class="fu-part fu-rowsec"><div class="fu-h"><h3 class="cb-h">All ${staInt(X.rows.length)} rows of the file</h3></div><div class="sta-wrap"><table class="xl"><thead><tr>${many ? '<th>Campaign</th>' : ''}<th>Entity</th><th>Ad group</th><th>What</th><th>Match type</th><th class="num">Bid or budget</th><th>State</th></tr></thead><tbody>${X.rows.slice(0, 500).map(r => { const p = lnfPreview(it, r); return `<tr>${many ? td(r['Campaign ID']) : ''}${td(r.Entity)}${td(p.agn)}${td(p.what)}${td(r['Match Type'])}<td class="num">${cbEsc(p.bid)}</td>${td(r.State)}</tr>`; }).join('')}</tbody></table></div>${X.rows.length > 500 ? `<p class="cb-dim">The first 500. The file has them all.</p>` : ''}</section>`;
}
const fuBrandHtml = () => `<div class="cb-pickp"><h3 class="cb-h">Which brand is the campaign for?</h3><div class="cb-ps">${adBrands().map(b => `<button type="button" class="cb-p" data-fubrand="${b}"><span><b>${staBrandName(b)}</b><small>A new campaign, set by hand</small></span></button>`).join('')}</div></div>`;
// Another brand is picked in the bar, or a draft is opened, while a campaign that is in no draft is on screen: what to do with it is the person's choice.
function fuAskHtml() {
  const F = CB.f, x = FU.ask ? lndDraft(FU.ask) : null, n = F.camps.length > 1 ? `The ${F.camps.length} campaigns you are setting` : lnfTyped(fuC(F).n) || 'The campaign you are setting';
  const go = x ? 'open the draft' : FU.next ? FU.next.go : `start one for ${staBrandName(CB.brand)}`;
  return `<div class="cbl-note cbl-ask" role="alertdialog" aria-label="A campaign is on screen already" tabindex="-1"><p><b>${cbEsc(n)}</b> (${staBrandName(F.brand)}) ${F.camps.length > 1 ? 'are' : 'is'} not saved as a draft.</p><div class="cb-btns"><button type="button" class="ghost" data-fuask="save"${CB.busy ? ' disabled' : ''}>Save ${F.camps.length > 1 ? 'them' : 'it'} as a draft, then ${go}</button><button type="button" class="ghost" data-fuask="drop">Throw ${F.camps.length > 1 ? 'them' : 'it'} away and ${go}</button><button type="button" class="ghost" data-fuask="stay">Stay with ${F.camps.length > 1 ? 'them' : 'it'}</button></div></div>`;
}
function fuDraw() {
  $('cbTablePg').innerHTML = '';
  Object.assign(FU, { on: false, late: false });
  if (CB.done) { $('cbBody').innerHTML = cbDoneHtml(CB.done); return; }
  fuBegin();
  if (!CB.f) { $('cbBody').innerHTML = fuBrandHtml(); return; }
  if (CB.brand !== 'ALL' && CB.f.brand !== CB.brand) {
    if (fuHeld(CB.f) && !fuSafe(CB.f)) { $('cbBody').innerHTML = fuAskHtml(); return; }
    fuPut(fuFresh(CB.brand));
  } else if (FU.ask) { $('cbBody').innerHTML = fuAskHtml(); return; }
  const at = fuAt(), typed = ['#fuKw', '#fuTxt', '#fuNeg', '#fuNegA', '#fuPg'].map(s => { const el = $('cbBody').querySelector(s); return [s, el ? el.value : '']; }), X = fuBuild();
  if (FU.ed && fuEdGet(X.g, FU.ed) == null) FU.ed = null;
  FU.on = true;
  const note = FU.from ? `<div class="cbl-note fu-from" role="status"><p>This is what you typed on ${STA_DTL.format(FU.from)}. It was kept in this browser. Press Start again for an empty form.</p></div>` : '';
  $('cbBody').innerHTML = `${note}${fuNoteHtml()}${FU.cop ? fuCopyHtml(X) : ''}<div class="fu"><div class="fu-main">${fuCampsHtml(X)}${FU_PARTS.map(k => FU_DRAW[k](X)).join('')}${FU.rows && X.rows.length ? fuRowsHtml(X) : ''}</div>${fuCheckHtml(X)}</div>${fuBarHtml(X)}`;
  typed.forEach(([s, v]) => { const el = v ? $('cbBody').querySelector(s) : null; if (el) el.value = v; });      // (what is typed and not added yet)
  fuFit();
  fuBack(at);
}
/* ---------- "Copy a campaign" ---------- */
// The product ads of a brand as far as they are known: Amazon's list of Ad IDs, when it is read (whole: true), else those the 30 days' report has (shown once at least).
function fuAds(M, b) {
  const P = aidPack(b);
  if (!P) return { whole: false, l: (((ST.ag[b] || {}).rows) || []).map(x => ({ cid: String(x.cid), ag: String(x.ag), sku: x.sku, asin: x.a, on: !x.st || /^[Ea?]$/.test(x.st) })).filter(x => x.sku) };
  const by = new Map();
  M.skus.forEach((s, k) => { if (k.startsWith(b + '|')) s.forEach(x => by.set(x, k.slice(b.length + 1))); });
  return { whole: true, l: P.ad.map(r => ({ cid: String(r[2]), ag: String(r[1]), sku: r[3], asin: by.get(r[3]) || '', on: r[4] === 'E' })) };
}
/** The campaigns of a brand that can be copied: [{ cid, n, on, auto, g, kw, tg, sku: how many, o, sp, s: its last 30 days, text: what it is found by }], those that are on first, the most orders first. null: Amazon's
 *  record is not read. Once a model and list of ads. */
function fuCps(M, b) {
  const E = staEnt(b), R = ((ST.ent || {}).d || {})[b], P = aidPack(b), had = (M.fuCp || (M.fuCp = {}))[b];
  if (!E || !R) return null;
  if (had && had.P === P && had.listed === M.listed) return had;
  const at = new Map(Object.entries(R.cp || {}).map(([cid, c]) => [cid, { cid, n: c[0], on: cbOn(c[1]), auto: /^AUTO/i.test(c[7] || ''), g: 0, kw: 0, tg: 0, sku: new Set(), pk: new Set(), as: new Set(), o: 0, sp: 0, s: 0 }])), ads = fuAds(M, b), pm = (ST.ag[b] || {}).parent || {};
  Object.values(R.ag || {}).forEach(g => { const x = at.get(String(g[0])); if (x && cbOn(g[3])) x.g++; });
  (R.kw || []).forEach(k => { const x = at.get(String(k[2])); if (x && cbOn(k[6])) x.kw++; });
  (R.tg || []).forEach(t => { const x = at.get(String(t[2])); if (x && cbOn(t[5])) x.tg++; });
  ads.l.forEach(a => { const x = at.get(a.cid); if (!x || !a.on) return; x.sku.add(a.sku); if (a.asin) { x.as.add(a.asin); x.pk.add(pm[a.asin] || a.asin); } });
  ((ST.ag[b] || {}).rows || []).forEach(r => { const x = at.get(String(r.cid)); if (x) { x.o += Number(r.o) || 0; x.sp += Number(r.sp) || 0; x.s += Number(r.s) || 0; } });
  const l = [...at.values()].map(x => Object.assign(x, { text: staLow([x.n, ...x.sku, ...x.as, ...x.pk, ...[...x.pk].map(k => cbName(M, b, k))].join(' ')), sku: x.sku.size })).sort((p, q) => q.on - p.on || q.o - p.o || (p.n < q.n ? -1 : 1));
  return (M.fuCp[b] = { P, listed: M.listed, l, ads });
}
const FU_CPS = 6;
function fuCopyHtml(X) {
  const C = fuCps(X.M, X.b), F = X.F, held = fuHeld(F), words = staLow(FU.cq).split(/\s+/).filter(Boolean), l = C ? C.l.filter(x => words.every(w => x.text.includes(w))) : [];
  const row = x => `<li><span><b>${cbEsc(x.n)}</b><small>${x.auto ? 'Automatic' : 'Manual'}, ${x.on ? 'on' : 'paused'} · ${[fuS(x.g, 'ad group'), x.kw ? fuS(x.kw, 'keyword') : '', !x.auto && x.tg ? fuS(x.tg, 'target') : '', fuS(x.sku, 'product')].filter(Boolean).join(', ')}${x.o > 0 ? ` · <span class="fu-nob">${fuS(x.o, 'order')} in 30 days, ACoS ${staPct(x.s > 0 ? x.sp / x.s * 100 : null)}</span>` : ''}</small></span><button type="button" class="sta-btn sm" data-fucopy="${cbEsc(x.cid)}" aria-label="Copy ${cbEsc(x.n)}">Copy</button></li>`;
  return `<section class="fu-part is-open fu-copy" aria-label="Copy a campaign"><div class="fu-h"><h3 class="cb-h"><span>Copy a campaign <small>Start from one that works, then change what you like</small></span></h3><button type="button" class="sta-linkbtn" data-fucop="">Close</button></div>`
    + (C ? `<input type="search" id="fuCq" value="${cbEsc(FU.cq)}" placeholder="Find a campaign by name, product or ASIN" aria-label="Find a campaign" autocomplete="off"><div id="fuCps">${l.length ? `<ul class="fu-cps">${l.slice(0, FU_CPS).map(row).join('')}</ul>${l.length > FU_CPS ? `<p class="cb-dim">${staInt(l.length - FU_CPS)} more. Type more of the name to find one.</p>` : ''}` : pkEmpty('No campaign matches.')}</div>`
      + `<p class="cb-dim">Comes along: products, ad groups, keywords, targets, bids, negatives, bidding, placements, budget. New: the name (a number behind it) and the start date, and it starts paused. The old campaign stays as it is.</p>${held ? `<p class="cb-dim">The copy goes beside ${F.camps.length > 1 ? `the ${F.camps.length} campaigns` : 'the campaign'} on screen, and they go out in one file. For the copy alone, press Start again first.</p>` : ''}`
      : pkEmpty('Amazon\'s list of campaigns could not be read, so none can be copied now.')) + '</section>';
}
const fuNoteHtml = () => (FU.note ? `<div class="cbl-note fu-from fu-note" role="status"><p>${FU.note.t}</p>${FU.note.s ? `<p>${FU.note.s}</p>` : ''}<button type="button" class="cb-x" data-funote="1" aria-label="Close this note">${cbIc('no')}</button></div>` : '');
// The names in use: at Amazon, in the review list, in the build on screen but for the campaign x.
const fuUsed = (M, F, x) => new Set([...(M.names[F.brand] || [])].concat(F.camps.filter(c => c !== x && lnfTyped(c.n)).map(c => lnfLow(c.n))));
/** A copy of a campaign at Amazon, beside what is on screen; on an empty form, in its place. */
function fuCopyIn(cid) {
  const X = fuBuild(), { M, b, F } = X, C = fuCps(M, b), R = ((ST.ent || {}).d || {})[b], x = C && C.l.find(y => y.cid === cid), P = (R || {}).cp && R.cp[cid], s = igSet(b);
  const r = x && fuCopy(R, cid, C.ads.l.filter(a => a.cid === cid), { n: fuFree(P[0], fuUsed(M, F)), pf: X.pfOk ? String((X.P.cp || {})[cid] || '') : '', bid: s.bid, bud: s.budget });
  if (!r) return false;
  if (fuHeld(F)) F.camps.push(r.c); else F.camps = [r.c];
  Object.assign(F, { ci: F.camps.length - 1, gi: 0 });
  Object.assign(FU, { cop: false, cq: '', say: null, all: false, allp: false, list: null, pick: '', gsure: false, csure: false, part: 'set', from: 0, note: { t: `<b>Copied "${cbEsc(P[0])}".</b> It starts paused, under a new name, and the old one stays as it is.${F.camps.length > 1 ? ` It stands beside the ${F.camps.length === 2 ? 'other campaign' : `other ${F.camps.length - 1}`} of this file.` : ''}`,
    s: [r.left.length ? `Left out: ${cbEsc(r.left.join(', '))}.` : '', C.ads.whole ? '' : 'Look over its products: one that Amazon did not show in the last 30 days is not in Sellora\'s record, so it is missing here.'].filter(Boolean).join(' ') } });
  fuTouch();
  return true;
}
/** Campaigns that come from somewhere else (N: { brand, camps, note, go }) onto a form of their own. An unsaved campaign on screen: asked first (fuAskHtml). */
function fuOffer(N) {
  if (!CB.f) { const k = fuKept(); if (k) fuPut(k.F, fuSafe(k.F) ? 0 : k.at); }
  Object.assign(CB, { way: 'full', tab: 'build', done: null, ask: null, note: '' });
  if (CB.f && fuHeld(CB.f) && !fuSafe(CB.f)) Object.assign(FU, { ask: 'next', next: N }); else fuNextIn(N);
}
function fuNextIn(N) {
  const F = fuFresh(N.brand);
  F.camps = N.camps;
  if (CB.brand !== 'ALL') CB.brand = N.brand;
  fuPut(F);
  FU.note = N.note;
  fuTouch();
}
// Quick's build, as it stands on screen. Quick keeps it.
function fuQuickIn() {
  const M = cbModel(), X = cbBuild(M);
  if (!X || !X.camps.length) return;
  const used = new Set(M.names[X.brand]), d = X.B.id ? lndDraft(X.B.id) : null, n = X.camps.length;
  if (d) d.launch.camps.forEach(c => used.add(lnfLow(c.n)));       // (its own draft has these names)
  fuOffer({ brand: X.brand, camps: fuCampsOf(cbLaunch(X, M, false), { used }), go: n === 1 ? 'open the one from Quick' : `open the ${n} from Quick`,
    note: { t: `<b>${n === 1 ? 'The campaign' : `The ${n} campaigns`} from Quick.</b> Change what you like. Quick still has ${n === 1 ? 'it' : 'them'} as ${n === 1 ? 'it was' : 'they were'}: launch from one of the two, not from both.`, s: '' } });
}
// A campaign launched from here, as it was launched: a copy of it.
function fuAgainIn(x, i) {
  const c = ((x.launch || {}).camps || [])[i];
  if (!c) return;
  fuOffer({ brand: x.brand, camps: fuCampsOf(Object.assign({}, x.launch, { camps: [c] }), { used: new Set(cbModel().names[x.brand]), copy: true }), go: 'open the copy',
    note: { t: `<b>Copied "${cbEsc(c.n)}"</b> as it was launched. It starts paused, under a new name.`, s: 'For the bids it has at Amazon now, press Copy a campaign and find it there.' } });
}
function fuBarHtml(X) {
  const n = X.points.filter(p => p.tone !== 'ok').length;
  return `<div class="fu-bar"><span><b>${staMoney(X.F.camps.reduce((t, x) => t + (Number(x.bud) || 0), 0))} a day</b><small>${n ? `${n} to look at` : 'Nothing to look at'}</small></span><button type="button" data-fugo="1">Check and launch</button></div>`;
}
// How tall the checks are: they scroll until their end is seen, then stay (ppc-layout.css).
function fuFit() { const el = $('cbBody').querySelector('.fu-check'); if (el && el.offsetHeight) el.style.setProperty('--fu-h', el.offsetHeight + 'px'); }
// The checks alone, drawn again: for a date that is still being typed (a form drawn anew would begin its field again).
function fuSide() {
  const X = fuBuild(), body = $('cbBody');
  [['.fu-check', fuCheckHtml], ['.fu-bar', fuBarHtml]].forEach(([s, f]) => { const el = body.querySelector(s); if (el) el.outerHTML = f(X); });
  fuFit();
}
/* A FIELD THAT IS LEFT draws the page anew, but only once the focus has reached the next one (Tab), and never between the two halves of a press: the button under the mouse would be gone. */
function fuLater() { FU.late = true; setTimeout(fuLate, 0); }
function fuLate() {
  if (!FU.late || FU.press || !cbFullB() || !cbOpen()) return;
  const a = document.activeElement;
  if (a && a.type === 'date' && (a.dataset || {}).fu) { fuSide(); return; }
  renderBuilder();
}
function fuPress(pane) {
  pane.addEventListener('mousedown', e => { FU.press = !e.button; }, true);
  ['mouseup', 'dragend', 'blur'].forEach(t => window.addEventListener(t, () => { if (FU.press) { FU.press = false; setTimeout(fuLate, 0); } }, true));
  try { window.matchMedia('(max-width:760px)').addEventListener('change', () => { if (cbFullB()) fuLater(); }); } catch (e) { /* a browser without it: the next drawing does it */ }
  // left with something typed that no change was told of: the page was drawn under the hands of whoever typed it
  pane.addEventListener('focusout', e => { const t = e.target || {}; if (!(t.dataset || {}).fu || t.tagName !== 'INPUT') return; if (FU.late) setTimeout(fuLate, 0); else if (t.value !== t.defaultValue) fuChange(t); });
}
// Drawn again while somebody types (figures or names came in): the focus stays where it is, a field with what stands in it.
function fuAt() {
  const a = document.activeElement, body = $('cbBody');
  if (!a || !body.contains || !body.contains(a)) return null;
  const d = a.dataset || {}, k = Object.keys(d)[0], sel = a.id ? '#' + a.id : k ? `[data-${k}="${String(d[k]).replace(/["\\]/g, '\\$&')}"]` : '', field = /^(INPUT|TEXTAREA)$/.test(a.tagName || '');
  return sel ? { sel, v: field ? a.value : null, s: field && a.type !== 'date' ? [a.selectionStart, a.selectionEnd] : null } : null;
}
function fuBack(at) {
  if (!at) return;
  let el = null;
  try { el = $('cbBody').querySelector(at.sel); } catch (e) { /* no such place */ }
  if (!el) return;
  if (at.v != null && el.value !== at.v) el.value = at.v;
  try { el.focus({ preventScroll: true }); if (at.s) el.setSelectionRange(at.s[0], at.s[1]); } catch (e) { /* a date has no place in it */ }
}

/* ---------- what is typed ---------- */
const fuNum = v => { const n = Number(String(v).replace(/[$,%\s]/g, '')); return isFinite(n) && n > 0 ? n : 0; };
// Is it safe to take it off the screen: a draft that holds it as it is?
const fuSafe = F => { const d = F.id ? lndDraft(F.id) : null; return !!d && JSON.stringify((d.draft || {}).f || null) === JSON.stringify(fuPack(F)); };
/** Keywords typed or pasted go into the ad group on screen; what became of them is said under the field. → what stays in the field: those that are too long. */
function fuTyped(text) {
  const X = fuBuild(), F = X.F, S = fuSplit(text), l = S.long.length;
  if (!S.list.length && !l) return '';
  if (!F.mt.length) { FU.say = { k: 'kw', t: 'Pick a match type first.', bad: true }; return text; }
  const n = fuAddKw(X.g, S.list, F.mt, (t, m) => fuBid(F.from, fuFig(X.M, X.b, t), X.cost, m)), as = F.mt.map(m => m).join(' and ');
  if (n.add) fuTouch();
  FU.say = { k: 'kw', bad: l > 0, t: [S.list.length ? (n.add ? `${fuS(n.add, 'keyword')} added, as ${F.mt.length === 3 ? 'broad, phrase and exact' : as}.` : '') : '', n.had ? `${fuS(n.had, 'keyword')} ${n.had === 1 ? 'was' : 'were'} in it already and ${n.had === 1 ? 'stays' : 'stay'} as ${n.had === 1 ? 'it is' : 'they are'}.` : '',
    l ? `${l === 1 ? 'One is' : `${l} are`} too long: Amazon takes ${STA.KW.words} words and ${STA.KW.chars} characters.` : ''].filter(Boolean).join(' ') };
  return S.long.join(', ');
}
// A list of keywords into the ad group on screen, and what became of it.
function fuListIn(text) {
  const X = fuBuild(), F = X.F, T = fuTable(text), n = fuAddRows(X.g, F.mt.length ? T.rows : T.rows.filter(r => r.mt), F.mt, (t, m) => fuBid(F.from, fuFig(X.M, X.b, t), X.cost, m)), out = T.long.length + T.odd.length;
  if (n.add) fuTouch();
  FU.say = { k: 'kw', bad: out > 0, t: [n.add ? `${fuS(n.add, 'keyword')} added.` : '', n.had ? `${n.had} ${n.had === 1 ? 'was' : 'were'} in it already and ${n.had === 1 ? 'stays as it is' : 'stay as they are'}.` : '', T.long.length ? `${T.long.length === 1 ? 'One is' : `${T.long.length} are`} too long: Amazon takes ${STA.KW.words} words and ${STA.KW.chars} characters.` : '', T.odd.length ? `Left out: ${T.odd.slice(0, 3).map(o => `${o.t} (${o.why})`).join(', ')}.` : ''].filter(Boolean).join(' ') };
  return T.long;
}
// Negatives typed or pasted: keywords (mt: their match type), products. → what stays in the field.
function fuNegIn(text, mt) {
  const l = [...new Set(String(text || '').split(/[\n\r\t,;]+/).map(fuText).filter(Boolean))];
  if (!l.length) return '';
  const n = fuAddNeg(fuNegOf(CB.f), l.slice(0, FUC.WORDS), mt), W = STA.NEG[mt];
  if (n.add) fuTouch();
  FU.say = { k: 'neg', bad: n.long.length > 0, long: mt === 'negativePhrase' && n.long.some(t => t.split(' ').length <= STA.NEG.negativeExact.words && t.length <= STA.NEG.negativeExact.chars), t: [n.add ? `${fuS(n.add, 'negative')} added.` : '', n.had ? `${n.had} ${n.had === 1 ? 'was' : 'were'} there already.` : '', n.long.length ? `${n.long.length === 1 ? 'One is' : `${n.long.length} are`} too long: ${W.t.toLowerCase()} takes ${W.words} words.` : ''].filter(Boolean).join(' ') };
  return n.long.join(', ');
}
function fuNegAIn(text) {
  const o = fuNegOf(CB.f), r = fuAsins(text), add = r.list.filter(a => !o.negA.includes(a));
  if (!r.list.length && !r.bad.length) return '';
  o.negA.push(...add);
  if (add.length) fuTouch();
  FU.say = { k: 'nega', bad: r.bad.length > 0, t: [add.length ? `${fuS(add.length, 'product')} added.` : '', r.list.length > add.length ? `${r.list.length - add.length} ${r.list.length - add.length === 1 ? 'was' : 'were'} there already.` : '', r.bad.length ? `${r.bad.length === 1 ? 'One is' : `${r.bad.length} are`} no ASIN and no Amazon link.` : ''].filter(Boolean).join(' ') };
  return r.bad.join(' ');
}
// Products into the ad group on screen: ASINs, each with its SKU (sku: the one that was asked for).
function fuAddProds(M, b, g, list) {
  const has = new Set(g.prods.map(p => p.sku));
  let n = 0;
  list.forEach(x => { const sku = x.sku || cbSkuOf(M, b, x.a); if (sku && !has.has(sku)) { has.add(sku); g.prods.push({ sku, asin: x.a }); n++; } });
  if (n) fuTouch();
  return n;
}
function fuListed(text) {
  const X = fuBuild(), { M, b, g } = X, bySku = new Map(), asins = new Set(), miss = [], hit = [];
  M.skus.forEach((s, k) => { if (k.startsWith(b + '|')) { const a = k.slice(b.length + 1); asins.add(a); s.forEach(x => bySku.set(staLow(x), { sku: x, a })); } });
  [...new Set(String(text || '').split(/[\n\r\t,;]+/).map(t => t.trim()).filter(Boolean))].forEach(t => { const x = bySku.get(staLow(t)), a = t.toUpperCase(); if (x) hit.push(x); else if (asins.has(a) && cbSkuOf(M, b, a)) hit.push({ a }); else miss.push(t); });
  if (!hit.length && !miss.length) return '';
  const n = fuAddProds(M, b, g, hit), had = hit.length - n;
  FU.say = { k: 'prod', t: [n ? `${fuS(n, 'product')} added.` : '', had ? `${had} ${had === 1 ? 'was' : 'were'} in it already.` : '', miss.length ? `Not found in ${staBrandName(b)}: ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? ` and ${miss.length - 5} more` : ''}.` : ''].filter(Boolean).join(' ') };
  return miss.join('\n');
}
// The bid that is open is taken over ('ok'), or its match type goes ('out').
function fuEdEnd(how) {
  const e = FU.ed, g = CB.f && fuG(CB.f), there = e && g && fuEdGet(g, e) != null;
  FU.ed = null;
  if (!there) return;
  if (how === 'out') { fuEdOut(g, e); fuTouch(); } else if (how === 'ok' && e.v != null) { const v = fuNum(e.v); if (!v || v >= STA.MIN_BID) { fuEdSet(g, e, v ? staR2(Math.min(v, 1000)) : 0); fuTouch(); } }
}

/* ---------- its controls (called by cbWire) ---------- */
// at(selector): the pressed element; again(selector): draw, and keep the focus there. → true when it was one of this page's.
async function fuClick(at, again) {
  let b;
  if ((b = at('[data-cbway]'))) {
    if (CB.way !== b.dataset.cbway) { CB.way = b.dataset.cbway; CB.done = null; CB.note = ''; CB.ask = null; }
    again(`[data-cbway="${CB.way}"]`);
    return true;
  }
  if (at('#cbToFull')) { fuQuickIn(); again('[data-fuci="0"]'); return true; }
  if (!cbFullOn() || CB.tab !== 'build') return false;
  if ((b = at('[data-fubrand]'))) { fuPut(fuFresh(b.dataset.fubrand)); again('[data-fu="n"]'); return true; }
  if ((b = at('[data-fuask]'))) { await fuAnswer(b.dataset.fuask); return true; }
  const F = CB.f;
  if (!F) return false;
  const c = fuC(F), g = fuG(F);
  if (FU.ed && !at('.fu-ed') && !at('[data-fued]')) {          // a press beside the open bid takes it over; what was pressed is done too
    fuEdEnd('ok');
    if (!at('button')) { renderBuilder(); return true; }
  }
  if ((b = at('[data-fued]'))) { const e = FU.ed, k = e ? fuEdKey(e) : ''; fuEdEnd(b.dataset.fued); again(b.dataset.fued !== 'out' ? `[data-fusq="${k}"]` : e && e.k === 'pg' ? '#fuPg' : e && e.k === 'ct' ? '[data-fuct="1"]' : e && e.k === 'au' ? `[data-fuau="${e.m}"]` : `[data-fuon="${k}"]`); }
  else if ((b = at('[data-fustep]'))) { const e = FU.ed; if (e) { const v = fuNum(e.v != null ? e.v : fuEdGet(g, e) || g.bid) || g.bid; e.v = Math.max(STA.MIN_BID, staR2(v * (1 + Number(b.dataset.fustep) / 100))).toFixed(2); fuEdShow(); } }
  else if ((b = at('[data-fusq]'))) { FU.ed = fuEdOf(b.dataset.fusq); renderBuilder(); fuEdFocus(); }
  else if ((b = at('[data-fuon]'))) { const [i, m] = b.dataset.fuon.split('|'), X = fuBuild(), k = g.kw[Number(i)]; if (k) { k.b[m] = fuBid(F.from, fuFig(X.M, X.b, k.t), X.cost, m); fuTouch(); } again(`[data-fusq="${b.dataset.fuon}"]`); }
  else if ((b = at('[data-fukw]'))) { g.kw.splice(Number(b.dataset.fukw), 1); fuTouch(); again('#fuKw'); }
  else if ((b = at('[data-fumt]'))) { const m = b.dataset.fumt; F.mt = FU_MT.filter(x => (x === m ? !F.mt.includes(m) : F.mt.includes(x))); fuTouch(); again(`[data-fumt="${m}"]`); }
  else if (at('[data-fukwadd]')) fuTypeIn(again);
  else if (at('[data-fupgadd]')) fuTypeIn(again, '#fuPg');
  else if ((b = at('[data-fupt]'))) { g.pt = b.dataset.fupt === '1'; FU.say = null; FU.list = null; FU.all = false; fuTouch(); again(`[data-fupt="${b.dataset.fupt}"]`); }
  else if ((b = at('[data-funx]'))) { FU.px = b.dataset.funx === '1'; again(`[data-funx="${b.dataset.funx}"]`); }
  else if ((b = at('[data-fupx]'))) { const [i, x] = b.dataset.fupx.split('|'), p = g.pages[Number(i)]; if (p && !!p.x !== (x === '1')) { if (g.pages.some(o => o !== p && o.a === p.a)) g.pages.splice(Number(i), 1); else p.x = x === '1'; fuTouch(); } again(`[data-fupx="${b.dataset.fupx}"]`); }
  else if ((b = at('[data-fupgx]'))) { g.pages.splice(Number(b.dataset.fupgx), 1); fuTouch(); again('#fuPg'); }
  else if ((b = at('[data-fuct]'))) { FU.ct = b.dataset.fuct === '1'; FU.say = null; again(`[data-fuct="${b.dataset.fuct}"]`); }
  else if ((b = at('[data-fucask]'))) { if (!b.disabled) await fuAskCats(); }
  else if ((b = at('[data-fucadd]'))) { const X = fuBuild(), id = b.dataset.fucadd, x = ((FU.cats && FU.cats.l) || []).find(y => y.id === id); if (x && !g.cats.some(y => y.id === id && !y.pr && !y.r)) { g.cats.push({ id, t: x.t, path: x.path || '', pr: '', p: 0, r: 0, bid: F.from === 'def' ? 0 : X.cost.product || 0 }); fuTouch(); } again('[data-fuct="1"]'); }
  else if ((b = at('[data-fuctx]'))) { g.cats.splice(Number(b.dataset.fuctx), 1); fuTouch(); again('[data-fuct="1"]'); }
  else if ((b = at('[data-fuau]'))) { const a = g.auto.find(x => x.k === b.dataset.fuau); if (a) { a.on = !a.on; fuTouch(); } again(`[data-fuau="${b.dataset.fuau}"]`); }
  else if ((b = at('[data-fuamz]'))) {
    const X = fuBuild(), am = fuAmz(X), k = b.dataset.fuamz, l = fuAskList(X.c, X.g);
    if (k === 'ask') { if (!b.disabled) await fuAskBids(); return true; }
    if (am && k === 'use') { am.wasG = X.g; am.was = l.map(x => [x, fuAmzNow(X, x)]); l.forEach(x => { const v = am.m.get(`${x.k}|${x.t}`); if (v) fuAmzSet(X, x, v[1]); }); fuTouch(); } else if (am && am.was && am.wasG === X.g) { am.was.forEach(([x, v]) => { if (v != null) fuAmzSet(X, x, v); }); am.was = null; fuTouch(); }
    again(k === 'use' ? '[data-fuamz="back"]' : '[data-fuamz]');
  }
  else if ((b = at('[data-fuamz1]'))) { if (FU.ed) { FU.ed.v = Number(b.dataset.fuamz1).toFixed(2); fuEdShow(); } }
  else if (at('#cbCopy')) { FU.cop = !FU.cop; FU.cq = ''; FU.note = null; if (FU.cop) aidLoad().then(() => { if (FU.cop && cbFullB()) fuLater(); }); again(FU.cop ? '#fuCq' : '#cbCopy'); }
  else if (at('[data-fucop]')) { FU.cop = false; again('#cbCopy'); }
  else if ((b = at('[data-fucopy]'))) { if (fuCopyIn(b.dataset.fucopy)) again('[data-fu="n"]'); }
  else if (at('[data-funote]')) { FU.note = null; again('[data-fu="n"]'); }
  else if ((b = at('[data-fuci]'))) { Object.assign(F, { ci: Number(b.dataset.fuci), gi: 0 }); fuTurn(); again(`[data-fuci="${F.ci}"]`); }
  else if (at('[data-funewc]')) { F.camps.push(fuCamp(g.bid, c.bud)); Object.assign(F, { ci: F.camps.length - 1, gi: 0 }); fuTurn(); FU.part = 'set'; fuTouch(); again('[data-fu="n"]'); }
  else if (at('[data-fucgone]')) {
    if (fuHeld({ camps: [c] }) && !FU.csure) FU.csure = true;
    else { F.camps.splice(F.camps.indexOf(c), 1); Object.assign(F, { ci: Math.max(0, Math.min(F.ci, F.camps.length - 1)), gi: 0 }); fuTurn(); fuTouch(); }
    again(FU.csure ? '[data-fucgone]' : `[data-fuci="${F.ci}"]`);
  }
  else if ((b = at('[data-fugi]'))) { F.gi = Number(b.dataset.fugi); Object.assign(FU, { say: null, all: false, allp: false, gsure: false, list: null }); again(`[data-fugi="${F.gi}"]`); }
  else if (at('[data-funew]')) {
    let n = c.groups.length + 1;
    while (c.groups.some(x => lnfLow(x.n) === `ad group ${n}`)) n++;
    c.groups.push(fuGroup(`Ad group ${n}`, g.bid));
    F.gi = c.groups.length - 1;
    Object.assign(FU, { say: null, all: false, allp: false, gsure: false, list: null, pick: '', part: 'ag' });
    fuTouch();
    again('[data-fu="gn"]');
  }
  else if (at('[data-fugone]')) {
    if ((g.prods.length || g.kw.length || g.pages.length || g.cats.length || g.neg.length || g.negA.length) && !FU.gsure) FU.gsure = true;
    else { c.groups.splice(c.groups.indexOf(g), 1); F.gi = Math.max(0, Math.min(F.gi, c.groups.length - 1)); FU.gsure = false; FU.say = null; fuTouch(); }
    again('[data-fugone]');
  }
  else if (at('[data-fusame]')) { const s = c.groups.find(x => x !== g && x.prods.length); if (s) { g.prods = s.prods.map(p => Object.assign({}, p)); fuTouch(); } again('[data-fupick="find"]'); }
  else if (at('[data-fupasted]')) { const long = fuListIn(FU.list); FU.list = long.length ? long.join('\n') : null; again(FU.list == null ? '#fuKw' : '#fuList'); }
  else if (at('[data-fupaste]')) { FU.list = FU.list == null ? '' : null; FU.say = null; again(FU.list == null ? '[data-fupaste]' : '#fuList'); }
  else if ((b = at('[data-funw]'))) { FU.nw = b.dataset.funw; FU.say = null; again(`[data-funw="${FU.nw}"]`); }
  else if ((b = at('[data-funmt]'))) { FU.nmt = b.dataset.funmt; again(`[data-funmt="${FU.nmt}"]`); }
  else if (at('[data-funegadd]')) fuTypeIn(again, '#fuNeg');
  else if (at('[data-funegex]')) { const el = $('cbBody').querySelector('#fuNeg'); if (el) el.value = fuNegIn(el.value, 'negativeExact'); again('#fuNeg'); }
  else if (at('[data-funegaadd]')) fuTypeIn(again, '#fuNegA');
  else if ((b = at('[data-funegx]'))) { fuNegOf(F).neg.splice(Number(b.dataset.funegx), 1); fuTouch(); again('#fuNeg'); }
  else if ((b = at('[data-funegax]'))) { fuNegOf(F).negA.splice(Number(b.dataset.funegax), 1); fuTouch(); again('#fuNegA'); }
  else if ((b = at('[data-fustate]'))) { c.state = b.dataset.fustate; fuTouch(); again(`[data-fustate="${c.state}"]`); }
  else if ((b = at('[data-fuauto]'))) { c.auto = b.dataset.fuauto === '1'; fuTouch(); again(`[data-fuauto="${b.dataset.fuauto}"]`); }
  else if ((b = at('[data-fustrat]'))) { c.strat = b.dataset.fustrat; fuTouch(); again(`[data-fustrat="${c.strat}"]`); }
  else if ((b = at('[data-fupick]'))) { const k = b.dataset.fupick; FU.pick = FU.pick === k ? '' : k; FU.say = null; again(FU.pick === 'find' ? '#fuQ' : FU.pick === 'list' ? '#fuTxt' : `[data-fupick="${k}"]`); }
  else if ((b = at('[data-fufam]'))) { const k = b.dataset.fufam; FU.fam = FU.fam === k ? '' : k; again(`[data-fufam="${k}"]`); }
  else if ((b = at('[data-fuaddf]'))) { const X = fuBuild(), f = fuSearch(X.M, X.b, FU.q).find(x => x.pk === b.dataset.fuaddf); FU.pick = 'find'; if (f) fuAddProds(X.M, X.b, g, f.sz); again(`[data-fufam="${b.dataset.fuaddf}"]`); }
  else if ((b = at('[data-fuadd1]'))) { const X = fuBuild(); FU.pick = 'find'; fuAddProds(X.M, X.b, g, [{ a: b.dataset.fuadd1 }]); again(`[data-fufam="${FU.fam}"]`); }
  else if (at('[data-fulist]')) { const el = $('cbBody').querySelector('#fuTxt'), left = fuListed(el ? el.value : ''); if (el) el.value = left; again('#fuTxt'); }
  else if ((b = at('[data-fudrop]'))) { g.prods = g.prods.filter(p => p.sku !== b.dataset.fudrop); fuTouch(); again('[data-fupick="find"]'); }
  else if (at('[data-fuallp]')) { FU.allp = true; again('[data-fudrop]'); }
  else if (at('[data-fuall]')) { FU.all = true; again('#fuKw'); }
  else if (at('[data-fupts]')) { FU.pts = true; again('.fu-pts .sta-linkbtn'); }
  else if ((b = at('[data-fuout]'))) { const t = b.dataset.fuout, x = t.startsWith('name|') ? F.camps[Number(t.slice(5))] : null; if (x) x.n = fuFree(fuBuild().L.camps[F.camps.indexOf(x)].n, fuUsed(fuBuild().M, F, x)); else fuTake(F, t); fuTouch(); again('.fu-pts .sta-linkbtn'); }
  else if (at('[data-furows]')) { FU.rows = !FU.rows; again('[data-furows]'); if (FU.rows) { const el = $('cbBody').querySelector('.fu-rowsec'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } }
  else if ((b = at('[data-fupart]'))) { const k = b.dataset.fupart; FU.part = FU.part === k ? '' : k; again(`[data-fupart="${k}"]`); }
  else if (at('[data-fugo]')) { const el = $('cbBody').querySelector('.fu-check'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
  else if (at('[data-cbdraft]')) await fuDraftSave();
  else if (at('#cbAgain')) {
    if (CB.done || !fuHeld(F) || fuSafe(F) || FU.sure) { const br = F.brand; CB.done = null; fuForget(); fuPut(fuFresh(br)); renderBuilder(); } else { FU.sure = true; renderBuilder(); }
  } else return false;
  return true;
}
// Another campaign is on screen: what was open in the last one closes.
const fuTurn = () => Object.assign(FU, { say: null, all: false, allp: false, list: null, pick: '', gsure: false, csure: false, ed: null });
const fuEdFocus = () => { const el = $('cbBody').querySelector('#fuEd'); if (el) { el.focus({ preventScroll: true }); if (el.select) el.select(); } };
// A step was pressed: the field and the most it can cost, without drawing the page.
function fuEdShow() {
  const body = $('cbBody'), el = body.querySelector('#fuEd'), most = body.querySelector('#fuEdMost'), c = fuC(CB.f);
  if (el) el.value = FU.ed.v;
  if (most) most.textContent = staMoney(Math.max(...LNF_PLC.map(([p]) => fuMost(c, fuNum(FU.ed.v), p))));
}
// What stands in a field goes in: a keyword, a negative keyword, a negative product.
function fuPgIn(text) {
  const X = fuBuild(), r = fuAsins(text), mine = new Set(X.g.prods.map(p => p.asin)), n = fuAddPages(X.g, r.list, FU.px, () => (X.F.from === 'def' ? 0 : X.cost.product || 0));
  if (!r.list.length && !r.bad.length) return '';
  if (n.add) fuTouch();
  FU.say = { k: 'pg', bad: r.bad.length > 0, t: [n.add ? `${fuS(n.add, 'product')} added.` : '', n.had ? `${n.had} ${n.had === 1 ? 'was' : 'were'} there already.` : '', r.list.some(a => mine.has(a)) ? 'One of them is a product you advertise here.' : '', r.bad.length ? `${r.bad.length === 1 ? 'One is' : `${r.bad.length} are`} no ASIN and no Amazon link.` : ''].filter(Boolean).join(' ') };
  return r.bad.join(' ');
}
const FU_IN = { '#fuPg': t => fuPgIn(t), '#fuKw': t => fuTyped(t), '#fuNeg': t => fuNegIn(t, FU.nmt), '#fuNegA': t => fuNegAIn(t) };
function fuTypeIn(again, sel) {
  const s = sel || '#fuKw', el = $('cbBody').querySelector(s);
  if (!el) return;
  el.value = FU_IN[s](el.value);
  again(s);
}
// A field was left, or a list picked from. A value that is not one is put back. → true when it was one of this page's.
function fuChange(t) {
  const f = (t.dataset || {}).fu, F = CB.f;
  if (!f || !F || !cbFullOn()) return false;
  if (f === 'edbid') return true;      // (taken over when it is closed)
  if (fuSet(F, f, t.value)) fuTouch();
  fuLater();
  return true;
}
function fuSet(F, f, v) {
  const c = fuC(F), g = fuG(F), n = fuNum(v), day = lnfDay(v);
  if (f === 'n') { const X = fuBuild(), own = X.L.camps[F.ci || 0].n, x = lnfTyped(v); if (!lnfTyped(c.n) && x === own) return false; c.n = x; }
  else if (f === 'pf') c.pf = v;
  else if (f === 'start') { if (!day) return false; c.start = day > lnfStart('') ? day : ''; }
  else if (f === 'end') c.end = day;
  else if (f === 'bud') { if (!n) return false; c.bud = staR2(Math.min(n, 1000000)); }
  else if (f === 'gn') g.n = lnfTyped(v);
  else if (f === 'gbid') { if (!n) return false; g.bid = staR2(Math.min(n, 1000)); }
  else if (f === 'from') F.from = v === 'def' ? 'def' : 'now';
  else if (/^c(pr|p|rt)-\d+$/.test(f)) { const [k, i] = f.split('-'), x = g.cats[Number(i)]; if (!x) return false; if (k === 'cpr') x.pr = ['<', '>'].includes(v) ? v : ''; else if (k === 'cp') { if (!n) return false; x.p = staR2(Math.min(n, 100000)); } else x.r = [1, 2, 3, 4].includes(Number(v)) ? Number(v) : 0; }
  else if (f.startsWith('plc-')) c.plc[f.slice(4)] = Math.min(LNF.PLC_MAX, Math.round(n));
  else return false;
  return true;
}
let FU_QT = 0;
// Typing: the search looks as it is typed; the bid that is open says what it can cost.
function fuInput(t) {
  if (!cbFullOn() || !CB.f) return;
  if (t.id === 'fuQ') { FU.q = t.value; clearTimeout(FU_QT); FU_QT = setTimeout(() => { const el = $('cbBody').querySelector('#fuHits'); if (el) { FU.fam = ''; const d = document.createElement('div'); d.innerHTML = fuFindHtml(fuBuild()); const h = d.querySelector('#fuHits'); el.innerHTML = h ? h.innerHTML : ''; } }, 180); }
  else if (t.id === 'fuCq') { FU.cq = t.value; clearTimeout(FU_QT); FU_QT = setTimeout(() => { const el = $('cbBody').querySelector('#fuCps'); if (el && FU.cop) { const d = document.createElement('div'); d.innerHTML = fuCopyHtml(fuBuild()); const h = d.querySelector('#fuCps'); el.innerHTML = h ? h.innerHTML : ''; } }, 180); }
  else if (t.id === 'fuEd' && FU.ed) { FU.ed.v = t.value; fuEdShow(); }
  else if (t.id === 'fuList') { FU.list = t.value; clearTimeout(FU_QT); FU_QT = setTimeout(() => { const el = $('cbBody').querySelector('#fuPv'); if (el && FU.list != null) el.innerHTML = fuPvHtml(fuBuild()); }, 180); }
}
function fuKey(e, again) {
  const t = e.target || {};
  if (!cbFullOn() || !CB.f) return;
  if (FU_IN['#' + t.id] && e.key === 'Enter') { e.preventDefault(); fuTypeIn(again, '#' + t.id); }
  else if (FU.ed && e.key === 'Escape') { const k = fuEdKey(FU.ed); e.preventDefault(); fuEdEnd(''); again(`[data-fusq="${k}"]`); }
  else if (t.id === 'fuEd' && e.key === 'Enter') { const k = fuEdKey(FU.ed); e.preventDefault(); fuEdEnd('ok'); again(`[data-fusq="${k}"]`); }
}
// A list pasted into a field of one line, which would run its lines together. For keywords its cells may hold the match type and the bid (fuTable).
function fuPaste(e, again) {
  const s = e.target && e.target.id ? '#' + e.target.id : '';
  if (!cbFullOn() || !CB.f || !FU_IN[s]) return;
  const text = e.clipboardData ? e.clipboardData.getData('text') : '';
  if (!/[\n\r\t]/.test(text.trim())) return;
  e.preventDefault();
  const was = e.target.value.trim();
  e.target.value = [was, s === '#fuKw' ? fuListIn(text).join(', ') : FU_IN[s](text)].filter(Boolean).join(', ');
  again(s);
}
// The question of fuAskHtml, answered.
async function fuAnswer(k) {
  const F = CB.f, id = FU.ask, N = FU.next;
  if (!F || CB.busy) return;
  if (k === 'stay') { FU.ask = ''; FU.next = null; if (CB.brand !== 'ALL') CB.brand = F.brand; renderBuilder(); return; }
  if (k === 'save') { await fuDraftSave(); if (!fuSafe(F)) return; }      // (not saved: it said why, and the question stands)
  fuForget();
  const x = id ? lndDraft(id) : null;
  if (x) fuOpen(x); else if (id === 'next' && N) fuNextIn(N); else fuPut(CB.brand !== 'ALL' ? fuFresh(CB.brand) : null);
  renderBuilder();
}

/* ---------- a launch, a draft ---------- */
// The item of the review list: what it holds, and what whoever approves it should look at.
function fuItem(X) {
  const w = X.points.filter(p => p.tone === 'warn').map(p => p.t + (p.s ? ` (${p.s.replace(/\.$/, '')})` : '')), ev = X.L.camps.flatMap(c => c.groups.flatMap(g => [...new Set(g.words.map(x => staWordKey(x.t)))])).filter((k, i, l) => l.indexOf(k) === i).map(k => fuTerms(X.M).get(X.b + '|' + k)).filter(Boolean).reduce((t, r) => cbSum(t, r), cbZero());
  const it = lnfItem(X.b, X.L, `Set by hand in Full.${w.length ? ` To look at: ${w.slice(0, 8).join('; ')}${w.length > 8 ? `; and ${w.length - 8} more` : ''}.` : ''}`, { c: ev.c, sp: staR2(ev.sp), o: ev.o, s: staR2(ev.s), win: X.M.win === '30' ? 'settled' : (X.M.days[X.b] || 30) + 'd' });
  return Object.assign(it, { term: X.L.prod || X.L.camps[0].n || 'Set by hand' });
}
// What cbDo sends or writes, or null when something is still to be mended.
function fuJob() {
  const F = CB.f, X = F ? fuBuild() : null;
  if (!X || !X.ok) return null;
  return { brand: X.b, L: X.L, id: F.id, fresh: fuItem(X), clear: () => { fuForget(); CB.f = null; }, back: () => {
    if (CB.f && fuHeld(CB.f)) return false;      // (another one was begun meanwhile: that one stays)
    const d = F.id ? lndDraft(F.id) : null;
    if (d) F.up = d.up; else F.id = '';
    fuPut(F);
    CB.way = 'full';
    fuTouch();
    return true;
  } };
}
/** Kept as a draft for the whole team, as it stands: nothing is checked. Changed by somebody else meanwhile: the first press says so, the second puts this one over it. */
async function fuDraftSave() {
  const F = CB.f;
  if (CB.busy || !F || !fuHeld(F)) return;
  const had = F.id ? lndDraft(F.id) : null;
  if (had && (had.up || 0) > (F.up || 0) && F.over !== had.up) {
    F.over = had.up;
    pkMsg(`This draft was changed meanwhile (${lndWhoTxt(had)}). Save again to put yours over it, or open theirs under Launched.`, true);
    return;
  }
  CB.busy = 'draft';
  renderBuilder();
  try {
    await ppchNeedPerson();
    const it = fuItem(fuBuild()), draft = { v: 2, full: true, f: fuPack(F) };
    if (had) {
      const bad = await staRlMove(had, ['draft'], cbPatch(it, { draft }), { act: 'draft-changed' });
      if (bad) throw new Error(bad);
      F.up = had.up;
    } else {
      Object.assign(it, { status: 'draft', draft, trail: [ppchEvent('drafted')] });
      await staRlSave(it, true);
      Object.assign(F, { id: it.id, up: it.up });
    }
    FU.from = 0;
    fuKeepNow();
    pkMsg('Draft saved. Everyone sees it under Launched.');
  } catch (e) { pkMsg(`Draft not saved: ${saveErrWhy(e)}`, true); }
  CB.busy = '';
  renderBuilder();
}
// A draft goes on, exactly as it was typed. One that can not be read any more opens as an empty form, and says so.
function fuOpen(x) {
  const F = fuUnpack((x.draft || {}).f);
  if (F) Object.assign(F, { id: x.id, up: x.up || 0, at: x.up || 0 }); else pkMsg('This draft could not be read, so the form is empty.', true);
  if (CB.brand !== 'ALL') CB.brand = x.brand;
  fuPut(F || fuFresh(x.brand));
  Object.assign(CB, { way: 'full', tab: 'build', done: null, ask: null, note: '' });
}
function fuDraftOpen(x) {
  if (!CB.f) { const k = fuKept(); if (k) fuPut(k.F, fuSafe(k.F) ? 0 : k.at); }      // (what this browser still holds is not lost by it: typed after the draft was saved, or another campaign)
  if (CB.f && CB.f.id === x.id && fuHeld(CB.f) && (CB.f.at || 0) >= (x.up || 0)) { Object.assign(CB, { way: 'full', tab: 'build', done: null, ask: null, note: '' }); return; }
  if (CB.f && fuHeld(CB.f) && !fuSafe(CB.f)) { FU.ask = x.id; Object.assign(CB, { way: 'full', tab: 'build', done: null, ask: null, note: '' }); return; }
  fuOpen(x);
}
// Its rows, for the page's Excel file.
function fuSheet() {
  const X = CB.f && fuHeld(CB.f) ? fuBuild() : null;
  if (!X || !X.rows.length) return [];
  const it = { kind: 'launch', launch: X.L };
  return [pkSheet('Full', [['Campaign', 'text', r => r['Campaign ID']], ['Entity', 'text', r => r.Entity], ['Ad group', 'text', r => lnfPreview(it, r).agn], ['What', 'text', r => lnfPreview(it, r).what], ['Match type', 'text', r => r['Match Type'] || ''], ['Bid or budget', 'text', r => lnfPreview(it, r).bid], ['State', 'text', r => r.State || '']], X.rows)];
}
