/* ================= ADS · CAMPAIGN BUILDER, FULL: the maths of a campaign set by hand (31 Dec 2026) =================
 * No screen: ads/full.js draws it. Everything is worked out from what it is given, so it is checked by itself (tests/ads-builder-full-test.js).
 *
 * A BUILD BY HAND (CB.f): what a person typed, kept as it was typed. Nothing here follows the figures of a day: a bid is the bid it was given.
 *   { v: 1, brand, id, up (the draft it is, as in cbNew), camps: [campaign], ci, gi (the campaign and ad group on screen), mt: [the match types a new keyword gets], from: 'now' | 'def'
 *     (its bid: what you pay a click now, or the ad group's default), at (ms, last changed) }
 *   a campaign  { n (its name; '' until typed: Sellora names it after its product), state, start, end ('YYYY-MM-DD' or ''), pf, bud, auto, strat, plc: { top, rest, page }, neg, negA, groups }
 *   an ad group { n, bid (default), prods: [{ sku, asin }], pt: it targets products, not keywords (Amazon: one or the other), kw: [{ t, b: { broad?, phrase?, exact? } }], pages: [{ a, x: expanded, bid }], auto: [{ k, on, bid }],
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
const fuGroup = (n, bid) => ({ n, bid, prods: [], pt: false, kw: [], pages: [], auto: fuAuto(), neg: [], negA: [] });
const fuCamp = (bid, bud) => ({ n: '', state: 'paused', start: '', end: '', pf: '', bud, auto: false, strat: LNF.STRATEGY, plc: { top: 0, rest: 0, page: 0 }, neg: [], negA: [], groups: [fuGroup('Ad group 1', bid)] });
const fuNew = (brand, bid, bud) => ({ v: 1, brand, id: '', up: 0, camps: [fuCamp(bid, bud)], ci: 0, gi: 0, mt: ['phrase', 'exact'], from: 'now', at: 0 });
// The campaign and the ad group on screen.
const fuC = F => F.camps[Math.min(F.ci || 0, F.camps.length - 1)], fuG = F => { const c = fuC(F); return c.groups[Math.min(F.gi || 0, c.groups.length - 1)]; };
const fuText = t => lnfText(t).toLowerCase();
const fuLong = t => t.split(' ').length > STA.KW.words || t.length > STA.KW.chars;
// Has anything been put into it? (An untouched form is not worth keeping or asking about.)
const fuHeld = F => !!F && F.camps.some(c => lnfTyped(c.n) || c.groups.length > 1 || c.neg.length || c.negA.length || c.groups.some(g => g.prods.length || g.kw.length || g.pages.length || g.neg.length || g.negA.length));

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
const fuPages = g => (g.pt ? g.pages : []);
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

/* ---------- the launch ---------- */
/** The build as a launch. o: { prod: a product's name, pk: its parent ASIN (of the first product in it; '' while there is none), name(campaign, index): the name it gets while none is typed }. */
function fuLaunch(F, o) {
  const camps = F.camps.map((c, i) => ({ n: lnfTyped(c.n) || o.name(c, i), state: c.state, start: c.start || '', end: c.end || '', pf: c.pf || '', bud: c.bud, auto: !!c.auto, strat: c.strat, plc: Object.assign({}, c.plc),
    neg: c.neg.map(x => Object.assign({}, x)), negA: c.negA.slice(), words: [], skus: [],
    groups: c.groups.map(g => ({ n: lnfTyped(g.n), bid: g.bid, skus: g.prods.map(p => p.sku), asins: g.prods.map(p => p.asin), words: c.auto ? [] : fuOnes(g), pages: c.auto ? [] : fuPages(g).map(p => ({ a: p.a, x: !!p.x, bid: p.bid || g.bid })),
      auto: c.auto ? g.auto.map(a => ({ k: a.k, on: a.on, bid: a.bid || g.bid })) : [], neg: g.neg.map(x => Object.assign({}, x)), negA: g.negA.slice() })) }));
  return { v: 2, goal: 'full', pk: o.pk || '', prod: lnfText(o.prod) || o.pk || '', state: camps.some(c => c.state === 'enabled') ? 'enabled' : 'paused', start: '', tgt: 0, camps };
}

/* ---------- money ---------- */
// The bids of a campaign that are on.
const fuBids = c => c.groups.flatMap(g => (c.auto ? g.auto.filter(a => a.on).map(a => a.bid || g.bid) : fuOnes(g).map(x => x.bid).concat(fuPages(g).map(p => p.bid || g.bid)))).filter(b => b > 0);
// The most a click can cost at a placement, for a bid.
const fuMost = (c, bid, k) => staR2(bid * (1 + (Number(c.plc[k]) || 0) / 100) * (c.strat === 'AUTO_FOR_SALES' ? 2 : 1));
/** { top: the highest bid (0 when none is on), most: the most a click can cost, at: the placement that is so, avg, clicks: how many clicks a day's budget buys at the average bid }. */
function fuMoney(c) {
  const l = fuBids(c), top = l.length ? Math.max(...l) : 0, avg = l.length ? l.reduce((t, b) => t + b, 0) / l.length : 0;
  const P = LNF_PLC.map(([k, , t]) => ({ k, t, v: fuMost(c, top, k) })).sort((p, q) => q.v - p.v)[0];
  return { top, most: P.v, at: P.t, avg, clicks: avg > 0 && c.bud > 0 ? Math.floor(c.bud / avg + 1e-9) : 0 };
}

