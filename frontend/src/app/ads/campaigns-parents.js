/* ================= ADS · CAMPAIGNS, THE PARENTS TAB: Parent → child → the campaigns that child runs in (30 Dec 2026; vishesh: "can we add another tab for parents, and inside a parent all its childs,
 * and inside those childs all the campaigns they are running, and make changes in those campaigns same as people do in Amazon") =================
 * Screen: Advertising › Optimise › Campaigns, the second of its two tabs (#camp?tab=par). One table that opens in place: a parent, its children (10 at a time), and under a child one row for each
 * campaign and ad group its ad is in.
 * READS: the advertised-products report Search Term Analysis has loaded (the adGroup cache, ST.ag: one row per product ad, 30 days to yesterday, 30-day sales): the only one that says which product a
 * spend belongs to. The last 7, 14 and 60 days are the caches agD7, agD14 and agD60 (7-day sales), of the backend's job adproducts (backend/src/modules/ads/timers/ad-products.ts): WHILE THAT IS OFF
 * their buttons are shut, "not read yet", and the tab has its 30 days. In those windows a product ad of the 30 days that was not shown stays listed, with zeros: it can still be changed. The parent of a child: Amazon's answer kept by Product Performance, else Listing Health's, else the
 * report's own (ads/ppc-new.js pxParentOf). A child that Listing Health has and the report does not is listed too, as "No ad shown": its ads had no impression in those days, or it has none.
 * WHAT CAN BE CHANGED: this product's own ad (a switch), and the campaign's daily budget and the ad group's default bid, which are for every product in them: the row says how many. Edit opens the campaign's
 * panel (ads/campaigns-panel.js). Every change is a review item (campsSendItems); NOTHING HERE REACHES AMAZON, and Apply to Amazon stands locked in the box and in the panel.
 * Main functions: cparWinLoad, cparPack, cparIndex, cparRows, cparTableHtml, renderParents, cparAdFlip, cparXlSpec. Test: tests/sellora-campaigns-parents-test.js. */

const CPAR = { open: new Set(), kid: new Set(), more: new Map(), show: 'all', ix: null, key: '', load: null, read: false, win: '30', w: {}, p: {} };
const CPAR_KIDS = 10;
const CPAR_SHOWS = [['all', 'All', ''], ['above', 'Above target ACoS', 'reduce'], ['none', 'With children not shown', 'pthin'], ['waiting', 'Changes waiting', 'review']];
const cparOn = () => CAMPS.tab === 'par';

