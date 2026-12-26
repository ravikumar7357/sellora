/* ================= SALES · 1 · OVERVIEW · VARIATION INSIGHTS: the command centre for colours, sizes and stock =================
 * Screens: Variation Insights (ensureVins runs when the tab opens — core/nav.js). Sales → 1 · Overview, after Sales Dashboard; comes with the
 * Sales Dashboard right (TAB_INHERIT). Draws all of #vinsPane.
 * THE LAYOUT (25 Dec 2026): the page header (Last refreshed · row height · Refresh · Download Excel) → the STICKY BAR, two rows (brand · dates ·
 * compared with · change basis · measure; the filters, each with its count) → the MENU on the left, sticky (Sections and Tools) → ONE SECTION
 * at a time to its right (sales/variation-sections.js VINS_DRAW). A switch draws from what is already read: no request. The section and the
 * choices are in the address (#vins/colour?…) and kept per person; the filters are in the address only.
 * THE DATES: any range, with quick picks (sales/plr-calc.js plrPick, plrRange, plrCmpRange). The figures shown are totals; the change is at a daily
 * rate (the comparison brought to as many days) or of the totals, and every table says which.
 * Reads only (sales/variation-data.js); the sums are variation-calc.js, variation-range.js and plr-calc.js (tested on their own).
 * Main functions: ensureVins, vinsDraw, vinsGoSec (the menu), vinsCtl (every click), vinsExportSpec. */

PK_PAGES.vins = {
  t: 'Variation Insights', q: 'Which colours, sizes and products need action now?',
  how: 'Every figure is read live from Sellora\'s backend and kept only while the page is open: the catalogue (colour, size and sub-category per SKU), the nightly caches (sales, Sponsored '
    + 'Products ads and sessions per week; sales and ads per day for 45 days), the saved stock, and the monthly orders when a section or a date range needs them. Parent and launch date come '
    + 'from Listing Health and Listing Audit. A date range is put together from whole months, whole weeks and days; the last day is the last one every per-day source holds. Compared with: a month, quarter '
    + 'or year still running is set against the whole one before; anything else against as many days just before, or the same days last year. Daily rate brings the comparison to as many days as the '
    + 'range; Total compares the plain sums. With no filter but the brand, total sales, units and orders are Sales Dashboard\'s own days. Orders are not known per product. Organic sales = total '
    + 'sales less ad sales. Rank: the place by the measure chosen. A small dot marks a row whose change stands far apart from the others\'. The forecast: units a day (blended = the average of the last 7, '
    + '14 and 30 days; out of stock with no sale in 30 days = its 90-day pace) × 30, against the stock there is now; shipments on the way are not counted. The cards: Restock — sells '
    + VINS_CFG.restockMinL30 + '+ a month, under ' + VINS_CFG.restockCoverDays + ' days of stock. Cap ads — under ' + VINS_CFG.capCoverDays + ' days of stock with $' + VINS_CFG.capMinSpend4w + '+ of ads in the '
    + 'last 4 weeks. Ad money wasted — a colour taking at least ' + VINS_CFG.wasteRatio + '× its share of sales in ad spend (and 5+ points more). Growing / Shrinking — a colour up or down '
    + Math.round(VINS_CFG.movePct * 100) + '% or more, selling at least $' + VINS_CFG.moveMinSales30.toLocaleString('en-US') + ' a month. Dead stock — ' + VINS_CFG.deadMinUnits + '+ units with no sale in 30 days, or '
    + 'over a year of stock. Add a size — a size that is ' + Math.round(VINS_CFG.sizeTopShare * 100) + '%+ of a category\'s last 13 weeks in ' + VINS_CFG.sizeMinColours + '+ colours, missing in a colour that is '
    + Math.round(VINS_CFG.sizeColourShare * 100) + '%+ of it. ✨ Ask AI sends only the findings on screen (never product data) and is refused if Claude names a number that is not on screen.',
  soon: [],
};

