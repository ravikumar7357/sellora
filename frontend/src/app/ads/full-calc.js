/* ================= ADS · CAMPAIGN BUILDER, FULL: the maths of a campaign set by hand (31 Dec 2026) =================
 * No screen: ads/full.js draws it. Everything is worked out from what it is given, so it is checked by itself (tests/ads-builder-full-test.js).
 *
 * A BUILD BY HAND (CB.f): what a person typed, kept as it was typed. Nothing here follows the figures of a day: a bid is the bid it was given.
 *   { v: 1, brand, id, up (the draft it is, as in cbNew), camps: [campaign], ci, gi (the campaign and ad group on screen), mt: [the match types a new keyword gets], from: 'now' | 'def'
 *     (its bid: what you pay a click now, or the ad group's default), at (ms, last changed) }
 *   a campaign  { n (its name; '' until typed: Sellora names it after its product), state, start, end ('YYYY-MM-DD' or ''), pf, bud, auto, strat, plc: { top, rest, page }, neg, negA, groups }
 *   an ad group { n, bid (default), prods: [{ sku, asin }], pt: it targets products, not keywords (Amazon: one or the other), kw: [{ t, b: { broad?, phrase?, exact? } }], pages: [{ a, x: expanded, bid }], cats: [{ id, t, path, pr, p, r, bid }] (categories: launch-file.js), auto: [{ k, on, bid }],
 *     neg, negA }. What the other choice holds waits in it, and is not in the file.
 *   kw's b holds the match types that are on, each with its bid; 0 is "the ad group's default bid". The rest is as launch-file.js has it.
 * fuLaunch makes the launch of it (v: 2), from which the file is written.
 *
 * WHAT IS SAID ABOUT IT (fuPoints), in this order: 'todo' (not filled in yet), 'bad' (Amazon would refuse it: lnfFaults), 'warn' (the person's own choice: it never stops the file), 'ok'.
 * The rules that stop the builder's four goals (30 days of stock, for sale, no word twice) only warn here: whoever sets a campaign by hand may want it so.
 * THE MOST PAID FOR A CLICK: bid × (1 + the placement's percentage), and with "up and down" up to twice that, at every placement (so say guides of 2026; older ones say half as much
 *   beside the top of search, so what is shown is the most it can be). */
const FUC = {
  CLICKS: 10,          // a day's budget that buys fewer clicks than this says little
  WORDS: 1000,         // keywords typed in one go
  ROWS: 3000,          // rows of one launch: it is kept as one document of the review list, which holds about 1 MB
};
const FU_MT = ['broad', 'phrase', 'exact'];
const fuAuto = () => LNF_AUTO.map(([k]) => ({ k, on: true, bid: 0 }));
const fuGroup = (n, bid) => ({ n, bid, prods: [], pt: false, kw: [], pages: [], cats: [], auto: fuAuto(), neg: [], negA: [] });
const fuCamp = (bid, bud) => ({ n: '', state: 'paused', start: '', end: '', pf: '', bud, auto: false, strat: LNF.STRATEGY, plc: { top: 0, rest: 0, page: 0 }, neg: [], negA: [], groups: [fuGroup('Ad group 1', bid)] });
const fuNew = (brand, bid, bud) => ({ v: 1, brand, id: '', up: 0, camps: [fuCamp(bid, bud)], ci: 0, gi: 0, mt: ['phrase', 'exact'], from: 'now', at: 0 });
// The campaign and the ad group on screen.
const fuC = F => F.camps[Math.min(F.ci || 0, F.camps.length - 1)], fuG = F => { const c = fuC(F); return c.groups[Math.min(F.gi || 0, c.groups.length - 1)]; };
const fuText = t => lnfText(t).toLowerCase();
const fuLong = t => t.split(' ').length > STA.KW.words || t.length > STA.KW.chars;
// Has anything been put into it? (An untouched form is not worth keeping or asking about.)
const fuHeld = F => !!F && (F.camps.length > 1 || F.camps.some(c => lnfTyped(c.n) || c.groups.length > 1 || c.neg.length || c.negA.length || c.groups.some(g => g.prods.length || g.kw.length || g.pages.length || g.cats.length || g.neg.length || g.negA.length)));

/* ---------- keywords ---------- */
// Lines, commas and semicolons part them. → { list: [text, once each], long: [text] }.
function fuSplit(text) {
  const all = [...new Set(String(text || '').split(/[\n\r\t,;]+/).map(fuText).filter(Boolean))];
  return { list: all.filter(t => !fuLong(t)).slice(0, FUC.WORDS), long: all.filter(fuLong) };
}
/** A list pasted, as from Excel: a line is a keyword; its match type and its bid may stand in cells of their own beside it, in any order (a line of headings is passed over). Without cells it is read
 *  as fuSplit reads it. → { rows: [{ t, mt: a match type or '' (none given), bid: dollars or 0 }], long: [text], odd: [{ t, why }] }. */
