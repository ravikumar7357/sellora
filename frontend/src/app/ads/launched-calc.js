/* ================= ADS · CAMPAIGN BUILDER, LAUNCHED: the maths (PR 21, 23 Dec 2026) =================
 * No screen: ads/launched.js draws it. Everything is worked out from what it is given, so it is checked by itself (tests/ads-launched-test.js).
 *
 * WHERE A NEW CAMPAIGN STANDS (lndStage), from its launch in the review list and Amazon's own record (adEntities, read twice a day):
 *   review   in the review list, or approved and not downloaded
 *   wait     downloaded; Amazon's record does not hold it yet. late: still not there after LND.LATE days
 *   paused   it is there, paused
 *   new      it runs: "Day 12 of 30", too early to judge (the same 30 days as everywhere: STA.AGE_DAYS)
 *   on       it runs longer than that: its ACoS is held against its target
 *   gone     it was there and is not any more; back: taken back with Undo; test: a test file's campaign
 * It is found by its name, and by its ID once it was seen (a campaign renamed at Amazon stays the same one). Day 1 is its first day with spend when
 * the days are known (adCampDays: a campaign made paused begins when somebody switches it on), else the day it was made.
 * ITS FIGURES (lndFig): since it was made, from adCampDays; until the backend has saved those days, the last 30 days of its keywords.
 *
 * WHAT AMAZON TOOK (lndTook, 31 Dec 2026): once a campaign is in Amazon's record, the rows of its file against what is there, and for each that is missing the row that adds it to the campaign as
 * it is now. For LND.TOOK days after it was first seen, as later on people change it at Amazon (a test file's: always). An automatic campaign's four groups come by themselves, so a refused row of
 * them shows only by its switch or bid. A product ad is known to be missing only from Amazon's own list of Ad IDs (ads/ad-ids.js); without it, one that never showed is "not known".
 *
 * NEGATIVES IN THE OLD CAMPAIGNS (lndFind; page 8 of the plan). Only for "Best words": a word that sold in the old campaigns has now its own exact
 * keyword. Once that keyword has LND.ORDERS orders in its new campaign, and still runs, the word can be blocked (negative exact, in the ad group)
 * where the old campaigns of the same product still pay for it. Not suggested: a seasonal word (Sellora never negates one: the negative would still be
 * there next season), a place that has the negative or a change waiting for it, another exact keyword, a campaign that is off.
 * A new product's words are blocked in its auto campaign from day 1, in the file itself (builder-goals.js). */
const LND = {
  ORDERS: 3,          // orders of the new exact keyword before the old places may be blocked
  LATE: 3,            // days after the download until a campaign that is not there is called late
  TOOK: 14,           // days after it was first seen at Amazon that its rows are held against the file's
};
const lndCid = (x, i, E) => { const m = E ? lnfByName(E).get(lnfLow((((x.launch || {}).camps || [])[i] || {}).n)) : null; return String((m && m[0]) || (x.cids || [])[i] || ''); };

// A launch Amazon had, and of which nothing is there any more (all archived): its words, pages and product are free again.
const lndGone = (x, E) => !!x && x.kind === 'launch' && x.status === 'done' && !!E && !((x.launch || {}).camps || []).some((c, i) => E.cp[lndCid(x, i, E)]);
// The kinds of rows of a file, in Amazon's names.
const LND_ROWS = [['Campaign', 'Campaign'], ['Bidding Adjustment', 'Placement bids'], ['Ad Group', 'Ad groups'], ['Product Ad', 'Product ads'], ['Keyword', 'Keywords'], ['Product Targeting', 'Product targets'], ['Neg', 'Negatives']];
/** The rows of one campaign in the file that was downloaded. (One that kept none: written anew.) c: the launch's campaign. */
function lndFileRows(x, c) {
  const id = lnfIdTxt(lnfHand(x.launch) ? lnfTyped(c.n) : c.n), had = (x.bulkRows || []).filter(r => r['Campaign ID'] === id);
  return had.length ? had : lnfRows(Object.assign({}, x.launch, { camps: [c] })).rows || [];
}
/**
 * What Amazon has of one campaign of a launch (the i-th): { n: [[kind, rows in the file, rows at Amazon (null: not known)]], all, miss: [{ t: in words, row: what adds it to the campaign }], ask: rows that
 * are not known, cat: how many of those are categories }; null: the campaign is not there, or its file is not known.
 * o: { cid: its ID there, R: the brand's record as it was read (adEntities), ads: its product ads { whole: is it all of them, l: [{ cid, ag, sku }] } }.
 */
