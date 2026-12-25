/* ================= ADS · CAMPAIGNS: THE DRILL-DOWN MATHS (no page, no store, no Amazon call) =================
 * Advertising › Campaigns (ads/campaigns.js) shows Portfolio → Campaign → Ad group → Target → Search term, read only. This file
 * only adds up rows the page hands it; tests/sellora-campaigns-test.js runs it on its own.
 *
 * WHERE EACH LEVEL'S FIGURES COME FROM (so every level adds up to the one above, to the cent):
 *   Portfolio, Campaign, Ad group, Target   the keyword-and-target report (targeting / tgtSettled / tgtRecent: one row per
 *                                           keyword or target per ad group). A target is its row; an ad group, a campaign and a
 *                                           portfolio are the sums of their targets. The small terms are inside these rows.
 *   Search term                             the search-term report (srchTerm / stSettled / stRecent), its rows matched to their
 *                                           target as Search Term Analysis matches them (staModel: the ad group, the keyword
 *                                           and the match type; else the ad group and the keyword). Amazon's two reports never
 *                                           match to the cent, and the terms under 3 clicks with no order are kept only as a
 *                                           total per brand, so under a target what the listed terms do not cover is ONE row of
 *                                           its own, "Small terms and report difference", never spread over the terms.
 *   The brand line                          at the top: the ad spend split into listed search terms, the small terms not listed
 *                                           (the backend's per-brand total) and the report difference — the same split as
 *                                           Search Term Analysis's summary strip.
 * A portfolio is Amazon's (adPortfolios, written beside adEntities by the backend's ent run); campaigns in none are grouped
 * as "No portfolio". Without adPortfolios for every brand in view, the page starts at the campaign level.
 * Main functions: campsIndex (the rows → one index), campsLevel (one level of it, with its total and its parent), campsSplit. */

const CAMPS_LEVELS = ['pf', 'cp', 'ag', 'tg', 'st'];
const CAMPS_KIND = { pf: 'Portfolio', cp: 'Campaign', ag: 'Ad group', tg: 'Target', st: 'Search term' };
const CAMPS_NOPF = '-';
const CAMPS_REST = 'Small terms and report difference';
const campsLow = s => String(s == null ? '' : s).toLowerCase().trim();
const campsZero = () => ({ i: 0, c: 0, sp: 0, o: 0, s: 0 });
const CAMPS_F = ['i', 'c', 'sp', 'o', 's'];
// Add one row's figures (a report row or another sum) into f.
function campsAdd(f, x) {
  CAMPS_F.forEach(k => { f[k] += Number((x || {})[k]) || 0; });
  return f;
}
// Rounded to the cent (money) or a whole number (counts), so sums made in a different order compare equal.
const campsRound = f => ({ i: Math.round(f.i), c: Math.round(f.c), sp: Math.round(f.sp * 100) / 100, o: Math.round(f.o * 100) / 100, s: Math.round(f.s * 100) / 100 });
// ACoS, CPC and CVR from the sums (never averaged): null where there is nothing to divide by.
function campsRates(f) {
  return { acos: f.s > 0 ? f.sp / f.s * 100 : null, cpc: f.c > 0 ? f.sp / f.c : null, cvr: f.c > 0 ? f.o / f.c * 100 : null };
}
// The key a level's row goes by in the address: 'SP:123' (brand and Amazon's id), a target 'table runner|broad' under its ad group.
const campsKey = (b, id) => b + ':' + id;
const campsTgKey = (t, mt) => campsLow(t) + '|' + campsLow(mt);
function campsSplitKey(k) {
  const s = String(k || ''), i = s.indexOf(':');
  return i > 0 ? { b: s.slice(0, i), id: s.slice(i + 1) } : { b: '', id: '' };
}

/* THE INDEX. input = { brands: ['SP', 'CPC'], by: { SP: { tg: [target rows], st: [search-term rows], pf: adPortfolios' brand
 * ({ pf: { id: name }, cp: { campaignId: portfolioId } }) or null, small: { n, sp } }, … }, name: (brand, id) → name }.
 * → { brands, hasPf, pf: Map, cp: Map, ag: Map, tg: Map (key 'SP:ag#target|match'), all: f, byBrand: { SP: f } }. */