/* ---------- what is said about it ---------- */
/**
 * [{ k (its own key), tone: 'todo' | 'bad' | 'warn' | 'ok', t (in bold), s (a second line), out: what its "Take out" takes out ('sku|…', 'kw|exact|…', 'off|word'), '' for none, part: the part of the page it is about }].
 * o: { faults: lnfFaults of its launch, running: cbRunning (null: Amazon's record is not read), taken: cbTaken, sizes: Map SKU → cbSizeOf, stockOld: the stock's read is too old to say, rows: how many rows
 *  the file has, start: the first day it can start, pfOk: Portfolio ID → is it there (null: not read), many: the campaigns of the build have their names said }.
 */
function fuPoints(F, o) {
  const out = [], put = (tone, k, t, s, part, take) => out.push({ tone, k, t, s: s || '', part: part || '', out: take || '' }), PART = { n: 'set', bud: 'set', end: 'set', pf: 'set', strat: 'bid', plc: 'bid', groups: 'ag', bid: 'ag', skus: 'ag', target: 'tgt', words: 'tgt', pages: 'tgt', auto: 'tgt', neg: 'neg', negA: 'neg' };
  const S = n => (n === 1 ? '' : 's'), few = l => l.slice(0, 3).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  o.faults.forEach((f, i) => put(f.todo ? 'todo' : 'bad', `f${i}`, f.t, '', f.g != null && f.f === 'n' ? 'ag' : PART[f.f] || 'set'));
  if (o.rows > FUC.ROWS) put('bad', 'rows', `${staInt(o.rows)} rows are too many for one launch.`, `Take out some: ${staInt(FUC.ROWS)} fit.`);
  // products: low on stock, not for sale; once each
  const skus = [...new Set(F.camps.flatMap(c => c.groups.flatMap(g => g.prods.map(p => p.sku))))], all = skus.map(s => o.sizes.get(s) || { sku: s, name: s, days: null, shop: 'unk' });
  const low = o.stockOld ? [] : all.filter(x => x.days != null && x.days < CBC.COVER), off = all.filter(x => ['sup', 'nobuy', 'off'].includes(x.shop));
  low.forEach(x => put('warn', 'low|' + x.sku, `${x.name} is low on stock`, x.days > 0 ? `${staInt(x.days)} day${S(x.days)} left` : 'None left', 'ag', 'sku|' + x.sku));
  off.forEach(x => put('warn', 'off|' + x.sku, `${x.name} is not for sale`, x.shopWhy || '', 'ag', 'sku|' + x.sku));
  F.camps.forEach((c, ci) => {
    const me = o.many ? ` in "${lnfTyped(c.n)}"` : '', M = fuMoney(c), key = ci + '|';
    if (!c.auto) {
      const kws = g => (g.pt ? [] : g.kw), empty = c.groups.flatMap(g => kws(g).filter(k => !FU_MT.some(m => k.b[m] != null)).map(k => k.t));
      if (empty.length) put('warn', key + 'empty', `${empty.length} word${S(empty.length)} without a match type`, `Not in the file: ${few(empty)}`, 'tgt', 'none|' + ci);
      const ex = c.groups.flatMap(g => kws(g).filter(k => k.b.exact != null).map(k => k.t));
      ex.forEach(t => { const r = o.running && o.running.get(staWordKey(t)); if (r) put('warn', key + 'run|' + t, `"${t}" runs already${me}`, `Exact in ${r.cn || 'another campaign'}${r.bid > 0 ? `, at ${staMoney(r.bid)}` : ''}`, 'tgt', `kw|${ci}|exact|${t}`); });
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
    auto: LNF_AUTO.map(([k]) => { const a = l(g.auto).find(x => x.k === k) || { on: true, bid: 0 }; return { k, on: a.on !== false, bid: n(a.bid) }; }), neg: neg(g.neg), negA: asins(g.negA) });
  const camps = d.camps.filter(c => c && l(c.groups).length).map(c => ({ n: s(c.n), state: c.state === 'enabled' ? 'enabled' : 'paused', start: day(c.start), end: day(c.end), pf: /^\d+$/.test(s(c.pf)) ? s(c.pf) : '', bud: n(c.bud), auto: !!c.auto, strat: LNF_STRAT[c.strat] ? c.strat : LNF.STRATEGY,
    plc: Object.fromEntries(LNF_PLC.map(([k]) => [k, Math.min(LNF.PLC_MAX, Math.round(n((c.plc || {})[k])))])), neg: neg(c.neg), negA: asins(c.negA), groups: l(c.groups).map(group) }));
  return camps.length ? { v: 1, brand: d.brand, id: '', up: 0, camps, ci: 0, gi: 0, mt: FU_MT.filter(m => l(d.mt).includes(m)), from: d.from === 'def' ? 'def' : 'now', at: 0 } : null;
}