function lndTook(x, i, o) {
  const c = ((x.launch || {}).camps || [])[i], P = o.cid && ((o.R || {}).cp || {})[o.cid], rows = c && P ? lndFileRows(x, c) : [];
  if (!rows.length) return null;
  const R = o.R, cid = o.cid, low = t => lnfText(t).toLowerCase(), of = (l, k) => new Map((l || []).filter(y => String(y[2]) === cid).map(y => [k(y), y])), num = v => Number(v) || 0;
  const G = new Map(Object.entries(R.ag || {}).filter(g => String(g[1][0]) === cid).map(([id, g]) => [lnfLow(g[1]), id])), at = new Map(rows.filter(r => r.Entity === 'Ad Group').map(r => [r['Ad Group ID'], G.get(lnfLow(r['Ad Group Name'])) || '']));
  const kw = of(R.kw, k => `${k[1]}|${low(k[3])}|${staLow(k[4])}`), tg = of(R.tg, t => `${t[1]}|${staLow(t[3])}`), mt = m => (/PHRASE/i.test(m) ? 'p' : /EXACT/i.test(m) ? 'x' : 'a');
  const neg = of(R.neg, n => `${n[0] === 'cp' ? '' : n[3]}|${mt(n[5])}|${mt(n[5]) === 'a' ? staLow(n[4]) : low(n[4])}`), ads = new Set(o.ads.l.filter(a => String(a.cid) === cid).map(a => `${a.ag}|${a.sku}`)), plc = LNF_PLC.map(p => p[1]);
  // (Amazon's record names a category where the file has its number: a category is there when one of these names, narrowed alike, is; not known when the ad group has others)
  const cats = new Map((c.groups || []).flatMap(g => (g.cats || []).map(y => [lnfCat(y), y]))), plain = s => staLow(s).replace(/(\.\d*?)0+(?=\D|$)/g, '$1').replace(/\.(?=\D|$)/g, ''), catAt = (ag, y) => { const l = (R.tg || []).filter(t => String(t[1]) === ag && /^category=/i.test(String(t[3]))).map(t => plain(t[3])); return l.includes(plain(lnfCat(y))) || l.includes(plain(lnfCat(Object.assign({}, y, { id: y.t })))) || (l.length ? null : false); };
  const n = new Map(LND_ROWS.map(([k]) => [k, [0, 0, 0]])), miss = [];
  let ask = 0, cat = 0;
  rows.forEach(r => {
    const e = r.Entity, k = /Negative/.test(e) ? 'Neg' : e, ag = r['Ad Group ID'] ? at.get(r['Ad Group ID']) : null, gone = ag === '', w = r['Keyword Text'] || '', x1 = r['Product Targeting Expression'] || '', auto = LNF_AUTO.find(a => a[1] === x1), N = n.get(k);
    let ok = true, t = '', more = {};
    if (!N) return;
    if (e === 'Bidding Adjustment') { ok = num(P[4 + plc.indexOf(r.Placement)]) > 0; t = `${(LNF_PLC.find(p => p[1] === r.Placement) || [])[2]} +${r.Percentage}%`; more = { 'Operation': 'Update' }; }      // (an existing campaign's placements are changed, as everywhere in Sellora)
    else if (e === 'Ad Group') { ok = !gone; t = `the ad group ${r['Ad Group Name']}`; }
    else if (e === 'Product Ad') { ok = !gone && (ads.has(`${ag}|${r.SKU}`) || (o.ads.whole ? false : null)); t = r.SKU; }
    else if (e === 'Keyword') { ok = !gone && kw.has(`${ag}|${low(w)}|${r['Match Type']}`); t = `${w} (${r['Match Type']})`; }
    else if (k === 'Neg') { const m = w ? mt(r['Match Type']) : 'a'; ok = !gone && neg.has(`${ag || ''}|${m}|${w ? low(w) : staLow(x1)}`); t = `not ${w || x1.replace(/^asin="|"$/g, '')} (${m === 'p' ? 'negative phrase' : m === 'x' ? 'negative exact' : 'negative product'}${ag == null ? ', whole campaign' : ''})`; }
    else if (cats.has(x1)) { ok = !gone && catAt(ag, cats.get(x1)); t = `${lnfCatTxt(cats.get(x1))} (category)`; }
    else if (e === 'Product Targeting') {
      const y = gone ? null : tg.get(`${ag}|${staLow(x1)}`), def = y && num(((R.ag || {})[ag] || [])[2]);
      ok = !!y && (!auto || (cbOn(y[5]) === (r.State !== 'paused') && !(num(y[4]) === def && Math.abs(num(r.Bid) - def) >= 0.005)));
      t = auto ? `${auto[2]}, ${r.State === 'paused' ? 'off' : staMoney(num(r.Bid))}` : `${x1.replace(/^asin(-expanded)?="|"$/g, '')}${/^asin-expanded/.test(x1) ? ' and products like it' : ''}`;
      if (y && !ok) more = { 'Operation': 'Update', 'Product Targeting ID': String(y[0]) };
    }
    N[0]++;
    if (ok) N[1]++; else if (ok === null) { N[2]++; ask++; if (cats.has(x1)) cat++; } else miss.push({ t, row: Object.assign({}, r, { 'Campaign ID': cid }, r['Ad Group ID'] ? { 'Ad Group ID': ag || r['Ad Group ID'] } : {}, more) });
  });
  return { n: LND_ROWS.filter(([k]) => n.get(k)[0]).map(([k, t]) => { const y = n.get(k); return [t, y[0], y[2] ? null : y[1]]; }), all: rows.length, miss, ask, cat };
}
// The day a campaign was made (ms): Amazon's own, else when it was seen there or downloaded.
const lndMade = (x, rec) => Number(rec && rec[8]) || x.doneAt || x.exportedAt || 0;
/** Where one campaign of a launch stands: { k, t (a few words), s (a second line), since (ms), day, judge (ms: judged from then) }.
 *  rec: its record in adEntities (none: not there), E: the record itself (null: not read), fig: lndFig. */