/* ---------- the days ---------- */
const CPAR_WINS = [['7', '7 days', 'agD7'], ['14', '14 days', 'agD14'], ['30', '30 days', ''], ['60', '60 days', 'agD60']];
// Reads one window's cache. CPAR.w[k]: { at, d } once it is there, false when it is not.
function cparWinLoad(k, again) {
  const name = (CPAR_WINS.find(x => x[0] === k) || [])[2];
  if (!name || (CPAR.w[k] && !again)) return Promise.resolve();
  if (!CPAR.p[k]) CPAR.p[k] = Promise.resolve().then(() => baCall({ cache: name })).then(r => { const v = r && r.data; if (v && v.d) CPAR.w[k] = v; else if (!CPAR.w[k]) CPAR.w[k] = false; }, () => { if (!CPAR.w[k]) CPAR.w[k] = false; }).then(() => { CPAR.p[k] = null; });
  return CPAR.p[k];
}
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('sellora-cache', e => {
  const x = e.detail && CPAR_WINS.find(w => w[2] && w[2] === e.detail.name);
  if (!x || CPAR.w[x[0]] === undefined) return;
  e.detail.handled = true;
  cparWinLoad(x[0], true).then(() => { if (cparOn() && !$('paneCamp').classList.contains('hide')) renderCamps(); });
});
// The window on screen: the one picked once it is there, else the 30 days.
const cparWin = () => (CPAR.win !== '30' && CPAR.w[CPAR.win] ? CPAR.win : '30');
function cparDays() {
  const k = cparWin(), at = b => (k === '30' ? staTgtsOf(b, '30y') : (CPAR.w[k].d || {})[b]);
  return campsBrands().map(at).find(x => x && x.from) || {};
}
const cparWinTxt = () => (cparWin() === '30' ? '30 days to yesterday' : `last ${cparWin()} days`);
function cparWinDraw(el) {
  const k0 = CPAR.win;
  if (k0 !== '30' && CPAR.w[k0] === false) CPAR.win = '30';      // (picked, or in the address, and not there)
  else if (k0 !== '30' && !CPAR.w[k0] && !CPAR.p[k0]) cparWinLoad(k0).then(() => { if (cparOn()) renderCamps(); });
  const on = CPAR.win, busy = k => !!CPAR.p[k];
  el.innerHTML = CPAR_WINS.map(([k, t]) => {
    // (the 7 days are looked for as the tab opens: when the job has never run, none of the three is there)
    const off = k !== '30' && (CPAR.w[k] === false || (CPAR.w['7'] === false && !CPAR.w[k])), why = off ? 'not read yet' : busy(k) && on === k ? 'loading…' : '';
    return `<button type="button" class="segbtn${on === k ? ' on' : ''}" data-cparwin="${k}" aria-pressed="${on === k}"${off ? ` disabled title="${t}: the backend has not read which product a spend is for in these days yet"` : ''}>${t}${why ? `<small>${why}</small>` : ''}</button>`;
  }).join('');
  const D = cparDays();
  adsKit(() => adsWhen('campsWhen', D.from, D.to, cparWin() === '30' ? {} : { note: adsFinalTxt(D.from, D.to) }));
  if (!D.from && $('campsWhen')) $('campsWhen').textContent = 'To yesterday';
}
function cparPick(k) {
  CPAR.win = k;
  CAMPS.pg = 0;
  renderCamps();
  campsFocus(`[data-cparwin="${k}"]`);
}
// One brand's rows in the window on screen: { rows, names }. A row of 7, 14 or 60 days has its ad's on/off letter from the 30 days, whose other product ads stand with zeros.
function cparPack(b) {
  const day = (ST.ag || {})[b] || {}, k = cparWin();
  if (k === '30') return day;
  const pack = (CPAR.w[k].d || {})[b] || {}, id = r => `${r.ag}|${String(r.a || '').toUpperCase()}|${r.sku || ''}`, base = new Map((day.rows || []).map(r => [id(r), r])), got = new Set();
  const rows = (pack.rows || []).map(r => { got.add(id(r)); return Object.assign({}, r, { st: (base.get(id(r)) || {}).st || '' }); });
  base.forEach((r, i) => { if (!got.has(i)) rows.push({ ag: r.ag, cid: r.cid, a: r.a, sku: r.sku, st: r.st, i: 0, c: 0, sp: 0, o: 0, s: 0 }); });
  return { rows, names: Object.assign({}, day.names, pack.names) };
}

/* ---------- the index ---------- */
// A child's parent. Until Listing Health is in, the report's own word for it.
function cparParentOf(b, a) {
  const own = String((((ST.ag || {})[b] || {}).parent || {})[a] || '').toUpperCase();
  let p = null;
  if (staTitlesIn()) try { p = pxParentOf(a); } catch (e) { p = null; }
  return (p && (p !== a || !own) ? p : own) || a;
}
/** Every parent with an advertised child, of the brands on screen. → { par: Map 'SP:PARENT' → { kind: 'par', key, b, asin, kids: Map ASIN → child, f, cids: Set }, cp, ag: rows of campaigns and ad groups that the
 *  Campaigns tab's own index does not have, all: the total }. A child: { kind: 'kid', key, b, asin, skus: Set, f, runs }. A run: { kind: 'run', key, b, asin, sku, cid, ag, st, f, n: products in its ad group }. */