const FU_MTS = { broad: 'broad', phrase: 'phrase', exact: 'exact', 'broad match': 'broad', 'phrase match': 'phrase', 'exact match': 'exact' }, FU_HEADS = /^(keywords?( text)?|search terms?|match ?types?|(max |keyword |default )?bids?|words?)$/i;
function fuTable(text) {
  const out = { rows: [], long: [], odd: [] }, seen = new Set();
  String(text || '').split(/[\n\r]+/).forEach((line, li) => {
    if (!line.trim()) return;
    let c = line.split('\t').map(x => x.trim());
    if (c.length === 1 && /[,;]\s*(broad|phrase|exact)( match)?\s*([,;]|$)/i.test(line)) c = line.split(/[,;]/).map(x => x.trim());
    const put = (t, mt, bid) => { const k = fuText(t); if (!k) return; if (fuLong(k)) { if (!out.long.includes(k)) out.long.push(k); return; } const id = k + '|' + mt; if (seen.has(id)) return; seen.add(id); out.rows.push({ t: k, mt, bid }); };
    if (c.length === 1) { line.split(/[,;]/).forEach(t => put(t, '', 0)); return; }
    const cells = c.filter(Boolean);
    if (cells.length > 1 && cells.every(x => FU_HEADS.test(x)) && !cells.some(x => FU_MTS[x.toLowerCase()])) return;
    let t = '', mt = '', bid = 0, why = '';
    cells.forEach(x => {
      const m = FU_MTS[x.toLowerCase()], n = /^[$€£]?\s*\d+([.,]\d+)?\s*[$€£]?$/.test(x) ? Number(x.replace(/[$€£\s]/g, '').replace(',', '.')) : NaN;
      if (m && t) mt = m; else if (!isNaN(n) && t) { bid = n; } else if (!t) t = x; else if (/negative/i.test(x)) why = 'it is a negative keyword';
    });
    if (bid && (bid < STA.MIN_BID || bid > 1000)) why = `its bid of ${staMoney(bid)} is not one Amazon takes`;
    if (why) out.odd.push({ t: fuText(t), why }); else put(t, mt, staR2(bid));
  });
  out.rows = out.rows.slice(0, FUC.WORDS);
  return out;
}
/** Keywords put into an ad group, each with the match types mt, at bidOf(text, match type). One that is there gets the match types it does not have; its bids stay.
 *  → { add: keywords (word and match type) that are new, had: those that were there }. */
function fuAddKw(g, list, mt, bidOf) {
  const at = new Map(g.kw.map(k => [k.t, k])), n = { add: 0, had: 0 };
  list.forEach(t => {
    let k = at.get(t);
    if (!k) { k = { t, b: {} }; g.kw.push(k); at.set(t, k); }
    mt.forEach(m => { if (k.b[m] == null) { k.b[m] = bidOf(t, m); n.add++; } else n.had++; });
  });
  return n;
}
/** The rows of a pasted list into an ad group. One without a match type gets those of mt; one without a bid what bidOf says. What is there keeps its bids. → { add, had }. */
function fuAddRows(g, rows, mt, bidOf) {
  const n = { add: 0, had: 0 };
  rows.forEach(r => { const x = fuAddKw(g, [r.t], r.mt ? [r.mt] : mt, (t, m) => r.bid || bidOf(t, m)); n.add += x.add; n.had += x.had; });
  return n;
}
// The keywords of an ad group, one for each match type; its products. (None of the kind it does not target.)
const fuOnes = g => (g.pt ? [] : g.kw).flatMap(k => FU_MT.filter(m => k.b[m] != null).map(m => ({ t: k.t, mt: m, bid: k.b[m] || g.bid })));
const fuPages = g => (g.pt ? g.pages : []), fuCats = g => (g.pt ? g.cats : []);
// How many products and categories an ad group targets.
const fuTgN = g => fuPages(g).length + fuCats(g).length, fuCatN = n => (n === 1 ? '1 category' : `${staInt(n)} categories`);
/** Products to target into an ad group, alone (x: false) or with those like them. One that is there so already stays as it is. → { add, had }. */
function fuAddPages(g, list, x, bidOf) {
  const n = { add: 0, had: 0 };
  list.forEach(a => { if (g.pages.some(p => p.a === a && !!p.x === !!x)) n.had++; else { g.pages.push({ a, x: !!x, bid: bidOf(a) }); n.add++; } });
  return n;
}
// What a click costs in each of the four automatic groups now: { close, loose, subs, comp } → dollars or 0. As fuCost.
function fuCostAuto(tgs, brand, like) {
  const T = (tgs || []).filter(g => g.brand === brand && !g.bad && g.c > 0 && cbKind(g.mt) === 'Auto'), out = {};
  LNF_AUTO.forEach(([k, t]) => {
    const l = T.filter(g => staLow(g.term || '') === t), near = l.filter(g => g.ai && like(g.ai.pk)), x = (near.length ? near : l).reduce((s, g) => cbSum(s, g), cbZero());
    out[k] = x.c >= CBC.CLICKS ? Math.max(STA.MIN_BID, staR2(x.sp / x.c)) : 0;
  });
  return out;
}
/** What a click costs such ads now: { broad, phrase, exact, auto, product } → dollars or 0 (nothing to go by): the keywords and targets of products of the same kind, else of the whole brand.
 *  tgs: the model's (tgAll); like(pk): a product of the same kind. */