function lndStage(x, rec, E, fig, now) {
  const st = x.status, test = !!(x.launch || {}).test, ago = ms => Math.floor((now - ms) / 864e5);
  if (st === 'undone') return { k: 'back', t: 'Taken back', s: rec && cbOn(rec[1]) ? 'Upload the undo file to pause it' : '' };
  if (test && (rec || st === 'done')) return { k: 'test', t: 'Amazon took it', s: rec ? 'A test: archive it at Amazon' : 'A test' };
  if (!rec) {
    if (st === 'review') return { k: 'review', t: 'In the review list', s: 'Not approved yet' };
    if (st !== 'exported' && st !== 'done') return { k: 'review', t: 'In the review list', s: 'Approved, not downloaded yet' };
    if (!E) return { k: 'ask', t: 'Not known', s: 'Amazon\'s list of campaigns could not be read' };
    if (st === 'done') return { k: 'gone', t: 'Not at Amazon any more', s: 'Archived there' };
    const n = ago(x.exportedAt || x.at || now);
    return n >= LND.LATE ? { k: 'late', t: 'Waiting for upload', s: `Not at Amazon after ${n} days` } : { k: 'wait', t: 'Waiting for upload', s: `Downloaded ${staDay(x.exportedAt || x.at)}` };
  }
  if (!cbOn(rec[1])) return { k: 'paused', t: 'Paused at Amazon', s: lndMade(x, rec) ? `There since ${staDay(lndMade(x, rec))}` : '' };
  if (fig && fig.src === 'days' && !fig.first) return { k: 'new', t: 'Running', s: 'Nothing spent yet', since: 0, day: 0, judge: 0 };
  const since = Math.max(lndMade(x, rec), (fig && fig.first) || 0);
  if (!since) return { k: 'on', t: 'Running', s: '', since: 0, day: 0 };
  const day = Math.max(1, staDayNo(since)), judge = staAddDays(since, STA.AGE_DAYS);
  return staStarted(since, STA.AGE_DAYS) ? { k: 'on', t: 'Running', s: `Since ${staDay(since)}`, since, day, judge } : { k: 'new', t: `Day ${day} of ${STA.AGE_DAYS}`, s: 'Too early to judge', since, day, judge };
}
/** What one campaign brought: { sp, c, o, s, acos, from, to, first (ms of its first day with spend), src: 'days' | '30' }, null when nothing is known.
 *  pack: the brand's adCampDays; made: ms; tg: { rows, from, to } the targets of the last 30 days. */