// The menu: [id = the address (#vins/id), name, group, the icon's path (24 × 24, lines)]
const VINS_SECS = [
  ['overview', 'Overview', 'Sections', '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>'],
  ['drilldown', 'Drill-down', 'Sections', '<path d="M4 5h7M4 12h7M8 19h7M4 5v14h4M15 12h5M18 9l3 3-3 3"/>'],
  ['colour', 'Colour study', 'Sections', '<path d="M12 3s6 6.2 6 11a6 6 0 0 1-12 0c0-4.8 6-11 6-11z"/><path d="M9 14a3 3 0 0 0 3 3"/>'],
  ['size', 'Size study', 'Sections', '<path d="M3 17 17 3l4 4L7 21zM8 12l2 2M11 9l2 2M14 6l2 2"/>'],
  ['launch', 'Launch', 'Sections', '<path d="M5 15c-1 1-2 5-2 6 1 0 5-1 6-2M9 15l-3-3c1-5 5-9 14-9 0 9-4 13-9 14z"/><circle cx="14.5" cy="9.5" r="1.5"/>'],
  ['inventory', 'Inventory & forecast', 'Sections', '<path d="M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10"/>'],
  ['compare', 'Compare', 'Tools', '<path d="M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3"/>'],
  ['matrix', 'Matrix', 'Tools', '<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'],
  ['weekly', 'Weekly', 'Tools', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3"/>'],
];
const VINS_CMP3 = [['prev', 'vs previous', 'Previous period'], ['yoy', 'vs last year', 'Same period last year'], ['none', 'None', 'No comparison']];
// Where to fix a source that is out of date (the list of sources)
const VINS_FIX = { Catalogue: 'press Refresh', 'Weekly sales': 'check the nightly run', 'Weekly ads': 'check the nightly run', Sessions: 'check the nightly run',
  'Last 45 days': 'check the nightly run', Stock: 'refresh Inventory Age', 'Sales Dashboard': 'refresh Sales Dashboard', 'Monthly orders': 'press Refresh' };
// The screen's state: the section · the bar (brand, pick / from / to, cmp, rate, met, dens) · the filters · each section's own choices · the lists open ·
// the AI's answers · the model (D) and its version
let VS = { sec: 'overview', brand: '', pick: 'mtd', from: '', to: '', cmp: 'prev', rate: true, met: 's', dens: '', cat: '', sub: '', launch: '', par: '', fam: '', color: '', size: '', find: '', list: null,
  by: { moved: 'sub', weekly: 'color' }, path: [], ctab: 'month', stab: 'month', all: {}, sel: {}, vel: 'mix', group: 'item', stf: '', cmode: 'period', cdim: 'color', pa: 'now', pb: 'cmp', ia: '', ib: '', mdim: 'color', mview: 'grow', week: '', wcmp: 'prev',
  card: '', more: '', open: {}, sort: {}, pop: false, rng: null, D: null, Dver: '', ver: 0, tagged: false, tagErr: '', ai: {}, aiBusy: '', aiOwn: false, w: 0 };

const vinsFiltered = () => !!(VINS_FILTERS.some(k => VS[k]) || VS.find || VS.list);
const vinsHm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const vinsVisible = () => { const p = $('paneVins'); return !!p && !p.classList.contains('hide'); };

/* ==================================================================================================================
 * THE VIEW: from the address, else the person's last choice, else this month to date against the month before, at a daily rate
 * ================================================================================================================== */
const VINS_VIEW_KEY = () => 'sellora.vins.view2.' + plrMe();
const VINS_OLD_PICK = { week: 'd7', month: 'lm', quarter: 'qtd' };       // a link from before the date range
function vinsViewFix(v) {
  const o = Object.assign({ b: '', p: 'mtd', from: '', to: '', c: 'prev', r: 'day', m: 's' }, v || {}), bs = vinsBrandsAllowed(), day = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  if (!(bs.includes(o.b) || (o.b === 'ALL' && bs.length > 1))) o.b = bs.length > 1 ? 'ALL' : bs[0] || 'SP';
  o.p = VINS_OLD_PICK[o.p] || o.p;
  if (!PLR_PICKS.some(x => x[0] === o.p) || (o.p === 'custom' && !(day(o.from) && day(o.to)))) o.p = 'mtd';
  if (o.p !== 'custom') { o.from = ''; o.to = ''; }
  if (!VINS_CMP3.some(x => x[0] === o.c)) o.c = 'prev';
  if (!VINS_METRICS.some(x => x[0] === o.m)) o.m = 's';
  o.r = o.r === 'total' ? 'total' : 'day';
  return o;
}
const vinsViewNow = () => ({ b: VS.brand, p: VS.pick, from: VS.from, to: VS.to, c: VS.cmp, r: VS.rate ? 'day' : 'total', m: VS.met });
function vinsViewUse(v) { VS.brand = v.b; VS.pick = v.p; VS.from = v.from; VS.to = v.to; VS.cmp = v.c; VS.rate = v.r !== 'total'; VS.met = v.m; }
const vinsSecOk = id => VINS_SECS.some(x => x[0] === id);
function vinsViewRead() {
  const h = pkHashGet('vins'), part = pkHashPart('vins'), saved = plrStoreGet(VINS_VIEW_KEY(), null) || {}, first = !VS.brand;
  if (vinsSecOk(part)) VS.sec = part; else if (first && vinsSecOk(saved.sec)) VS.sec = saved.sec;
  if (first) VS.dens = saved.dens === 'compact' ? 'compact' : '';
  if (h.p) { vinsViewUse(vinsViewFix(h)); VINS_FILTERS.concat('find').forEach(k => { VS[k] = h[k] || ''; }); }
  else if (first) vinsViewUse(vinsViewFix(saved));
}
// Keep the choice for the person and in the address (push: a Back step)
function vinsViewWrite(push) {
  const v = vinsViewNow();
  plrStoreSet(VINS_VIEW_KEY(), Object.assign({}, v, { sec: VS.sec, dens: VS.dens }));
  if (typeof TAB_NOW !== 'undefined' && TAB_NOW !== 'vins') return;
  try {
    const want = pkHref('vins', Object.assign({}, v, Object.fromEntries(VINS_FILTERS.concat('find').map(k => [k, VS[k]]))), VS.sec);
    if (location.hash === want) return;
    history[push && (typeof TAB_HASH === 'undefined' || TAB_HASH === 'push') ? 'pushState' : 'replaceState'](history.state, '', location.pathname + location.search + want);
  } catch (e) { /* no address to write */ }
}
// Parent Performance's extras (the per-day caches, what is still being read), with the last day every per-day source holds
function vinsExtras() {
  const X = plrExtras(), to = vinsMaxDay(X.daily);
  return Object.assign(X, { dailyTo: to && to < X.yest ? to : X.yest, yest: vinsLastDay(X.today, to, X.adsDayTo) });
}
/** The days on view: the quick pick's, or the two picked. (On the 1st, "this month" has no complete day: last month then.) */
function vinsPickDays(X) {
  if (VS.pick === 'custom') return { pick: 'custom', from: VS.from, to: VS.to };
  const p = plrPick(VS.pick, X.today, X.yest);
  return p.why ? Object.assign(plrPick('lm', X.today, X.yest), { pick: 'lm' }) : Object.assign(p, { pick: VS.pick });
}
const vinsTodayX = () => { const today = sdToday(); return { today, yest: vinsAdd(today, -1) }; };
const vinsState = () => { const X = VINS.L ? vinsExtras() : vinsTodayX(), p = vinsPickDays(X); return { brand: VS.brand, gran: 'range', cmp: VS.cmp, from: p.from, to: p.to, pick: p.pick, rate: VS.rate, X, cat: VS.cat, sub: VS.sub, launch: VS.launch, par: VS.par, fam: VS.fam, size: VS.size, color: VS.color, find: VS.find, list: VS.list }; };

/* ==================================================================================================================
 * OPENING THE TAB, and what a choice needs beyond the first load
 * ================================================================================================================== */
function ensureVins() {
  const root = $('vinsPane');
  if (!root) return;
  vinsViewRead();
  vinsViewWrite(false);
  if (!root.dataset.wired) { vinsShell(root); vinsWire(root); }
  VINS.onData = vinsOnData;
  if (typeof pkExportReg === 'function') pkExportReg('vins', vinsExportSpec);
  VS.fresh = true;
  vinsDraw();
  if (typeof vinsMotionStart === 'function') vinsMotionStart();
  vinsNeeds();
  if (!VINS.L) vinsLoad(false).then(() => { VS.ver++; VS.fresh = true; vinsNeeds(); vinsDraw(); });
  if (typeof aiStatusCheck === 'function') aiStatusCheck().then(() => vinsDraw(), () => {});
}
// The monthly orders: for months side by side, a year ago, or days older than the weeks and days reach. Sellora's own orders; Amazon is not asked.
const vinsNeedMonths = () => ['colour', 'size', 'launch', 'matrix', 'compare'].includes(VS.sec) || VS.cmp === 'yoy' || ['qtd', 'ytd', 'd90'].includes(VS.pick) || (VS.pick === 'custom' && VS.from < vinsAdd(sdToday(), -45));
function vinsNeeds(again) {
  if (!VINS.L) return;
  if (vinsNeedMonths()) vinsLoadMonths(true);
  if (!VS.adsBusy && (again || !PLR.adsDay)) { VS.adsBusy = true; plrAdsDayLoad().then(() => { VS.adsBusy = false; if (VS.D) VS.D._sums = null; if (vinsVisible()) vinsDraw(); }); }
  if (!VS.tagBusy && !VS.tagged) {
    // parent, name and launch date per product: Listing Health's saved rows, the names typed, Listing Audit's launch dates (all read only)
    VS.tagBusy = true;
    Promise.all([H_LOADED ? null : loadHealthCache(), PNAME_LOADED ? null : loadParentNames(), loadLaunch()].map(p => Promise.resolve(p).catch(() => {})))
      .then(() => { VS.tagBusy = false; VS.tagged = true; VS.ver++; if (vinsVisible()) vinsDraw(); });
  }
}
// Something new arrived (variation-data.js): the month walk's progress only redraws the progress line.
function vinsOnData(what) {
  const M = VINS.mon;
  if (what === 'mon' && M && !M.done && !M.err) { const el = $('vinsProg'); if (el) el.innerHTML = vinsProgHtml(); return; }
  if (what !== 'sd') VS.ver++;                       // Sales Dashboard's days are no part of the model
  if (vinsVisible()) vinsDraw();
}
/* The page's frame, made once; a redraw fills its parts. */
function vinsShell(root) {
  root.innerHTML = '<div class="sdx-bg" aria-hidden="true"><div class="sdx-glow" id="vinsGlow"></div><canvas id="vinsDots"></canvas><div class="sdx-lines-box"><svg class="sdx-lines" viewBox="0 0 1200 420" preserveAspectRatio="none"></svg></div></div>'
    + '<div class="vins-head" id="vinsHead"></div><header class="sdx-bar vins-bar2" id="vinsBar" aria-label="What the page shows"></header>'
    + '<div class="vins-pop" id="vinsPop" role="dialog" aria-labelledby="vinsPopH" hidden></div><div class="vins-pop vins-range" id="vinsRange" role="dialog" aria-labelledby="vinsRangeH" hidden></div>'
    + '<div class="vins-grid" id="vinsGrid"><nav class="vins-side" id="vinsSide" aria-label="Variation Insights sections"></nav>'
    + '<section class="vins-sec" id="vinsSec" aria-labelledby="vinsH"><h2 class="sdx-h" id="vinsH"></h2><p class="sdx-sub" id="vinsSay" aria-live="polite"></p><div class="vins-top" id="vinsTop"></div><div class="vins-body" id="vinsBody"></div><div id="vinsFoot"></div></section></div>'
    + '<div class="vins-tip" id="vinsTip" role="tooltip" hidden></div>';
}

/* ==================================================================================================================
 * THE MODEL, rebuilt only when the figures change (a click redraws from the same model)
 * ================================================================================================================== */
function vinsModel() {
  const L = VINS.L;
  if (!L) return null;
  const v = VS.ver + (VS.tagged ? 't' : '');
  if (VS.D && VS.Dver === v) return VS.D;
  const kids = {}, pm = plrParentMap();
  ['SP', 'CPC'].forEach(b => ((HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const a = String(r.asin || '').trim().toUpperCase(), k = b + '|' + (pm[b + '|' + a] || a); (kids[k] || (kids[k] = [])).push(r); }));
  const today = L.today;
  VS.D = vinsTag(vinsBuild(vinsRawOf(L, VINS.mon)), {
    parentOf: (b, a) => pm[b + '|' + a] || a,
    nameOf: (b, p) => { const own = parentName(b, p, ''); if (own) return own; const r = (kids[b + '|' + p] || [])[0]; return r && r.title ? r.title : p; },
    launchOf: (b, p) => { const at = plLaunchOf(b, p, kids[b + '|' + p] || []).date; return !at ? 'Unknown' : plrDays(String(at).slice(0, 10), today) - 1 <= PL_NEW_DAYS ? 'New' : 'Old'; },
  });
  VS.Dver = v;
  return VS.D;
}

/* ==================================================================================================================
 * DRAWING. A part whose HTML did not change is left alone; the focus and a table's own scroll stay where they were.
 * ================================================================================================================== */
function vinsSet(id, html) {
  const el = $(id);
  if (!el || el._vinsHtml === html) return false;
  const f = typeof document !== 'undefined' ? document.activeElement : null, mine = f && f !== el && el.contains && el.contains(f), d = mine ? f.dataset : {}, at = mine && f.tagName === 'INPUT' && f.type === 'text' ? f.selectionStart : null, typed = at != null ? f.value : null;
  const scr = el.querySelectorAll ? [...el.querySelectorAll('.vins-tscroll')].map(b => [(b.querySelector('table') || {}).id, b.scrollTop, b.scrollLeft]) : [];
  el._vinsHtml = html;
  el.innerHTML = html;
  scr.forEach(([t, y, x]) => { const n = t && $(t); if (n && (y || x)) { n.parentNode.scrollTop = y; n.parentNode.scrollLeft = x; } });
  if (mine) {
    const again = d.v ? [...el.querySelectorAll('[data-v]')].find(x => x.dataset.v === d.v) : d.vsel ? el.querySelector(`[data-vsel="${d.vsel}"]`) : f.id ? $(f.id) : null;
    if (again) { if (typed != null) { again.value = typed; again.setSelectionRange(at, at); } again.focus({ preventScroll: true }); }
  }
  return true;
}
function vinsDraw() {
  const root = $('vinsPane');
  if (!root) return;
  if (!root.dataset.wired) { vinsShell(root); vinsWire(root); }
  const L = VINS.L, busy = !!VINS.busy, D = vinsModel(), srcs = vinsSources();
  root.classList.toggle('is-busy', busy && !!L);
  if ($('paneVins')) $('paneVins').dataset.density = VS.dens || 'comfortable';
  VS.w = root.clientWidth;
  const ctx = D ? vinsCtx(D, vinsState()) : null, E = ctx && ctx.G ? vinsEnv(D, ctx) : null, name = (VINS_SECS.find(x => x[0] === VS.sec) || VINS_SECS[0])[1];
  vinsSet('vinsHead', vinsHeadHtml(srcs));
  vinsSet('vinsBar', vinsBarHtml(D, ctx));
  if (vinsSet('vinsSide', vinsSideHtml(D, ctx, E))) vinsSideShow();
  if (typeof vinsPlace === 'function') vinsPlace();
  // the days, or what they are compared with, are older than the weeks and days reach: the monthly orders hold them (read once)
  if (ctx && !VINS.mon && D.items.length && (!ctx.G || (!ctx.w.cmpOk && !ctx.w.none))) setTimeout(() => { if (!VINS.mon) vinsLoadMonths(true); }, 0);
  let S;
  if (!L) S = { h: name + '.', say: VINS.err && !busy ? '' : 'Reading the figures from Sellora\'s backend…', body: VINS.err && !busy ? vinsErrHtml('Nothing could be read: ' + VINS.err) : vinsSkeleton(VS.sec === 'drilldown' ? 'table' : '') };
  else if (!D.items.length || (!D.grans.month && ['Weekly sales', 'Last 45 days'].every(n => srcs.some(s => s.name === n && s.bad)))) S = { h: name + '.', say: '', body: vinsErrHtml('Nothing could be read. ' + srcs.filter(s => s.bad).map(s => s.name + (s.note ? ': ' + s.note : '')).join(' · ')) };
  else if (!E) S = ctx.w.loading ? { h: name + '.', say: ctx.w.why, body: vinsSkeleton('') } : { h: name + '.', say: '', body: vinsCard('', pkEmpty(ctx.w.why || 'No figures for these days.')) };
  else {
    try { S = VINS_DRAW[VS.sec](D, ctx, E); } catch (e) { if (typeof console !== 'undefined') console.error('Variation Insights, ' + VS.sec, e); S = { h: name + '.', say: '', body: vinsErrHtml('This section could not be drawn: ' + vinsErr(e)) }; }
  }
  vinsSet('vinsTop', vinsTopHtml(ctx, E));
  vinsSet('vinsH', vinsE(S.h));
  vinsSet('vinsSay', vinsE(S.say || ''));
  const changed = vinsSet('vinsBody', S.body);
  if ($('vinsBody') && $('vinsBody').dataset) $('vinsBody').dataset.sec = VS.sec;
  vinsSet('vinsFoot', '<p class="sdx-foot"><button type="button" class="sdx-link vins-how" data-pkhow="vins" aria-haspopup="dialog">How Sellora decides</button> · Read live from Sellora\'s backend; nothing on this screen is saved.</p>');
  vinsPopDraw(srcs, D, ctx, E);
  vinsRangeDraw();
  if (E && changed && typeof vinsMotionDrawn === 'function') vinsMotionDrawn(VS.fresh);
  if (E) VS.fresh = false;
}
const vinsErrHtml = t => vinsCard('', `<div class="vins-err" role="alert"><p>${vinsE(t)}</p><button type="button" class="sdx-btn" data-v="refresh">Try again</button></div>`);

/* ---------- the page header, on the right: Last refreshed · row height · Refresh · Download Excel ---------- */
function vinsHeadHtml(srcs) {
  const L = VINS.L, old = srcs.filter(x => x.old), line = vinsStaleLine(srcs), when = L ? 'Last refreshed ' + (new Date(L.at).toDateString() === new Date().toDateString() ? vinsHm(L.at) : pkWhen(L.at)) : VINS.busy ? 'Reading…' : 'Not read yet';
  return (line ? `<button type="button" class="vins-stale" data-v="srcs" aria-controls="vinsPop">${vinsE(line)}</button>` : `<span class="vins-q">${vinsE(PK_PAGES.vins.q)}</span>`) + '<div class="sdx-bar-r">'
    + `<button type="button" class="vins-when" data-v="srcs" aria-expanded="${!!VS.pop}" aria-controls="vinsPop" title="Every source and its time, and the data checks">${vinsE(when)}</button>` + vinsSeg('dens', 'Row height', [['', 'Comfortable'], ['compact', 'Compact']], VS.dens)
    + `<button type="button" class="sdx-btn vins-refresh${old.length ? ' is-old' : ''}" data-v="refresh"${VINS.busy ? ' disabled' : ''} title="Read every figure again from the backend${old.length ? ' — ' + old.length + ' out of date' : ''}">${VINS.busy ? 'Reading…' : 'Refresh'}${old.length ? '<i class="vins-old-dot" aria-hidden="true"></i><span class="vins-sr"> (' + old.length + ' out of date)</span>' : ''}</button>`
    + '<button type="button" class="sdx-btn" data-pkxl="vins">Download Excel</button></div>';
}
/* ---------- the sticky bar: row 1 what is measured, row 2 the filters, each with its count ---------- */
// A list drawn as a pill: its words are ours ("Colour · All (251)"), the browser's own list opens over it
const vinsDd = (k, label, text, opts, cur, why) => `<label class="vins-dd${cur && k !== 'met' ? ' on' : ''}" title="${vinsE(why || label + ': ' + text)}"><span class="vins-dt"><span class="vins-dl">${vinsE(label)}</span><i class="vins-ds"> · </i><b>${vinsE(text)}</b></span><select data-vsel="${k}" aria-label="${vinsE(label)}">${opts.map(([v, t, off]) => `<option value="${vinsE(v)}"${String(v) === String(cur) ? ' selected' : ''}${off ? ` disabled title="${vinsE(off)}"` : ''}>${vinsE(t)}</option>`).join('')}</select></label>`;
const VINS_FNAME = { cat: 'Category', sub: 'Sub-category', launch: 'Launch', par: 'Parent', fam: 'Colour family', color: 'Colour', size: 'Size' };
function vinsBarHtml(D, ctx) {
  const bs = vinsBrandsAllowed(), S = vinsState(), w = ctx && ctx.G ? ctx.w : null, brands = bs.length > 1 ? [['ALL', 'Ridhi + CPC'], ['SP', 'Ridhi'], ['CPC', 'CPC']] : bs.map(b => [b, VINS_BRAND[b]]);
  // a comparison the figures do not hold is greyed with its reason (last year before the monthly orders are read: a click reads them)
  const cmpWhy = c => { if (!w || c === 'none' || (c === 'yoy' && !D.grans.month && !(VINS.mon && VINS.mon.err))) return ''; const x = c === w.cmp ? w.cmpSpan : plrCmpRange(D, w.X, w.span, { cmp: c, pick: S.pick, rate: VS.rate }); return x.ok ? '' : x.why; };
  const pick = (PLR_PICKS.find(x => x[0] === S.pick) || ['', 'Custom'])[1].toLowerCase(), dates = plrDayText(S.from, S.to), F = D ? vinsFacets(D, S) : null;
  const dd = k => { const list = F ? F[k] : [], name = v => (k === 'par' ? vinsKeyName(D, 'par', v) : k === 'launch' && v === 'Unknown' ? 'Others (no date)' : v), wait = (k === 'par' || k === 'launch') && !VS.tagged;
    return vinsDd(k, VINS_FNAME[k], VS[k] ? name(VS[k]) : !F || wait ? '…' : 'All (' + vinsCount(list.length) + ')', [['', 'All' + (F && !wait ? ' (' + vinsCount(list.length) + ')' : '')]].concat((VS[k] && !list.includes(VS[k]) ? [VS[k]] : []).concat(wait ? [] : list).map(v => [v, name(v)])), VS[k], wait ? 'Parents and launch dates are still being read' : ''); };
  return '<div class="vins-r1">' + vinsSeg('b', 'Brand', brands, VS.brand)
    + `<button type="button" class="vins-dates" data-v="dates" aria-haspopup="dialog" aria-expanded="${!!VS.rng}" aria-controls="vinsRange" title="${vinsE(dates + ' · ' + pick)}"><svg class="vins-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg><span>${vinsE(dates)} <small>· ${vinsE(pick)}</small></span></button>`
    + vinsSeg('c', 'Compare with', VINS_CMP3, VS.cmp, cmpWhy) + vinsSeg('r', 'Change basis', [['day', 'Daily rate', 'The change per day, so part months compare fairly'], ['total', 'Total', 'The change of the plain totals']], VS.rate ? 'day' : 'total')
    + vinsDd('met', 'Metric', vinsMetName(VS.met), VINS_METRICS.map(([k, t]) => [k, t]), VS.met) + '</div>'
    + `<div class="vins-r2" role="group" aria-label="Filters">${VINS_FILTERS.map(dd).join('')}<input type="text" class="vins-find" id="vinsFind" placeholder="Find colour" aria-label="Find colour" value="${vinsE(VS.find)}" autocomplete="off" spellcheck="false"><button type="button" class="sdx-btn vins-reset" data-v="reset"${vinsFiltered() || VS.path.length ? '' : ' disabled'}>Reset</button></div>`;
}
/* ---------- the menu on the left ---------- */
function vinsSideHtml(D, ctx, E) {
  const F = D ? vinsFacets(D, vinsState()) : null, badge = { colour: F && vinsCount(F.color.length), size: F && vinsCount(F.size.length), inventory: E && E.fc.rows.length ? vinsCount(E.fc.tot.st.out) + ' out' : '' };
  const item = ([id, t, , d]) => `<button type="button" class="vins-m" data-v="sec|${id}"${VS.sec === id ? ' aria-current="page"' : ''}><svg class="vins-i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg><span data-t="${vinsE(t)}">${vinsE(t)}</span>${badge[id] ? `<i class="vins-badge${id === 'inventory' && E.fc.tot.st.out ? ' bad' : ''}">${badge[id]}</i>` : ''}</button>`;
  return `<div class="vins-menu">${['Sections', 'Tools'].map(g => `<p class="vins-mcap">${g}</p>${VINS_SECS.filter(x => x[2] === g).map(item).join('')}`).join('')}</div>`
    + `<div class="vins-read">${F && VINS.L ? `<span>${vinsCount(F.n)} child ASINs${VS.tagged ? ' · ' + vinsCount(F.parents) + ' parents' : ''}</span><span>read ${vinsHm(VINS.L.at)}</span>` : 'Reading the figures'}</div>`;
}
// On a phone the menu is a row that scrolls sideways: the open section's pill stays in sight
function vinsSideShow() {
  const m = document.querySelector('#vinsSide .vins-menu'), on = m && m.querySelector('[aria-current]');
  if (on && m.scrollWidth > m.clientWidth) m.scrollLeft = on.offsetLeft - (m.clientWidth - on.offsetWidth) / 2;
}
/* ---------- under the section's sentence: progress, the card's list, what is missing ---------- */
function vinsTopHtml(ctx, E) {
  let html = `<div id="vinsProg" class="vins-prog" role="status">${vinsProgHtml()}</div>`;
  if (VS.list) html += `<p class="vins-chips">Showing only <button type="button" class="vins-chip" data-v="clear|list" title="Remove">${vinsE(VS.list.label)} (${VS.list.ids.length}) <span aria-hidden="true">✕</span></button></p>`;
  if (!E) return html;
  const w = ctx.w, out = [], ad = ['as', 'sp', 'org', 'acos', 'tacos'].includes(VS.met), moon = ['colour', 'size', 'matrix'].includes(VS.sec) && ad, M = VINS.mon;
  if (!w.cmpOk && !w.none && VS.sec !== 'inventory' && VS.sec !== 'weekly') out.push(vinsE('No comparison: ' + w.why));
  if ((moon || !ctx.adOk || (ctx.was && !ctx.adPOk)) && VS.sec !== 'inventory') {
    const asked = M && M.ad.state;
    out.push(vinsE(!ctx.adOk ? 'Ads show "—": ' + ctx.adWhy.replace(' (Read monthly ads, at the top)', '') : moon ? 'Ad figures per month: about 13 weeks are kept; older whole months come from Amazon\'s monthly ad reports.' : 'Ads are not compared: ' + ctx.was.adWhy)
      + (asked ? '' : ' <button type="button" class="sdx-link vins-link" data-v="admon" title="Asks Amazon for one ad report per whole month it still keeps (about 95 days); takes 2–5 minutes">Read monthly ads</button>'));
  }
  return html + out.map(t => `<p class="vins-note-line">${t}</p>`).join('');
}
function vinsProgHtml() {
  const M = VINS.mon, F = VINS.fresh, out = [];
  if (VINS.busy && VINS.L) out.push('Reading everything again…');
  if (M && !M.done) out.push(vinsMonTxt(M));
  const ad = vinsAdTxt(M);
  if (ad) out.push(ad);
  if (F && F.txt) out.push(F.txt);
  if (F && F.cut && F.state === 'done') out.push('Amazon\'s inventory report listed ' + vinsInt(F.cut) + ' more SKUs than it hands over: those keep no stock figure.');
  return out.map(t => `<span>${vinsE(t)}</span>`).join('');
}

/* ---------- every source with its time (under "Last refreshed"), and the data checks ---------- */
function vinsSources() {
  const L = VINS.L, M = VINS.mon;
  if (!L) return [];
  const src = [], cat = L.brands.map(b => L.src['cat' + b]).filter(Boolean), catBad = cat.filter(x => x.err);
  src.push({ name: 'Catalogue', at: cat.length && !catBad.length ? L.at : '', bad: catBad.length === cat.length, note: catBad.map(x => x.err).join(' · ') });
  VINS_CACHES.forEach(([name, label]) => { const c = L.c[name] || {}; src.push({ name: label, at: c.at || '', bad: !!c.err && !c.d, note: c.err && !c.d ? c.err : '' }); });
  const st = L.brands.map(b => [b, L.src['stock' + b]]).filter(x => x[1]), stAt = st.map(x => x[1].at).filter(Boolean).sort()[0] || '';
  src.push({ name: 'Stock', at: stAt, oldH: 36, none: !L.stockOk, txt: L.stockOk ? '' : 'not read', note: st.map(([b, s]) => VINS_BRAND[b] + ': ' + (s.err ? s.err : (s.fresh ? 'fresh from Amazon ' : 'saved ') + pkWhen(s.at))).join(' · ') });
  src.push({ name: 'Sales Dashboard', at: typeof SD !== 'undefined' && SD.at ? SD.at : '', txt: typeof SD !== 'undefined' && SD.at ? '' : 'not loaded', note: 'Total sales, units and orders of a whole brand. Sales Dashboard tops the last days up live and lays Seller Central\'s own day totals over the workbooks.' });
  if (M && M.done) src.push({ name: 'Monthly orders', at: M.at, note: M.brands.map(b => VINS_BRAND[b] + ' ' + vinsInt(M.last[b]) + ' rows').join(' · ') });
  src.forEach(s => { s.fix = VINS_FIX[s.name] || ''; });
  return vinsStale(src);
}
function vinsPopDraw(srcs, D, ctx, E) {
  const pop = $('vinsPop');
  if (!pop) return;
  const opening = VS.pop && pop.hidden;
  pop.hidden = !VS.pop;
  if (!VS.pop) { vinsSet('vinsPop', ''); return; }
  const L = VINS.L, li = (srcs || []).map(x => {
    const when = x.txt || pkWhen(x.at) || (x.bad ? 'could not be read' : 'not read yet');
    const st = x.bad ? 'could not be read' : x.old ? 'out of date (over ' + (x.lim >= 48 && x.lim % 24 === 0 ? x.lim / 24 + ' days' : x.lim + ' h') + ' old)' : x.none ? (x.txt || 'not read yet') : 'up to date';
    return `<li class="${x.old ? 'is-old' : x.none ? 'is-none' : 'is-ok'}"><i aria-hidden="true"></i><span><b>${vinsE(x.name)}</b> ${vinsE(when)} <span class="vins-src-st">· ${vinsE(st)}</span></span>`
      + (x.note || (x.old && x.fix) ? `<small>${vinsE(x.note || '')}${x.old && x.fix ? (x.note ? ' · ' : '') + 'To fix: ' + vinsE(x.fix) + '.' : ''}</small>` : '') + '</li>';
  }).join('');
  vinsSet('vinsPop', `<div class="vins-pop-h"><h3 id="vinsPopH">Where the figures come from</h3><button type="button" class="sdx-btn vins-x vins-pop-x" data-v="srcs" aria-label="Close">✕</button></div>`
    + (li ? `<ul class="vins-src">${li}</ul>` : '<p>Nothing read yet.</p>') + (L ? `<p class="vins-pop-f">Read ${vinsE(pkWhen(L.at))} in ${(L.ms / 1000).toFixed(1)} s. Nothing on this screen is saved (only your choices in the bar): Refresh reads everything again.</p>` : '') + (E ? vinsChecksHtml(D, ctx, E) : ''));
  vinsPopPlace();
  if (opening) { const x = pop.querySelector('.vins-pop-x'); if (x) x.focus({ preventScroll: true }); }
}
function vinsChecksHtml(D, ctx, E) {
  const all = Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), head = vinsHeadline(all, E.sd), rows = [];
  if (head.sales != null) rows.push({ ok: head.ok, t: 'Total sales equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsMoney(head.sales)} for ${ctx.w.label} (${vinsBrandWord(VS.brand)}); the products add up to ${vinsMoney(head.split)} — `
    + (head.ok ? 'within 1%.' : `${vinsMoney(Math.abs(head.gap))} (${vinsPc(Math.abs(head.gapPct))}) apart: orders on SKUs the catalogue does not know, a day the nightly run has not caught up on, or Seller Central's own day totals, which Sales Dashboard prefers.`) });
  else rows.push({ ok: false, t: 'Total sales equal Sales Dashboard\'s', d: head.sd ? `Sales Dashboard has ${head.missing} day(s) of ${ctx.w.label} missing, so no total is compared.` : 'Sales Dashboard\'s figures have not loaded yet.' });
  if (head.units != null) rows.push({ ok: Math.abs(head.units - head.splitU) <= Math.max(1, head.units * VINS_CFG.gapOk * 2), t: 'Total units equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsInt(head.units)}; the products ${vinsInt(head.splitU)}.` });
  const held = (VINS.L && VINS.L.held) || [];
  rows.push({ ok: !held.length, t: 'Every week passed the nightly cross-check', d: held.length ? 'Flagged (the weekly cache disagreed with the daily one): ' + held.map(h => vinsLabel('week', h.wk) + ' (' + VINS_BRAND[h.b] + ')').join(', ') + '. Those weeks\' split may be off.' : 'Yes.' });
  vinsChecks(D, all).forEach(c => rows.push(c));
  const bad = rows.filter(r => !r.ok).length;
  return `<div class="vins-checks"><h3>Data checks <span class="vi-pill ${bad ? 'is-warn' : 'is-up'}">${bad ? bad + ' to look at' : 'all fine'}</span></h3><ul>` + rows.map(r => `<li><span class="vi-pill ${r.ok ? 'is-up' : 'is-warn'}">${r.ok ? 'OK' : 'Look'}</span> <b>${vinsE(r.t)}</b> <span class="vins-mute">${vinsE(r.d)}</span></li>`).join('') + '</ul></div>';
}

/* ---------- the dates: quick picks, or a first and a last day ---------- */
function vinsRangeOpen(on) {
  VS.pop = false;
  const S = vinsState();
  VS.rng = on ? { from: S.from, to: S.to, err: '' } : null;
  vinsDraw();
  if (on) { const x = document.querySelector('#vinsRange [aria-pressed="true"]') || document.querySelector('#vinsRange button'); if (x) x.focus({ preventScroll: true }); }
}
const vinsDatesFocus = () => { const b = document.querySelector('#vinsBar .vins-dates'); if (b) b.focus({ preventScroll: true }); };
function vinsRangeDraw() {
  const box = $('vinsRange'), R = VS.rng;
  if (!box) return;
  box.hidden = !R;
  if (!R) { vinsSet('vinsRange', ''); return; }
  const X = vinsState().X;
  vinsSet('vinsRange', '<div class="vins-pop-h"><h3 id="vinsRangeH">Date range</h3><button type="button" class="sdx-btn vins-x vins-pop-x" data-v="datesx" aria-label="Close">✕</button></div>'
    + '<div class="vins-quick" role="group" aria-label="Quick picks">' + PLR_PICKS.filter(x => x[0] !== 'custom').map(([k, t]) => { const p = plrPick(k, X.today, X.yest); return `<button type="button" class="sdx-btn" data-v="pick|${k}" aria-pressed="${VS.pick === k}"${p.why ? ` aria-disabled="true" title="${vinsE(p.why)}"` : ` title="${vinsE(plrDayText(p.from, p.to))}"`}>${t}</button>`; }).join('') + '</div>'
    + `<div class="vins-range-d"><span>Custom</span><label>From <input type="date" id="vinsFrom" value="${vinsE(R.from)}" max="${X.yest}"></label><label>To <input type="date" id="vinsTo" value="${vinsE(R.to)}" max="${X.yest}"></label><button type="button" class="sdx-btn vins-ai-btn" data-v="datesok">Show</button></div>`
    + (R.err ? `<p class="vins-bad" role="alert">${vinsE(R.err)}</p>` : `<p class="vins-pop-f">The last day every source holds is ${vinsE(plrDayText(X.yest, X.yest))}. Per product: any days of the last 45, whole weeks for 26 weeks, whole months before that.</p>`));
  vinsPopPlace();
}
function vinsRangeApply() {
  const from = $('vinsFrom').value, to = $('vinsTo').value, D = VS.D, X = vinsState().X, sp = D ? plrRange(D, X, from, to, { snap: true }) : { ok: from && to && from <= to, why: 'Pick the first and the last day.' };
  // older than the days and weeks reach: the monthly orders are read for it, and say then what they hold
  const wait = !sp.ok && D && !D.grans.month && from && to && from <= to && to <= X.yest && !(VINS.mon && VINS.mon.err);
  if (!sp.ok && !wait) { VS.rng = { from, to, err: sp.why }; vinsRangeDraw(); return undefined; }
  VS.rng = null;
  vinsSetView({ p: 'custom', from, to });
  return vinsDatesFocus();
}
function vinsPopPlace() {
  const pop = $('vinsPop'), at = document.querySelector('#vinsHead .sdx-bar-r'), rng = $('vinsRange'), btn = document.querySelector('#vinsBar .vins-dates'), vw = document.documentElement.clientWidth || window.innerWidth, top = navTopH() + 8;
  if (rng && !rng.hidden && btn) {
    const b = btn.getBoundingClientRect();
    rng.style.top = Math.round(Math.max(top, b.bottom + 8)) + 'px';
    rng.style.left = Math.max(12, Math.min(Math.round(b.left), vw - rng.offsetWidth - 12)) + 'px';
  }
  if (!pop || pop.hidden || !at) return;
  pop.style.top = Math.round(Math.max(top, at.getBoundingClientRect().bottom + 8)) + 'px';
  pop.style.right = Math.max(12, Math.round(vw - at.getBoundingClientRect().right)) + 'px';
}

/* ==================================================================================================================
 * EVERY CLICK: data-v="action|value" (one handler on the pane)
 * ================================================================================================================== */
/** A choice in the bar: { b, p, from, to, c, r, m } (only what changes). */
function vinsSetView(patch) {
  const was = JSON.stringify(vinsViewNow());
  vinsViewUse(vinsViewFix(Object.assign(vinsViewNow(), patch)));
  if (JSON.stringify(vinsViewNow()) !== was) { vinsViewWrite(true); vinsNeeds(); }
  return vinsDraw();
}
/** Open a section: instant, from what is already read; its top in sight. */
function vinsGoSec(id) {
  const changed = VS.sec !== id;
  VS.sec = id;
  VS.fresh = changed;
  if (changed) { vinsViewWrite(true); vinsNeeds(); }
  vinsDraw();
  const g = $('vinsGrid'), bar = $('vinsBar');
  if (!g || !bar || !changed) return;
  const sticky = getComputedStyle(bar).position === 'sticky', keep = sticky ? navTopH() + bar.offsetHeight : navTopH(), y = window.scrollY + g.getBoundingClientRect().top - keep;
  if (window.scrollY > y) window.scrollTo({ top: Math.max(0, Math.round(y)), behavior: 'auto' });
}
function vinsClear() { VINS_FILTERS.forEach(k => { VS[k] = ''; }); VS.find = ''; VS.list = null; VS.card = ''; VS.path = []; VS.sel = {}; }
const vinsRedo = () => { vinsViewWrite(false); return vinsDraw(); };
// "Open in Drill-down": a category or sub-category opens at its level; a colour, size, family, launch type or parent becomes the filter
function vinsDrillTo(dim, key) {
  const D = VS.D, it = D && D.items.find(x => String(VINS_KEYS[dim](x)) === key);
  VS.path = [];
  if (dim === 'cat') VS.path = [key];
  else if (dim === 'sub' && it) VS.path = [it.cat, key];
  else if (dim === 'par' && it) { VS.par = key; VS.path = D.items.every(x => x.par !== key || x.sub === it.sub) ? [it.cat, it.sub, key] : []; }
  else if (VINS_FILTERS.includes(dim)) VS[dim] = key;
  return vinsGoSec('drilldown');
}
// A card: its section, filtered to it (its colour or category, or its list of products); again: everything back
function vinsFocus(kind) {
  const c = (VS.cardsNow || []).find(x => x.kind === kind);
  if (!c) return vinsDraw();
  if (VS.card === kind) { vinsClear(); return vinsRedo(); }
  vinsClear();
  const ids = c.items.map(x => x.i).filter(i => i != null);
  VS.card = kind; VS.more = '';
  VS.cat = c.focus.cat || '';
  if (kind === 'size') VS.stab = 'grid';                              // the colour × size grid marks the missing size
  if (c.focus.color && kind !== 'size') VS.sel = { colour: c.focus.color };   // its breakdown, beside the other colours
  if (kind === 'waste' || kind === 'shrink' || kind === 'grow') VS.ctab = 'month';
  VS.list = c.focus.list && ids.length ? { name: c.focus.list, label: c.label, ids } : null;
  VS.stf = '';
  return vinsGoSec(VS.list ? 'inventory' : VINS_TAB_SEC[c.focus.tab] || 'overview');
}
const VINS_ACT = {
  sec: a => vinsGoSec(a), b: a => { VS.list = null; VS.card = ''; vinsSetView({ b: a }); }, c: a => vinsSetView({ c: a }), r: a => vinsSetView({ r: a }), dens: a => { VS.dens = a; vinsRedo(); },
  pick: a => { VS.rng = null; vinsSetView({ p: a }); vinsDatesFocus(); }, dates: () => vinsRangeOpen(!VS.rng), datesx: () => { vinsRangeOpen(false); vinsDatesFocus(); }, datesok: () => vinsRangeApply(),
  srcs: () => { VS.rng = null; VS.pop = !VS.pop; vinsDraw(); }, reset: () => { vinsClear(); vinsRedo(); }, clear: a => { if (a === 'list') { VS.list = null; VS.card = ''; } else VS[a] = ''; vinsRedo(); },
  refresh: () => { vinsLoad(true).then(() => { VS.ver++; vinsNeeds(true); vinsDraw(); }); vinsDraw(); },
  admon: () => { vinsLoadMonths(true); vinsAdMonthsAsk(); vinsDraw(); }, fresh: () => { vinsStockFresh(); vinsDraw(); }, ai: () => vinsAskAi(), aiswap: () => { VS.aiOwn = !VS.aiOwn; vinsDraw(); },
  card: a => vinsFocus(a), more: a => { VS.more = VS.more === a ? '' : a; vinsDraw(); },
  open: a => { VS.open[a] = (VS.open[a] || 0) + VINS_STEP; vinsDraw(); }, all: () => { VS.all[VS.sec] = !VS.all[VS.sec]; vinsNeeds(); vinsDraw(); },
  sort: a => { const i = a.indexOf('|'), id = a.slice(0, i), k = a.slice(i + 1), st = VS.sort[id]; if (st && st.k === k && st.dir > 0) delete VS.sort[id]; else VS.sort[id] = { k, dir: st && st.k === k ? 1 : -1 }; vinsDraw(); },
  sel: a => { VS.sel[VS.sec] = VS.sel[VS.sec] === a ? '' : a; vinsDraw(); }, step: a => { VS.path = VS.path.concat(a); vinsDraw(); }, path: a => { VS.path = VS.path.slice(0, +a); vinsDraw(); },
  drill: a => { const i = a.indexOf('|'); vinsDrillTo(a.slice(0, i), a.slice(i + 1)); }, gap: a => { VS.cat = a; vinsGoSec('inventory'); },
  ctab: a => { VS.ctab = a; VS.sel.colour = ''; vinsDraw(); }, stab: a => { VS.stab = a; vinsDraw(); }, vel: a => { VS.vel = a; vinsDraw(); }, stf: a => { VS.stf = VS.stf === a ? '' : a; VS.open.lost = 0; vinsDraw(); },
  cmode: a => { VS.cmode = a; vinsDraw(); }, swap: () => { if (VS.cmode === 'item') [VS.ia, VS.ib] = [VS.ibNow, VS.iaNow]; else [VS.pa, VS.pb] = [VS.pbNow, VS.paNow]; vinsDraw(); },
  mdim: a => { VS.mdim = a; VS.sel.matrix = ''; vinsDraw(); }, mview: a => { VS.mview = a; vinsDraw(); }, wcmp: a => { VS.wcmp = a; vinsDraw(); }, csv: () => vinsCsv(),
};
function vinsCtl(t) {
  const el = t.closest('[data-v]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return undefined;       // greyed: its title says why
  const v = el.dataset.v, i = v.indexOf('|'), act = i < 0 ? v : v.slice(0, i);
  return VINS_ACT[act] ? VINS_ACT[act](i < 0 ? '' : v.slice(i + 1)) : undefined;
}
// A list changed: a filter, the measure, or a section's own choice ("by.moved": VS.by.moved)
function vinsPicked(k, v) {
  if (k === 'met') return vinsSetView({ m: v });
  if (VINS_FILTERS.includes(k)) { VS[k] = v; VS.card = ''; VS.path = []; return vinsRedo(); }
  const [a, b] = k.split('.');
  if (b) VS[a][b] = v; else VS[a] = v;
  if (k === 'cdim') { VS.ia = ''; VS.ib = ''; }
  if (k === 'group') VS.open.lost = 0;
  return vinsDraw();
}
function vinsWire(root) {
  root.dataset.wired = '1';
  let findT = 0;
  root.addEventListener('click', ev => {
    vinsTipHide();
    if (VS.pop && !ev.target.closest('#vinsPop, [data-v="srcs"]')) vinsPopClose();
    if (VS.rng && !ev.target.closest('#vinsRange, .vins-dates')) vinsRangeOpen(false);
    if (ev.target.isConnected) vinsCtl(ev.target);
  });
  root.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.matches('#vinsRange input')) { ev.preventDefault(); vinsRangeApply(); }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-v]')) { ev.preventDefault(); vinsCtl(ev.target); }
  });
  root.addEventListener('change', ev => { const s = ev.target.closest('select[data-vsel]'); if (s) vinsPicked(s.dataset.vsel, s.value); });
  root.addEventListener('input', ev => { if (ev.target.id !== 'vinsFind') return; const v = ev.target.value; clearTimeout(findT); findT = setTimeout(() => { VS.find = v.trim(); vinsRedo(); }, 180); });
  root.addEventListener('mousemove', ev => { const t = ev.target.closest('[data-tip]'); if (t) vinsTipShow(t, ev.clientX, ev.clientY); else vinsTipHide(); });
  root.addEventListener('mouseleave', vinsTipHide);
  root.addEventListener('focusin', ev => { const t = ev.target.closest('[data-tip]'); if (t && t.matches(':focus-visible')) { const r = t.getBoundingClientRect(); vinsTipShow(t, r.left + r.width / 2, r.bottom); } });
  root.addEventListener('focusout', vinsTipHide);
  // Escape closes what is open and gives the focus back; a click elsewhere on the app closes it too
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || !vinsVisible()) return;
    if (VS.rng) { vinsRangeOpen(false); vinsDatesFocus(); } else if (VS.pop) { vinsPopClose(); const b = root.querySelector('.vins-when'); if (b) b.focus(); } else if (VS.sel[VS.sec]) { VS.sel[VS.sec] = ''; vinsDraw(); }
  });
  document.addEventListener('click', ev => { if (!ev.target.isConnected || root.contains(ev.target)) return; if (VS.pop) vinsPopClose(); if (VS.rng) vinsRangeOpen(false); });
  // Back / Forward between sections and choices (the address holds them); a bare #vins gets the view on screen back
  window.addEventListener('hashchange', () => {
    if (typeof TAB_NOW !== 'undefined' && TAB_NOW !== 'vins') return;
    const sec = VS.sec;
    vinsViewRead();
    VS.rng = null; VS.fresh = VS.sec !== sec;
    vinsViewWrite(false); vinsNeeds(); vinsDraw();
  });
  let tm = 0;
  window.addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (!vinsVisible()) return; if (typeof vinsPlace === 'function') vinsPlace(); vinsPopPlace(); if (Math.abs(root.clientWidth - VS.w) > 30) vinsDraw(); }, 150); });
  window.addEventListener('scroll', () => { if (VS.pop || VS.rng) vinsPopPlace(); }, { passive: true });
}
const vinsPopClose = () => { if (VS.pop) { VS.pop = false; vinsDraw(); } };
// A hover tip beside the pointer, inside the window (Parent Performance's grid uses it too, with its own box)
function vinsTipPut(tip, html, x, y) {
  if (tip._html !== html) { tip.innerHTML = html; tip._html = html; }
  tip.hidden = false;
  const r = tip.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  let lx = x + 14, ly = y + 14;
  if (lx + r.width > vw - 8) lx = Math.max(8, x - r.width - 14);
  if (ly + r.height > vh - 8) ly = Math.max(8, y - r.height - 14);
  tip.style.left = lx + 'px';
  tip.style.top = ly + 'px';
}
function vinsTipShow(t, x, y) {
  const tip = $('vinsTip');
  if (!tip) return;
  vinsTipPut(tip, t.dataset.tip, x, y);
  const svg = t.closest('svg'), xh = svg && svg.querySelector('.vins-xh');
  if (xh && t.dataset.x) { xh.setAttribute('x1', t.dataset.x); xh.setAttribute('x2', t.dataset.x); xh.setAttribute('visibility', 'visible'); }
}
function vinsTipHide() {
  const tip = $('vinsTip');
  if (tip) tip.hidden = true;
  document.querySelectorAll('#vinsPane .vins-xh').forEach(l => l.setAttribute('visibility', 'hidden'));
}
/* ---------- ✨ Ask AI: one question, on a click ---------- */
async function vinsAskAi() {
  const F = VS.factsNow;
  if (!F || VS.aiBusy) return;
  VS.aiBusy = F.key;
  vinsDraw();
  const ans = await vinsAiAsk(VS.brand, F.facts);
  let got;
  if (ans && ans.ok && Array.isArray(ans.points) && ans.points.length) {
    const pts = ans.points.map(p => String(p || '').trim()).filter(Boolean).slice(0, 6);
    got = vinsNumsOk(pts.join('\n'), F.facts) ? { ok: true, points: pts, cached: !!ans.cached, costUsd: ans.costUsd, model: ans.model || '' } : { ok: false, error: 'The AI named a number that is not on the screen.' };
  } else got = { ok: false, error: (ans && ans.error) || 'The AI did not answer.' };
  if (ans && typeof AI !== 'undefined') { if (ans.monthUsd != null) AI.month = Number(ans.monthUsd) || 0; if (ans.limitUsd != null) AI.limit = Number(ans.limitUsd) || AI.limit; }
  VS.ai[F.key] = got;
  VS.aiOwn = false;
  VS.aiBusy = '';
  vinsDraw();
}