function fuCost(tgs, brand, like) {
  const T = (tgs || []).filter(g => g.brand === brand && !g.bad && g.c > 0), out = {};
  [['broad', 'Broad'], ['phrase', 'Phrase'], ['exact', 'Exact'], ['auto', 'Auto'], ['product', 'Product']].forEach(([k, kind]) => {
    const l = T.filter(g => cbKind(g.mt) === kind), near = l.filter(g => g.ai && like(g.ai.pk)), x = (near.length ? near : l).reduce((t, g) => cbSum(t, g), cbZero());
    out[k] = x.c >= CBC.CLICKS ? Math.max(STA.MIN_BID, staR2(x.sp / x.c)) : 0;
  });
  return out;
}
// The bid a new keyword gets: what you pay a click for it now; never paid for: what such words cost you; nothing to go by, or asked for: the default (0). fig: its figures or null.
const fuBid = (from, fig, cost, mt) => (from === 'def' ? 0 : fig && fig.c > 0 && fig.sp > 0 ? Math.max(STA.MIN_BID, staR2(fig.sp / fig.c)) : (cost || {})[mt] || 0);

/* ---------- negatives ---------- */
// ASINs in a text: typed, or in an Amazon link. → { list: [ASIN, once each], bad: [what is none] }.
function fuAsins(text) {
  const out = { list: [], bad: [] };
  String(text || '').split(/[\s,;]+/).filter(Boolean).forEach(x => { const m = /(?:\/(?:dp|gp\/product|gp\/aw\/d|product)\/|[?&]asin=)(b0[a-z0-9]{8})(?![a-z0-9])/i.exec(x), a = (m ? m[1] : x).toUpperCase(); if (!staIsAsin(a)) { if (!out.bad.includes(x)) out.bad.push(x); } else if (!out.list.includes(a)) out.list.push(a); });
  return out;
}
/** Negative keywords into o (an ad group or the campaign). → { add, had, long: [those of too many words for that match type] }. */
function fuAddNeg(o, list, mt) {
  const n = { add: 0, had: 0, long: [] }, W = STA.NEG[mt];
  list.forEach(t => { if (t.split(' ').length > W.words || t.length > W.chars) n.long.push(t); else if (o.neg.some(x => x.t === t && x.mt === mt)) n.had++; else { o.neg.push({ t, mt }); n.add++; } });
  return n;
}
/** Does a negative keyword keep the ad away from a keyword of one's own? Phrase: its words stand in it, side by side; exact: it is the same. Amazon counts one and several of a word as the same. */
function fuStops(neg, t) {
  const w = s => fuText(s).split(' ').map(x => (x.length > 3 ? x.replace(/(ie|e)?s$/, '') : x)), a = w(neg.t), b = w(t);
  if (neg.mt === 'negativeExact') return a.join(' ') === b.join(' ');
  return b.some((x, i) => a.every((y, j) => b[i + j] === y));
}

/* ---------- from something that is there: a campaign at Amazon, a launch, a Quick build ---------- */
/** A name nobody has: the name with " 2" behind it; one that ends in a number already gets the next ("X 2" → "X 3", when there is an "X" too). used: the names in use, lower case; the new one is put
 *  into it. keep: the name itself, while it is free. */
