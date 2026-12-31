/* ================= ADS · CAMPAIGNS, THE PARENTS TAB: THE COLOUR AND SIZE MAP (31 Dec 2026; vishesh, of the table that opened in place: "that ui which open the childs and then there campaigns is too common …
 * give me better ui here", and of this one, from two drawings: "build it") =================
 * Screen: Advertising › Optimise › Campaigns, Parents (#camp?tab=par&p=SP:PARENT&k=CHILD). Three things on one screen, and nothing that unfolds:
 *   THE SHELF   a row of parents as cards, the picked one joined to what stands under it; "All parents" lays every one out.
 *   THE MAP     the picked parent's children, each a square where its colour (a row) meets its size (a column): its spend and ACoS, tinted by its ACoS against the brand's target, or by its spend. A child with no
 *               ad shown is a dashed square; an empty place is a colour that is not sold in that size. One colour, or one size, is a wall of squares. THE LIST is the same children in rows.
 *   THE SIDE    the picked child: its figures and a card for each campaign and ad group its ad is in, with everything that can be changed. In a window under 1100 px, and on a phone, it comes up from below.
 * COLOUR AND SIZE are read, never guessed at (cparVar): the shopper's page at Amazon (the listing store, listing/listing-match.js lmGetAsin), else what the seller typed there (lmGet), else the pictures list, else
 * the title (its size by the house rule hTitleSizes; its colour after the last " - ", where the house templates put it). 60 x 90 and 90 x 60 are one size. A child without the two stands under the map, by its
 * name; a parent where most have none opens as the list, and says why.
 * The index, the figures and what can be changed are ads/campaigns-parents.js's. Main functions: cparVar, cparMap, cparNow, cparStageHtml, cparSideHtml, cparStageClick. Test: tests/sellora-campaigns-parents-test.js. */

const CPAR_SHELF = 10, CPAR_COLOURS = 15, CPAR_ROWS = 25, CPAR_CARDS = 3;
// What is picked: the parent, the child, the look ('' = the map where there is one), what the squares are tinted by, how much is laid out, and whether the side is up (a narrow window).
Object.assign(CPAR, { par: '', kid: '', view: '', tint: 'acos', all: false, colours: false, rows: CPAR_ROWS, cards: false, up: false });