function cparIndex() {
  const brands = campsBrands(), health = staTitlesIn();
  campsIx();
  const key = [brands.join(), cparWin(), (CPAR.w[cparWin()] || {}).at || '', ST.at, (ST.ent || {}).at, health ? 1 : 0, Object.keys(PX_AMZP).length].join('|');
  if (CPAR.ix && CPAR.key === key && CPAR.ix.ag0 === ST.ag) return CPAR.ix;
  const X = { par: new Map(), cp: new Map(), ag: new Map(), all: campsZero(), ag0: ST.ag };
  brands.forEach(b => {
    const pack = cparPack(b), rows = pack.rows || [], E = staEnt(b) || { cp: {}, ag: {} }, names = pack.names || {}, inAg = new Map();
    rows.forEach(r => (inAg.get(String(r.ag)) || inAg.set(String(r.ag), new Set()).get(String(r.ag))).add(String(r.a || '').toUpperCase()));
    const parent = p => { const k = campsKey(b, p); return X.par.get(k) || X.par.set(k, { kind: 'par', key: k, b, asin: p, kids: new Map(), f: campsZero(), cids: new Set() }).get(k); };
    const child = (P, a) => P.kids.get(a) || P.kids.set(a, { kind: 'kid', key: campsKey(b, a), b, asin: a, par: P.key, skus: new Set(), f: campsZero(), runs: [] }).get(a);
    rows.forEach(r => {
      const a = String(r.a || '').toUpperCase();
      if (!a) return;
      const P = parent(cparParentOf(b, a)), K = child(P, a), cid = String(r.cid || ''), ag = String(r.ag || ''), ck = campsKey(b, cid), gk = campsKey(b, ag), f = campsAdd(campsZero(), r);
      if (r.sku) K.skus.add(r.sku);
      K.runs.push({ kind: 'run', key: `${K.key}|${ag}|${r.sku || ''}`, b, asin: a, sku: r.sku || '', cid, ag, st: r.st || '', f, n: inAg.get(ag).size });
      [K.f, P.f, X.all].forEach(t => campsAdd(t, r));
      P.cids.add(cid);
      const C = X.cp.get(ck) || X.cp.set(ck, { kind: 'cp', key: ck, b, id: cid, pf: '', name: (E.cp[cid] || [])[0] || names[cid] || 'Campaign ' + cid, f: campsZero(), kids: new Set() }).get(ck);
      const G = X.ag.get(gk) || X.ag.set(gk, { kind: 'ag', key: gk, b, id: ag, cp: ck, name: (E.ag[ag] || [])[1] || names[ag] || 'Ad group ' + ag, f: campsZero(), kids: new Set() }).get(gk);
      campsAdd(C.f, r); campsAdd(G.f, r); C.kids.add(gk);
    });
    // the children that Listing Health has and the report does not
    if (health) (((typeof HEALTH !== 'undefined' && HEALTH[b]) || {}).rows || []).forEach(h => {
      const a = String(h.asin || '').trim().toUpperCase(), P = a && X.par.get(campsKey(b, cparParentOf(b, a)));
      if (!P || a === P.asin) return;
      const K = child(P, a);
      if (h.sku && !K.runs.length) K.skus.add(h.sku);
    });
  });
  X.par.forEach(P => P.kids.forEach(K => K.runs.sort((p, q) => q.f.sp - p.f.sp)));
  CPAR.ix = X;
  CPAR.key = key;
  return X;
}
// The campaign and the ad group behind a run: the Campaigns tab's own rows where it has them (their whole figures, in the window picked there), else this report's.
const cparCp = r => campsGet('cp', campsKey(r.b, r.cid)), cparAg = r => campsGet('ag', campsKey(r.b, r.ag));
// What a parent is called: the name typed in Listing Audit, else its own title, else its best child's.
function cparName(P) {
  let n = '';
  try { n = pxNameOf({ brand: P.b, parent: P.asin }); } catch (e) { n = ''; }
  const best = [...P.kids.values()].sort((p, q) => q.f.sp - p.f.sp)[0];
  return n || staTitle(P.asin) || (best && staTitle(best.asin)) || P.asin;
}
function cparKidName(K) {
  let s = '';
  try { s = pxSize(K.asin); } catch (e) { s = ''; }
  return s || staTitle(K.asin) || [...K.skus][0] || K.asin;
}
// Every key a run's changes stand under in the review list (campsOpenOn).
const cparKeys = r => [`a|${r.b}|${r.ag}|${staLow(r.sku)}`, `b|${r.b}|${r.cid}`, `c|${r.b}|${r.cid}`, `s|${r.b}|${r.cid}`, `d|${r.b}|${r.ag}`, `g|${r.b}|${r.ag}`];
const cparWaits = r => cparKeys(r).some(k => campsOpenOn(k));
const cparAbove = x => { const t = campsAcosTone(x.b, x.f); return t === 'warn' || t === 'bad'; };
function cparShows(P, k) {
  if (k === 'above') return cparAbove(P);
  if (k === 'none') return [...P.kids.values()].some(K => !K.runs.length);
  if (k === 'waiting') return [...P.kids.values()].some(K => K.runs.some(cparWaits));
  return true;
}
// Does the search find it: the parent (its name, ASIN), a child (title, ASIN, SKU), a campaign's name. → '' no · 'par' the parent itself · 'kid' something in it.
function cparHit(P, q) {
  if (!q) return 'par';
  const has = s => staLow(s).includes(q);
  if (has(cparName(P)) || has(P.asin) || has(staBrandName(P.b))) return 'par';
  return [...P.kids.values()].some(K => cparKidHit(K, q)) ? 'kid' : '';
}
const cparKidHit = (K, q) => [cparKidName(K), staTitle(K.asin), K.asin, ...K.skus, ...K.runs.map(r => (cparCp(r) || {}).name)].some(s => staLow(s).includes(q));
function cparSort(list, name) {
  const k = CAMPS.sort.k, d = CAMPS.sort.d, val = r => (k === 'name' ? name(r) : campsFigVal(k, r.f));
  return list.sort((a, z) => {
    const x = val(a), y = val(z), ea = x == null, ez = y == null;
    if (ea || ez) return ea === ez ? 0 : ea ? 1 : -1;
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true, sensitivity: 'base' });
    return (d > 0 ? c : -c) || z.f.sp - a.f.sp;
  });
}
function cparRows(X) {
  const q = staLow(CAMPS.q);
  return cparSort([...X.par.values()].filter(P => cparHit(P, q) && cparShows(P, CPAR.show)), cparName);
}