function lndFig(cid, made, pack, tg) {
  if (!cid) return null;
  const put = (t, from, to, first, src) => Object.assign(t, { acos: t.s > 0 ? t.sp / t.s * 100 : null, from, to, first, src });
  if (pack && pack.cp && pack.from && pack.to) {
    const day = made > 0 ? new Date(made - 864e5).toISOString().slice(0, 10) : '', from = day > pack.from ? day : pack.from;   // (a day early: Amazon's day is US Pacific)
    const hit = (((pack.cp[cid] || [])[1]) || []).find(d => (d[1] > 0 || d[2] > 0) && rslShift(pack.from, d[0]) >= from);
    return put(from <= pack.to ? rslSum(pack, [cid], from, pack.to) : rslZero(), hit ? rslShift(pack.from, hit[0]) : from, pack.to, hit ? Date.parse(rslShift(pack.from, hit[0]) + 'T12:00:00Z') : 0, 'days');
  }
  if (!tg || !tg.rows) return null;
  const t = rslZero();
  tg.rows.forEach(r => { if (String(r.cid) === cid) { t.sp += r.sp || 0; t.c += r.c || 0; t.o += r.o || 0; t.s += r.s || 0; } });
  return put(t, tg.from || '', tg.to || '', 0, '30');
}
/** Every campaign of every launch, the newest launch first: [{ x, c, i, brand, goal, cid, rec, fig, st (lndStage), tgt }].
 *  o: { items, ent(brand) → staEnt or null, pack(brand), tg(brand), now }. Drafts and removed ones are not in it. */
function lndCamps(o) {
  const now = o.now || Date.now();
  return o.items.filter(x => x && x.kind === 'launch' && x.launch && !['draft', 'removed'].includes(x.status)).sort((p, q) => (q.at || 0) - (p.at || 0)).flatMap(x => {
    const E = o.ent(x.brand), L = x.launch;
    return (L.camps || []).map((c, i) => {
      const cid = lndCid(x, i, E), rec = (E && cid && E.cp[cid]) || null, fig = rec ? lndFig(cid, lndMade(x, rec), o.pack(x.brand), o.tg(x.brand)) : null;
      // (its file went up, as the others of it are there, and this one is not: Amazon refused it)
      const lost = !rec && !!E && x.status === 'exported' && L.camps.some((y, j) => j !== i && E.cp[lndCid(x, j, E)]);
      return { x, c, i, brand: x.brand, goal: L.goal || 'best', cid, rec, fig, tgt: L.tgt, lost, st: lost ? { k: 'late', t: 'Not taken', s: 'The others of its file are at Amazon' } : lndStage(x, rec, E, fig, now),
        took: !!rec && ['exported', 'done'].includes(x.status) && (!!L.test || now - (x.doneAt || x.exportedAt || 0) < LND.TOOK * 864e5) };      // (its rows are held against the file's: lndTook)
    });
  });
}
/** What to do next with a campaign, in a few words; '' while there is nothing to do. */
function lndNext(r) {
  const k = r.st.k, f = r.fig;
  if (k === 'review') return 'Approve and download it';
  if (k === 'wait') return 'Upload the file at Amazon';
  if (k === 'late') return r.lost ? 'Look at Amazon\'s report on the file' : 'Was the file uploaded?';
  if (k === 'paused') return 'Switch it on at Amazon';
  if (k === 'new') return r.st.judge ? `Judged from ${staDay(r.st.judge)}` : `Judged after ${STA.AGE_DAYS} days of ads`;
  if (k !== 'on' || !f) return '';
  return !(f.c > 0) ? 'No click yet: raise its bids' : !(f.o > 0) ? (f.c >= STA.MIN_CLICKS ? 'No order yet: lower its bids' : 'Too few clicks to say') : r.tgt > 0 && f.acos != null ? (f.acos > r.tgt ? 'Over its target: lower its bids' : 'On target') : '';
}
/**
 * The words that can be blocked in the old campaigns: [{ id, x, brand, pk, t, cid, cn (the new campaign), o (its orders there), old: [row], sp (what the
 * old places cost in the 30 days) }], the dearest first. o: { items, rows: the search-term rows of the 30-day model, ent(brand), tgts(brand): [the rows of the target
 * reports, one list a window], negAt(row): it is blocked there already, open(row): a change for it waits in the review list }.
 */
