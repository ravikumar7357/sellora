/* ================= ADS · ONE SET OF NUMBERS: the figures every Ads page shares, each with ONE definition =================
 * Before every Ads page in src/app/ORDER. It draws nothing on its own and keeps no store of its own: each figure below is
 * worked out here, once, from the stores the pages already load, and every page that shows it reads it from here — the pages
 * keep their own tables. (30 Nov 2026, Ads audit, Batch D: the same idea told two stories on two pages — Money at stake
 * $24,883 on the Overview and $1,712 on Search Term Analysis, 30 Oct – 28 Nov there and 23 Oct – 21 Nov here, Discontinued
 * 6 and 2. The logic below was MOVED here from ads/search-terms.js and ads/account-trends.js, not written twice; every figure
 * each page showed from the same sample caches was recorded before the move and is the same after it.)
 *
 * THE FIGURES, ONE DEFINITION EACH:
 *   Burning money (staBurnSum)   the money burned by the term rows of the window and filters in view (r.burned: spend with no
 *                                sale, or spend above what break-even — or the target, or the 100% loss line, or the brand-term
 *                                limit — allows), with its count of term rows and its split by next step. Search Term Analysis's
 *                                box, its chips and Plan my moves' first line read it; a plan move is worth its share of it.
 *   Money at stake (staStake)    on screen "Potential Budget Recovery" (the names of Vishesh's photo, 23 Dec 2026): what Burning money and Competing paths would save, each search term counted once (the larger
 *                                of its burned money and its overlap cost); overlap against a PROVISIONAL lead apart (prov).
 *   Small-term spend (staSmall)  the search terms under 3 clicks with no order, which the backend keeps only as a total per
 *                                brand: their spend and count, never judged (no clicks per campaign), never in Burning money.
 *   The window and its dates     staWindowTxt (its words) and adsWinOf (its days): the search-term window in use — 30 days =
 *                                the settled report, days 8–37 ago with every sale in; 7 / 14 / 60 days their own reports.
 *                                Shared figures for OTHER pages (staNumbers) are always the 30-day settled window.
 *   Target / break-even (staFb,  per brand: its own target ACoS or break-even in Lists & settings, else none — no default, never
 *     staTgtOf, staNoTgtBrands)  the 100% loss line. NEVER a unit cost, saved or not (24 Dec 2026: there will be none; before, a
 *                                product's cost came first). Profit & Margin alone reads costs. tests/ads-no-unit-costs-test.js holds it.
 *   The ACoS standard (atgOf,    what is good, too high and room to grow, from the brand's own target; 25 to 35% while it has none. Every
 *     atgBand, atgLine)         Advertising page that judges an ACoS reads it here, and says which target it used (step 12, 23 Dec 2026).
 *   Brand totals (adsBrandTotals) per brand, over the window: the Sponsored Products ad spend, ad sales, orders and clicks of
 *                                every keyword and target (the keyword-and-target report, small terms included).
 *   Unit labels (ADS_UNITS)      what each count counts: "search terms", "term rows", "patterns", "campaigns", …
 *   Rows a page (ADS_ROWS)       25: every table of the Advertising pages draws 25 rows and has its pager under it (22 Dec
 *     (adsPage, adsPager)        2026, Speed: they drew 100 to 500 rows at once). The figures, totals and downloads stay
 *                                those of EVERY row.
 *   Where the data ends          tSalesEnd (the Overview's store: the last day with sales for every brand in view, which
 *     (tSalesEnd, ADS_ASOF)      decides when a period is complete) and the "Data as of" bar (ADS_ASOF): per brand, the last day
 *                                of sales and of ad figures in last night's run, red when either is more than 2 days old.
 *
 * Main functions: staBurnSum, staStake, staSmall, staNumbers, staWindowTxt, adsWinOf, staFb, staTgtOf, staNoTgtBrands,
 * staNoTgtCount, staBeOff, staBeOffHtml, staBeXl, atgOf, atgBand, atgLine, atgRedraw, adsBrandTotals, tSalesEnd, tSalesBehind, adsAsOfPaint, adsAsOfTake, adsAsOfHtml, adsPage, adsPager, adsLeft. */

/* ---------- a page left ---------- */
// Was this Advertising page left for another screen? It is empty then, and nothing is drawn on it until it opens again
// (ads/ads-leave.js: adsPageTurn).
function adsLeft(page) { return !!(adsLeft.on && adsLeft.on[page]); }