/* ---------- drawing ---------- */
const CPAR_FIGS = [['sp', 'Spend'], ['s', 'Sales'], ['acos', 'ACoS'], ['o', 'Orders'], ['cpc', 'CPC'], ['cvr', 'CVR'], ['i', 'Impressions'], ['c', 'Clicks']];
const CPAR_HIDE = ['CPC', 'CVR', 'Impressions', 'Clicks'];
const cparFigs = x => CPAR_FIGS.map(([k, l]) => {
  const bar = k === 'acos' && x.f.sp > 0 ? campsRange(campsRates(x.f).acos, atgOf(x.b)) : '', tone = k === 'acos' ? campsAcosTone(x.b, x.f) : '';
  return `<td data-l="${l}" class="num${tone ? ' camps-' + tone : ''}${bar ? ' camps-acosc' : ''}">${bar || campsFigTxt(k, x.f)}</td>`;
}).join('');
const cparPic = (asins, name) => { const u = asins.map(a => pkImg(a)).find(Boolean); return u ? `<span class="pk-pic"><img src="${campsEsc(u)}" alt="" loading="lazy" decoding="async"></span>` : `<span class="pk-pic pk-nopic" aria-hidden="true">${campsEsc(String(name).charAt(0).toUpperCase())}</span>`; };
const cparToggle = (what, key, on, name) => `<button type="button" class="cpar-x" data-cparx="${what}" data-k="${campsEsc(key)}" aria-expanded="${on}" aria-label="${on ? 'Close' : 'Open'} ${campsEsc(name)}"><i aria-hidden="true">${on ? '▾' : '▸'}</i></button>`;
const cparPlural = (n, w, many) => `${staInt(n)} ${n === 1 ? w : many || w + 's'}`;
function cparParHtml(P, on) {
  const kids = [...P.kids.values()], ads = kids.filter(K => K.runs.length).length, name = cparName(P);
  return `<tr class="camps-row cpar-par${on ? ' is-open' : ''}" data-cparrow="par" data-k="${campsEsc(P.key)}"><td class="sta-stick camps-name"><div class="cpar-n">${cparToggle('par', P.key, on, name)}${cparPic([P.asin, ...kids.map(K => K.asin)], name)}`
    + `<div class="camps-nm"><b class="cpar-t">${campsEsc(name)}</b><small class="camps-sub">${campsEsc(staBrandName(P.b))} · ${campsEsc(P.asin)}</small><small class="camps-sub">${ads === kids.length ? cparPlural(ads, 'child', 'children') : `${staInt(ads)} of ${cparPlural(kids.length, 'child', 'children')} with an ad shown`} · ${cparPlural(P.cids.size, 'campaign')}</small></div></div></td>`
    + cparFigs(P) + '<td data-l="Product ad"></td><td data-l="Budget and bid"></td></tr>';
}
function cparKidHtml(K, on) {
  const name = cparKidName(K), run = K.runs.filter(r => r.st === 'E').length, cids = new Set(K.runs.map(r => r.cid)).size;
  return `<tr class="camps-row cpar-kid${on ? ' is-open' : ''}" data-cparrow="kid" data-k="${campsEsc(K.key)}"><td class="sta-stick camps-name"><div class="cpar-n">${K.runs.length ? cparToggle('kid', K.key, on, name) : '<span class="cpar-x" aria-hidden="true"></span>'}${cparPic([K.asin], name)}`
    + `<div class="camps-nm"><span class="cpar-t">${campsEsc(name)}</span><small class="camps-sub">${pkAsinLink(K.asin)}${K.skus.size ? ' · ' + campsEsc([...K.skus][0]) + (K.skus.size > 1 ? ` +${K.skus.size - 1}` : '') : ''}</small></div></div></td>`
    + (K.runs.length ? cparFigs(K) : CPAR_FIGS.map(([, l]) => `<td data-l="${l}" class="num"><span class="sta-dash">—</span></td>`).join(''))
    + `<td data-l="Product ad">${K.runs.length ? `<span class="cpar-c">${run} of ${K.runs.length} on</span>` : '<span class="sta-dash" title="No impression in the 30 days to yesterday, or it is in no campaign">No ad shown</span>'}</td><td data-l="Budget and bid">${K.runs.length ? `<span class="cpar-c">${cparPlural(cids, 'campaign')}</span>` : ''}</td></tr>`;
}
// This product's own ad in one ad group: its switch, or what stands in its way.
const cparAdKey = r => `a|${r.b}|${r.ag}|${staLow(r.sku)}`;
function cparAdHtml(r) {
  if (r.st === 'c' || r.st === 'g') return `<span class="camps-swl">${r.st === 'c' ? 'Campaign' : 'Ad group'} paused</span>`;
  if ((r.st !== 'E' && r.st !== 'a') || !r.sku) return `<span class="sta-dash">${r.st === 'A' ? 'Archived' : 'Not known'}</span>`;
  const on = r.st === 'E', w = campsOpenOn(cparAdKey(r)), why = w ? 'A change of it is open in the review list' : `${on ? 'Pause' : 'Turn on'} this product's ad in this ad group only: the change goes to the review list, nothing is sent to Amazon`;
  return `<span class="camps-swbox"><button type="button" class="camps-sw${on ? ' is-on' : ''}" role="switch" aria-checked="${on}" data-cparad="${campsEsc(r.key)}"${w ? ' disabled' : ''} aria-label="The ad of ${campsEsc(r.sku)}: ${on ? 'on' : 'paused'}. ${campsEsc(why)}" title="${campsEsc(why)}"><i aria-hidden="true"></i></button>`
    + `<span class="camps-swl${on ? ' is-on' : ''}">${on ? 'On' : 'Paused'}</span></span>${campsOpenHtml(w)}`;
}
function cparRunHtml(r) {
  const C = cparCp(r), G = cparAg(r), cw = campsWaitOf(C), href = '#camp?' + new URLSearchParams({ cp: C.key, ag: G.key }).toString(), known = !!campsPanelNow(C);
  const bud = campsValueHtml('budget', C), bid = campsValueHtml('agbid', G);
  return `<tr class="camps-row cpar-run" data-k="${campsEsc(r.key)}"><td class="sta-stick camps-name"><div class="camps-nm"><a class="camps-down" href="${campsEsc(href)}" title="Open this ad group on the Campaigns tab: its keywords and targets">${campsEsc(C.name)}</a>`
    + `<small class="camps-sub">${campsEsc(G.name)}${known ? ` · <button type="button" class="sta-linkbtn camps-edit" data-campsedit="${campsEsc(C.key)}" aria-label="Edit ${campsEsc(C.name)}">Edit</button>` : ''}</small>`
    + `<small class="cpar-sh${r.n > 1 ? '' : ' is-own'}" title="${r.n > 1 ? `The ad group showed ads for ${r.n} products in these days: its bid, and the campaign's budget, are for all of them` : 'In these days the ad group showed ads for this product alone'}">${r.n > 1 ? `Shared by ${staInt(r.n)} products` : 'Only this product shown'}</small>${cw ? campsOpenHtml(cw) : ''}</div></td>`
    + cparFigs(r) + `<td data-l="Product ad">${cparAdHtml(r)}</td><td data-l="Budget and bid"><span class="cpar-v"><small>Budget</small>${bud || '<span class="sta-dash">—</span>'}</span><span class="cpar-v"><small>Bid</small>${bid || '<span class="sta-dash">—</span>'}</span></td></tr>`;
}
function cparTableHtml(X) {
  const rows = cparRows(X), pg = pkPage(rows.length, CAMPS.pg, ADS_ROWS), q = staLow(CAMPS.q), out = [], n = 2 + CPAR_FIGS.length + 1;
  CAMPS.pg = pg.page;
  const th = (k, l, cls, extra) => { const on = CAMPS.sort.k === k; return `<th class="${cls} camps-sort${on ? ' on' : ''}" data-pkcol="${l}" aria-sort="${on ? (CAMPS.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="camps-sortbtn" data-campssort="${k}">${l}${on ? (CAMPS.sort.d > 0 ? ' ▲' : ' ▼') : ''}</button>${extra || ''}</th>`; };
  const W = atgWords(campsBrands()), head = '<thead><tr>' + th('name', 'Parent, child, campaign', 'sta-stick camps-name') + CPAR_FIGS.map(([k, l]) => th(k, l, 'num', k === 'acos' ? `<br><small class="camps-rng">good: ${W.one ? W.range : 'up to its target'}</small>` : '')).join('')
    + '<th data-pkcol="Product ad" title="This product\'s own ad in the ad group">Product ad</th><th data-pkcol="Budget and bid" title="The campaign\'s daily budget and the ad group\'s default bid: for every product in them">Budget and bid</th></tr></thead>';
  rows.slice(pg.from, pg.to).forEach(P => {
    const inside = !!q && cparHit(P, q) === 'kid', on = CPAR.open.has(P.key) !== inside;      // (found by something in it: open, until it is closed)
    out.push(cparParHtml(P, on));
    if (!on) return;
    let kids = [...P.kids.values()];
    if (inside) kids = kids.filter(K => cparKidHit(K, q));
    if (CPAR.show === 'none') kids = kids.filter(K => !K.runs.length); else if (CPAR.show === 'waiting') kids = kids.filter(K => K.runs.some(cparWaits));
    const ads = cparSort(kids.filter(K => K.runs.length), cparKidName).concat(kids.filter(K => !K.runs.length)), show = CPAR.more.get(P.key) || CPAR_KIDS;
    ads.slice(0, show).forEach(K => {
      const kon = CPAR.kid.has(K.key);
      out.push(cparKidHtml(K, kon));
      if (kon) K.runs.forEach(r => out.push(cparRunHtml(r)));
    });
    if (ads.length > show) out.push(`<tr class="cpar-more"><td colspan="${n}"><button type="button" class="ghost sm" data-cparmore="${campsEsc(P.key)}">Show ${staInt(Math.min(CPAR_KIDS, ads.length - show))} more of ${staInt(ads.length)} children</button></td></tr>`);
  });
  const f = rows.reduce((t, P) => campsAdd(t, P.f), campsZero()), some = !!CAMPS.q || CPAR.show !== 'all';
  const empty = `<tr><td colspan="${n}">${pkEmpty(CAMPS.q ? `Nothing here matches "${CAMPS.q}".` : CPAR.show !== 'all' ? `No parent here is under "${(CPAR_SHOWS.find(x => x[0] === CPAR.show) || [])[1]}".` : 'No advertised product in these days.',
    CAMPS.q ? '<button type="button" class="sta-btn sm" data-campsclear="1">Clear the search</button>' : CPAR.show !== 'all' ? '<button type="button" class="sta-btn sm" data-cparshow="all">Show all parents</button>' : '')}</td></tr>`;
  const foot = `<tfoot><tr class="camps-total"><td class="sta-stick camps-name"><b>${some ? 'Total of the parents found' : 'Total'}</b> <small class="camps-sub">${some ? staInt(rows.length) + ' of ' + staInt(X.par.size) : cparPlural(rows.length, 'parent')}</small></td>${CPAR_FIGS.map(([k, l]) => `<td data-l="${l}" class="num">${campsFigTxt(k, f)}</td>`).join('')}<td></td><td></td></tr></tfoot>`;
  return { html: head + '<tbody>' + (out.join('') || empty) + '</tbody>' + foot, n: Math.min(pg.to, rows.length) - pg.from, all: rows.length };
}
function cparChipsHtml(X) {
  const q = staLow(CAMPS.q), rows = [...X.par.values()].filter(P => cparHit(P, q));
  return `<span class="camps-chips" role="group" aria-label="Which parents show">${CPAR_SHOWS.map(([k, t, dot]) => `<button type="button" class="sta-chip camps-chip${CPAR.show === k ? ' on' : ''}${dot ? ' a-' + dot : ''}" data-a="${dot}" data-cparshow="${k}" aria-pressed="${CPAR.show === k}">${t}<span>${staInt(k === 'all' ? rows.length : rows.filter(P => cparShows(P, k)).length)}</span></button>`).join('')}</span>`;
}
// What this tab reads besides the reports: names, titles and pictures. Read once, not waited for: the table is drawn with ASINs and SKUs first.
function cparLoad() {
  if (CPAR.load) return;
  const draw = () => { CPAR.read = true; if (cparOn() && !$('paneCamp').classList.contains('hide')) renderCamps(); };
  CPAR.load = Promise.all([cparWinLoad('7'), staTitlesLoad(), typeof aidLoad === 'function' ? aidLoad() : null, typeof loadParentNames === 'function' ? loadParentNames().catch(() => { /* the titles */ }) : null, pxImages().catch(() => { /* tiles */ })]).then(draw, draw);
}
function renderParents() {
  const X = cparIndex();
  cparLoad();
  ['campsCrumbs', 'campsSets'].forEach(id => { $(id).innerHTML = ''; });
  campsSelBar(null);
  const miss = cparWin() === '30' ? [] : campsBrands().filter(b => !((CPAR.w[cparWin()].d || {})[b] || {}).rows);
  $('campsMsg').innerHTML = (miss.length ? `<span class="sta-dash">${campsEsc(miss.map(staBrandName).join(' and '))}: these days are not read yet, so the figures are zero</span>` : '')
    + `<span>${cparWin() === '30' ? '30 days to yesterday, with the sales of 30 days after each click' : `The last ${cparWin()} days, with the sales of 7 days after each click`}: each product's own spend and sales</span>`
    + (staTitlesIn() ? '' : `<span class="sta-dash">${CPAR.read ? 'Listing Health could not be read: titles, and children with no ad, are missing' : 'Names and children are being read…'}</span>`);
  $('campsTitle').textContent = 'Parents';
  $('campsSub').textContent = 'Open a parent for its children, and a child for the campaigns it runs in';
  $('campsSum').innerHTML = campsSumHtml({ parent: { kind: 'all', f: X.all }, rows: [...X.par.values()] });
  $('campsChips').innerHTML = cparChipsHtml(X);
  const T = cparTableHtml(X);
  $('campsTable').innerHTML = T.html;
  $('campsFoot').innerHTML = `<span>${pkShowing(T.n, T.all, T.all === 1 ? 'parent' : 'parents')}</span>` + pkPager(T.all, CAMPS.pg, 'parents', ADS_ROWS);
  adsKit(() => {
    let had = null;
    try { had = localStorage.getItem('sellora.cols.camp-par'); } catch (e) { had = null; }
    if (campsNewLook() && had == null && !pkColsOf('camp-par').length) pkColsSet('camp-par', CPAR_HIDE.slice());
    pkTableKit('campsTable', { page: 'camp-par', picker: 'campsCols' });
  });
  adsKit(() => pkHashSet('camp', campsQuery()));
}