/* ==================================================================================================================
 * THE FILES: Download CSV (Where sales will be lost, every row), Download Excel (the choices on screen, every row)
 * ================================================================================================================== */
function vinsNowEnv() {
  const D = VS.D, ctx = D ? vinsCtx(D, vinsState()) : null;
  return ctx && ctx.G ? { D, ctx, E: vinsEnv(D, ctx) } : null;
}
function vinsCsv() {
  const N = vinsNowEnv();
  if (!N) return '';
  const { D, ctx, E } = N, item = VS.group === 'item', it = r => D.items[r.key];
  const cols = (item ? [['SKU', 'text', r => it(r).sku], ['ASIN', 'text', r => (it(r).noAsin ? '' : it(r).asin)], ['Brand', 'text', r => VINS_BRAND[it(r).b]]] : []).concat(VINS_FC_COLS(D, E, VS.group).map(c => [c.h, c.xt || 'num', c.x || c.v]));
  return pkCsvSave(['Sellora', 'Stock-forecast', vinsBrandWord(VS.brand).replace(/\W+/g, '-'), ctx.w.X.yest].join('_') + '.csv', cols, vinsFcRows(E));
}
function vinsExportSpec() {
  const N = vinsNowEnv();
  if (!N) return null;
  const { D, ctx, E } = N, w = ctx.w, m = VS.met, both = VS.brand === 'ALL', pct = v => (vinsOk(v) ? Math.round(v * 10000) / 100 : null), money = ['s', 'as', 'sp', 'org'].includes(m), ty = VINS_IS_RATIO(m) ? 'pct' : money ? 'money' : 'num', val = v => (VINS_IS_RATIO(m) ? pct(v) : v);
  const cols = (first, dim) => [[first, 'text', r => E.name(dim, r.key)], [vinsMetName(m), ty, r => val(r.v)], ['Compared', ty, r => val(r.was)], ['Change %', 'pct', r => pct(r.ch)], ['Share %', 'pct', r => pct(r.share)], ['Rank', 'int', r => r.rank], ['Sales', 'money', r => r.s], ['Units', 'int', r => r.u],
    ['Ad sales', 'money', r => r.as], ['Ad spend', 'money', r => r.sp], ['ACoS %', 'pct', r => pct(r.acos)], ['TACoS %', 'pct', r => pct(r.tacos)], ['Sessions', 'int', r => r.ss], ['Conversion %', 'pct', r => pct(r.cvr)], ['Stock', 'int', r => r.q]];
  const rows = dim => vinsTab(D, ctx, VINS_KEYS[dim], m, { withStock: true }), it = r => D.items[r.key];
  const sheets = [['Colours', 'color'], ['Sizes', 'size'], ['Categories', 'cat'], ['Sub-categories', 'sub'], ['Parents', 'par']].map(([t, dim]) => pkSheet(t, cols(VINS_DIM[dim], dim), rows(dim)));
  sheets.push(pkSheet('Products', [...pkProdCols(r => ({ asin: it(r).noAsin ? '' : it(r).asin, sku: it(r).sku, brand: it(r).b, title: vinsName(it(r)) })), ['Brand', 'text', r => VINS_BRAND[it(r).b]], ['Colour', 'text', r => it(r).color], ['Size', 'text', r => it(r).size], ['Category', 'text', r => it(r).cat], ...cols('Product', 'item').slice(1)], rows('item')),
    pkSheet('Forecast', [['SKU', 'text', r => it(r).sku]].concat(VINS_FC_COLS(D, E, 'item').map(c => [c.h, c.xt || 'num', c.x || c.v])), E.fc.rows.slice().sort((a, b) => b.lostS - a.lostS)),
    pkSheet('Actions', [['Action', 'text', x => x.label], ['Product or colour', 'text', x => x.name], ['Detail', 'text', x => x.text]], vinsCards(D, vinsState()).flatMap(c => c.items.map(x => ({ label: c.label, name: x.name, text: x.text })))));
  return { page: 'Variation Insights', brand: vinsBrandWord(VS.brand), from: w.days[0], to: w.days[1], winNote: w.none ? 'no comparison' : vinsBasis(w),
    sources: VINS_CACHES.map(([n, l]) => [l, (VINS.L.c[n] || {}).at || '']).concat([['Sales Dashboard', typeof SD !== 'undefined' ? SD.at : '']]),
    filters: VINS_FILTERS.map(k => [VINS_FNAME[k], k === 'par' && VS.par ? vinsKeyName(D, 'par', VS.par, both) : VS[k]]).concat([['Find colour', VS.find], ['List', VS.list ? VS.list.label : '']]),
    totals: [['Total sales', E.now.s, 'money'], ['Orders', E.now.o, 'int'], ['Ad sales', E.now.as, 'money'], ['Ad spend', E.now.sp, 'money']].filter(x => x[1] != null), sheets, note: 'Read live from Sellora\'s backend; nothing on this screen is saved.' };
}