function fuFree(name, used, keep) {
  let n = lnfTyped(name), i = 2, x = n;
  if (!n) return '';
  if (!keep || used.has(lnfLow(n))) {
    const m = /^(.+) (\d{1,2})$/.exec(n);
    if (m && m[2] > 1 && used.has(lnfLow(m[1]))) { n = m[1]; i = Number(m[2]) + 1; }
    do x = `${n.slice(0, LNF.NAME_MAX - 4).trim()} ${i++}`; while (used.has(lnfLow(x)));
  }
  used.add(lnfLow(x));
  return x;
}
/** The campaigns of a launch, of the four goals or by hand, as campaigns of a form. o: { used: the names in use, copy: true: a copy (a number behind its name, paused), else the campaigns themselves }. */
function fuCampsOf(L, o) {
  return lnfForms(L).map(f => Object.assign(fuCamp(0, f.bud), { n: fuFree(f.n, o.used, !o.copy), state: !o.copy && f.state === 'enabled' ? 'enabled' : 'paused', end: o.copy ? '' : f.end || '', pf: f.pf || '', auto: !!f.auto, strat: LNF_STRAT[f.strat] ? f.strat : LNF.STRATEGY,
    plc: Object.assign({ top: 0, rest: 0, page: 0 }, f.plc), neg: (f.neg || []).map(x => ({ t: x.t, mt: x.mt })), negA: (f.negA || []).slice(), groups: f.groups.map(g => {
      const G = Object.assign(fuGroup(g.n, g.bid), { prods: (g.skus || []).map((sku, i) => ({ sku, asin: (g.asins || [])[i] || '' })), neg: (g.neg || []).map(x => ({ t: x.t, mt: x.mt })), negA: (g.negA || []).slice(), pages: (g.pages || []).map(p => ({ a: p.a, x: !!p.x, bid: p.bid || 0 })), cats: (g.cats || []).map(x => Object.assign({}, x)) });
      (g.words || []).forEach(w => fuAddKw(G, [fuText(w.t)], [w.mt], () => w.bid || 0));
      G.pt = !G.kw.length && G.pages.length + G.cats.length > 0;
      if ((g.auto || []).length) G.auto = fuAuto().map(a => { const y = g.auto.find(z => z.k === a.k); return y ? { k: a.k, on: !!y.on, bid: y.bid || 0 } : a; });
      return G;
    }) }));
}
/** A campaign of Amazon's record as a campaign of a form: what is on in it. (All its ad groups paused: those.) The old one is only read.
 *  R: the record as it was read ({ cp, ag, kw, tg, neg }: backend, ent.ts), ads: its product ads [{ ag, sku, asin, on }], o: { n: the new name, pf: its portfolio, bid, bud: for what has none }.
 *  → { c: the campaign, left: [what did not come along, in words] }, or null when the record does not have it. */
function fuCopy(R, cid, ads, o) {
  const P = (R.cp || {})[cid];
  if (!P) return null;
  const G = Object.entries(R.ag || {}).filter(x => String(x[1][0]) === cid), up = G.filter(x => cbOn(x[1][3])), left = [], c = fuCamp(0, P[2] > 0 ? P[2] : o.bud), n = { kw: 0, tg: 0, ad: 0 }, cat = [], nob = [], odd = [], S = (k, t) => `${staInt(k)} ${t}${k === 1 ? '' : 's'}`, few = l => l.slice(0, 3).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  const by = (l, i) => { const m = new Map(); (l || []).forEach(x => { if (String(x[2]) === cid) (m.get(String(x[i])) || m.set(String(x[i]), []).get(String(x[i]))).push(x); }); return m; }, kw = by(R.kw, 1), tg = by(R.tg, 1), neg = by((R.neg || []).filter(x => x[0] === 'ag'), 3);
  const page = s => { const m = /^asin(-expanded)?="([^"]+)"$/i.exec(String(s).trim()), a = m ? m[2].toUpperCase() : ''; return m && staIsAsin(a) ? { a, x: !!m[1] } : null; };
  const no = (to, l) => l.forEach(x => { const mt = /PHRASE/i.test(x[5]) ? 'negativePhrase' : /EXACT/i.test(x[5]) ? 'negativeExact' : '', t = fuText(x[4]), p = mt ? null : page(x[4]); if (mt ? !t : !p) odd.push(String(x[4])); else if (mt) { if (!to.neg.some(y => y.t === t && y.mt === mt)) to.neg.push({ t, mt }); } else if (!to.negA.includes(p.a)) to.negA.push(p.a); });
  Object.assign(c, { n: o.n, pf: o.pf || '', auto: /^AUTO/i.test(P[7] || ''), strat: LNF_STRAT[P[3]] ? P[3] : LNF.STRATEGY, plc: Object.fromEntries(LNF_PLC.map(([k], i) => [k, Math.min(LNF.PLC_MAX, Math.max(0, Math.round(Number(P[4 + i]) || 0)))])) });
  no(c, (R.neg || []).filter(x => x[0] === 'cp' && String(x[2]) === cid));
  c.groups = (up.length ? up : G).map(([id, g]) => {
    const x = fuGroup(lnfTyped(g[1]) || 'Ad group 1', g[2] > 0 ? g[2] : o.bid);
    ads.filter(a => String(a.ag) === id).forEach(a => { if (!a.on) n.ad++; else if (!a.asin) nob.push(a.sku); else if (!x.prods.some(p => p.sku === a.sku)) x.prods.push({ sku: a.sku, asin: a.asin }); });
    (kw.get(id) || []).forEach(k => { const t = fuText(k[3]), m = staLow(k[4]); if (!cbOn(k[6])) n.kw++; else if (t && LNF_MATCH[m]) fuAddKw(x, [t], [m], () => k[5] || 0); });
    if (c.auto) x.auto = fuAuto().map(a => { const t = (tg.get(id) || []).find(y => staLow(y[3]) === LNF_AUTO.find(z => z[0] === a.k)[1]); return t ? { k: a.k, on: cbOn(t[5]), bid: t[4] || 0 } : a; });
    else (tg.get(id) || []).forEach(t => { const p = page(t[3]); if (!cbOn(t[5])) n.tg++; else if (p) fuAddPages(x, [p.a], p.x, () => t[4] || 0); else cat.push(String(t[3])); });
    x.pt = !x.kw.length && ((tg.get(id) || []).length > 0 && !c.auto);
    no(x, neg.get(id) || []);
    return x;
  });
  if (!c.groups.length) c.groups = [fuGroup('Ad group 1', o.bid)];
  if (up.length && G.length > up.length) left.push(S(G.length - up.length, 'paused ad group'));
  if (n.ad) left.push(S(n.ad, 'paused product'));
  if (n.kw) left.push(S(n.kw, 'paused keyword'));
  if (n.tg) left.push(S(n.tg, 'paused target'));
  if (cat.length) left.push(`${S(cat.length, 'category or other target')} (${few(cat)})`);
  if (odd.length) left.push(`${S(odd.length, 'negative')} of another kind (${few(odd)})`);
  if (nob.length) left.push(`${S(nob.length, 'product')} without an ASIN in Sellora (${few(nob)})`);
  if (P[3] && !LNF_STRAT[P[3]]) left.push('its bidding strategy, which the file does not know: the copy has "down only"');
  return { c, left };
}
// Names that begin alike, as a tab shows them: what sets each apart ("Napkins - B0… - Exact - red" → "red").
function fuShort(names) {
  const p = names.map(n => n.split(' - ')), k = Math.min(...p.map(x => x.length - 1));
  let i = 0;
  while (i < k && p.every(x => x[i] === p[0][i])) i++;
  return p.map(x => x.slice(i).join(' - '));
}