function lndFind(o) {
  const out = [], by = new Map();
  const L = o.items.filter(x => x && x.kind === 'launch' && x.launch && !x.launch.test && (x.launch.goal || 'best') === 'best' && ['exported', 'done'].includes(x.status));
  if (!L.length) return out;
  o.rows.forEach(r => { if (r.asin || r.bad || !(r.sp > 0)) return; const k = r.brand + '|' + (r.tk || r.tl); (by.get(k) || by.set(k, []).get(k)).push(r); });
  const sold = {};   // brand → campaign|word → its orders as an exact keyword: the best of the windows (the final figures lag a week, the newest ones miss late sales)
  const ordersOf = b => sold[b] || (sold[b] = (() => {
    const m = new Map();
    o.tgts(b).forEach(rows => {
      const w = new Map();
      (rows || []).forEach(g => { if (/^EXACT$/i.test(g.mt || '') && g.o > 0) { const k = g.cid + '|' + staWordKey(g.t); w.set(k, (w.get(k) || 0) + g.o); } });
      w.forEach((n, k) => m.set(k, Math.max(n, m.get(k) || 0)));
    });
    return m;
  })());
  L.forEach(x => {
    const b = x.brand, E = o.ent(b);
    if (!E) return;
    x.launch.camps.forEach((c, i) => {
      const cid = lndCid(x, i, E), rec = cid && E.cp[cid];
      if (!rec || !cbOn(rec[1]) || lnfType(c) !== 'exact') return;
      const runs = lndKw(E);
      (c.words || []).forEach(w => {
        const key = staWordKey(w.t), n = ordersOf(b).get(cid + '|' + key) || 0;
        if (n < LND.ORDERS || !runs.has(cid + '|' + key)) return;
        const old = (by.get(b + '|' + key) || []).filter(r => String(r.cid) !== cid && r.ai.pk === x.launch.pk && !r.season && !/^EXACT$/i.test(r.mt || '') && E.cp[r.cid] && cbOn(E.cp[r.cid][1]) && !o.negAt(r) && !o.open(r))
          .sort((p, q) => q.sp - p.sp);
        if (old.length) out.push({ id: x.id + '|' + i + '|' + key, x, brand: b, pk: x.launch.pk, t: w.t, cid, cn: rec[0], o: n, old, sp: old.reduce((t, r) => t + r.sp, 0) });
      });
    });
  });
  return out.sort((p, q) => q.sp - p.sp || (p.t < q.t ? -1 : 1));
}
// The exact keywords that run, by campaign|word.
function lndKw(E) {
  if (E.exactBy) return E.exactBy;
  const m = E.exactBy = new Set();
  E.kw.forEach((k, key) => { if (key.endsWith('|exact') && cbOn(k.st) && (!E.ag[k.ag] || cbOn(E.ag[k.ag][3]))) m.add(k.cid + '|' + staWordKey(key.slice(key.indexOf('|') + 1, -6))); });
  return m;
}