function campsIndex(input) {
  const brands = (input && input.brands) || [], by = (input && input.by) || {}, nameOf = (input && input.name) || (() => '');
  const IX = { brands, hasPf: brands.length > 0 && brands.every(b => !!(by[b] && by[b].pf)), pf: new Map(), cp: new Map(), ag: new Map(), tg: new Map(),
    all: campsZero(), byBrand: {}, listed: {}, small: {} };
  brands.forEach(b => {
    const B = by[b] || {}, P = B.pf || null;
    IX.byBrand[b] = campsZero();
    IX.listed[b] = campsZero();
    IX.small[b] = { n: Number((B.small || {}).n) || 0, sp: Number((B.small || {}).sp) || 0 };
    (B.tg || []).forEach(x => {
      const cid = String(x.cid || ''), ag = String(x.ag || '');
      const pid = P ? String((P.cp || {})[cid] || CAMPS_NOPF) : CAMPS_NOPF;
      const pk = campsKey(b, pid), ck = campsKey(b, cid), gk = campsKey(b, ag), tk = gk + '#' + campsTgKey(x.t, x.mt);
      let p = IX.pf.get(pk);
      if (!p) IX.pf.set(pk, p = { kind: 'pf', key: pk, b, id: pid, name: pid === CAMPS_NOPF ? 'No portfolio' : ((P && P.pf || {})[pid] || 'Portfolio ' + pid), f: campsZero(), kids: new Set() });
      let c = IX.cp.get(ck);
      if (!c) IX.cp.set(ck, c = { kind: 'cp', key: ck, b, id: cid, pf: pk, name: nameOf(b, cid) || 'Campaign ' + cid, f: campsZero(), kids: new Set() });
      let g = IX.ag.get(gk);
      if (!g) IX.ag.set(gk, g = { kind: 'ag', key: gk, b, id: ag, cp: ck, name: nameOf(b, ag) || 'Ad group ' + ag, f: campsZero(), kids: new Set() });
      let t = IX.tg.get(tk);
      if (!t) IX.tg.set(tk, t = { kind: 'tg', key: tk, tg: campsTgKey(x.t, x.mt), b, ag: gk, agId: ag, cp: ck, name: String(x.t || ''), mt: String(x.mt || ''), f: campsZero(), terms: [] });
      campsAdd(t.f, x); campsAdd(g.f, x); campsAdd(c.f, x); campsAdd(p.f, x); campsAdd(IX.byBrand[b], x); campsAdd(IX.all, x);
      p.kids.add(ck); c.kids.add(gk); g.kids.add(tk);
    });
    // Each search term to its target: the ad group + keyword + match type, else the ad group + keyword (staModel's rule).
    const byKw = new Map();
    IX.tg.forEach(t => { if (t.b === b) { const k = t.agId + '|' + campsLow(t.name); if (!byKw.has(k)) byKw.set(k, t); } });
    (B.st || []).forEach(x => {
      const gk = campsKey(b, String(x.ag || ''));
      const t = IX.tg.get(gk + '#' + campsTgKey(x.kw, x.mt)) || byKw.get(String(x.ag || '') + '|' + campsLow(x.kw));
      campsAdd(IX.listed[b], x);
      if (t) t.terms.push({ kind: 'st', key: t.key + '~' + campsLow(x.t), b, name: String(x.t || ''), ag: gk, agId: String(x.ag || ''), cp: t.cp, tgKey: t.key, f: campsAdd(campsZero(), x), raw: x });
    });
  });
  return IX;
}

/* ONE LEVEL. path = { pf, cp, ag, tg } (address keys; tg is the target's 'text|match' under ag). A key that is not in the data
 * (another brand picked, a campaign gone) is dropped with every key under it. → { level, path (the keys kept), parent: the row
 * above ({ kind, name, f } — at the top, the brands' total), rows, rest (the "Small terms and report difference" row, or null),
 * total (rows + rest: equal to parent.f), crumbs: [{ level, key, name }] from the top }. */