/* ---------- the launch ---------- */
/** The build as a launch. o: { prod: a product's name, pk: its parent ASIN (of the first product in it; '' while there is none), name(campaign, index): the name it gets while none is typed }. */
function fuLaunch(F, o) {
  const camps = F.camps.map((c, i) => ({ n: lnfTyped(c.n) || o.name(c, i), state: c.state, start: c.start || '', end: c.end || '', pf: c.pf || '', bud: c.bud, auto: !!c.auto, strat: c.strat, plc: Object.assign({}, c.plc),
    neg: c.neg.map(x => Object.assign({}, x)), negA: c.negA.slice(), words: [], skus: [],
    groups: c.groups.map(g => ({ n: lnfTyped(g.n), bid: g.bid, skus: g.prods.map(p => p.sku), asins: g.prods.map(p => p.asin), words: c.auto ? [] : fuOnes(g), pages: c.auto ? [] : fuPages(g).map(p => ({ a: p.a, x: !!p.x, bid: p.bid || g.bid })), cats: c.auto ? [] : fuCats(g).map(x => ({ id: x.id, t: x.t, path: x.path, pr: x.pr, p: x.pr ? x.p : 0, r: x.r, bid: x.bid || g.bid })),
      auto: c.auto ? g.auto.map(a => ({ k: a.k, on: a.on, bid: a.bid || g.bid })) : [], neg: g.neg.map(x => Object.assign({}, x)), negA: g.negA.slice() })) }));
  return { v: 2, goal: 'full', pk: o.pk || '', prod: lnfText(o.prod) || o.pk || '', state: camps.some(c => c.state === 'enabled') ? 'enabled' : 'paused', start: '', tgt: 0, camps };
}

/* ---------- money ---------- */
// The bids of a campaign that are on.
const fuBids = c => c.groups.flatMap(g => (c.auto ? g.auto.filter(a => a.on).map(a => a.bid || g.bid) : fuOnes(g).map(x => x.bid).concat(fuPages(g).concat(fuCats(g)).map(p => p.bid || g.bid)))).filter(b => b > 0);
// The most a click can cost at a placement, for a bid.
const fuMost = (c, bid, k) => staR2(bid * (1 + (Number(c.plc[k]) || 0) / 100) * (c.strat === 'AUTO_FOR_SALES' ? 2 : 1));
/** { top: the highest bid (0 when none is on), most: the most a click can cost, at: the placement that is so, avg, clicks: how many clicks a day's budget buys at the average bid }. */
function fuMoney(c) {
  const l = fuBids(c), top = l.length ? Math.max(...l) : 0, avg = l.length ? l.reduce((t, b) => t + b, 0) / l.length : 0;
  const P = LNF_PLC.map(([k, , t]) => ({ k, t, v: fuMost(c, top, k) })).sort((p, q) => q.v - p.v)[0];
  return { top, most: P.v, at: P.t, avg, clicks: avg > 0 && c.bud > 0 ? Math.floor(c.bud / avg + 1e-9) : 0 };
}

// … of the whole file: the most a click can cost in any of its campaigns, the clicks of all their budgets.
function fuMoneyAll(F) {
  const l = F.camps.map(fuMoney), m = l.slice().sort((p, q) => q.most - p.most)[0];
  return Object.assign({}, m, { clicks: l.reduce((t, x) => t + x.clicks, 0) });
}