/* ---------- a press ---------- */
const cparRun = key => { let hit = null; if (CPAR.ix) CPAR.ix.par.forEach(P => P.kids.forEach(K => { if (!hit) hit = K.runs.find(r => r.key === key) || null; })); return hit; };
// This product's own ad: the other state, asked for through the review list. In a bulk file an ad goes by its Ad ID (ads/ad-ids.js); a pause only from the pages that know the product's stock.
function cparAdItem(r) {
  const act = r.st === 'E' ? 'pause-ad' : 'enable-ad', C = cparCp(r), G = cparAg(r);
  const it = pkStateItem(r.b, { cid: r.cid, ag: r.ag, cn: C.name, agn: G.name, sku: r.sku, asin: r.asin }, act, { reason: 'camp', card: 'camp', why: `${act === 'pause-ad' ? 'Paused' : 'Turned on'} on Campaigns, Parents: ${staMoney0(r.f.sp)} spend, ${staMoney0(r.f.s)} sales, ${cparWinTxt()}` });
  it.ev = { c: Math.round(r.f.c || 0), sp: staR2(r.f.sp || 0), o: Math.round(r.f.o || 0), s: staR2(r.f.s || 0), win: cparWin() + 'd' };
  if (typeof aidPut === 'function') aidPut(it, false);
  if (act === 'pause-ad') it.stock.noId = 'A pause of one product\'s ad goes in the file from Today or Inventory Guard, which know its stock: pause this one in Campaign Manager';
  return it;
}
function cparAdFlip(key, btn) {
  const r = cparRun(key);
  return r && (r.st === 'E' || r.st === 'a') && r.sku ? campsSendItems([cparAdItem(r)], btn) : Promise.resolve('');
}
// A press inside the table or on a chip. → was it this tab's?
function cparClick(t) {
  const x = t.closest('[data-cparx]'), more = t.closest('[data-cparmore]'), show = t.closest('[data-cparshow]'), ad = t.closest('[data-cparad]'), win = t.closest('[data-cparwin]');
  if (win) { if (!win.disabled && win.dataset.cparwin !== CPAR.win) cparPick(win.dataset.cparwin); return true; }
  if (show) { CPAR.show = show.dataset.cparshow; CAMPS.pg = 0; renderCamps(); campsFocus(`#campsChips [data-cparshow="${CPAR.show}"]`); return true; }
  if (more) { const k = more.dataset.cparmore; CPAR.more.set(k, (CPAR.more.get(k) || CPAR_KIDS) + CPAR_KIDS); renderCamps(); return true; }
  if (ad) { if (!ad.disabled) cparAdFlip(ad.dataset.cparad, ad); return true; }
  const row = x || (t.closest('a, button, input, select, label, .camps-swbox, .camps-wait') ? null : t.closest('tr[data-cparrow]'));
  if (!row) return false;
  const what = x ? x.dataset.cparx : row.dataset.cparrow, k = row.dataset.k, S = what === 'par' ? CPAR.open : CPAR.kid;
  if (S.has(k)) S.delete(k); else S.add(k);
  renderCamps();
  campsFocus(`[data-cparx="${what}"][data-k="${k}"]`);
  return true;
}