/* ---------- colour and size ---------- */
const CPAR_UNIT = '(?:"|”|″|\'\'|inches|inch|inc\\.?|in\\.?(?![a-z])|cm(?![a-z]))';
const CPAR_WH = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${CPAR_UNIT})?\\s*(?:x|×|\\*|by)\\s*(\\d+(?:\\.\\d+)?)\\s*(${CPAR_UNIT})?(?:\\s*(?:x|×|\\*)\\s*(\\d+(?:\\.\\d+)?)\\s*(${CPAR_UNIT})?)?`, 'i');
const CPAR_ONE = new RegExp(`^\\s*(?:round\\s*)?(\\d+(?:\\.\\d+)?)\\s*(${CPAR_UNIT})?\\s*(?:round|diameter)?\\s*$`, 'i');
/** A size as it is written somewhere → { k: the same for every way of writing it, t: how the map writes it, n: where it stands among the others }, or null. round: the product is a round one. */
function cparSize(raw, round) {
  const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const m = CPAR_WH.exec(s), rd = round || /\bround\b/i.test(s), num = v => String(Number(v));
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[3])].sort((x, y) => x - y), cm = /cm/i.test([m[2], m[4], m[6]].join(''));
    const rest = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\b(?:square|rectangle|rectangular|round|inches|inch|size)\b/gi, ' ').replace(/[()[\],;:"”″|]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '').toLowerCase();
    const t = (rd && a === b && !m[5] ? `${num(a)} round` : [a, b].concat(m[5] ? [Number(m[5])] : []).map(num).join(' × ')) + (cm ? ' cm' : '') + (rest ? ', ' + rest : '');
    return { k: t.toLowerCase(), t, n: [rd && a === b ? 1 : 0, a, b] };
  }
  const o = CPAR_ONE.exec(s);
  if (o) { const cm = /cm/i.test(o[2] || ''), t = num(o[1]) + (cm ? ' cm' : rd ? '' : o[2] ? ' in' : '') + (rd ? ' round' : ''); return { k: t, t, n: [rd ? 1 : 2, Number(o[1]), 0] }; }
  return { k: s.toLowerCase(), t: s, n: [3, 0, 0] };
}
function cparColour(raw) {
  const t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim(), k = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return k ? { k, t } : null;
}
// The two from a title, by the house's own way of writing one: "… 60 x 90 Inch Block Print - Indigo Blue". Several sizes in it: none is taken.
function cparFromTitle(title) {
  const t = String(title || ''), at = t.lastIndexOf(' - '), tail = at >= 0 ? t.slice(at + 3).trim() : '';
  let z = [];
  try { z = hTitleSizes(t); } catch (e) { z = []; }
  const pack = /\b(?:set|pack) of \d+\b/i.exec(t), one = new Set(z.map(x => x.text.toLowerCase().replace(/\s/g, ''))).size === 1 ? z[0] : null;
  return { c: tail && tail.length <= 32 && !/\d\s*[x×]\s*\d/i.test(tail) ? tail : '', z: one ? one.text + (pack ? ' ' + pack[0] : '') : '', round: !!(one && one.round) };
}
/** A child's colour and size: { c, z } (each { k, t } or null). */
function cparVar(K) {
  const got = f => { try { return f() || null; } catch (e) { return null; } };
  const page = (got(() => lmGetAsin(K.asin, K.b)) || {}).vals || {}, own = [...K.skus].map(s => (got(() => lmGet(s, K.b)) || {}).va).find(Boolean) || {}, pic = (typeof PX_IMG !== 'undefined' && PX_IMG && PX_IMG[K.asin]) || {}, ttl = cparFromTitle(staTitle(K.asin));
  const c = [page.color, page.color_name, own.color, own.color_name, pic.c, ttl.c].map(cparColour).find(Boolean) || null;
  const round = ttl.round || /round/i.test(String(page.item_shape || own.item_shape || ''));
  const z = [page.size, page.size_name, own.size, own.size_name, pic.z, ttl.z].map(x => cparSize(x, round)).find(Boolean) || null;
  return { c, z };
}
// The same, kept until what it is read from changes (the listing store, the titles, the pictures list).
const cparSig = () => [typeof lmVersion === 'function' ? lmVersion() : 0, CPAR.read ? 1 : 0, staTitlesIn() ? 1 : 0].join('|');
function cparOf(K) {
  const sig = cparSig();
  if (K.vSig !== sig) { K.v = cparVar(K); K.vSig = sig; }
  return K.v;
}
/** A parent's children as a map: { rows: colours, cols: sizes ({ k, t, f, kids }), at(colour, size) → its children, the highest spend first, left: those without the two, how: 'map' | 'wall' | '' (none can be drawn),
 *  thin: most of its places are empty, n }. Rows by spend, sizes from small to big, the round ones after them. Kept until what it is read from changes. */
function cparMap(P) {
  const sig = cparSig();
  if (P.map && P.mapSig === sig) return P.map;
  const row = new Map(), col = new Map(), cell = new Map(), left = [], kids = [...P.kids.values()].sort((p, q) => q.f.sp - p.f.sp || q.runs.length - p.runs.length);
  const put = (m, x, K) => { const o = m.get(x.k) || m.set(x.k, { k: x.k, t: x.t, n: x.n, f: campsZero(), kids: [] }).get(x.k); campsAdd(o.f, K.f); o.kids.push(K); };
  kids.forEach(K => {
    const { c, z } = cparOf(K);
    if (!c || !z) { left.push(K); return; }
    put(row, c, K); put(col, z, K);
    const k = c.k + '\n' + z.k;
    (cell.get(k) || cell.set(k, []).get(k)).push(K);
  });
  const by = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
  const rows = [...row.values()].sort((p, q) => q.f.sp - p.f.sp || by(p.t, q.t)), cols = [...col.values()].sort((p, q) => p.n[0] - q.n[0] || p.n[1] - q.n[1] || p.n[2] - q.n[2] || by(p.t, q.t));
  const placed = kids.length - left.length, can = placed > 1 && placed >= left.length;
  P.map = { rows, cols, at: (c, z) => cell.get(c.k + '\n' + z.k) || [], left, n: kids.length, how: !can ? '' : rows.length === 1 || cols.length === 1 ? 'wall' : 'map', thin: rows.length * cols.length > 60 && cell.size < rows.length * cols.length * 0.12 };
  P.mapSig = sig;
  return P.map;
}

/* ---------- what is on screen ---------- */
// The look a parent has: the one picked, else the map where one can be drawn and is not mostly empty.
const cparLook = M => (!M.how ? 'list' : CPAR.view || (M.thin ? 'list' : 'map'));
/** The parents the search and the chip leave, the one picked and the child picked: { list, P, K, hit(child): does the search or the chip mean it }. */
function cparNow(X) {
  const list = cparRows(X), P = list.find(p => p.key === CPAR.par) || list[0] || null, q = staLow(CAMPS.q), inside = !!q && P && cparHit(P, q) === 'kid';
  const hit = K => (!inside || cparKidHit(K, q)) && (CPAR.show === 'none' ? !K.runs.length : CPAR.show === 'waiting' ? K.runs.some(cparWaits) : true);
  if (!P) return { list, P, K: null, hit };
  const own = P.kids.get(CPAR.kid), best = [...P.kids.values()].filter(hit).sort((p, z) => z.f.sp - p.f.sp || z.runs.length - p.runs.length)[0];
  return { list, P, K: (own && (hit(own) || !inside) ? own : null) || best || [...P.kids.values()][0] || null, hit, inside };
}
// How a figure stands: under the good range, in it, over the target, over the break-even. '' = no spend.
function cparTone(x) {
  if (!(x.f.sp > 0)) return '';
  const a = campsRates(x.f).acos;
  if (a == null) return 'bad';
  const t = campsAcosTone(x.b, x.f);
  return t === 'bad' || t === 'warn' ? t : a < atgOf(x.b).low ? 'low' : a > atgOf(x.b).high ? 'warn' : 'good';
}
const cparAcosTxt = x => (x.f.sp > 0 && !(x.f.s > 0) ? 'no sales' : campsFigTxt('acos', x.f));
const cparSay = K => (K.runs.length ? `${campsFigTxt('sp', K.f)} spend, ${K.f.s > 0 ? campsFigTxt('acos', K.f) + ' ACoS' : 'no sales'}, ${cparPlural(new Set(K.runs.map(r => r.cid)).size, 'campaign')}` : 'no ad shown in these days');

// A change that waits for this child alone: its own ad, or an ad group that shows nothing else. (One of a shared campaign would mark half the map: its card at the side says it.)
const cparWaitsOwn = K => K.runs.some(r => campsOpenOn(cparAdKey(r)) || (r.n === 1 && cparWaits(r)));

/* ---------- the shelf ---------- */
function cparCardHtml(P, on) {
  const name = cparName(P), t = cparTone(P);
  return `<button type="button" class="cpar-card${on ? ' is-on' : ''}" data-cparpar="${campsEsc(P.key)}" aria-pressed="${on}" title="${campsEsc(name)}">${cparPic([P.asin, ...[...P.kids.values()].map(K => K.asin)], name)}`
    + `<span class="cpar-cn"><b>${campsEsc(name)}</b><span>${campsFigTxt('sp', P.f)} <small>spend</small></span><span class="cpar-dot${t ? ' t-' + t : ''}">${cparAcosTxt(P)}${P.f.s > 0 ? ' <small>ACoS</small>' : ''}</span></span></button>`;
}
function cparShelfHtml(X, N) {
  const { list, P } = N, sorts = [['sp', 'Spend'], ['s', 'Sales'], ['acos', 'ACoS'], ['o', 'Orders'], ['name', 'Name']], f = list.reduce((t, p) => campsAdd(t, p.f), campsZero()), R = campsRates(f);
  const top = `<div class="cpar-top">${cparChipsHtml(X)}<span class="cpar-sum"><b>${list.length === X.par.size ? cparPlural(list.length, 'parent') : `${staInt(list.length)} of ${cparPlural(X.par.size, 'parent')}`}</b> · ${campsFigTxt('sp', f)} spend${R.acos == null ? '' : ' · ' + staPct(R.acos) + ' ACoS'}</span>`
    + `<label class="cpar-sort">Sort <select data-cparsort="1" aria-label="Sort the parents and the list by">${sorts.map(([k, t]) => `<option value="${k}"${CAMPS.sort.k === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>`;
  if (!P) return top;
  if (CPAR.all) {
    const pg = pkPage(list.length, CAMPS.pg, ADS_ROWS);
    CAMPS.pg = pg.page;
    return top + `<div class="cpar-every">${list.slice(pg.from, pg.to).map(p => cparCardHtml(p, p === P)).join('')}</div><div class="cpar-everyf">${pkPager(list.length, CAMPS.pg, 'parents', ADS_ROWS)}<button type="button" class="ghost sm" data-cparall="0">Back to ${campsEsc(cparName(P))}</button></div>`;
  }
  const near = list.indexOf(P) < CPAR_SHELF ? list.slice(0, CPAR_SHELF) : [P].concat(list.slice(0, CPAR_SHELF - 1));
  return top + `<div class="cpar-shelfr"><div class="cpar-shelf" data-keep="shelf">${near.map(p => cparCardHtml(p, p === P)).join('')}</div>${list.length > 1 ? `<button type="button" class="cpar-allb" data-cparall="1">All ${staInt(list.length)} parents</button>` : ''}</div>`;
}

/* ---------- the map, the wall and the list ---------- */
// One place on the map: its children together (two listings of one colour and size are one square, with their number).
function cparSquare(ks, name, N, top) {
  if (!ks.length) return '<span class="cpar-sq is-gap" aria-hidden="true"></span>';
  const run = ks.some(K => K.runs.length), f = ks.length > 1 ? ks.reduce((t, K) => campsAdd(t, K.f), campsZero()) : ks[0].f, x = { b: ks[0].b, f }, on = N.K && ks.includes(N.K), t = cparTone(x), wait = ks.some(cparWaitsOwn);
  const say = `${name}: ${ks.length > 1 ? `${ks.length} listings, ` : ''}${run ? cparSay({ f, runs: ks.flatMap(K => K.runs) }) : 'no ad shown in these days'}${wait ? ', a change waits' : ''}`, first = ks.includes(N.K) ? N.K : ks.find(N.hit) || ks[0];
  return `<button type="button" class="cpar-sq${run ? CPAR.tint === 'sp' ? ' by-sp' : t ? ' t-' + t : '' : ' is-none'}${on ? ' is-on' : ''}${ks.some(N.hit) ? '' : ' is-dim'}" data-cparkid="${campsEsc(first.asin)}" aria-pressed="${!!on}" aria-label="${campsEsc(say)}" title="${campsEsc(say)}"`
    + `${run && CPAR.tint === 'sp' ? ` style="--p:${Math.round(8 + 62 * Math.sqrt(top > 0 ? f.sp / top : 0))}%"` : ''}>${run ? `<b>${campsFigTxt('sp', f)}</b><small>${f.sp > 0 ? cparAcosTxt(x) : 'no spend'}</small>` : '<small>no ad</small>'}${ks.length > 1 ? `<i class="cpar-many" aria-hidden="true">${ks.length}</i>` : ''}${wait ? '<i class="cpar-wdot" aria-hidden="true"></i>' : ''}</button>`;
}
const cparTop = M => Math.max(0, ...M.rows.flatMap(c => c.kids.map(K => K.f.sp)), ...M.left.map(K => K.f.sp));
function cparMapHtml(M, N) {
  const top = cparTop(M), kc = N.K && cparOf(N.K).c, far = kc ? M.rows.findIndex(c => c.k === kc.k) >= CPAR_COLOURS : false, every = CPAR.colours || far || N.inside || CPAR.show === 'waiting', rows = every ? M.rows : M.rows.slice(0, CPAR_COLOURS);
  return `<div class="cpar-mapw" data-keep="map" tabindex="0" role="region" aria-label="Every colour and size"><div class="cpar-map" role="table" aria-label="Spend and ACoS of each colour and size" style="--n:${M.cols.length}">`
    + `<div class="cpar-mr is-head" role="row"><span class="cpar-mc" role="columnheader">${cparPlural(M.rows.length, 'colour')}</span>${M.cols.map(z => `<span class="cpar-mz" role="columnheader">${campsEsc(z.t)}</span>`).join('')}</div>`
    + rows.map(c => `<div class="cpar-mr" role="row"><span class="cpar-mc" role="rowheader">${cparPic(c.kids.map(K => K.asin), c.t)}<span title="${campsEsc(c.t)}">${campsEsc(c.t)}</span></span>${M.cols.map(z => `<span role="cell">${cparSquare(M.at(c, z), `${c.t}, ${z.t}`, N, top)}</span>`).join('')}</div>`).join('') + '</div></div>'
    + (rows.length < M.rows.length ? `<button type="button" class="sta-linkbtn cpar-moreb" data-cparmore="colours">${staInt(M.rows.length - rows.length)} more colours</button>` : '');
}
// One colour in many sizes, or one size in many colours: squares with their name on them.
const cparTile = (K, name, N, top) => `<div class="cpar-tile">${cparPic([K.asin], name)}<span class="cpar-tn" title="${campsEsc(name)}">${campsEsc(name)}</span>${cparSquare([K], name, N, top)}</div>`;
function cparWallHtml(M, N) {
  const top = cparTop(M), one = M.cols.length === 1, xs = one ? M.rows : M.cols;
  return `<div class="cpar-wall">${xs.map(x => { const ks = one ? M.at(x, M.cols[0]) : M.at(M.rows[0], x); return `<div class="cpar-tile">${cparPic(ks.map(K => K.asin), x.t)}<span class="cpar-tn" title="${campsEsc(x.t)}">${campsEsc(x.t)}</span>${cparSquare(ks, `${M.rows[0] && !one ? M.rows[0].t + ', ' : ''}${x.t}${one ? ', ' + M.cols[0].t : ''}`, N, top)}</div>`; }).join('')}</div>`;
}
function cparLeftHtml(M, N) {
  if (!M.left.length) return '';
  const top = cparTop(M), few = CPAR.colours || M.left.includes(N.K) ? M.left : M.left.slice(0, 8);
  return `<div class="cpar-left"><b>${cparPlural(M.left.length, 'child', 'children')} with no colour or size read</b><div class="cpar-wall">${few.map(K => cparTile(K, cparKidName(K), N, top)).join('')}</div>${few.length < M.left.length ? `<button type="button" class="sta-linkbtn cpar-moreb" data-cparmore="colours">${staInt(M.left.length - few.length)} more</button>` : ''}</div>`;
}
function cparListHtml(P, N) {
  const kids = [...P.kids.values()].filter(N.hit), all = cparSort(kids.filter(K => K.runs.length), cparKidName).concat(kids.filter(K => !K.runs.length)), at = all.indexOf(N.K), rows = all.slice(0, Math.max(CPAR.rows, at + 1)), top = Math.max(0, ...kids.map(K => K.f.sp));
  return `<div class="cpar-list" role="list">${rows.map(K => {
    const name = cparKidName(K), run = K.runs.length, t = cparTone(K), on = K === N.K;
    return `<div role="listitem"><button type="button" class="cpar-li${on ? ' is-on' : ''}" data-cparkid="${campsEsc(K.asin)}" aria-pressed="${on}">${cparPic([K.asin], name)}<span class="cpar-ln"><b>${campsEsc(name)}</b><small><span class="cpar-id">${campsEsc([K.asin, ...K.skus].slice(0, 2).join(' · '))}${run ? ' · ' : ''}</span>${run ? cparPlural(new Set(K.runs.map(r => r.cid)).size, 'campaign') : ''}${cparWaitsOwn(K) ? ' · <em>a change waits</em>' : ''}</small>`
      + `${run ? `<i class="cpar-lb" aria-hidden="true"><i style="width:${top > 0 ? (K.f.sp / top * 100).toFixed(1) : 0}%"></i></i>` : ''}</span>${run ? `<span class="cpar-lf"><b>${campsFigTxt('sp', K.f)}</b><small>spend</small></span><span class="cpar-lf is-s"><b>${campsFigTxt('s', K.f)}</b><small>sales</small></span><span class="cpar-lf cpar-ac${t ? ' t-' + t : ''}"><b>${cparAcosTxt(K)}</b><small>ACoS</small></span>` : '<span class="cpar-lf is-none">No ad shown</span>'}</button></div>`;
  }).join('')}</div>${rows.length < all.length ? `<button type="button" class="sta-linkbtn cpar-moreb" data-cparmore="rows">Show ${staInt(Math.min(CPAR_ROWS, all.length - rows.length))} more of ${staInt(all.length)} children</button>` : ''}`;
}
function cparKeyHtml(P, M) {
  if (CPAR.tint === 'sp') return '<div class="cpar-key"><b>Spend</b><span>the stronger the blue, the more</span><span><i class="is-none"></i>no ad shown</span></div>';
  const g = atgOf(P.b);
  let f = null;
  try { f = staFb(P.b); } catch (e) { f = null; }
  return `<div class="cpar-key"><b>ACoS</b><span><i class="t-low"></i>low, room to grow</span><span><i class="t-good"></i>good, ${g.low} to ${g.high}%</span><span><i class="t-warn"></i>over ${g.high}%</span><span><i class="t-bad"></i>${f ? `over ${Math.round(f.be)}%, or no sales` : 'no sales'}</span><span><i class="is-none"></i>no ad shown</span>${M.rows.length && M.how === 'map' ? '<span><i class="is-gap"></i>not sold in that size</span>' : ''}</div>`;
}

/* ---------- the side: one child and its campaigns ---------- */
function cparFigsHtml(x, cls) {
  return `<dl class="cpar-figs${cls ? ' ' + cls : ''}">${[['sp', 'Spend'], ['s', 'Sales'], ['acos', 'ACoS'], ['o', 'Orders']].map(([k, l]) => `<div><dt>${l}</dt><dd${k === 'acos' && cparTone(x) ? ` class="t-${cparTone(x)}"` : ''}>${k === 'acos' ? cparAcosTxt(x) : campsFigTxt(k, x.f)}</dd></div>`).join('')}</dl>`;
}
const cparMoreTxt = x => `${campsFigTxt('cpc', x.f)} a click · ${campsFigTxt('cvr', x.f)} CVR · ${campsFigTxt('c', x.f)} clicks`;
// One campaign and ad group the child's ad is in: its figures here, and what can be changed.
function cparRunHtml(r) {
  const C = cparCp(r), G = cparAg(r), cw = campsWaitOf(C), href = '#camp?' + new URLSearchParams({ cp: C.key, ag: G.key }).toString(), known = !!campsPanelNow(C), bud = campsValueHtml('budget', C), bid = campsValueHtml('agbid', G);
  let kind = '';
  try { kind = String((staEnt(r.b).cp[r.cid] || [])[7] || '').toLowerCase(); } catch (e) { kind = ''; }
  return `<article class="cpar-run" data-k="${campsEsc(r.key)}"><div class="cpar-rt">${/^(auto|manual)$/.test(kind) ? `<span class="cpar-tag">${kind === 'auto' ? 'Auto' : 'Manual'}</span>` : ''}`
    + `<span class="cpar-sh${r.n > 1 ? '' : ' is-own'}" title="${r.n > 1 ? `The ad group showed ads for ${r.n} products in these days: its bid, and the campaign's budget, are for all of them` : 'In these days the ad group showed ads for this product alone'}">${r.n > 1 ? `Shared by ${staInt(r.n)} products` : 'Only this product shown'}</span>${known ? `<button type="button" class="sta-linkbtn camps-edit" data-campsedit="${campsEsc(C.key)}" aria-label="Edit all of ${campsEsc(C.name)}">Edit</button>` : ''}</div>`
    + `<a class="camps-down" href="${campsEsc(href)}" title="Open this ad group on the Campaigns tab: its keywords and targets">${campsEsc(C.name)}</a><small class="camps-sub">Ad group ${campsEsc(G.name)}</small>${cw ? campsOpenHtml(cw) : ''}`
    + cparFigsHtml(r) + `<small class="cpar-mt" title="${campsFigTxt('i', r.f)} impressions">${cparMoreTxt(r)}</small>`
    + `<div class="cpar-ch"><span class="cpar-v"><small title="This product's own ad in this ad group">Its ad</small>${cparAdHtml(r)}</span><span class="cpar-v"><small title="The whole campaign's">Daily budget</small>${bud || '<span class="sta-dash">—</span>'}</span><span class="cpar-v"><small title="The whole ad group's default bid">Bid</small>${bid || '<span class="sta-dash">—</span>'}</span></div></article>`;
}
function cparSideHtml(P, N, M) {
  const K = N.K, name = cparKidName(K), title = staTitle(K.asin), run = K.runs.length, v = cparOf(K), twins = v.c && v.z ? M.at(v.c, v.z) : [], many = K.runs.length > CPAR_CARDS && !CPAR.cards, shown = many ? K.runs.slice(0, CPAR_CARDS) : K.runs, n = K.runs.filter(cparWaits).length;
  return `<div class="cpar-sh0"><button type="button" class="cpar-close" data-cparup="0" aria-label="Close, back to the map">✕</button>${cparPic([K.asin], name)}<div class="cpar-hn"><h3 id="cparKidName">${campsEsc(name)}</h3><small>${pkAsinLink(K.asin)}${K.skus.size ? ' · ' + campsEsc([...K.skus][0]) + (K.skus.size > 1 ? ` +${K.skus.size - 1}` : '') : ''}</small>${title && title !== name ? `<small class="cpar-title" title="${campsEsc(title)}">${campsEsc(title)}</small>` : ''}</div></div>`
    + (twins.length > 1 ? `<div class="cpar-twins" role="group" aria-label="Listings of this colour and size"><small>${twins.length} listings of this colour and size</small>${twins.map(T => `<button type="button" class="cpar-twin${T === K ? ' on' : ''}" data-cparkid="${campsEsc(T.asin)}" aria-pressed="${T === K}">${campsEsc(T.asin)} <small>${T.runs.length ? campsFigTxt('sp', T.f) : 'no ad'}</small></button>`).join('')}</div>` : '')
    + (run ? cparFigsHtml(K, 'is-big') + `<small class="cpar-mt">${cparMoreTxt(K)} · ${campsFigTxt('i', K.f)} impressions</small>` + `<h4>${cparPlural(new Set(K.runs.map(r => r.cid)).size, 'campaign')}${new Set(K.runs.map(r => r.cid)).size < run ? `, ${staInt(run)} ad groups` : ''}</h4>` + shown.map(cparRunHtml).join('')
      + (many ? `<button type="button" class="sta-linkbtn cpar-moreb" data-cparmore="cards">${staInt(run - CPAR_CARDS)} more</button>` : '')
      + `<div class="cpar-sf"><button type="button" data-openrl="camp">Review list${n ? `, ${staInt(n)} waiting here` : ''}</button>${adsKit(() => pkLockSet()) || ''}</div>`
      : `<div class="cpar-noad"><b>No ad shown in these days</b><p>${cparWin() === '30' ? 'Its ads had no impression in the 30 days to yesterday, or it is in no campaign.' : 'It is in no campaign the reports know, or its ads had no impression in 30 days.'}</p><a class="sta-linkbtn" href="#cbuild">Open the Campaign builder</a></div>`);
}

/* ---------- the whole of it ---------- */
function cparStageHtml(X) {
  const N = cparNow(X), { P, K } = N;
  if (!P) return cparShelfHtml(X, N) + `<div class="card cpar-stage">${pkEmpty(CAMPS.q ? `Nothing here matches "${CAMPS.q}".` : CPAR.show !== 'all' ? `No parent here is under "${(CPAR_SHOWS.find(x => x[0] === CPAR.show) || [])[1]}".` : 'No advertised product in these days.',
    CAMPS.q ? '<button type="button" class="sta-btn sm" data-campsclear="1">Clear the search</button>' : CPAR.show !== 'all' ? '<button type="button" class="sta-btn sm" data-cparshow="all">Show all parents</button>' : '')}</div>`;
  if (CPAR.all) return cparShelfHtml(X, N);
  const M = cparMap(P), look = cparLook(M), kids = [...P.kids.values()], ads = kids.filter(x => x.runs.length).length, name = cparName(P);
  const why = M.how ? '' : CPAR.read || staTitlesIn() ? 'Most of these children have no colour and size at Amazon, so there is no map' : 'Colours and sizes are being read';
  const seg = (what, list, on) => `<span class="seg" role="group" aria-label="${what === 'look' ? 'How the children show' : 'What a square is tinted by'}">${list.map(([k, t, off]) => `<button type="button" class="segbtn${on === k ? ' on' : ''}" data-cpar${what}="${k}" aria-pressed="${on === k}"${off ? ` disabled title="${campsEsc(off)}"` : ''}>${t}</button>`).join('')}</span>`;
  const t = look === 'list' ? 'Every child' : M.how === 'map' ? 'Every colour and size' : M.cols.length === 1 ? `Every colour, ${M.cols[0].t}` : `Every size, ${M.rows[0].t}`;
  return cparShelfHtml(X, N) + `<section class="cpar-stage" aria-label="${campsEsc(name)}"><header class="cpar-hd"><div><h2>${campsEsc(name)}</h2><small>${campsEsc(staBrandName(P.b))} · ${campsEsc(P.asin)} · ${ads === kids.length ? `${cparPlural(ads, 'child', 'children')}, all with an ad shown` : `${staInt(ads)} of ${cparPlural(kids.length, 'child', 'children')} with an ad shown`} · ${cparPlural(P.cids.size, 'campaign')}</small></div>${cparFigsHtml(P, 'is-head')}</header>`
    + `<div class="cpar-in"><div class="cpar-main"><div class="cpar-bar"><b>${campsEsc(t)}</b>${look === 'map' ? seg('tint', [['acos', 'ACoS'], ['sp', 'Spend']], CPAR.tint) : ''}${seg('look', [['map', 'Map', why], ['list', 'List']], look)}</div>${why ? `<p class="cpar-why">${campsEsc(why)}.</p>` : ''}`
    + (look === 'list' ? cparListHtml(P, N) : (M.how === 'map' ? cparMapHtml(M, N) : cparWallHtml(M, N)) + cparLeftHtml(M, N) + cparKeyHtml(P, M))
    + `</div><div class="cpar-scrim${CPAR.up ? ' is-up' : ''}" data-cparup="0"></div><aside class="cpar-side${CPAR.up ? ' is-up' : ''}" data-keep="side" aria-labelledby="cparKidName">${cparSideHtml(P, N, M)}</aside></div></section>`;
}
// Draws it, and leaves every strip that scrolls where it was. fresh: the names of those that start over (another parent, another child).
function cparStageDraw(X) {
  const el = $('cparStage'), at = {};
  if (!el) return;
  const each = f => { if (el.querySelectorAll) el.querySelectorAll('[data-keep]').forEach(f); };
  each(e => { at[e.dataset.keep] = [e.scrollLeft, e.scrollTop]; });
  (CPAR.fresh || []).forEach(k => { delete at[k]; });
  CPAR.fresh = null;
  el.innerHTML = cparStageHtml(X);
  each(e => { const p = at[e.dataset.keep]; if (p) { e.scrollLeft = p[0]; e.scrollTop = p[1]; } });
  if (typeof document !== 'undefined' && document.body && document.body.classList) document.body.classList.toggle('cpar-up', CPAR.up && cparNarrow());
}
const cparNarrow = () => typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 1100;
function cparClose() {
  if (!CPAR.up) return false;
  CPAR.up = false;
  renderCamps();
  campsFocus('#cparStage .cpar-main [data-cparkid][aria-pressed="true"]');
  return true;
}

/* ---------- a press ---------- */
function cparStageClick(t) {
  const at = k => t.closest(`[data-cpar${k}]`), go = (o, sel) => { Object.assign(CPAR, o); renderCamps(); if (sel) campsFocus(sel); return true; };
  const par = at('par'), kid = at('kid'), all = at('all'), tint = at('tint'), look = at('look'), more = at('more'), up = at('up'), pg = t.closest('#cparStage [data-pkpg]');
  if (par) {
    const k = par.dataset.cparpar, was = CPAR.all;
    campsPopClose();
    go({ par: k, kid: '', all: false, colours: false, rows: CPAR_ROWS, cards: false, up: false, fresh: ['map', 'side'].concat(was ? ['shelf'] : []) }, `[data-cparpar="${k}"]`);
    if (was) { const el = $('cparStage'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
    return true;
  }
  if (kid) { campsPopClose(); const from = !!t.closest('.cpar-side'); return go({ par: (cparNow(cparIndex()).P || {}).key || CPAR.par, kid: kid.dataset.cparkid, cards: false, up: cparNarrow(), fresh: ['side'] }, cparNarrow() ? '.cpar-close' : `${from ? '.cpar-side' : '.cpar-main'} [data-cparkid="${kid.dataset.cparkid}"]`); }
  if (up) return cparClose() || true;
  if (all) { CAMPS.pg = 0; return go({ all: all.dataset.cparall === '1', up: false, fresh: ['shelf'] }, all.dataset.cparall === '1' ? '.cpar-every .is-on' : '.cpar-allb'); }
  if (tint) return go({ tint: tint.dataset.cpartint }, `[data-cpartint="${tint.dataset.cpartint}"]`);
  if (look) return look.disabled ? true : go({ view: look.dataset.cparlook }, `[data-cparlook="${look.dataset.cparlook}"]`);
  if (more) { const k = more.dataset.cparmore; return go(k === 'rows' ? { rows: CPAR.rows + CPAR_ROWS } : k === 'cards' ? { cards: true } : { colours: true }); }
  if (pg) { if (!pg.disabled) { CAMPS.pg = Number(pg.dataset.pkpg) || 0; renderCamps(); const el = $('cparStage'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); } return true; }
  return false;
}
document.addEventListener('change', e => {
  const s = e.target && e.target.closest ? e.target.closest('[data-cparsort]') : null;
  if (!s) return;
  CAMPS.sort = { k: s.value, d: s.value === 'name' ? 1 : -1 };
  CAMPS.pg = 0;
  renderCamps();
  campsFocus('[data-cparsort]');
});
// Escape closes the side that came up from below, once nothing stands over it (the small box, the edit panel).
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !CPAR.up || CAMPS_POP.f || !cparOn()) return;
  if (document.querySelector && document.querySelector('.pk-drawer:not(.hide)')) return;
  if (cparClose()) e.preventDefault();
});