/* ---------- what is said about it ---------- */
/**
 * [{ k (its own key), tone: 'todo' | 'bad' | 'warn' | 'ok', t (in bold), s (a second line), out: what its button takes out ('sku|…', 'kw|exact|…', 'off|word'; 'name|…': gives a free name), '' for none, lab: what the button says ('': "Take out"), part: the part of the page it
 *  is about, c: which campaign (null: all) }].
 * o: { faults: lnfFaults of its launch, running: cbRunning (null: Amazon's record is not read), taken: cbTaken, sizes: Map SKU → cbSizeOf, stockOld: the stock's read is too old to say, rows: how many rows
 *  the file has, start: the first day it can start, pfOk: Portfolio ID → is it there (null: not read), many: the names of the build's campaigns, said when there are
 *  several (none: null) }.
 */
function fuPoints(F, o) {
  let at = null;
  const out = [], put = (tone, k, t, s, part, take, lab) => out.push({ tone, k, t, s: s || '', part: part || '', out: take || '', lab: lab || '', c: at }), PART = { n: 'set', bud: 'set', end: 'set', pf: 'set', strat: 'bid', plc: 'bid', groups: 'ag', bid: 'ag', skus: 'ag', target: 'tgt', words: 'tgt', pages: 'tgt', cats: 'tgt', auto: 'tgt', neg: 'neg', negA: 'neg' };
  const S = n => (n === 1 ? '' : 's'), few = l => l.slice(0, 3).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  o.faults.forEach((f, i) => { at = f.c == null ? null : f.c; put(f.todo ? 'todo' : 'bad', `f${i}`, f.t, o.many && f.g != null ? `In ${o.many[f.c] ? `"${o.many[f.c]}"` : 'the campaign without a name'}` : '', f.g != null && f.f === 'n' ? 'ag' : PART[f.f] || 'set', f.dup ? `name|${f.c}` : '', f.dup ? 'Use a free name' : ''); });
  at = null;
  if (o.rows > FUC.ROWS) put('bad', 'rows', `${staInt(o.rows)} rows are too many for one launch.`, `Take out some: ${staInt(FUC.ROWS)} fit.`);
  // products: low on stock, not for sale; once each
  const skus = [...new Set(F.camps.flatMap(c => c.groups.flatMap(g => g.prods.map(p => p.sku))))], all = skus.map(s => o.sizes.get(s) || { sku: s, name: s, days: null, shop: 'unk' });
  const low = o.stockOld ? [] : all.filter(x => x.days != null && x.days < CBC.COVER), off = all.filter(x => ['sup', 'nobuy', 'off'].includes(x.shop));
  low.forEach(x => put('warn', 'low|' + x.sku, `${x.name} is low on stock`, x.days > 0 ? `${staInt(x.days)} day${S(x.days)} left` : 'None left', 'ag', 'sku|' + x.sku));
  off.forEach(x => put('warn', 'off|' + x.sku, `${x.name} is not for sale`, x.shopWhy || '', 'ag', 'sku|' + x.sku));
  F.camps.forEach((c, ci) => {
    at = ci;
    const me = o.many ? ` in ${o.many[ci] ? `"${o.many[ci]}"` : 'the campaign without a name'}` : '', M = fuMoney(c), key = ci + '|';
    if (!c.auto) {
      const kws = g => (g.pt ? [] : g.kw), empty = c.groups.flatMap(g => kws(g).filter(k => !FU_MT.some(m => k.b[m] != null)).map(k => k.t));
      if (empty.length) put('warn', key + 'empty', `${empty.length} word${S(empty.length)} without a match type`, `Not in the file: ${few(empty)}`, 'tgt', 'none|' + ci);
      const ex = c.groups.flatMap(g => kws(g).filter(k => k.b.exact != null).map(k => k.t));
      // (three and more of one campaign, as in a copy of it, are one point)
      const runs = new Map();
      ex.forEach(t => { const r = o.running && o.running.get(staWordKey(t)); if (r) (runs.get(r.cn || '') || runs.set(r.cn || '', []).get(r.cn || '')).push({ t, r }); });
      runs.forEach((l, cn) => (l.length > 2 ? put('warn', key + 'runs|' + cn, `${l.length} keywords run already${me}`, `Exact in ${cn || 'another campaign'}: ${few(l.map(x => x.t))}`, 'tgt')
        : l.forEach(({ t, r }) => put('warn', key + 'run|' + t, `"${t}" runs already${me}`, `Exact in ${cn || 'another campaign'}${r.bid > 0 ? `, at ${staMoney(r.bid)}` : ''}`, 'tgt', `kw|${ci}|exact|${t}`))));
      const wait = ex.filter(t => !(o.running && o.running.has(staWordKey(t))) && o.taken.has(F.brand + '|' + staWordKey(t)));
      // a negative of one's own that stops one's own keyword
      const hit = new Map();
      c.groups.forEach((g, gi) => c.neg.map(x => [x, 'c']).concat(g.neg.map(x => [x, String(gi)])).forEach(([x, w]) => kws(g).filter(k => FU_MT.some(m => k.b[m] != null) && fuStops(x, k.t)).forEach(k => { const id = `neg|${ci}|${w}|${x.mt}|${x.t}`, h = hit.get(id) || hit.set(id, { x, l: [] }).get(id); if (!h.l.includes(k.t)) h.l.push(k.t); })));
      hit.forEach((h, id) => put('warn', key + id, `The negative "${h.x.t}" stops ${h.l.length === 1 ? 'a keyword' : `${h.l.length} keywords`} of your own${me}`, `${STA.NEG[h.x.mt].t}, against ${few(h.l)}`, 'neg', id));
      // a negative product that stops one's own target
      c.groups.forEach((g, gi) => fuPages(g).filter(p => c.negA.includes(p.a) || g.negA.includes(p.a)).forEach(p => put('warn', key + 'pn|' + gi + p.a + p.x, `${p.a} is a target and a negative${me}`, 'Your ad stays away from it', 'neg', `nega|${ci}|${p.a}`)));
      // one keyword in two ad groups
      const two = new Map();
      c.groups.forEach((g, gi) => fuOnes(g).forEach(x => { const id = x.mt + '|' + x.t; two.set(id, (two.get(id) || new Set()).add(gi)); }));
      const both = [...two].filter(x => x[1].size > 1).map(x => { const [m, ...t] = x[0].split('|'); return `${t.join('|')} (${m})`; });
      if (both.length) put('warn', key + 'both', `${both.length} keyword${S(both.length)} in two ad groups${me}`, `They bid against each other: ${few(both)}`, 'tgt');
      if (wait.length) put('warn', key + 'wait', `${wait.length} keyword${S(wait.length)} in another launch too`, few(wait), 'tgt');
    }
    if (M.avg > 0 && c.bud >= LNF.MIN_BUD && M.clicks < FUC.CLICKS) put('warn', key + 'clicks', `The budget buys ${M.clicks < 1 ? 'less than 1 click' : `about ${M.clicks} click${S(M.clicks)}`} a day${me}`, `At your average bid of ${staMoney(M.avg)}`, 'set');
    if (c.start && c.start < o.start) put('warn', key + 'start', `The start date is over${me}`, `It was ${staShortDay(c.start)}. The file says ${staShortDay(o.start)}, the first day possible.`, 'set');
    if (c.pf && o.pfOk && !o.pfOk(c.pf)) put('warn', key + 'pf', `Its portfolio is not in Amazon's list${me}`, 'Pick another, or none', 'set');
    if (c.state === 'enabled') put('warn', key + 'on', `It is set to Enabled${me}`, `It can spend from ${staShortDay(c.start > o.start ? c.start : o.start)}, once the file is uploaded.`, 'set');
  });
  at = null;
  // one keyword in two campaigns of the file
  const twin = new Map();
  F.camps.forEach((c, ci) => { if (!c.auto) c.groups.forEach(g => fuOnes(g).forEach(x => { const id = x.mt + '|' + x.t; twin.set(id, (twin.get(id) || new Set()).add(ci)); })); });
  const dbl = [...twin].filter(x => x[1].size > 1).map(x => { const [m, ...t] = x[0].split('|'); return `${t.join('|')} (${m})`; });
  if (dbl.length) put('warn', 'twin', `${dbl.length} keyword${S(dbl.length)} in two campaigns of this file`, `They bid against each other: ${few(dbl)}`, 'tgt');
  if (!o.running) put('warn', 'ent', 'What runs already is not known', 'Amazon\'s list of keywords could not be read.', 'tgt');
  if (skus.length && o.stockOld) put('warn', 'stock', 'Days of stock are not known', 'The stock was not read in the last days.', 'ag');
  if (skus.length && !off.length && all.every(x => x.shop === 'ok')) put('ok', 'sale', skus.length === 1 ? 'The product is for sale' : 'Every product is for sale', skus.length === 1 ? '' : `${skus.length} of ${skus.length}`, 'ag');
  if (!o.faults.length) put('ok', 'fit', `All ${staInt(o.rows)} rows fit Amazon's limits`, '');
  const rank = { todo: 0, bad: 1, warn: 2, ok: 3 };
  return out.map((x, i) => [x, i]).sort((p, q) => rank[p[0].tone] - rank[q[0].tone] || p[1] - q[1]).map(x => x[0]);
}
// Take something out as a point asks for it. → true when it was there.
function fuTake(F, what) {
  const [k, ...r] = String(what).split('|');
  if (k === 'sku') { const s = r.join('|'); F.camps.forEach(c => c.groups.forEach(g => { g.prods = g.prods.filter(p => p.sku !== s); })); return true; }
  const c = F.camps[Number(r[0])];
  if (!c) return false;
  if (k === 'nega') { [c].concat(c.groups).forEach(o => { o.negA = o.negA.filter(a => a !== r[1]); }); return true; }
  if (k === 'page') { c.groups.forEach(g => { g.pages = g.pages.filter(p => p.a !== r[1]); }); return true; }
  if (k === 'neg') { const o = r[1] === 'c' ? c : c.groups[Number(r[1])], t = r.slice(3).join('|'); if (o) o.neg = o.neg.filter(x => x.mt !== r[2] || x.t !== t); return true; }
  if (k === 'none') { c.groups.forEach(g => { g.kw = g.kw.filter(x => FU_MT.some(m => x.b[m] != null)); }); return true; }
  if (k === 'kw') { const t = r.slice(2).join('|'); c.groups.forEach(g => { g.kw.forEach(x => { if (x.t === t) delete x.b[r[1]]; }); g.kw = g.kw.filter(x => x.t !== t || FU_MT.some(m => x.b[m] != null)); }); return true; }
  return false;
}
// The rows of the file, counted by what they are, in Amazon's names.
const FU_ROWS = [['Campaign', 'Campaigns'], ['Bidding Adjustment', 'Placement bids'], ['Ad Group', 'Ad groups'], ['Product Ad', 'Product ads'], ['Keyword', 'Keywords'], ['Product Targeting', 'Product targets'], ['Neg', 'Negatives']];
function fuCount(rows) {
  const n = {};
  rows.forEach(r => { const k = /Negative/.test(r.Entity) ? 'Neg' : r.Entity; n[k] = (n[k] || 0) + 1; });
  return FU_ROWS.filter(x => n[x[0]]).map(x => [x[1], n[x[0]]]);
}