/* ---------- drafts ---------- */
// A build as its draft keeps it. Lists of pairs, never an object with words as its names; what is not set is left out.
// only: the picked words and pages, of every goal (before 24 Dec 2026: of Best words alone); camps, seen: the campaigns they were saved in, with their budgets, and
// what passed then and was not picked (builder-calc.js cbKeep), so that it opens as it was saved.
const lndPairs = o => Object.keys(o || {}).map(k => ({ k, v: o[k] })), lndUnpairs = l => Object.fromEntries((l || []).filter(p => p && p.k).map(p => [p.k, p.v]));
function lndPack(B, win, keep) {
  const d = { v: 1, goal: B.goal, key: B.key, state: B.state, win, force: [...B.force], drop: [...B.drop], typed: B.typed.slice(), bids: lndPairs(B.bids), buds: lndPairs(B.buds) };
  if (B.prod != null) d.prod = B.prod;
  if (B.tgt) d.tgt = B.tgt;
  if (B.total) d.total = B.total;
  if (B.sizes) d.sizes = [...B.sizes];
  if (B.only) d.only = [...B.only].map(([k, t]) => ({ k, t }));
  if (keep && keep.camps.length) Object.assign(d, { camps: keep.camps, seen: keep.seen });
  return d;
}
/** The build a draft holds, put into a fresh one (B: cbNew of its product and goal). */
function lndUnpack(x, B) {
  const d = x.draft || {}, set = l => new Set(Array.isArray(l) ? l : []);
  return Object.assign(B, { id: x.id, up: x.up || 0, state: d.state === 'enabled' ? 'enabled' : 'paused', force: set(d.force), drop: set(d.drop), typed: [...set(d.typed)], bids: lndUnpairs(d.bids), buds: lndUnpairs(d.buds),
    prod: d.prod || null, tgt: d.tgt > 0 ? d.tgt : null, total: d.total > 0 ? d.total : null, sizes: Array.isArray(d.sizes) && d.sizes.length ? set(d.sizes) : null,
    only: Array.isArray(d.only) ? new Map(d.only.filter(p => p && p.k).map(p => [p.k, String(p.t || '')])) : null, kept: cbKept(d) });
}
/** A draft that kept less (saved before 24 Dec 2026): what its saved campaigns say. → { only: Map key → word or ASIN, keep: as cbKeep makes it, without seen (nobody
 *  knows what else passed then) }. L: its launch; keyOf(word) → the word's key in the brand. A campaign's key is the builder's own: a new product's 'auto' and
 *  'phrase'; 'brand' and 'pages'; Best words: the word's key for one that stands alone with CBC.OWN orders or more (the figures it was saved with), else 'rest'. */
function lndKeepOf(L, keyOf) {
  const only = new Map(), goal = (L && L.goal) || 'best';
  const camps = ((L && L.camps) || []).map(c => {
    const type = lnfType(c), ws = (c.words || []).filter(w => w && w.t).map(w => [keyOf(w.t), w.t, w]), ps = (c.pages || []).filter(p => p && p.a).map(p => ['a:' + String(p.a).toUpperCase(), String(p.a).toUpperCase()]);
    ws.concat(ps).forEach(([k, t]) => only.set(k, t));
    const k = goal === 'best' ? (ws.length === 1 && (ws[0][2].o || 0) >= CBC.OWN ? ws[0][0] : 'rest') : type === 'auto' ? 'auto' : type === 'phrase' ? 'phrase' : type === 'product' ? 'pages' : 'brand';
    return { k, bud: Number(c.bud) || 0, ks: ws.concat(ps).map(x => x[0]) };
  });
  return { only, keep: { camps } };
}
const lndDrafts = items => items.filter(x => x && x.kind === 'launch' && x.status === 'draft' && x.launch).sort((p, q) => (q.up || q.at || 0) - (p.up || p.at || 0));