/* ---------- the Excel file: every parent, child and campaign that the search and the chip leave ---------- */
function cparXlSpec() {
  const X = cparIndex(), pars = cparRows(X), D = cparDays(), runs = pars.flatMap(P => [...P.kids.values()].flatMap(K => (K.runs.length ? K.runs : [null]).map(r => ({ P, K, r, f: r ? r.f : campsZero() }))));
  const fig = (k, x) => { const v = campsFigVal(k, x.f); return v == null ? null : k === 'acos' || k === 'cvr' ? Math.round(v * 100) / 100 : v; };
  const figs = CPAR_FIGS.map(([k, l]) => [l, k === 'sp' || k === 's' || k === 'cpc' ? 'money' : k === 'acos' || k === 'cvr' ? 'pct' : 'int', x => fig(k, x)]);
  const ad = { E: 'On', a: 'Paused', A: 'Archived', g: 'Ad group paused', c: 'Campaign paused' }, now = (f, R) => (R && campsField(f, R) ? campsField(f, R).now : null);
  return { page: 'Campaigns by parent', brand: CAMPS.brand === 'ALL' ? 'Both brands' : staBrandName(CAMPS.brand), from: D.from || '', to: D.to || '', winNote: cparWin() === '30' ? 'last 30 days to yesterday, 30-day sales' : `last ${cparWin()} days, 7-day sales`,
    sources: [['ad reports', ST.at || ''], ['Amazon\'s record (adEntities)', (ST.ent || {}).at || '']], filters: [['Search', CAMPS.q], ['Shown', (CPAR_SHOWS.find(x => x[0] === CPAR.show) || [])[1]]],
    totals: [['Spend', X.all.sp, 'money'], ['Sales', X.all.s, 'money'], ['Orders', X.all.o, 'int']], note: 'Figures are each product\'s own, from the advertised-products report. A budget is its whole campaign\'s and a bid its whole ad group\'s.',
    sheets: [pkSheet('Parents', [['Brand', 'text', P => staBrandName(P.b)], ['Parent', 'text', cparName], ['Parent ASIN', 'text', P => P.asin], ['Children', 'int', P => P.kids.size], ['Children with an ad shown', 'int', P => [...P.kids.values()].filter(K => K.runs.length).length], ['Campaigns', 'int', P => P.cids.size]].concat(figs), pars),
      pkSheet('Children and campaigns', [['Brand', 'text', x => staBrandName(x.P.b)], ['Parent', 'text', x => cparName(x.P)], ['Parent ASIN', 'text', x => x.P.asin], ['Child', 'text', x => cparKidName(x.K)], ['Child ASIN', 'text', x => x.K.asin], ['SKU', 'text', x => (x.r ? x.r.sku : [...x.K.skus][0]) || null],
        ['Campaign', 'text', x => (x.r ? cparCp(x.r).name : 'No ad shown')], ['Ad group', 'text', x => (x.r ? cparAg(x.r).name : null)], ['This product\'s ad', 'text', x => (x.r ? ad[x.r.st] || null : null)], ['Products in the ad group', 'int', x => (x.r ? x.r.n : null)],
        ['Daily budget', 'money', x => (x.r ? now('budget', cparCp(x.r)) : null)], ['Default bid', 'money', x => (x.r ? now('agbid', cparAg(x.r)) : null)]].concat(figs), runs)] };
}