/* ---------- kept ---------- */
/** A build as its draft, and as this browser, keeps it: what was typed, no more. */
const fuPack = F => JSON.parse(JSON.stringify({ v: 1, brand: F.brand, camps: F.camps, mt: F.mt, from: F.from }));
/** … and back into a build: only what is of the right kind, so an old or broken one never stops the page. null: it is none. d: what fuPack made. */
function fuUnpack(d) {
  if (!d || !['SP', 'CPC'].includes(d.brand) || !Array.isArray(d.camps) || !d.camps.length) return null;
  const s = v => String(v == null ? '' : v), n = (v, or) => (Number(v) > 0 ? Number(v) : or || 0), l = v => (Array.isArray(v) ? v.filter(Boolean) : []), day = v => lnfDay(v);
  const neg = v => l(v).filter(x => x.t && STA.NEG[x.mt]).map(x => ({ t: s(x.t), mt: x.mt })), asins = v => l(v).map(x => s(x).toUpperCase()).filter(staIsAsin);
  const group = g => ({ n: s(g.n), bid: n(g.bid), prods: l(g.prods).filter(p => p.sku).map(p => ({ sku: s(p.sku), asin: s(p.asin) })), pt: !!g.pt,
    kw: l(g.kw).filter(k => k.t).map(k => ({ t: s(k.t), b: Object.fromEntries(FU_MT.filter(m => k.b && k.b[m] != null).map(m => [m, n(k.b[m])])) })), pages: l(g.pages).filter(p => staIsAsin(p.a)).map(p => ({ a: s(p.a).toUpperCase(), x: !!p.x, bid: n(p.bid) })),
    cats: l(g.cats).filter(x => /^\d+$/.test(s(x.id))).map(x => ({ id: s(x.id), t: s(x.t), path: s(x.path), pr: ['<', '>'].includes(x.pr) ? x.pr : '', p: n(x.p), r: [1, 2, 3, 4].includes(x.r) ? x.r : 0, bid: n(x.bid) })),
    auto: LNF_AUTO.map(([k]) => { const a = l(g.auto).find(x => x.k === k) || { on: true, bid: 0 }; return { k, on: a.on !== false, bid: n(a.bid) }; }), neg: neg(g.neg), negA: asins(g.negA) });
  const camps = d.camps.filter(c => c && l(c.groups).length).map(c => ({ n: s(c.n), state: c.state === 'enabled' ? 'enabled' : 'paused', start: day(c.start), end: day(c.end), pf: /^\d+$/.test(s(c.pf)) ? s(c.pf) : '', bud: n(c.bud), auto: !!c.auto, strat: LNF_STRAT[c.strat] ? c.strat : LNF.STRATEGY,
    plc: Object.fromEntries(LNF_PLC.map(([k]) => [k, Math.min(LNF.PLC_MAX, Math.round(n((c.plc || {})[k])))])), neg: neg(c.neg), negA: asins(c.negA), groups: l(c.groups).map(group) }));
  return camps.length ? { v: 1, brand: d.brand, id: '', up: 0, camps, ci: 0, gi: 0, mt: FU_MT.filter(m => l(d.mt).includes(m)), from: d.from === 'def' ? 'def' : 'now', at: 0 } : null;
}