function campsLevel(IX, path) {
  const P = Object.assign({}, path || {});
  const keep = {};
  const tg = P.ag && P.tg ? IX.tg.get(P.ag + '#' + P.tg) : null;
  const ag = P.ag ? IX.ag.get(P.ag) : null;
  const cp = P.cp ? IX.cp.get(P.cp) : ag ? IX.cp.get(ag.cp) : null;
  // the keys must agree with each other: an ad group of another campaign, a campaign of another portfolio → dropped
  const cpOk = cp || null;
  const agOk = cpOk && ag && ag.cp === cpOk.key ? ag : null;
  const tgOk = agOk && tg && tg.ag === agOk.key ? tg : null;
  const pfKey = IX.hasPf ? (cpOk ? cpOk.pf : P.pf && IX.pf.has(P.pf) ? P.pf : '') : '';
  if (pfKey) keep.pf = pfKey;
  if (cpOk) keep.cp = cpOk.key;
  if (agOk) keep.ag = agOk.key;
  if (tgOk) keep.tg = tgOk.tg;
  const top = { kind: 'all', name: IX.brands.length > 1 ? 'Both brands' : 'All', f: IX.all };
  const crumbs = [{ level: IX.hasPf ? 'pf' : 'cp', key: '', name: IX.hasPf ? 'All portfolios' : 'All campaigns' }];
  const pfRow = pfKey ? IX.pf.get(pfKey) : null;
  if (pfRow) crumbs.push({ level: 'pf', key: pfRow.key, name: pfRow.name });
  if (cpOk) crumbs.push({ level: 'cp', key: cpOk.key, name: cpOk.name });
  if (agOk) crumbs.push({ level: 'ag', key: agOk.key, name: agOk.name });
  if (tgOk) crumbs.push({ level: 'tg', key: tgOk.tg, name: tgOk.name + (tgOk.mt ? ' · ' + tgOk.mt.toLowerCase() : '') });
  let level, parent, rows, rest = null;
  if (tgOk) {
    level = 'st'; parent = tgOk; rows = tgOk.terms.slice();
    const listed = rows.reduce((f, r) => campsAdd(f, r.f), campsZero());
    const d = {}; CAMPS_F.forEach(k => { d[k] = tgOk.f[k] - listed[k]; });
    if (CAMPS_F.some(k => Math.abs(d[k]) >= 0.005)) rest = { kind: 'rest', key: tgOk.key + '~', b: tgOk.b, name: CAMPS_REST, f: d };
  } else if (agOk) {
    level = 'tg'; parent = agOk; rows = [...agOk.kids].map(k => IX.tg.get(k));
  } else if (cpOk) {
    level = 'ag'; parent = cpOk; rows = [...cpOk.kids].map(k => IX.ag.get(k));
  } else if (pfRow) {
    level = 'cp'; parent = pfRow; rows = [...pfRow.kids].map(k => IX.cp.get(k));
  } else if (IX.hasPf) {
    level = 'pf'; parent = top; rows = [...IX.pf.values()];
  } else {
    level = 'cp'; parent = top; rows = [...IX.cp.values()];
  }
  const total = rows.reduce((f, r) => campsAdd(f, r.f), campsZero());
  if (rest) campsAdd(total, rest.f);
  return { level, path: keep, parent, rows, rest, total, crumbs };
}

/* THE BRAND LINE: per brand in view and together, the ad spend (and sales) of every keyword and target, split into the listed
 * search terms, the small terms not listed, and the report difference (what is left: the two reports never match to the cent).
 * → { all: { ad, adS, listed, listedS, small, smallN, diff, diffS }, SP: {…}, … }. */
function campsSplit(IX) {
  const one = b => {
    const ad = IX.byBrand[b] || campsZero(), L = IX.listed[b] || campsZero(), S = IX.small[b] || { n: 0, sp: 0 };
    return { ad: ad.sp, adS: ad.s, listed: L.sp, listedS: L.s, small: S.sp, smallN: S.n, diff: ad.sp - L.sp - S.sp, diffS: ad.s - L.s };
  };
  const out = { all: { ad: 0, adS: 0, listed: 0, listedS: 0, small: 0, smallN: 0, diff: 0, diffS: 0 } };
  IX.brands.forEach(b => { out[b] = one(b); Object.keys(out.all).forEach(k => { out.all[k] += out[b][k]; }); });
  return out;
}