/* ---------- rows a page ---------- */
const ADS_ROWS = 25;
// The page each table is on: { <table id>: { key, pg } }. key: the filters its rows came through — other filters: page 1.
const ADS_PGS = {};
// One page of a table's rows: { on, page, pages, from, to } (pkPage's), for total rows seen through the filters in key.
function adsPage(id, total, key) {
  const k = JSON.stringify(key == null ? '' : key);
  if (!ADS_PGS[id] || ADS_PGS[id].key !== k) ADS_PGS[id] = { key: k, pg: 0 };
  const P = pkPage(total, ADS_PGS[id].pg, ADS_ROWS);
  ADS_PGS[id].pg = P.page;
  return P;
}
// The pager of a table that has no footer of its own, in the place under it (element id + 'Pg' in index.html); a press moves
// the page, draws the table again (draw) and goes back to its first row. 25 rows or fewer: nothing.
function adsPager(id, total, what, draw) {
  const el = $(id + 'Pg');
  if (!el) return;
  el.innerHTML = pkPager(total, (ADS_PGS[id] || {}).pg, what, ADS_ROWS);
  el.onclick = e => {
    const b = e.target.closest('[data-pkpg]');
    if (!b || b.disabled || !ADS_PGS[id]) return;
    ADS_PGS[id].pg = Number(b.dataset.pkpg) || 0;
    draw();
    const box = $(id) && $(id).parentElement;
    if (box) { box.scrollTop = 0; if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' }); }
  };
}

/* ---------- unit labels: what each count counts ---------- */
const ADS_UNITS = {
  terms: 'search terms',            // one search term per brand
  rows: 'term rows',                // a search term in one ad group
  tgts: 'keywords and targets',     // a keyword or product target (its bid)
  words: 'words',                   // By word: a word to negate across campaigns
  patterns: 'patterns',             // N-Gram: a one-, two- or three-word sequence
  campaigns: 'campaigns',
};

/* ---------- Burning money ---------- */
// Burning money's one sum, by next step: the box, its chips and Plan my moves' first line all read it, over the same rows
// (the term rows of the window and filters on screen). { n, sp, by: { neg | reduce | pause | hold | review …: { n, sp } } }.
function staBurnSum(rows) {
  const by = {};
  let sp = 0;
  (rows || []).forEach(r => {
    const a = staActOf(r), x = by[a] || (by[a] = { n: 0, sp: 0 });
    x.n++; x.sp += r.burned || 0; sp += r.burned || 0;
  });
  return { n: (rows || []).length, sp, by };
}

/* ---------- Money at stake ---------- */
// Money at stake: what Burning money and Competing paths would save, each term counted once (the larger of the two).
// Overlap cost of a PROVISIONAL lead (no target ACoS to prove it profitable) is kept apart (18 Nov audit: it was 94% of the
// figure, shown as if final): firm is what is sure; prov the provisional part, shown under it. burn: Burning money's term
// rows; groups: [{ prov (the lead is provisional), rows (its paths) }]. { firm, prov }.
function staStake(burn, groups) {
  const firm = new Map(), prov = new Map();
  (burn || []).forEach(r => firm.set(r.key, Math.max(firm.get(r.key) || 0, r.burned || 0)));
  (groups || []).forEach(g => (g.rows || []).forEach(r => {
    if (r.role !== 'other') return;
    const m = g.prov ? prov : firm;
    m.set(r.key, Math.max(m.get(r.key) || 0, r.excess || 0));
  }));
  let p = 0;
  prov.forEach((v, k) => { p += Math.max(0, v - (firm.get(k) || 0)); });
  return { firm: [...firm.values()].reduce((t, v) => t + v, 0), prov: p };
}

/* ---------- brand totals ---------- */
// Per brand over the model's window: the Sponsored Products ad spend, ad sales, orders and clicks of every keyword and target
// (the keyword-and-target report — the small terms are in it), and all the brands added up. { SP: { sp, s, o, c }, …, all }.
function adsBrandTotals(M) {
  const out = { all: { sp: 0, s: 0, o: 0, c: 0 } };
  M.brands.forEach(b => {
    const t = out[b] = { sp: 0, s: 0, o: 0, c: 0 };
    (staTgtsOf(b, M.win).rows || []).forEach(x => { t.sp += x.sp || 0; t.s += x.s || 0; t.o += x.o || 0; t.c += x.c || 0; });
    ['sp', 's', 'o', 'c'].forEach(k => { out.all[k] += t[k]; });
  });
  return out;
}

/* ---------- the small terms ---------- */
/* THE SMALL TERMS (30 Nov audit: $107K, 47% of ad spend, sat in "Not listed" while Burning money's alarm read as the whole
 * waste): search terms under 3 clicks with no order, which the backend keeps only as a total per brand — their clicks are not
 * split by campaign, so no verdict can be drawn for them yet. { sp, n, ad (the ad spend of the brands in view), on (a product,
 * campaign or stock filter, the search or another filter is on: they cannot be split by it, so they are left out) }. */
function staSmall(L) {
  const M = L.M, V = L.V || staView(M);
  let sp = 0, n = 0;
  M.brands.forEach(b => {
    sp += (M.have[b] || {}).dropSpend || 0;
    n += (M.have[b] || {}).dropped || 0;
  });
  return { sp, n, ad: adsBrandTotals(M).all.sp, on: !!(V.on || L.narrow) };
}

/* ---------- the window and its dates ---------- */
// The data window as one short phrase for the status line: "final figures 14 Oct – 12 Nov · last 7 days 13 – 19 Nov", or the
// 30-day fallback. M: a model (its brands and what each one has).
// Another window: "last 7 days 16 – 22 Nov · sales still coming in", "14 days 2 – 15 Nov".
function staWindowTxt(M) {
  const x = M.brands.map(b => M.have[b]).find(y => y && y.from) || {};
  if (M.win && M.win !== '30') {
    const noNeg = M.brands.some(b => (M.info[b] || {}).noNeg);
    return (M.win === '7' ? 'last 7 days' : staWinDef(M.win).t) + (x.from ? ' ' + staRange(x.from, x.to) : '')
      + (M.win === '7' ? ' · sales still coming in' : noNeg ? ' · last days still coming in' : '');
  }
  if (!M.settled) return 'last 30 days';
  const rw = ST.rec ? M.brands.map(b => ST.rec.d && ST.rec.d[b]).find(y => y && y.from) || ST.rec : null;
  return 'final figures' + (x.from ? ' ' + staRange(x.from, x.to) : '') + ' (30 days)' + (rw && rw.from ? ' · last 7 days ' + staRange(rw.from, rw.to) : '');
}
/* ---------- a money tile's window and scope, and why two figures differ (Stage 4) ---------- */
// The page kit's pieces (core/page-kit.js, first on the page), the loading screen (ads/ads-loading.js) and the dates in words
// (ads/ads-dates.js), word to the Today page (ads/today.js) and the new cards (ads/ads-cards.js, small-terms.js, results.js, amz-changes.js): f() drawn with them, or '' where they are not loaded (a bare test sandbox). Any other error still surfaces.
function adsKit(f) {
  try { return f(); } catch (e) { if (e && e.name === 'ReferenceError' && /^(pk|adsLoad|adsWhen|adsDays|adsFinal|adsFresh|tdy|crd|adsRange|adsSaleBar|ovc|acal|smt|rsl|ach)\w* is not defined/.test(e.message)) return ''; throw e; }
}
// The page kit's words for a window (pkWinTxt) as the Advertising pages say them: "settled" is "final figures 14 Oct–12 Nov", and
// "calendar" goes, "23–29 Nov".
const adsWinTxt = (kind, from, to) => pkWinTxt(kind === 'settled' ? 'final figures' : kind === 'calendar' ? '' : kind, from, to);
// The two chips beside Potential Budget Recovery (the page kit's pkStakeChips): "+ $X to confirm", overlap cost against a lead path no target
// ACoS proves profitable yet, and "+ $Y not judged", the small terms.
const adsStakeChips = (prov, small) => String(adsKit(() => pkStakeChips(prov, small, { provTip: 'To confirm: overlap cost against a lead path that no target ACoS proves profitable yet. Set the brand\'s target ACoS to confirm it.' })) || '').replace(/ provisional<\/span>/, ' to confirm</span>');
// A model's window in a tile's words: "final figures 14 Oct–12 Nov" (30 days, days 8–37), "23–29 Nov" (7 days, sales still
// coming in), "final figures 2–15 Nov" (14 or 60 days whose last day is 8+ days back), "last 30 days" (no dates known).
function adsWinWords(M) {
  const W = adsWinOf(M), k = M.win || '30';
  if (!W.from) return k === '30' ? (M.settled ? 'final figures' : 'last 30 days') : staWinDef(k).t;
  return adsWinTxt(k === '30' ? (M.settled ? 'settled' : 'calendar') : pkWinKind(W.to), W.from, W.to);
}
// The tag after a money tile's label: " · final figures 14 Oct–12 Nov · both brands" (more: a last part, e.g. "filtered").
const adsScope = (M, more) => adsKit(() => pkScope(adsWinWords(M), pkBrandsTxt(M.brands), more));
// The small terms' spend of a model's brands (fewer than 3 clicks and no order: kept as a total per brand, not judged yet).
const adsSmallSp = M => M.brands.reduce((t, b) => t + ((M.have[b] || {}).dropSpend || 0), 0);
/* WHY BURNING MONEY AND N-GRAM'S WASTE DIFFER: one answer for the i on both boxes, worked out when it is opened, over the
 * window picked (shared by the two pages) and the brand of the page asking, before either page's other filters. */
function adsBurnWhyHtml(pick) {
  pick = pick || 'ALL';
  const keep = typeof STM !== 'undefined' ? STM : null;
  const M = staModel(pick, staWin());
  if (keep && keep !== M) STM = keep;
  const B = staBurnSum(M.rows.filter(r => r.cat === 'burn'));
  const G = typeof ngWasteFig === 'function' ? ngWasteFig(pick) : null;
  const dim = t => ` <span class="pk-dim">(${t})</span>`;
  const rows = [['Search Term Analysis · Burning Money', staMoney0(B.sp) + dim(`${staInt(B.n)} term row${B.n === 1 ? '' : 's'}`),
    'only the part of a term row\'s spend that bought nothing: all of it where there was no sale, else what sits above break-even, the target ACoS or the brand limit. Judged term by term, in each ad group.']];
  if (G) rows.push(['N-Gram · Burning Money', staMoney0(G.sp) + dim(`${staInt(G.n)} search term${G.n === 1 ? '' : 's'}, ${staInt(G.pats)} pattern${G.pats === 1 ? '' : 's'}`),
    'the WHOLE spend of every listed search term holding a word or phrase in it (no sale on it across many terms, or over break-even), its sales included, each term counted once.']);
  return pkWhyHtml(rows, `${staEsc(adsWinWords(M))} · ${staEsc(pkBrandsTxt(M.brands))}, before each page's own filters. The same search-term report and window: N-Gram's is larger because it counts a term's whole spend and judges words across terms, not the part beyond break-even of each term. `
    + `Neither counts the small terms (${staMoney0(adsSmallSp(M))}, not judged yet).`);
}

/* WHY THE OVERVIEW'S OUT-OF-STOCK SPEND AND INVENTORY GUARD'S SPEND AT RISK DIFFER: one answer for the i on both, worked out
 * when it is opened, from each page's last figure (a page not opened yet this visit says so). ADS_OOS_FIG: the Overview's
 * "Out of stock, still spending" as its check last worked it out ({ v, n (SKUs), brands }); Inventory Guard's is its model
 * (IG_M: boxes.risk, boxes.riskN, b). */
let ADS_OOS_FIG = null;
function adsOosWhyHtml() {
  const O = ADS_OOS_FIG, G = typeof IG_M !== 'undefined' && IG_M && IG_M.boxes ? IG_M : null;
  const dim = t => ` <span class="pk-dim">(${t})</span>`;
  return pkWhyHtml([
    ['Overview · Out of stock, still spending', O ? staMoney0(O.v) + dim(`${staInt(O.n)} SKU${O.n === 1 ? '' : 's'}, ${staEsc(pkBrandsTxt(O.brands))}`) : '<span class="pk-dim">not worked out yet: open the Overview</span>',
      'money <b>already spent</b>: the last 30 days\' ad spend (the nightly ad-group figures) of running ads on SKUs whose FBA stock is 0 now, with none in FC transfer, and which still spent last week. Per SKU, the whole 30 days, whatever day the stock ran out.'],
    ['Inventory Guard · Spend at risk, 7 days', G ? staMoney0(G.boxes.risk) + dim(`${staInt(G.boxes.riskN)} product${G.boxes.riskN === 1 ? '' : 's'}, ${staEsc(staBrandName(G.b))}`) : '<span class="pk-dim">not worked out yet: open Inventory Guard</span>',
      'money <b>about to be spent</b>: each product\'s ad spend of the last 7 days ÷ 7 × the days it will be out of stock in the next 7 (all 7 when it is out now, fewer when its cover runs out during the week). Per product (ASIN), at the stock read last.'],
  ], 'One looks back 30 days, the other 7 days ahead; one counts the SKUs out now, the other also the products running out this week, and Inventory Guard shows one brand at a time. Pausing the ads of the products out of stock lowers both.');
}

// The window's days, the same ones staWindowTxt names: { from, to, settled, win (its words for other pages) }.
function adsWinOf(M) {
  const x = M.brands.map(b => M.have[b]).find(y => y && y.from) || {};
  return { from: x.from || '', to: x.to || '', settled: !!M.settled,
    win: M.win && M.win !== '30' ? staWinDef(M.win).t : M.settled ? 'final figures, days 8–37' : 'last 30 days (the final figures are missing)' };
}

/* ---------- Search Term Analysis's figures for the other pages ---------- */
/* SEARCH TERM ANALYSIS'S FIGURES FOR OTHER PAGES (30 Nov audit: the Overview's Money at stake read $24,883 over 30 Oct – 28
 * Nov, this page $1,712 over 23 Oct – 21 Nov). The Overview shows THIS page's figures, worked out exactly as the strip and the
 * boxes here work them out, over the 30-day window (settled: days 8–37, every sale in) and the brand(s) given — never this
 * page's own filters. Needs the data staLoad reads. { stake, prov, burn, burnN, from, to, settled, win (its words), tot
 * (adsBrandTotals) }. Kept per brand pick until a store it reads changes; the page's own model (STM) is left as it was, so a
 * page on another window is not made to build its model again. */
let ADS_FIG = { key: '', v: null };
function staNumbers(pick) {
  pick = pick || 'ALL';
  const key = [pick, ST.at, ST.set && ST.set.at, ST_RL.stamp, STS.stamp || 0].join('|');
  if (ADS_FIG.key === key && ADS_FIG.v) return ADS_FIG.v;
  const keep = STM;
  const M = staModel(pick, '30');
  if (keep && keep !== M) STM = keep;
  const burn = M.rows.filter(r => r.cat === 'burn');
  const S = staStake(burn, M.groups.map(g => ({ prov: g.provisional, rows: g.paths })));
  const B = staBurnSum(burn);
  const W = adsWinOf(M);
  // small: the small terms' spend (not judged yet), said beside Money at stake (Stage 4).
  ADS_FIG = { key, v: { stake: S.firm, prov: S.prov, burn: B.sp, burnN: B.n, from: W.from, to: W.to, settled: W.settled, small: adsSmallSp(M),
    win: M.settled ? 'final figures, days 8–37' : 'last 30 days (the final figures are missing)', tot: adsBrandTotals(M), brands: M.brands.slice() } };
  return ADS_FIG.v;
}

/* ---------- target and break-even, per brand ---------- */
// The brands of a list with no target ACoS in Lists & settings: judged against no target. None until the lists are read (nothing is said before).
const staNoTgtBrands = brands => (atgReady() ? (brands || []).filter(b => !staFb(b)) : []);
// The target and break-even a product of this brand is judged by, from the one place every view reads (staModel per ad group does the
// same): the brand's own (staFb). { tgt, be } or null: the brand has none.
function staTgtOf(b) {
  const f = staFb(b);
  return f ? { tgt: f.tgt, be: f.be } : null;
}
// A brand's own target and break-even (Lists & settings), or null. Either one is enough: target only → break-even = target + STA_BE_GAP;
// break-even only → target = break-even − STA_BE_GAP (at least 1%).
// STA_BE_GAP: overhead and salary, as points of ACoS: 10% + 10% of sales. A fixed number (24 Dec 2026). It was read from Profit & Margin's cost
// model, 10 and 10 there too; but that is saved with the unit costs, so a brand's break-even hung on whether that document had been read.
const STA_BE_GAP = 20;
// The shared lists not read (the database refused, or did not answer): no target. This browser may hold an old copy of them, one person's own;
// it is shown in Lists & settings, but nothing is judged by a target from it (24 Dec 2026).
const staFbLost = () => STS.where === 'local';
function staFb(b) {
  if (staFbLost()) return null;
  const S = staSet(b);
  const t = Number(S.fallbackTgt) > 0 ? Number(S.fallbackTgt) : null, e = Number(S.fallbackBe) > 0 ? Number(S.fallbackBe) : null;
  if (!t && !e) return null;
  const tgt = t || Math.max(1, e - STA_BE_GAP), be = Math.max(e || t + STA_BE_GAP, tgt);
  return { tgt, be, setBe: !!e };
}
const staFbTxt = b => { const f = staFb(b); return f ? `${Math.round(f.tgt)}% target · ${f.setBe ? `${Math.round(f.be)}% break-even` : `<span class="atg-nobe">break-even not set</span> (${Math.round(f.be)}% used)`}` : 'no target'; };
/* A BREAK-EVEN NOBODY TYPED IN (25 Dec 2026). The box in Lists & settings may stay empty; the pages then judge by the brand's target + STA_BE_GAP
 * points (staFb), which stands in for the real figure and is not known to be right. So wherever it counts, the page says that it is not set, in
 * orange, and what is used until it is. Only words: the sum is staFb's, as before.
 * staBeOff: these brands' ones with a target and an empty box. staBeOffHtml: the words, '' when every box is filled. staBeXl: the same words, each brand
 * by name, before the note of an Excel file that lists a break-even (its Summary sheet). */
const staBeOff = brands => (brands || []).filter(b => { const f = staFb(b); return !!f && !f.setBe; });
function staBeOffSay(brands, named) {
  const off = staBeOff(brands), be = b => atgR(staFb(b).be) + '%';
  if (!off.length) return null;
  const who = named || off.length < brands.length ? ` for ${off.map(adsBrandName).join(' and ')}` : '';
  const used = off.every(b => be(b) === be(off[0])) ? be(off[0]) : off.map(b => `${adsBrandName(b)} ${be(b)}`).join(', ');
  return [`Break-even not set${who}:`, `target + ${STA_BE_GAP} points (${used}) is used until it is typed in`];
}
const staBeOffHtml = brands => { const x = staBeOffSay(brands); return x ? `<span class="atg-nobe">${x[0]}</span> ${x[1]}` : ''; };
const staBeXl = (brands, note) => { const x = staBeOffSay(brands, true); return x ? `${x.join(' ')}.${note ? ' ' + note : ''}` : note; };
// Per brand: the term rows of the window with orders that are not judged for want of a target (r.noTgt). { brand: n }.
function staNoTgtCount(M) {
  const n = {};
  M.brands.forEach(b => { n[b] = 0; });
  M.rows.forEach(r => { if (r.noTgt) n[r.brand] = (n[r.brand] || 0) + 1; });
  return n;
}

/* ---------- ONE ACoS STANDARD: what is good, too high, and room to grow ---------- */
/* THE RULE (23 Dec 2026, step 12 of the Advertising plan; the only place it is written): an ACoS is good from three quarters of the brand's
 * own target up to the target; above the target it is too high; under three quarters of it there is room to grow. The three quarters are
 * the share Search Term Analysis and Placement already ask of a raise. The target is the brand's in Lists & settings (staFb), read fresh
 * on every drawing, so a change there reaches every page. A brand with no target saved keeps 25 to 35%, and the pages say so.
 *   one brand's row, campaign, product   atgOf(brand)
 *   a figure over both brands            atgBand(brands, salesOf): the two ranges weighted by each brand's ad sales in that figure, which is
 *                                        the ACoS the two would have together with each exactly on its own target
 * One target for a brand and every product of it: no page goes by a product's unit cost (staTgtOf). */
const ATG = { GROW: 0.75, LOW: 25, HIGH: 35, OLD: 10 * 60000, p: null, tried: 0, fails: 0 };
// A read that failed is tried again behind the pages (atgTouch): not before this long after the first, second, third and every later failure in a row.
const ATG_WAIT = [3000, 10000, 30000, 60000], ATG_SOON = 12000;
const atgR = v => Math.round(v * 10) / 10;
// The range of a target: { low, high, set: is it a target, not the 25 to 35% }
const atgAt = tgt => ({ low: atgR(tgt * ATG.GROW), high: atgR(tgt), set: true });
function atgOf(b) {
  let f = null;
  try { f = staFb(b); } catch (e) { f = null; }          // the lists are not on this page: no target known
  return f ? atgAt(f.tgt) : { low: ATG.LOW, high: ATG.HIGH, set: false };
}
// Have the saved targets been read? Until then nothing is judged by a range that may be the wrong one.
const atgReady = () => typeof STS === 'undefined' || !!STS.where;
// Read them, once a visit: staSetLoad, for the Overview and Product Performance and for the load Search Term Analysis's pages share. A read
// the database refused is tried again by the next page that asks, and behind the pages (atgTouch).
function atgLoad() {
  if (typeof STS === 'undefined') return Promise.resolve();
  if (STS.where === 'fs') {
    if (Date.now() - (STS.at || 0) > ATG.OLD) atgAgain();      // open for a while: a colleague's change is picked up behind the page
    return Promise.resolve();
  }
  if (!ATG.p) ATG.p = Promise.resolve().then(() => staSetLoad()).catch(() => { /* staSetLoad says why in STS.err */ }).finally(() => { ATG.p = null; atgTried(); });
  return ATG.p;
}
// A try is over. Not read: counted, for the pause before the next one; and after the first failure one more try comes by itself a little later, so
// that a read that failed for a moment (the sign-in not ready yet, the network) mends without the page being left or loaded again.
function atgTried() {
  ATG.tried = Date.now();
  if (STS.where === 'fs') { ATG.fails = 0; return; }
  ATG.fails++;
  if (ATG.fails !== 1 || typeof setTimeout !== 'function') return;
  const t = setTimeout(atgTouch, ATG_SOON);
  if (t && typeof t.unref === 'function') t.unref();          // (the server's run of this code never waits for it)
}
/* KEPT CURRENT BEHIND THE PAGES (24 Dec 2026). Called when a page of Advertising opens (ads-leave.js adsPageTurn) and when the tab is looked at
 * again; before that only Today and Product Performance, opened for the first time, asked, so an open tab kept a colleague's old target for as
 * long as it stayed on the other pages, and a read that failed once at the start was never tried again.
 *   read             read again once it is older than ATG.OLD (atgAgain draws the page on view when something changed)
 *   could not be read  tried again, with a growing pause (ATG_WAIT). Also for an account the database refuses: its "no" and a sign-in that was not
 *                    ready yet look the same, and one small refused read a minute is all it costs
 *   never asked for  nothing: the page that needs the targets asks for them (atgLoad), so no page reads what it did not read before */
function atgTouch() {
  if (typeof STS === 'undefined' || !STS.where || ATG.p) return;
  if (STS.where === 'fs') { if (Date.now() - (STS.at || 0) > ATG.OLD) atgAgain(); return; }
  if (Date.now() - ATG.tried < (ATG_WAIT[Math.min(ATG.fails, ATG_WAIT.length) - 1] || 0)) return;
  atgAgain();
}
// The lists read again (staSetFresh), and every page of Advertising on view drawn again when they changed. → did they?
function atgAgain() {
  if (typeof STS === 'undefined' || typeof staSetFresh !== 'function') return Promise.resolve(false);
  return staSetFresh().then(changed => { if (changed) { staRedrawAds(); atgRedraw(); } return changed; }, () => false);
}
// What the ranges stand on now, and the break-even typed beside the target (a term over it is cut back, N-Gram's words are blocked by it): a page
// that keeps what it worked out keeps it only while this stays the same. (A break-even that was not typed follows from the target.)
const atgKey = () => (atgReady() ? 1 : 0) + ['SP', 'CPC'].map(b => { const x = atgOf(b); return `|${x.low}-${x.high}${atgBeOf(b)}`; }).join('');
function atgBeOf(b) {
  let f = null;
  try { f = staFb(b); } catch (e) { f = null; }
  return f && f.setBe ? '/' + f.be : '';
}
// Do these brands have the same range?
const atgSame = brands => brands.every(b => { const x = atgOf(b), y = atgOf(brands[0]); return x.low === y.low && x.high === y.high; });
function atgBand(brands, salesOf) {
  const bs = brands && brands.length ? brands : ['SP', 'CPC'];
  if (atgSame(bs)) return atgOf(bs[0]);
  const w = bs.map(b => Math.max(0, Number(salesOf && salesOf(b)) || 0)), all = w.reduce((t, x) => t + x, 0);
  const mix = k => atgR(bs.reduce((t, b, i) => t + atgOf(b)[k] * (all > 0 ? w[i] / all : 1 / bs.length), 0));
  return { low: mix('low'), high: mix('high'), set: bs.some(b => atgOf(b).set), mixed: true };
}
// Where an ACoS stands: 'high', 'low' or 'in'; '' when there is none. Judged to a tenth of a percent, as the pages show it: $280 on $2,000 is
// 14%, never "over 14%" for the computer's 14.000000000000002, and what reads 16.0% is not too high for a target of 16%.
const atgIs = (v, band) => (v == null || !isFinite(v) ? '' : atgR(v) > band.high ? 'high' : atgR(v) < band.low ? 'low' : 'in');
/* MAY A BID GO UP HERE? Only with room to grow: under three quarters of the target it is judged by (tgt: the brand's, or the limit of its own
 * brand's words; left out, the brand's), and of its brand's own target where that is lower. Just under the target is not room: a raise would take it over. */
function atgRoom(acos, b, tgt) {
  const own = atgOf(b), t = tgt == null ? own.high : own.set ? Math.min(tgt, own.high) : tgt;
  return atgIs(acos, atgAt(t)) === 'low';
}
// A raise that a looser limit allows (the brand-term limit), but that would take it over its brand's own target.
const atgOverOwn = (acos, b) => { const own = atgOf(b); return own.set && atgR(acos) > own.low; };
/* In words. "12 to 16%"; and for the rows of some brands { top: "16%" | "their target", low: "12%" | "three quarters of their target",
 * range: "12 to 16%" | "their brand's range", one: is it one range for all of them }. */
const atgTxt = band => `${band.low} to ${band.high}%`;
function atgWords(brands) {
  const one = atgSame(brands), x = atgOf(brands[0]);
  return one ? { one, top: x.high + '%', low: x.low + '%', range: atgTxt(x), set: x.set } : { one, top: 'their target', low: 'three quarters of their target', range: 'their brand\'s range', set: true };
}
// "Ridhi 16%, Cotton Print Club 20%"; a brand without one beside a brand with one: "Cotton Print Club 35%, none saved". '' when none has one.
const atgEach = brands => (brands.some(b => atgOf(b).set) ? brands.map(b => `${adsBrandName(b)} ${atgOf(b).high}%${atgOf(b).set ? '' : ', none saved'}`).join(', ') : '');
// Why the saved targets are not here: this account may not see them (nothing is broken), or the read failed.
const atgLostTxt = () => (/permission/i.test(STS.err || '') ? 'Your account can\'t see the brands\' target ACoS' : 'The saved targets could not be read just now');
/* ---------- TARGET TACoS: ad spend held against ALL sales, per brand ---------- */
/* THE RULE (26 Dec 2026, step 1 of the final Advertising plan; the only place it is written): TACoS, ad spend ÷ all sales, is good up to the brand's
 * own target TACoS and too high above it. It is typed in the Targets box (ads/targets-box.js) and kept beside the target ACoS, in the same shared
 * document (adsSettings/{brand}.fallbackTacos).
 * A BRAND WITH NONE TYPED IN keeps TTG_OLD, the 20% that stood in the code for both brands: its pages say and colour exactly what they did
 * before, down to the last digit (set: false; each place keeps its own old shades for it).
 * For totals and products only: a keyword, a search term or a bid has no sales of its own beside the ads', so those stay with the target ACoS.
 *   one brand                   ttgOf(brand)            { top, set: was it typed in }
 *   a figure over both brands   ttgBand(brands, salesOf)  the two weighted by each brand's sales in that figure, which is the TACoS the two would
 *                                                       have together with each exactly on its own target
 *   the Overview's periods      ttgPer(brands, periods, cut)  the same, over the very days its TACoS adds up
 * Unread lists, or an old copy in this browser (staFbLost): none typed in. */
const TTG_OLD = 20;
function ttgOf(b) {
  let v = 0;
  try { v = staFbLost() ? 0 : Number(staSet(b).fallbackTacos); } catch (e) { v = 0; }       // the lists are not on this page
  return v > 0 ? { top: atgR(v), set: true } : { top: TTG_OLD, set: false };
}
function ttgBand(brands, salesOf) {
  const bs = brands && brands.length ? brands : ['SP', 'CPC'], T = bs.map(ttgOf), set = T.some(x => x.set);
  if (T.every(x => x.top === T[0].top)) return { top: T[0].top, set };
  const w = bs.map(b => Math.max(0, Number(salesOf && salesOf(b)) || 0)), all = w.reduce((t, x) => t + x, 0);
  return { top: atgR(T.reduce((t, x, i) => t + x.top * (all > 0 ? w[i] / all : 1 / bs.length), 0)), set, mixed: true };
}
// periods: those of tSeries (placement.js) that have ad figures, days, weeks, months or quarters as T_GRAN stands now; cut: { from, to }, own dates, which
// cut the first and the last of them. Never today, as there.
function ttgPer(brands, periods, cut) {
  const on = new Set(periods), { from, to } = cut || {}, today = sdToday();
  return ttgBand(brands, b => Object.entries((TREND.d || {})[b] || {}).reduce((t, [day, v]) => t + (v && day < today && !(from && (day < from || day > to)) && on.has(tPeriodKey(day)) ? v[T_I.sales] || 0 : 0), 0));
}
// Is a TACoS over it? A typed one is held to a tenth of a percent, which is what the pages show then (atgIs); the old 20 as before.
const ttgHigh = (v, g) => v != null && isFinite(v) && (g.set ? atgR(v) : v) > g.top;
// "Ridhi 12%, Cotton Print Club 15%"; a brand without one beside a brand with one: "Cotton Print Club 20%, none saved". '' when none has one.
const ttgEach = brands => (brands.some(b => ttgOf(b).set) ? brands.map(b => `${adsBrandName(b)} ${ttgOf(b).top}%${ttgOf(b).set ? '' : ', none saved'}`).join(', ') : '');

/* The line that says which target a page went by, and the way to change it: the Targets box (data-settgt, ads/targets-box.js), for
 * whoever may open Search Term Analysis. '' until the targets are read. It also says when a break-even was never typed in; o.be false: not on
 * this page, which goes by the target alone. o.tacos: a page that holds a TACoS against its target says that one too, once one is typed in. */
function atgLine(brands, o) {
  const bs = brands || [];
  if (!atgReady() || !bs.length) return '';
  const on = bs.filter(b => atgOf(b).set), off = bs.filter(b => !atgOf(b).set), names = l => l.map(adsBrandName).join(' and ');
  const lost = staFbLost();
  const none = lost ? `${atgLostTxt()}, so ${ATG.LOW} to ${ATG.HIGH}% counts as good`
    : off.length ? `${names(off)} ${off.length === 1 ? 'has' : 'have'} no target ACoS yet, so ${ATG.LOW} to ${ATG.HIGH}% counts as good` : '';
  const said = on.length ? `<b>Target ACoS:</b> ${adsEsc(atgEach(on))}${none ? '. ' : ''}` : '';
  const tip = on.length ? `Good: from ${Math.round(ATG.GROW * 100)}% of the target up to the target (${on.map(b => `${adsBrandName(b)} ${atgTxt(atgOf(b))}`).join(', ')}). Above it: too high. Under it: room to grow.`
    + (bs.length > 1 && !atgSame(bs) ? ' Totals of both brands: the two targets, weighted by each brand\'s ad sales.' : '') : '';
  const noBe = o && o.be === false ? '' : staBeOffHtml(bs), tac = o && o.tacos ? ttgEach(bs) : '';
  return `<span class="atg"${tip ? ` title="${adsEsc(tip)}"` : ''}>${said}${adsEsc(none)}${tac ? `. <b>Target TACoS:</b> ${adsEsc(tac)}` : ''}${noBe ? '. ' + noBe : ''}`
    + (adsCanSt() && !lost ? `<span class="atg-sp"> </span><button type="button" class="atg-set" data-settgt="${off.length ? off[0] : on[0]}" title="Targets: one of each for each brand, for every Advertising page">${on.length ? 'Change' : 'Set it'}</button>` : '') + '</span>';
}
// The same line in its own place on a page (index.html).
function atgPaint(id, brands, o) {
  const el = typeof $ === 'function' ? $(id) : null;
  if (!el) return;
  const h = atgLine(brands, o);
  if (el.atg !== h) { el.atg = h; el.innerHTML = h; }
  el.classList.toggle('hide', !h);
}
// On Search Term Analysis, N-Gram Analysis and Placement a brand without a target has its own warning (staTgtWarn): here only the others.
const atgSetOnly = brands => (staFbLost() ? brands : brands.filter(b => atgOf(b).set));
// The targets were read or changed: the page on view is drawn again. (Search Term Analysis's own save draws that page, Placement, N-Gram
// Analysis and Today: renderSt.)
function atgRedraw() {
  const open = id => { const el = $(id); return !!el && !el.classList.contains('hide'); };
  [['paneTrends', () => ADSX.targets()], ['panePpcn', () => pxRender()], ['paneCamp', () => renderCamps()], ['paneCbuild', () => cbAfterChange()], ['paneDaypart', () => renderDaypart()],
    ['paneInvguard', () => renderInvGuard()], ['paneWeekly', () => renderWeekly()]].forEach(([id, draw]) => {
    if (!open(id)) return;
    try { draw(); } catch (e) { console.warn('[target acos]', id, e); }
  });
}

/* ---------- days of stock ---------- */
/* ONE RULE (24 Dec 2026): what a product has to sell is its fulfillable units in FBA and the units in FC transfer (on their way between Amazon's
 * warehouses, back within days), as Inventory Guard counts its cover (inv-guard.js). Before, the transfer counted only where FBA stood at exactly 0:
 * a size with 5 units in FBA and 600 in transfer was told to ease its bids on the Overview and Today and "Slow down, low stock" on Campaign × product,
 * while Inventory Guard said to keep it advertised. fc null: not known (no right to the stock, or a stock read without it); then FBA alone, as before.
 * Out of stock stays what it was: nothing in FBA and nothing in transfer.
 * That rule answers "is it running out?": out of stock, low stock, "ease its bids", "slow down", the days left a page shows.
 * THE OTHER QUESTION, "may it spend more?" (a raise, "scale up", "room to grow", "turn back on"), counts only what is in FBA now: adsRaiseDays.
 * Units on their way keep a product advertised, but they earn it nothing more until they are there, with 1 unit in FBA and 600 in transfer as with
 * 0 and 600. So every advice to spend more is what it was before the transfer was counted, on every page the same (the check of GitHub 79 found
 * a product at 0 in FBA told to raise its bids on Search Term Analysis, Placement and Today, and held on Campaign × product and the Overview). */
const adsStockUnits = (fba, fc) => (fba == null ? null : (Number(fba) || 0) + (fc > 0 ? Number(fc) : 0));
const adsStockDays = (fba, fc, perDay) => { const n = adsStockUnits(fba, fc); return n == null || !(perDay > 0) ? null : n / perDay; };
const adsRaiseDays = (fba, perDay) => (fba == null || !(perDay > 0) ? null : (Number(fba) || 0) / perDay);

/* ---------- where the data ends ---------- */
/* WHERE THE SALES FIGURES END (30 Nov audit: "Last complete week" with sales only to 23 Nov read ▼63%). A period is complete
 * only when every one of its days has sales figures — not merely when its last day is past: a nightly run that is stuck leaves
 * the newest days empty, and a week holding one day of sales is not a week. tSalesEnd: the last day with sales for EVERY brand
 * in view (the earliest of their last days); '' when none has any. tSalesBehind: that day, when it is before yesterday (the
 * pages say "sales data ends 23 Nov"); '' when the figures are up to date. */
function tSalesEnd(brands) {
  let end = '';
  (brands || tBrands()).forEach(b => {
    let last = '';
    Object.entries((TREND.d || {})[b] || {}).forEach(([day, v]) => {
      if (v && ((v[T_I.sales] || 0) > 0 || (v[T_I.units] || 0) > 0) && day > last) last = day;
    });
    if (last && (!end || last < end)) end = last;     // a brand with no sales at all says nothing about where they end
  });
  return end;
}
function tSalesBehind(brands) {
  const end = tSalesEnd(brands);
  return end && end < sdShift(sdToday(), -1) ? end : '';
}
// "23 Nov" for a yyyy-mm-dd day (its own month names: the bar is drawn on pages that load no other Ads file first).
const ADS_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const tDayTxt = d => (d ? `${Number(d.slice(8, 10))} ${ADS_MON[Number(d.slice(5, 7)) - 1]}` : '');

/* THE "DATA AS OF" BAR (30 Nov 2026), one look on every Ads page — Overview, Product Performance, Search Term Analysis, N-Gram,
 * Placement, PPC History — in place of each page's own. Per brand: the last day of SALES figures and of AD figures in last night's
 * run (the backend's 'daily' and 'ads' caches: the run every page's figures come from), red when either is more than
 * ADS_ASOF_OLD days old ("Sales data ends 23 Nov — the nightly job may be stuck"). Under it, where Search Term Analysis's data
 * is loaded, the shared figures — the window, Money at stake, Burning money and each brand's ad spend — read from staNumbers,
 * so every page shows the same ones. The two caches are read once per session (every ten minutes at most), or handed over by
 * the Overview's nightly merge (adsAsOfTake), and every bar on screen is drawn again when they land. */
const ADS_ASOF_OLD = 2;
// st: idle / loading / ready / failed; d: brand → { sales, ads } (the last day each holds); bars: element id → { brands, pick }.
const ADS_ASOF = { st: 'idle', d: {}, at: 0, err: '', p: null, bars: new Map() };
// Last night's two caches, as baCall answers them (either may be null): the last day with figures per brand.
function adsAsOfTake(daily, ads) {
  const d = {};
  const last = (src, b, has) => Object.entries(((src && src.data && src.data.d) || {})[b] || {}).reduce((m, [day, v]) => (v && has(v) && day > m ? day : m), '');
  ['SP', 'CPC'].forEach(b => {
    d[b] = { sales: last(daily, b, v => (v[0] || 0) > 0 || (v[1] || 0) > 0), ads: last(ads, b, v => (v[0] || 0) > 0 || (v[1] || 0) > 0 || (v[2] || 0) > 0) };
  });
  Object.assign(ADS_ASOF, { st: 'ready', d, at: Date.now(), err: '' });
  adsAsOfRepaint();
}
function adsAsOfLoad() {
  if (ADS_ASOF.st === 'loading' || (ADS_ASOF.st === 'ready' && Date.now() - ADS_ASOF.at < 600000)) return ADS_ASOF.p || Promise.resolve();
  ADS_ASOF.st = 'loading';
  const get = name => baCall({ cache: name }).then(r => ({ r }), e => ({ e: String((e && e.message) || e) }));
  ADS_ASOF.p = Promise.all([get('daily'), get('ads')]).then(([a, b]) => {
    if (a.e && b.e) {
      Object.assign(ADS_ASOF, { st: 'failed', err: a.e, at: Date.now() });
      adsAsOfRepaint();
    } else adsAsOfTake(a.r || null, b.r || null);
  });
  return ADS_ASOF.p;
}
// Days from a yyyy-mm-dd day to today in Pacific time (Amazon's day); null when there is no day.
const adsAge = d => (d ? Math.round((Date.parse(sdToday() + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 864e5) : null);
const adsLate = d => !d || adsAge(d) > ADS_ASOF_OLD;
const adsEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const adsMoney = v => '$' + Math.round(Number(v) || 0).toLocaleString('en-US');
const adsBrandName = b => (b === 'SP' ? 'Ridhi' : b === 'CPC' ? 'Cotton Print Club' : b);
// May this account see Search Term Analysis's figures (the right that page needs)?
const adsCanSt = () => typeof ME !== 'undefined' && !!ME && (ME.admin || (ME.tabs || []).includes('st'));
// The shared figures' line, when Search Term Analysis's data is in (staNumbers); a button to read it where it is not.
function adsFigLine(pick) {
  if (!adsCanSt() || typeof staNumbers !== 'function') return '';
  if (!(ST.loaded && ST.extra)) {
    return `<span class="ads-asof-f">Search-term figures: <button type="button" class="ads-asof-load" data-adsfig="1"${typeof STA_LOADING !== 'undefined' && STA_LOADING ? ' disabled' : ''}>`
      + `${typeof STA_LOADING !== 'undefined' && STA_LOADING ? 'reading…' : 'show them'}</button></span>`;
  }
  let N;
  try { N = staNumbers(pick); } catch (e) { return ''; }
  const days = N.from ? `${tDayTxt(N.from)} – ${tDayTxt(N.to)}` : '';
  const spend = N.brands.map(b => `${adsEsc(adsBrandName(b))} ${adsMoney((N.tot[b] || {}).sp)}`).join(' · ');
  return `<span class="ads-asof-f" title="Search Term Analysis's figures, the same on every Ads page: its 30 days with final figures (days 8 to 37 ago, every sale in), Potential Budget Recovery and Burning Money as that page counts them, and each brand's Sponsored Products ad spend over those days.">`
    + `<em>Search terms</em> ${adsEsc(N.win)} · <b class="ads-asof-days">${adsEsc(days)}</b>`
    + ` · Potential Budget Recovery <b class="ads-asof-stake">${adsMoney(N.stake)}</b>`
    + (N.small >= 1 ? ` <span class="ads-asof-small" title="Search terms with fewer than 3 clicks and no order: the backend keeps them only as a total per brand, so no verdict can be drawn for them yet.">+ ${adsMoney(N.small)} in small terms not judged yet</span>` : '')
    + ` · Burning Money <b class="ads-asof-burn">${adsMoney(N.burn)}</b> on ${N.burnN.toLocaleString('en-US')} ${N.burnN === 1 ? 'term row' : ADS_UNITS.rows}`
    + ` · ad spend <b class="ads-asof-tot">${spend}</b></span>`;
}
// The bar for some brands ('SP' / 'CPC'), and the brand pick its shared figures are for ('ALL', 'SP', 'CPC'). id: its element. The
// Overview's (tAsOf) says how far its own sales reach: its newest days come from Amazon, not from last night's run (tAmzEnd).
function adsAsOfHtml(brands, pick, id) {
  const A = ADS_ASOF;
  const fig = adsFigLine(pick || (brands.length > 1 ? 'ALL' : brands[0]));
  if (A.st !== 'ready') {
    const bad = A.st === 'failed';
    return `<div class="ads-asof${bad ? ' is-late' : ''}" role="status"><span class="ads-asof-h">Data as of</span>`
      + `<span class="ads-asof-i">${bad ? 'last night\'s run could not be read: ' + adsEsc(A.err) : 'reading last night\'s run…'}</span>${fig}${adsLiveLine(brands)}</div>`;
  }
  const late = [];
  const items = brands.map(b => {
    const own = id === 'tAsOf' && typeof tAmzEnd === 'function' ? tAmzEnd(b) : '';
    const x = own > ((A.d[b] || {}).sales || '') ? Object.assign({}, A.d[b], { sales: own }) : A.d[b] || {}, sl = adsLate(x.sales), al = adsLate(x.ads);
    if (sl) late.push({ b, k: 'Sales', d: x.sales });
    if (al) late.push({ b, k: 'Ad', d: x.ads });
    const day = (d, l) => `<em${l ? ' class="ads-asof-old"' : ''}>${d ? adsEsc(tDayTxt(d)) : 'none'}</em>`;
    // Stage 6: a dot per source, red when its data is late (core/page-kit.js's data line look).
    return `<span class="ads-asof-i${sl || al ? ' is-late' : ''}"><i class="pk-dot" aria-hidden="true"></i><b>${adsEsc(adsBrandName(b))}</b> sales to ${day(x.sales, sl)} · ads to ${day(x.ads, al)}</span>`;
  }).join('');
  // "Sales data ends 23 Nov — the nightly job may be stuck": one line, the brand named only when the brands differ.
  const say = k => {
    const xs = late.filter(x => x.k === k);
    if (!xs.length) return '';
    const same = xs.every(x => x.d === xs[0].d) && xs.length === brands.length;
    const one = x => (x.d ? `${k.toLowerCase()} data ends ${tDayTxt(x.d)}` : `no ${k.toLowerCase()} data`);
    return same ? one(xs[0]) : xs.map(x => `${adsBrandName(x.b)}: ${one(x)}`).join(', ');
  };
  const warn = [say('Sales'), say('Ad')].filter(Boolean).join('; ');
  return `<div class="ads-asof${late.length ? ' is-late' : ''}" role="status"><span class="ads-asof-h">Data as of</span>${items}`
    + (warn ? `<span class="ads-asof-w">${adsEsc(warn.charAt(0).toUpperCase() + warn.slice(1))} — the nightly job may be stuck</span>` : '')
    + fig + adsLiveLine(brands) + '</div>';
}
/* LIVE AD FIGURES (17 Dec 2026). Today's and yesterday's Amazon ad spend, ACoS and TACoS per brand, from the figures
 * Sellora-Backend writes to Supabase every 10 minutes (ads_daily, sales_hourly: the ones Live vs Last Year reads), through
 * LiveData.recent (public/live-data.js): ONE read shared by every Advertising page and Live vs Last Year, at most every 10
 * minutes. Shown on the "Data as of" bar, so the pages fed by last night's caches still say what is spent today. */
const ADS_LIVE = { st: 'idle', pd: null, at: 0, err: '' };
const ADS_LIVE_MS = 10 * 60 * 1000;
function adsLiveGet() {
  if (typeof LiveData === 'undefined' || !LiveData || typeof LiveData.recent !== 'function') return Promise.resolve(null);
  if (ADS_LIVE.st === 'loading') return ADS_LIVE.p;
  if (ADS_LIVE.st !== 'idle' && Date.now() - ADS_LIVE.at < ADS_LIVE_MS) return Promise.resolve(ADS_LIVE.pd);
  ADS_LIVE.st = 'loading';
  ADS_LIVE.p = LiveData.recent(null, ADS_LIVE_MS).then(pd => {
    Object.assign(ADS_LIVE, { st: 'ready', pd, at: Date.now(), err: '' });
    return pd;
  }, e => {
    Object.assign(ADS_LIVE, { st: 'failed', at: Date.now(), err: String((e && e.message) || e) });
    return null;
  });
  return ADS_LIVE.p;
}
// The same for the Advertising pages' bars: they are drawn again once for each answer, whoever asked for it (the sales pages do too: tLiveWait
// in ads/account-trends.js, which needs the figures only).
function adsLiveLoad() {
  return adsLiveGet().then(pd => {
    if (ADS_LIVE.drawn !== ADS_LIVE.at) { ADS_LIVE.drawn = ADS_LIVE.at; adsAsOfRepaint(); }
    return pd;
  });
}
// One brand's today and yesterday: { day, spend, adSales, sales } each (null where the backend has no figure yet).
function adsLiveDays(pd, b) {
  if (!pd || typeof LiveData === 'undefined') return null;
  let y;
  try { y = LiveData.brandYoy(pd, b); } catch (e) { return null; }
  const today = y.day, yest = new Date(Date.parse(today + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const ad = d => ((y.ads && y.ads.days) || {})[d] || null;
  const salesToday = (y.now || []).reduce((t, r) => t + (Number(r.sales) || 0), 0);
  const wy = (y.week || []).find(r => r.t === yest);
  const one = (d, sales) => { const a = ad(d); return { day: d, spend: a ? a.spend : null, adSales: a ? a.sales : null, sales }; };
  return { today: one(today, salesToday), yest: one(yest, wy ? Number(wy.sales) || 0 : null) };
}
const adsPct = (n, d) => (n == null || !d ? '—' : (Math.round(n / d * 1000) / 10) + '%');
function adsLiveLine(brands) {
  if (typeof LiveData === 'undefined' || !LiveData) return '';
  if (ADS_LIVE.st === 'idle' || ADS_LIVE.st === 'loading') return '<span class="ads-asof-f ads-asof-live">Live ad spend: reading…</span>';
  if (ADS_LIVE.st === 'failed') return `<span class="ads-asof-f ads-asof-live">Live ad spend could not be read: ${adsEsc(ADS_LIVE.err)}</span>`;
  const part = (lbl, x) => (x.spend == null ? `${lbl} <em>—</em>`
    : `${lbl} <em>${adsMoney(x.spend)}</em> · ACoS <em>${adsPct(x.spend, x.adSales)}</em> · TACoS <em>${adsPct(x.spend, x.sales)}</em>`);
  const items = brands.map(b => {
    const L = adsLiveDays(ADS_LIVE.pd, b);
    return L ? `<span class="ads-asof-i"><b>${adsEsc(adsBrandName(b))}</b> ${part('today so far', L.today)} · ${part('yesterday', L.yest)}</span>` : '';
  }).join('');
  const at = ADS_LIVE.pd && ADS_LIVE.pd.asOf ? new Date(ADS_LIVE.pd.asOf) : null;
  return `<span class="ads-asof-f ads-asof-live"><span class="ads-asof-h">Live ad spend</span>${items}`
    + `<span class="ads-asof-i">all Amazon ad types · updated every 10 min${at && !isNaN(at) ? ' · read ' + adsEsc(at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) : ''}</span></span>`;
}
// Draw the bar into element id, and again whenever the data lands (the page calls it each time it draws).
function adsAsOfPaint(id, brands, pick) {
  const el = typeof $ === 'function' ? $(id) : null;
  if (!el) return;
  ADS_ASOF.bars.set(id, { brands: (brands && brands.length ? brands : ['SP', 'CPC']).slice(), pick });
  el.innerHTML = adsAsOfHtml(ADS_ASOF.bars.get(id).brands, pick, id);
  el.classList.remove('hide');
  if (ADS_ASOF.st === 'idle' || (ADS_ASOF.st !== 'loading' && Date.now() - ADS_ASOF.at > 600000)) adsAsOfLoad();
  adsLiveLoad();
}
function adsAsOfRepaint() {
  ADS_ASOF.bars.forEach((x, id) => {
    const el = $(id);
    if (el) el.innerHTML = adsAsOfHtml(x.brands, x.pick, id);
  });
}
// "Show them": read Search Term Analysis's data (staLoad, the one load that page, N-Gram and Placement share), then redraw.
if (typeof document !== 'undefined' && document && document.addEventListener) {
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('[data-adsfig]') : null;
    if (!b || typeof staLoad !== 'function') return;
    b.disabled = true;
    b.textContent = 'reading…';
    staLoad().then(adsAsOfRepaint, adsAsOfRepaint);
  });
}

/* WHO SEES THE DATA NOTES (UI review, 21 Dec 2026). The PPC layout (runtime/ppc-layout.js) shows the developer notes and the
 * Demo data buttons to an admin only, in its "Data notes" pop-up. ME lives in the app's module scope, out of the layer's
 * reach, so it asks here on every pass (ME is filled after sign-in). Read only. */
try {
  if (typeof window !== 'undefined' && window) Object.defineProperty(window, '__sxAdmin', { configurable: true, value: () => typeof ME !== 'undefined' && !!ME && ME.admin === true });
} catch (e) { /* no window (a test's sandbox): nothing to tell */ }
