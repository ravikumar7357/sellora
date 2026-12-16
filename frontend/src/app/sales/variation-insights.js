/* ================= SALES · 1 · OVERVIEW · VARIATION INSIGHTS: what to do about colours, sizes and stock =================
 * Screens: Variation Insights (ensureVins runs when the tab opens — core/nav.js). Sales → 1 · Overview, after Sales Dashboard;
 * comes with the Sales Dashboard right (TAB_INHERIT). Draws all of #vinsPane; styles: styles.css "VARIATION INSIGHTS".
 * Does: leads with what to do — 4–6 action cards (Restock, Cap ads, Ad money wasted, Shrinking, Dead stock, Growing, Add a size),
 * each with the number behind it; a click opens the view filtered to it. Then ✨ Insights (Sellora's own points; Claude's only on
 * a click, its price shown first), and seven views — Overview, Colours, Sizes, Categories, Products, Stock, Period table — one idea
 * per chart, a takeaway under each, numbers on hover, a click filters everything. The headline is Sales Dashboard's total for the
 * same brand and period, with the per-product split and any gap shown. Reads only (sales/variation-data.js); the sums are
 * sales/variation-calc.js (tested on its own: tests/sellora-variation-insights-test.js).
 * Main functions: ensureVins, vinsDraw, vinsCtl (every click), vinsExportSpec. */

PK_PAGES.vins = {
  t: 'Variation Insights', q: 'Which colours, sizes and products need action now?',
  how: 'Every figure is read live from Sellora\'s backend and kept only while the page is open: the catalogue (colour, size and '
    + 'sub-category per SKU), the nightly weekly caches (sales, Sponsored Products ads, sessions), the last 45 days per product and '
    + 'the saved stock. Month and Quarter add the Orders workbooks (as Sales Analysis reads them) and one Amazon ad report per whole '
    + 'month Amazon still keeps (about 95 days). The window is the last COMPLETE week, month or quarter (Sunday to Saturday, US '
    + 'Pacific), against the one before or the same one last year. The headline is Sales Dashboard\'s own total for the same brand '
    + 'and days; the products are added up under it and any part not split by product is shown. The cards: Restock — sells '
    + VINS_CFG.restockMinL30 + '+ a month, under ' + VINS_CFG.restockCoverDays + ' days of stock at the last 30 days\' pace. Cap ads — under '
    + VINS_CFG.capCoverDays + ' days of stock with $' + VINS_CFG.capMinSpend4w + '+ of ads in the last 4 weeks. Ad money wasted — a colour '
    + 'taking at least ' + VINS_CFG.wasteRatio + '× its share of sales in ad spend (and 5+ points more). Growing / Shrinking — a colour up or '
    + 'down ' + Math.round(VINS_CFG.movePct * 100) + '% or more, selling at least $' + VINS_CFG.moveMinSales30.toLocaleString('en-US') + ' a month. Dead stock — '
    + VINS_CFG.deadMinUnits + '+ units with no sale in 30 days, or over a year of stock. Add a size — a size that is '
    + Math.round(VINS_CFG.sizeTopShare * 100) + '%+ of a category\'s last 13 weeks in ' + VINS_CFG.sizeMinColours + '+ colours, missing in a colour '
    + 'that is ' + Math.round(VINS_CFG.sizeColourShare * 100) + '%+ of it (and not in the catalogue). ✨ Ask AI sends only the findings on screen '
    + '(never product data) and is refused if Claude names a number that is not on screen.',
  soon: [],
};

const VINS_TABS = [['overview', 'Overview'], ['colours', 'Colours'], ['sizes', 'Sizes'], ['cats', 'Categories'], ['products', 'Products'], ['stock', 'Stock'], ['table', 'Period table']];
const VINS_TONE = { restock: 'act', cap: 'bad', waste: 'bad', shrink: 'act', dead: 'act', grow: 'good', size: 'info' };
const VINS_ICON = { restock: '📦', cap: '⏸', waste: '💸', shrink: '↘', dead: '🧊', grow: '↗', size: '➕' };
const VINS_BY = [['total', 'Total'], ['color', 'Colour'], ['fam', 'Colour family'], ['size', 'Size'], ['cat', 'Category'], ['sub', 'Sub-category'], ['item', 'Product']];
const VINS_MEASURE = [['s', 'Sales', 'money'], ['u', 'Units', 'int'], ['sp', 'Ad spend', 'money'], ['as', 'Ad sales', 'money'], ['acos', 'ACoS', 'pct'],
  ['tacos', 'TACOS', 'pct'], ['ss', 'Sessions', 'int'], ['cvr', 'Conversion', 'pct'], ['aov', 'Average price', 'money2']];
const VINS_KEYFN = { total: () => 'Total', color: it => it.color, fam: it => it.fam, size: it => it.size, cat: it => it.cat, sub: it => it.sub, item: it => it.i };
const VINS_ROWS_MAX = 300;          // table rows drawn (the download has them all)
// The screen's state: brand · period · compare · view · filters · the card in focus · sorts · the AI's answers
let VS = { brand: '', gran: 'week', cmp: 'prev', tab: 'overview', cat: '', fam: '', size: '', color: '', list: null, card: '', more: '',
  heatCat: '', by: 'color', met: 's', sort: {}, D: null, Dver: -1, ver: 0, ai: {}, aiBusy: '', aiOwn: false, w: 0, drawn: false };

/* ---------- small helpers ---------- */
const vinsE = s => pkEsc(s);
const vinsTipAttr = html => ' data-tip="' + pkEsc(html) + '"';
const vinsFmt = (t, v) => (v == null || !vinsOk(v) ? '—' : t === 'money' ? vinsMoney(v) : t === 'money2' ? '$' + v.toFixed(2) : t === 'pct' ? vinsPct(v)
  : t === 'num' ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : vinsInt(v));
const vinsChgHtml = ch => (vinsOk(ch) ? `<small class="vins-ch ${ch >= 0 ? 'up' : 'dn'}">${vinsChg(ch)}</small>` : '');
const vinsBrandWord = b => (b === 'ALL' ? 'Ridhi + CPC' : VINS_BRAND[b] || b);
const vinsNice = v => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
const vinsItemName = (D, i) => { const it = D.items[i]; return it ? vinsName(it) + (VS.brand === 'ALL' && D.brands.length > 1 ? ' (' + VINS_BRAND[it.b] + ')' : '') : String(i); };

/* ==================================================================================================================
 * OPENING THE TAB
 * ================================================================================================================== */
function ensureVins() {
  const root = $('vinsPane');
  if (!root) return;
  if (!VS.brand) { const bs = vinsBrandsAllowed(); VS.brand = bs.length > 1 ? 'ALL' : bs[0] || 'SP'; }
  if (!root.dataset.wired) vinsWire(root);
  VINS.onData = vinsOnData;
  vinsDraw();
  if (!VINS.L) vinsLoad(false).then(() => { VS.ver++; if (VS.gran !== 'week') vinsLoadMonths(); vinsDraw(); });
  if (typeof aiStatusCheck === 'function') aiStatusCheck().then(() => vinsDraw(), () => {});
}
// Something new arrived (variation-data.js): the month walk's progress only redraws the progress line.
function vinsOnData(what) {
  const M = VINS.mon;
  if (what === 'mon' && M && !M.done && !M.err) { const el = $('vinsProg'); if (el) el.innerHTML = vinsProgHtml(); return; }
  if (what !== 'sd') VS.ver++;                       // Sales Dashboard's days feed only the headline: same model
  if (vinsVisible()) vinsDraw();
}
const vinsVisible = () => { const p = $('paneVins'); return !!p && !p.classList.contains('hide'); };

/* ==================================================================================================================
 * THE MODEL, rebuilt only when the figures change (a click redraws from the same model: well under a second)
 * ================================================================================================================== */
function vinsModel() {
  const L = VINS.L;
  if (!L) return null;
  if (VS.D && VS.Dver === VS.ver) return VS.D;
  VS.D = vinsBuild(vinsRawOf(L, VINS.mon));
  VS.Dver = VS.ver;
  return VS.D;
}
const vinsState = () => ({ brand: VS.brand, gran: VS.gran, cmp: VS.cmp, cat: VS.cat, fam: VS.fam, size: VS.size, color: VS.color, list: VS.list });

/* ==================================================================================================================
 * DRAWING: Header · Data line · Controls · Cards · ✨ Insights · Views · Data checks · Footer
 * ================================================================================================================== */
function vinsDraw() {
  const root = $('vinsPane');
  if (!root) return;
  const L = VINS.L, D = vinsModel();
  const busy = !!VINS.busy;
  root.classList.toggle('is-busy', busy && !!L);
  let html = '<div class="pk-head">' + pkHeader('vins') + '</div>';
  html += '<div id="vinsDl">' + vinsDataLineHtml() + '</div>';
  html += vinsControlsHtml(D);
  html += `<div id="vinsProg" class="vins-prog" role="status">${vinsProgHtml()}</div>`;
  if (!L || !D) {
    html += busy || !L ? vinsSkeleton() : pkEmpty('Nothing could be read: ' + (VINS.err || 'see the data line above.'));
  } else {
    const ctx = vinsCtx(D, vinsState());
    html += vinsChipsHtml(D);
    if (!ctx.G) {
      html += vinsWhyHtml(ctx);
    } else {
      if (ctx.w.why && !(VS.gran === 'week' && VS.cmp === 'yoy')) html += `<p class="vins-note-line">${vinsE(ctx.w.why)}</p>`;
      const head = vinsHeadline(Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), vinsSdOf(ctx.brands));
      const cards = vinsCards(D, vinsState());
      VS.cardsNow = cards;
      html += vinsKpisHtml(D, ctx, head);
      html += vinsCardsHtml(cards);
      html += vinsInsightsHtml(D, ctx, head, cards);
      html += vinsTabsHtml();
      ctx.head = head; // the trend's note says when its line (the products) is not Sales Dashboard's total
      html += `<div class="vins-view" id="vinsView">${vinsViewHtml(D, ctx)}</div>`;
      html += vinsChecksHtml(D, ctx, head);
    }
  }
  html += '<div class="pk-foot">' + pkFooter('vins') + '</div>';
  html += '<div class="vins-tip" id="vinsTip" role="tooltip" hidden></div>';
  root.innerHTML = html;
  VS.w = root.clientWidth;
  VS.drawn = true;
}
function vinsSkeleton() {
  return '<div class="vins-skel" aria-busy="true"><div class="vins-skel-row">' + '<i></i>'.repeat(4) + '</div><div class="vins-skel-row">'
    + '<i></i>'.repeat(5) + '</div><div class="vins-skel-big"></div><p class="muted">Reading the figures from Sellora\'s backend…</p></div>';
}
function vinsWhyHtml(ctx) {
  const w = ctx.w, mon = VS.gran !== 'week' && (!VINS.mon || !VINS.mon.done);
  return `<div class="card vins-why">${pkEmpty(mon ? (VINS.mon && VINS.mon.err ? 'The monthly orders could not be read: ' + VINS.mon.err + '. Refresh to try again, or pick Week.'
    : 'Month and Quarter need the monthly orders: reading them now (the line above shows how far). Week works meanwhile.') : w.why || 'No figures for this choice.')}</div>`;
}

/* ---------- the data line: every source with its time ---------- */
function vinsDataLineHtml() {
  const L = VINS.L, M = VINS.mon;
  if (!L) return pkDataLine([], { label: 'Data as of' });
  const src = [];
  const cat = L.brands.map(b => L.src['cat' + b]).filter(Boolean), catBad = cat.filter(x => x.err);
  src.push({ name: 'Catalogue', at: cat.length && !catBad.length ? L.at : '', bad: catBad.length === cat.length, note: catBad.map(x => x.err).join(' · ') });
  VINS_CACHES.forEach(([name, label]) => { const c = L.c[name] || {}; src.push({ name: label, at: c.at || '', bad: !!c.err && !c.d, note: c.err && !c.d ? c.err : '' }); });
  const st = L.brands.map(b => [b, L.src['stock' + b]]).filter(x => x[1]);
  const stAt = st.map(x => x[1].at).filter(Boolean).sort()[0] || '';
  src.push({ name: 'Stock', at: stAt, oldH: 36, none: !L.stockOk, txt: L.stockOk ? '' : 'not read',
    note: st.map(([b, s]) => VINS_BRAND[b] + ': ' + (s.err ? s.err : (s.fresh ? 'fresh from Amazon ' : 'saved ') + pkWhen(s.at))).join(' · ') });
  src.push({ name: 'Sales Dashboard', at: typeof SD !== 'undefined' && SD.at ? SD.at : '', txt: typeof SD !== 'undefined' && SD.at ? '' : 'not loaded',
    note: 'The headline. Sales Dashboard tops the last days up live and lays Seller Central\'s own day totals over the workbooks.' });
  if (M && M.done) src.push({ name: 'Monthly orders', at: M.at, note: M.brands.map(b => VINS_BRAND[b] + ' ' + vinsInt(M.last[b]) + ' rows').join(' · ') });
  return pkDataLine(src, { label: 'Data as of', more: `<p>Read ${pkWhen(L.at)} in ${(L.ms / 1000).toFixed(1)} s. Nothing on this screen is saved: Refresh reads everything again.</p>` });
}

/* ---------- the controls: brand · period · compare · category · family · Refresh · Download Excel ---------- */
function vinsControlsHtml(D) {
  const bs = vinsBrandsAllowed(), seg = (attr, list, cur, dis) => `<div class="sd-toggle" role="group">${list.map(([k, t, tip]) => {
    const off = dis && dis[k];
    return `<button type="button" data-${attr}="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}"${off ? ' disabled aria-disabled="true"' : ''}${tip || off ? ` title="${vinsE(off || tip)}"` : ''}>${t}</button>`;
  }).join('')}</div>`;
  const brands = bs.length > 1 ? [['ALL', 'Ridhi + CPC'], ['SP', 'Ridhi'], ['CPC', 'CPC']] : bs.map(b => [b, VINS_BRAND[b]]);
  const weekWhy = 'Week vs last year needs a year of weekly figures, and Sellora keeps 26 weeks. Pick Month or Quarter to compare with last year.';
  const opts = (list, cur, all) => `<option value="">${all}</option>` + list.map(x => `<option value="${vinsE(x)}"${x === cur ? ' selected' : ''}>${vinsE(x)}</option>`).join('');
  const cats = D ? [...new Set(D.items.map(it => it.cat))].filter(c => c !== 'Unknown').sort() : [];
  const fams = D ? [...new Set(D.items.map(it => it.fam))].sort() : [];
  return '<div class="toolbar sa-gap-12 sa-sd-head pk-controls vins-ctl">'
    + seg('vb', brands, VS.brand)
    + seg('vg', [['week', 'Week', 'Sunday to Saturday, the last complete one'], ['month', 'Month', 'The last complete month'], ['quarter', 'Quarter', 'The last complete quarter']], VS.gran)
    + seg('vc', [['prev', 'vs previous'], ['yoy', 'vs last year']], VS.cmp, { yoy: VS.gran === 'week' ? weekWhy : '' })
    + (VS.gran === 'week' ? '<span class="vins-note" title="' + vinsE(weekWhy) + '">vs last year: Month or Quarter only (26 weeks kept)</span>' : '')
    + `<select data-vsel="cat" title="Category" aria-label="Category">${opts(cats, VS.cat, 'All categories')}</select>`
    + `<select data-vsel="fam" title="Colour family" aria-label="Colour family">${opts(fams, VS.fam, 'All colour families')}</select>`
    + '<span class="vins-sp"></span>'
    + `<button type="button" class="ghost sa-btn-sm" data-vact="refresh"${VINS.busy ? ' disabled' : ''} title="Read every figure again from the backend">${VINS.busy ? 'Reading…' : 'Refresh'}</button>`
    + pkExportBtn('vins', vinsExportSpec)
    + '</div>';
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
/* ---------- the filters in force, each with ✕ ---------- */
function vinsChipsHtml(D) {
  const chips = [];
  if (VS.cat) chips.push(['cat', 'Category: ' + VS.cat]);
  if (VS.fam) chips.push(['fam', 'Family: ' + VS.fam]);
  if (VS.color) chips.push(['color', 'Colour: ' + VS.color]);
  if (VS.size) chips.push(['size', 'Size: ' + VS.size]);
  if (VS.list) chips.push(['list', VS.list.label + ' (' + VS.list.ids.length + ')']);
  if (!chips.length) return '';
  return '<div class="vins-chips" role="group" aria-label="Filters">' + chips.map(([k, t]) => `<button type="button" class="vins-chip" data-vclear="${k}" title="Remove this filter">${vinsE(t)} <span aria-hidden="true">✕</span></button>`).join('')
    + '<button type="button" class="vins-chip vins-chip-all" data-vclear="all">Clear all</button></div>';
}

/* ---------- the headline: Sales Dashboard's total, the split under it, ads, stock ---------- */
function vinsKpisHtml(D, ctx, head) {
  const w = ctx.w, word = vinsCmpWord(w);
  const split = vinsRows(D, ctx, () => 'ALL')[0] || { s: 0, u: 0, sP: null, uP: null, sp: null, as: null };
  const all = vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), () => 'ALL')[0] || { s: 0, u: 0, sp: null, as: null, sP: null };
  const filtered = !!(VS.cat || VS.fam || VS.color || VS.size || VS.list);
  const sdCh = head.sales != null && head.salesP != null ? vinsChange(head.sales, head.salesP) : vinsChange(all.s, all.sP);
  const sdChU = head.units != null && head.unitsP != null ? vinsChange(head.units, head.unitsP) : vinsChange(all.u, all.uP);
  let sub;
  if (head.sales == null) {
    sub = head.sd ? `<span class="ui-badge is-warn">Sales Dashboard is missing ${head.missing} day${head.missing === 1 ? '' : 's'} of this window</span> the products add up to ${vinsMoney(head.split)}`
      : '<span class="ui-badge is-info">Sales Dashboard is loading</span> the products add up to ' + vinsMoney(head.split);
  } else if (head.ok) {
    sub = `<span class="ui-badge is-ok">Matches Sales Dashboard</span> the products add up to ${vinsMoney(head.split)}${Math.abs(head.gap) >= 1 ? ' (' + vinsMoney(head.gap) + ' apart)' : ''}`;
  } else {
    sub = `<span class="ui-badge is-warn">${vinsMoney(Math.abs(head.gap))} (${vinsPct(Math.abs(head.gapPct))}) ${head.gap > 0 ? 'not split by product' : 'more in the products'}</span> `
      + 'the products add up to ' + vinsMoney(head.split) + ' — see Data checks';
  }
  const tile = (label, val, ch, s, cls) => `<div class="vins-kpi${cls ? ' ' + cls : ''}"><span class="vins-kpi-l">${label}</span><b class="vins-kpi-v">${val}</b>`
    + (ch != null ? `<span class="vins-kpi-c">${vinsChgHtml(ch)} ${vinsE(word)}</span>` : '') + (s ? `<small class="vins-kpi-s">${s}</small>` : '') + '</div>';
  const adOk = !!ctx.K.ad[w.last];
  const tacos = adOk ? vinsRatio(all.sp, head.sales != null ? head.sales : all.s) : null;
  const stk = D.hasStock ? vinsStockBy(D, ctx.mask, () => 'ALL').get('ALL') : null;
  const out = [
    tile('Sales · ' + vinsE(w.label), head.sales != null ? vinsMoney(head.sales) : vinsMoney(head.split), sdCh, sub, 'vins-kpi-main'),
    tile('Units', vinsInt(head.units != null ? head.units : head.splitU), sdChU, head.units != null ? 'Sales Dashboard\'s units; the products: ' + vinsInt(head.splitU) : 'the products\' units'),
    tile('Ad spend', adOk ? vinsMoney(all.sp) : '—', null, adOk ? 'TACOS ' + vinsPct(tacos) + ' · ACoS ' + vinsPct(vinsRatio(all.sp, all.as)) + ' (Sponsored Products)' : 'No ad figures for ' + vinsE(w.label)),
    tile('Stock', stk ? vinsInt(stk.q) + ' units' : '—', null, stk ? (vinsOk(stk.cover) || stk.cover === Infinity ? vinsDaysTxt(stk.cover) + ' at the last 30 days\' pace' : 'pace not known') : 'not read'),
  ];
  if (filtered) out.push(tile('In view (filters)', vinsMoney(split.s), vinsChange(split.s, split.sP), vinsPct(vinsRatio(split.s, all.s)) + ' of the brand\'s product sales'));
  return `<div class="vins-kpis">${out.join('')}</div>`;
}

/* ---------- the action cards: 4–6, most urgent first; a click opens the view filtered to it ---------- */
function vinsCardsHtml(cards) {
  if (!cards.length) return '<div class="vins-cards-none card"><b>Nothing needs action for this choice.</b> <span class="muted">No product is short of stock, no colour wastes ad money and none moved 20% or more.</span></div>';
  const shown = cards.slice(0, VINS_CFG.cardsMax);
  let html = `<div class="vins-cards" style="--vins-cn:${shown.length === 6 ? 3 : shown.length}" role="group" aria-label="What to do">` + shown.map(c => {
    const n = c.items.length, on = VS.card === c.kind;
    return `<div class="vins-card vins-${VINS_TONE[c.kind]}${on ? ' on' : ''}">`
      + `<button type="button" class="vins-card-main" data-vcard="${c.kind}" aria-pressed="${on}" title="${vinsE(c.text)}. Click: show it in ${vinsE(vinsTabName(c.focus.tab))}.">`
      + `<span class="vins-card-l"><span aria-hidden="true">${VINS_ICON[c.kind]}</span> ${vinsE(c.label)}</span>`
      + `<b class="vins-card-h">${vinsE(c.head)}</b><span class="vins-card-n">${vinsE(c.num)}</span></button>`
      + (n > 1 ? `<button type="button" class="vins-card-more" data-vmore="${c.kind}" aria-expanded="${VS.more === c.kind}">+${n - 1} more</button>` : '')
      + '</div>';
  }).join('') + '</div>';
  if (cards.length > shown.length) html += `<p class="vins-small muted">Also: ${cards.slice(shown.length).map(c => `<button type="button" class="vins-link" data-vcard="${c.kind}" title="${vinsE(c.text)}">${vinsE(c.label)} · ${vinsE(c.head)}</button>`).join(' · ')}</p>`;
  const open = cards.find(c => c.kind === VS.more);
  if (open) {
    html += `<div class="card vins-more"><div class="vins-more-h"><b>${vinsE(open.label)} · ${open.items.length}</b><button type="button" class="ghost sa-btn-sm" data-vcard="${open.kind}">Show them in ${vinsE(vinsTabName(open.focus.tab))}</button>`
      + `<button type="button" class="ghost sa-btn-sm" data-vmore="" aria-label="Close">✕</button></div><ol>`
      + open.items.slice(0, 40).map(x => `<li><b>${vinsE(x.name)}</b> <span class="muted">${vinsE(x.text)}</span></li>`).join('')
      + (open.items.length > 40 ? `<li class="muted">…and ${open.items.length - 40} more (Download Excel lists them all)</li>` : '') + '</ol></div>';
  }
  return html;
}
const vinsTabName = t => (VINS_TABS.find(x => x[0] === t) || ['', t])[1];

/* ---------- ✨ Insights: Sellora's own points always; Claude's on a click (the price first) ---------- */
function vinsMix(D, ctx) {
  const all = Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) });
  const tot = vinsRows(D, all, () => 'ALL')[0], lines = [];
  const top = (keyFn, word) => { const r = vinsRows(D, all, keyFn).filter(x => x.key !== 'Unknown')[0]; if (r && vinsOk(r.share)) lines.push(r.key + ' is the biggest ' + word + ': ' + vinsPct(r.share) + ' of sales'); };
  top(it => it.color, 'colour'); top(it => it.size, 'size'); top(it => it.cat, 'category');
  const adOk = tot && tot.sp != null;
  return { adSpend: adOk ? tot.sp : null, tacos: adOk ? vinsRatio(tot.sp, tot.s) : null, acos: adOk ? vinsRatio(tot.sp, tot.as) : null, lines };
}
function vinsInsightsHtml(D, ctx, head, cards) {
  const own = vinsPoints(ctx, head, cards), mix = vinsMix(D, ctx);
  if (!own.length) own.push(...mix.lines.map(x => x + '.'));
  if (!own.length) own.push('Nothing stands out for ' + ctx.w.label + '.');
  const facts = vinsFacts(Object.assign({}, ctx, { S: vinsState() }), head, cards, mix), key = JSON.stringify([VS.brand, facts]);
  VS.factsNow = { key, facts };
  const got = VS.ai[key], on = typeof aiOn === 'function' && aiOn();
  const showAi = got && got.ok && !VS.aiOwn;
  const pts = showAi ? got.points : own;
  let foot = '';
  if (got && got.ok) {
    foot = `<span>${showAi ? 'Written by Claude from the findings on this screen' : 'Sellora\'s own points'}${got.cached ? ' · asked before: free' : got.costUsd != null ? ' · cost $' + (+got.costUsd < 0.01 ? (+got.costUsd).toFixed(3) : (+got.costUsd).toFixed(2)) : ''}</span>`
      + `<button type="button" class="vins-link" data-vact="aiswap">${showAi ? 'Show Sellora\'s own points' : 'Show Claude\'s points'}</button>`;
  } else if (got && got.error) foot = `<span class="vins-bad">${vinsE(got.error)}</span> <span>Sellora's own points are shown.</span>`;
  else foot = `<span>Sellora's own points, from the cards and the headline.${on ? '' : ' AI is not set up on this backend: these work without it.'}</span>`;
  const used = typeof aiUsedLine === 'function' ? aiUsedLine() : '';
  const cost = on ? vinsCostTxt(vinsAiCost(facts, typeof AI !== 'undefined' ? AI.price : null)) : '';
  const btn = on && !(got && got.ok) ? `<button type="button" class="vins-ai-btn" data-vact="ai"${VS.aiBusy === key ? ' disabled' : ''} title="Sends only the findings listed here (never product data). Claude writes 3–6 points; a number not on screen is refused.">`
    + (VS.aiBusy === key ? 'Asking Claude…' : `✨ Ask AI · ${vinsE(cost)}`) + '</button>' : '';
  return `<section class="card vins-ins" aria-label="Insights"><div class="vins-ins-h"><h3 class="ui-card-title">✨ Insights <small class="muted">${vinsE(ctx.w.label)} ${vinsE(vinsCmpWord(ctx.w))}</small></h3>${btn}</div>`
    + `<ul class="vins-pts">${pts.map(p => `<li>${vinsE(p)}</li>`).join('')}</ul><div class="vins-ins-f">${foot}${used ? `<span class="muted">${vinsE(used)}</span>` : ''}</div></section>`;
}
async function vinsAskAi() {
  const F = VS.factsNow;
  if (!F || VS.aiBusy) return;
  VS.aiBusy = F.key;
  vinsDraw();
  const ans = await vinsAiAsk(VS.brand, F.facts);
  let got;
  if (ans && ans.ok && Array.isArray(ans.points) && ans.points.length) {
    const pts = ans.points.map(p => String(p || '').trim()).filter(Boolean).slice(0, 6);
    got = vinsNumsOk(pts.join('\n'), F.facts) ? { ok: true, points: pts, cached: !!ans.cached, costUsd: ans.costUsd, model: ans.model || '' }
      : { ok: false, error: 'The AI named a number that is not on the screen.' };
  } else got = { ok: false, error: (ans && ans.error) || 'The AI did not answer.' };
  if (ans && typeof AI !== 'undefined') { if (ans.monthUsd != null) AI.month = Number(ans.monthUsd) || 0; if (ans.limitUsd != null) AI.limit = Number(ans.limitUsd) || AI.limit; }
  VS.ai[F.key] = got;
  VS.aiOwn = false;
  VS.aiBusy = '';
  vinsDraw();
}

/* ---------- the views ---------- */
function vinsTabsHtml() {
  return '<div class="vins-tabs" role="tablist">' + VINS_TABS.map(([k, t]) => `<button type="button" role="tab" data-vtab="${k}" class="${VS.tab === k ? 'on' : ''}" aria-selected="${VS.tab === k}">${t}</button>`).join('') + '</div>';
}
function vinsViewHtml(D, ctx) {
  switch (VS.tab) {
    case 'colours': return vinsColoursHtml(D, ctx);
    case 'sizes': return vinsSizesHtml(D, ctx);
    case 'cats': return vinsCatsHtml(D, ctx);
    case 'products': return vinsProductsHtml(D, ctx);
    case 'stock': return vinsStockHtml(D, ctx);
    case 'table': return vinsPeriodHtml(D, ctx);
    default: return vinsOverviewHtml(D, ctx);
  }
}
const vinsChart = (title, body, take, o) => `<section class="card vins-chart${o && o.wide ? ' vins-wide' : ''}"><div class="vins-ch-h"><h3 class="ui-card-title">${title}</h3>${(o && o.side) || ''}</div>${body}`
  + (take ? `<p class="vins-take">${take}</p>` : '') + '</section>';

/* Ranked bars, one hue (a swatch dot carries the colour's identity); a click filters. rows: [{ key, label, val, txt, ch, sw, f, tip, on }] */
function vinsBars(rows, o) {
  o = o || {};
  if (!rows.length) return pkEmpty(o.empty || 'Nothing sold in this window.');
  const max = Math.max(...rows.map(r => r.val || 0)) || 1;
  return '<div class="vins-bars">' + rows.map(r => `<button type="button" class="vins-bar${r.on ? ' on' : ''}"${r.f ? ` data-f="${vinsE(r.f)}"` : ''}${vinsTipAttr(r.tip)} aria-label="${vinsE(r.label + ': ' + r.txt)}">`
    + `<span class="vins-bl">${r.sw ? `<i class="vins-sw" style="background:${vinsE(r.sw)}"></i>` : ''}<span>${vinsE(r.label)}</span></span>`
    + `<span class="vins-bt"><i style="width:${Math.max(0.5, (r.val || 0) / max * 100).toFixed(1)}%"></i></span>`
    + `<span class="vins-bv">${vinsE(r.txt)}${vinsOk(r.ch) && Math.abs(r.ch) >= 0.0005 ? vinsChgHtml(r.ch) : ''}</span></button>`).join('') + '</div>';
}
function vinsRowTip(r, label, w, D) {
  const parts = [`<b>${vinsE(label)}</b>`, `Sales ${vinsMoney(r.s)}${vinsOk(r.share) ? ' · ' + vinsPct(r.share) + ' of sales' : ''}`];
  if (r.sP != null) parts.push(`${vinsE(w.prevLabel)}: ${vinsMoney(r.sP)}${vinsOk(r.ch) ? ' (' + vinsChg(r.ch) + ')' : ''}`);
  parts.push('Units ' + vinsInt(r.u));
  if (r.sp != null) parts.push(`Ad spend ${vinsMoney(r.sp)} · ACoS ${vinsPct(r.acos)} · TACOS ${vinsPct(r.tacos)}`);
  if (r.q != null) parts.push(`Stock ${vinsInt(r.q)} · ${vinsDaysTxt(r.cover)}`);
  return parts.join('<br>');
}
const vinsBarRows = (rows, w, D, kind, labelFn) => rows.map(r => {
  const label = labelFn ? labelFn(r.key) : String(r.key);
  return { key: r.key, label, val: r.s, txt: vinsMoney(r.s), ch: r.ch, sw: kind === 'color' ? vinsSwatch(r.key) : kind === 'fam' ? VINS_FAMILY_HEX[r.key] || '' : '',
    f: kind ? kind + '|' + r.key : '', tip: vinsRowTip(r, label, w, D), on: VS[kind] === r.key };
});
function vinsTake(rows, word, w) {
  const r = rows.find(x => x.key !== 'Unknown');
  if (!r) return '';
  let t = `<b>${vinsE(r.key)}</b> is the biggest ${word}: ${vinsPct(r.share)} of sales`;
  if (vinsOk(r.ch)) t += `, ${vinsChg(r.ch)} ${vinsE(vinsCmpWord(w))}`;
  const mover = rows.filter(x => x.key !== 'Unknown' && vinsOk(x.d) && x !== r).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (mover && Math.abs(mover.d) >= 1) t += `. Biggest move: <b>${vinsE(mover.key)}</b> ${mover.d >= 0 ? '+' : '−'}${vinsMoney(Math.abs(mover.d)).replace('−', '')}`;
  return t + '.';
}

/* The trend: one line (the brand's sales per period, with the filters), the window shaded, a crosshair tip on every period. */
function vinsTrendHtml(D, ctx) {
  const G = ctx.G, K = ctx.K, w = ctx.w, g = vinsGroup(D, G, ctx.mask, () => 'ALL').get('ALL');
  if (!g) return pkEmpty('Nothing sold for this choice.');
  const n = G.keys.length, Wd = Math.max(300, (VS.w || 900) - 40), H = 210, ml = 54, mr = 14, mt = 12, mb = 28;
  const iw = Wd - ml - mr, ih = H - mt - mb, step = n > 1 ? iw / (n - 1) : iw;
  const vals = Array.from(g.s), top = vinsNice(Math.max(...vals) * 1.08 || 1);
  const x = p => ml + (n > 1 ? p * step : iw / 2), y = v => mt + ih - (v / top) * ih;
  let svg = `<svg viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" role="img" aria-label="Sales per ${G.gran}">`;
  for (let t = 0; t <= 4; t++) { const v = top * t / 4, yy = y(v).toFixed(1); svg += `<line class="vins-gl" x1="${ml}" x2="${Wd - mr}" y1="${yy}" y2="${yy}"/><text x="${ml - 6}" y="${(+yy + 3.5).toFixed(1)}" text-anchor="end">${vinsMoneyShort(v)}</text>`; }
  const half = n > 1 ? step / 2 : iw / 2;
  if (w.last >= 0) svg += `<rect class="vins-band" x="${(x(w.last) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}"/>`;
  if (w.prev >= 0) svg += `<rect class="vins-band2" x="${(x(w.prev) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}"/>`;
  let d = '', dt = '';
  for (let p = 0; p < n; p++) {
    const pt = `${x(p).toFixed(1)},${y(vals[p]).toFixed(1)}`;
    if (!G.thin[p]) d += (d ? 'L' : 'M') + pt;
    else if (p > 0) dt += `M${x(p - 1).toFixed(1)},${y(vals[p - 1]).toFixed(1)}L${pt}`;
  }
  svg += `<path class="vins-ln" d="${d}"/>` + (dt ? `<path class="vins-ln vins-ln-thin" d="${dt}"/>` : '');
  [w.last, w.prev].forEach(p => { if (p >= 0) svg += `<circle class="vins-dot" cx="${x(p).toFixed(1)}" cy="${y(vals[p]).toFixed(1)}" r="4"/>`; });
  for (let p = 0; p < n; p++) if (G.thin[p]) svg += `<circle class="vins-dot-thin" cx="${x(p).toFixed(1)}" cy="${y(vals[p]).toFixed(1)}" r="3.5"/>`;
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(iw / 64))));
  for (let p = 0; p < n; p++) if (p % every === 0 || p === w.last) svg += `<text x="${x(p).toFixed(1)}" y="${H - 8}" text-anchor="middle"${p === w.last ? ' class="vins-xl-on"' : ''}>${vinsE(vinsShort(G.gran, G.keys[p]))}</text>`;
  svg += `<line class="vins-xh" x1="0" x2="0" y1="${mt}" y2="${mt + ih}" visibility="hidden"/>`;
  for (let p = 0; p < n; p++) {
    const tip = [`<b>${vinsE(vinsLabel(G.gran, G.keys[p], true))}${G.thin[p] ? ' (so far)' : ''}</b>`, 'Sales ' + vinsMoney(vals[p]), 'Units ' + vinsInt(g.u[p])];
    const sp = vinsVal(g, 'sp', p, K); if (sp != null) tip.push('Ad spend ' + vinsMoney(sp) + ' · TACOS ' + vinsPct(vinsVal(g, 'tacos', p, K)));
    const ss = vinsVal(g, 'ss', p, K); if (ss != null) tip.push('Sessions ' + vinsInt(ss) + ' · conversion ' + vinsPct(vinsVal(g, 'cvr', p, K)));
    svg += `<rect class="vins-hit" x="${(x(p) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}" data-x="${x(p).toFixed(1)}"${vinsTipAttr(tip.join('<br>'))}/>`;
  }
  svg += '</svg>';
  const now = vals[w.last], was = w.prev >= 0 ? vals[w.prev] : null, ch = vinsChange(now, was);
  const filtered = VS.cat || VS.fam || VS.color || VS.size || VS.list, hd = ctx.head;
  const apart = !filtered && hd && hd.sales != null && Math.abs(hd.gap) >= 1;
  const lead = apart ? `The products add up to <b>${vinsMoney(now)}</b> in ${vinsE(w.label)} (Sales Dashboard: ${vinsMoney(hd.sales)}, see Data checks)` : `${vinsE(w.label)}: <b>${vinsMoney(now)}</b>`;
  const take = `${lead}${vinsOk(ch) ? `, ${vinsChg(ch)} ${vinsE(vinsCmpWord(w))} (${vinsMoney(was)})` : ''}. The shaded ${G.gran} is the window${w.prev >= 0 ? ', the lighter one what it is compared with' : ''}; a dashed end is the ${G.gran} still running.`;
  return vinsChart('Sales per ' + G.gran + (filtered ? ' <small class="muted">(filtered)</small>' : ''), `<div class="vins-plot">${svg}</div>`, take, { wide: true });
}
/* Share of sales against share of ad spend, per colour: two dots on one 0–100% line (never two axes). */
function vinsShareSpendHtml(D, ctx, rows, limit, o) {
  const w = ctx.w;
  if (!ctx.K.ad[w.last]) return vinsChart('Share of sales vs share of ad spend', pkEmpty('No ad figures for ' + w.label + (w.gran === 'week' ? ': the weekly ad figures cover about 13 weeks.' : ': Amazon keeps about 95 days of ad reports.')), '');
  const rs = rows.filter(r => r.key !== 'Unknown' && ((r.sp || 0) > 0 || (r.s || 0) > 0)).sort((a, b) => Math.max(b.spshare || 0, b.share || 0) - Math.max(a.spshare || 0, a.share || 0)).slice(0, limit || 10);
  if (!rs.length) return vinsChart('Share of sales vs share of ad spend', pkEmpty('No colour sold or spent in this window.'), '');
  const top = Math.min(1, vinsNice(Math.max(...rs.map(r => Math.max(r.spshare || 0, r.share || 0))) * 100) / 100);
  const pos = v => ((v || 0) / top * 100).toFixed(1);
  const body = '<div class="vins-legend"><span><i class="vins-k-s"></i>Share of sales</span><span><i class="vins-k-a"></i>Share of ad spend</span><span class="muted">scale 0–' + vinsPct(top) + '</span></div><div class="vins-bars">'
    + rs.map(r => {
      const a = Math.min(+pos(r.share), +pos(r.spshare)), b = Math.max(+pos(r.share), +pos(r.spshare)), bad = (r.spshare || 0) >= VINS_CFG.wasteRatio * (r.share || 0) && (r.spshare || 0) - (r.share || 0) >= VINS_CFG.wastePts;
      const tip = `<b>${vinsE(r.key)}</b><br>${vinsPct(r.share)} of sales (${vinsMoney(r.s)})<br>${vinsPct(r.spshare)} of ad spend (${vinsMoney(r.sp)})<br>ACoS ${vinsPct(r.acos)} · TACOS ${vinsPct(r.tacos)}`;
      return `<button type="button" class="vins-bar vins-db${VS.color === r.key ? ' on' : ''}" data-f="${vinsE('color|' + r.key)}"${vinsTipAttr(tip)} aria-label="${vinsE(r.key + ': ' + vinsPct(r.share) + ' of sales, ' + vinsPct(r.spshare) + ' of ad spend')}">`
        + `<span class="vins-bl"><i class="vins-sw" style="background:${vinsE(vinsSwatch(r.key))}"></i><span>${vinsE(r.key)}</span></span>`
        + `<span class="vins-dbt"><i class="vins-dbl${bad ? ' bad' : ''}" style="left:${a}%;width:${(b - a).toFixed(1)}%"></i><i class="vins-dt s" style="left:${pos(r.share)}%"></i><i class="vins-dt a" style="left:${pos(r.spshare)}%"></i></span>`
        + `<span class="vins-bv">${vinsPct(r.share)} · ${vinsPct(r.spshare)}${bad ? ' <small class="vins-ch dn">waste</small>' : ''}</span></button>`;
    }).join('') + '</div>';
  const worst = rs.filter(r => vinsOk(r.spshare) && vinsOk(r.share)).sort((a, b) => (b.spshare - b.share) - (a.spshare - a.share))[0];
  const take = worst && worst.spshare - worst.share > 0.01 ? `<b>${vinsE(worst.key)}</b> takes ${vinsPct(worst.spshare)} of ad spend for ${vinsPct(worst.share)} of sales — the widest gap.` : 'Ad spend follows sales: no colour takes much more than its share.';
  return vinsChart('Share of sales vs share of ad spend', body, take, o);
}
function vinsOverviewHtml(D, ctx) {
  const w = ctx.w, colours = vinsRows(D, ctx, it => it.color), cats = vinsRows(D, ctx, it => it.cat), sizes = vinsRows(D, ctx, it => it.size);
  return '<div class="vins-grid">' + vinsTrendHtml(D, ctx)
    + vinsChart('Top colours', vinsBars(vinsBarRows(colours.filter(r => r.s > 0).slice(0, 8), w, D, 'color')), vinsTake(colours, 'colour', w), { side: `<button type="button" class="vins-link" data-vtab="colours">All colours</button>` })
    + vinsShareSpendHtml(D, ctx, colours, 8)
    + vinsChart('Categories', vinsBars(vinsBarRows(cats.filter(r => r.s > 0).slice(0, 8), w, D, 'cat')), vinsTake(cats, 'category', w), { side: `<button type="button" class="vins-link" data-vtab="cats">All categories</button>` })
    + vinsChart('Top sizes', vinsBars(vinsBarRows(sizes.filter(r => r.s > 0).slice(0, 8), w, D, 'size')), vinsTake(sizes, 'size', w), { side: `<button type="button" class="vins-link" data-vtab="sizes">All sizes</button>` })
    + '</div>';
}

/* ---------- the tables (a table view for every chart): sortable by a click on the heading ---------- */
// cols: [[key, heading, type, get(row)]]; rows already in the screen's order; f: the filter a row click applies
function vinsTable(id, cols, rows, o) {
  o = o || {};
  const st = VS.sort[id];
  let list = rows.slice();
  if (st) {
    const c = cols.find(x => x[0] === st.k);
    if (c) list.sort((a, b) => { const x = c[3](a), y = c[3](b), nx = x == null || (typeof x === 'number' && !isFinite(x) && x !== Infinity), ny = y == null || (typeof y === 'number' && !isFinite(y) && y !== Infinity);
      if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * st.dir; });
  }
  const shown = list.slice(0, VINS_ROWS_MAX);
  const th = cols.map(([k, h, t]) => `<th class="${t !== 'text' ? 'num' : ''}"><button type="button" class="vins-th" data-vsort="${id}|${k}">${vinsE(h)}${st && st.k === k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
  const td = r => cols.map(([k, h, t, get]) => { const v = get(r); return `<td class="${t !== 'text' ? 'num' : ''}">${t === 'text' ? vinsE(v == null ? '—' : v) : t === 'chg' ? vinsChgHtml(v) || '—' : t === 'days' ? vinsDaysTxt(v) : vinsFmt(t, v)}</td>`; }).join('');
  return `<div class="vins-tscroll"><table class="vins-table"><thead><tr>${th}</tr></thead><tbody>`
    + shown.map(r => `<tr${o.f ? ` data-f="${vinsE(o.f(r))}" tabindex="0"` : ''}${o.on && o.on(r) ? ' class="on"' : ''}>${td(r)}</tr>`).join('')
    + `</tbody></table></div>` + (list.length > shown.length ? `<p class="vins-small muted">Showing ${shown.length} of ${vinsInt(list.length)} — Download Excel has them all.</p>` : '');
}
const VINS_GROUP_COLS = (first, firstGet) => [['key', first, 'text', firstGet || (r => r.key)], ['s', 'Sales', 'money', r => r.s], ['share', 'Share', 'pct', r => r.share],
  ['ch', 'Change', 'chg', r => r.ch], ['u', 'Units', 'int', r => r.u], ['sp', 'Ad spend', 'money', r => r.sp], ['spshare', 'Share of ad spend', 'pct', r => r.spshare],
  ['acos', 'ACoS', 'pct', r => r.acos], ['tacos', 'TACOS', 'pct', r => r.tacos], ['ss', 'Sessions', 'int', r => r.ss], ['cvr', 'Conversion', 'pct', r => r.cvr],
  ['q', 'Stock', 'int', r => r.q], ['cover', 'Days of stock', 'days', r => r.cover]];

function vinsColoursHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.color, { withStock: true }), fams = vinsRows(D, ctx, it => it.fam);
  return '<div class="vins-grid">'
    + vinsChart('Colours by sales', vinsBars(vinsBarRows(rows.filter(r => r.s > 0).slice(0, 15), w, D, 'color')), vinsTake(rows, 'colour', w) + (rows.filter(r => r.s > 0).length > 15 ? ' The table below has every colour.' : ''))
    + vinsChart('Colour families', vinsBars(vinsBarRows(fams.filter(r => r.s > 0), w, D, 'fam')), vinsTake(fams, 'colour family', w))
    + vinsShareSpendHtml(D, ctx, rows, 15, { wide: true })
    + vinsChart('Every colour', vinsTable('colours', [...VINS_GROUP_COLS('Colour'), ['fam', 'Family', 'text', r => vinsFamily(r.key)]], rows, { f: r => 'color|' + r.key, on: r => VS.color === r.key }), '', { wide: true })
    + '</div>';
}
function vinsSizesHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.size, { withStock: true });
  return '<div class="vins-grid">'
    + vinsChart('Sizes by sales', vinsBars(vinsBarRows(rows.filter(r => r.s > 0).slice(0, 15), w, D, 'size')), vinsTake(rows, 'size', w) + (VS.cat ? '' : ' Sizes from every category are mixed here: pick a category to compare like with like.'), { wide: true })
    + vinsHeatHtml(D, ctx)
    + vinsChart('Every size', vinsTable('sizes', VINS_GROUP_COLS('Size'), rows, { f: r => 'size|' + r.key, on: r => VS.size === r.key }), '', { wide: true })
    + '</div>';
}
/* Colour × size in one category: sales per cell (one hue, darker = more); a size the catalogue lacks in that colour is marked,
 * and the ones the Add-a-size rule picks say "+ add". A click filters to the colour and size. */
function vinsHeatHtml(D, ctx) {
  const w = ctx.w, p = w.last, brands = ctx.brands;
  const catsAll = vinsRows(D, ctx, it => it.cat).filter(r => r.key !== 'Unknown' && r.s > 0);
  const cat = VS.cat || (catsAll.find(r => r.key === VS.heatCat) || catsAll[0] || {}).key;
  if (!cat) return vinsChart('Colour × size', pkEmpty('Nothing sold in this window.'), '');
  const mask = vinsMask(D, Object.assign(vinsState(), { cat }));
  const cell = new Map(), colT = new Map(), sizeT = new Map(), f = ctx.G.f;
  for (let r = 0; r < f.n; r++) {
    if (f.p[r] !== p || !mask[f.i[r]] || !f.s[r]) continue;
    const it = D.items[f.i[r]], k = it.color + '\u0001' + it.size;
    cell.set(k, (cell.get(k) || 0) + f.s[r]);
    colT.set(it.color, (colT.get(it.color) || 0) + f.s[r]);
    sizeT.set(it.size, (sizeT.get(it.size) || 0) + f.s[r]);
  }
  const cols = [...colT.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]), sizes = [...sizeT.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
  const side = VS.cat ? '' : `<select data-vsel="heatCat" aria-label="Category for the grid">${catsAll.map(r => `<option${r.key === cat ? ' selected' : ''}>${vinsE(r.key)}</option>`).join('')}</select>`;
  if (!cols.length) return vinsChart('Colour × size · ' + vinsE(cat), pkEmpty('Nothing sold in ' + cat + ' in this window.'), '', { side });
  const inCat = new Set(), adds = new Set();
  D.has.forEach(k => { const [b, c, color, size] = k.split('|'); if (brands.includes(b) && c === cat) inCat.add(color + '\u0001' + size); });
  vinsSizeGaps(D, vinsState()).forEach(g => { if (g.cat === cat) adds.add(g.color + '\u0001' + g.size); });
  const max = Math.max(...cell.values());
  let html = `<div class="vins-tscroll"><table class="vins-heat"><thead><tr><th>Colour</th>${sizes.map(s => `<th>${vinsE(s)}</th>`).join('')}</tr></thead><tbody>`;
  cols.forEach(c => {
    html += `<tr><th><i class="vins-sw" style="background:${vinsE(vinsSwatch(c))}"></i>${vinsE(c)}</th>`;
    sizes.forEach(s => {
      const k = c + '\u0001' + s, v = cell.get(k) || 0, f2 = `cs|${c}|${s}`;
      if (v > 0) {
        const h = Math.round(12 + 80 * Math.sqrt(v / max));
        html += `<td class="vins-hc${h > 55 ? ' dark' : ''}" style="--h:${h}%" data-f="${vinsE(f2)}" tabindex="0"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Sales ${vinsMoney(v)} · ${vinsPct(v / colT.get(c))} of ${vinsE(c)}`)}>${vinsMoneyShort(v)}</td>`;
      } else if (adds.has(k)) html += `<td class="vins-hc add"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Not in the catalogue — the Add a size card suggests it`)}>+ add</td>`;
      else if (!inCat.has(k)) html += `<td class="vins-hc gap"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Not in the catalogue`)}>·</td>`;
      else html += `<td class="vins-hc zero"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>In the catalogue, no sale in ${vinsE(w.label)}`)}>0</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table></div><div class="vins-legend"><span><i class="vins-k-h1"></i>less</span><span><i class="vins-k-h2"></i>more sales</span><span>0 = in the catalogue, no sale</span><span>· = not in the catalogue</span><span>+ add = the Add a size card</span></div>';
  const best = [...cell.entries()].sort((a, b) => b[1] - a[1])[0];
  const take = best ? `In ${vinsE(cat)}, <b>${vinsE(best[0].split('\u0001').join(' · '))}</b> sells most (${vinsMoney(best[1])})${adds.size ? '; ' + adds.size + ' missing size' + (adds.size === 1 ? '' : 's') + ' worth adding are marked' : ''}.` : '';
  return vinsChart('Colour × size · ' + vinsE(cat), html, take, { side, wide: true });
}
function vinsCatsHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.cat, { withStock: true }), subs = vinsRows(D, ctx, it => it.sub, { withStock: true });
  return '<div class="vins-grid">'
    + vinsChart('Categories by sales', vinsBars(vinsBarRows(rows.filter(r => r.s > 0), w, D, 'cat')), vinsTake(rows, 'category', w))
    + vinsChart('Sub-categories by sales', vinsBars(vinsBarRows(subs.filter(r => r.s > 0).slice(0, 12), w, D, '')), vinsTake(subs, 'sub-category', w))
    + vinsChart('Every category', vinsTable('cats', VINS_GROUP_COLS('Category'), rows, { f: r => 'cat|' + r.key, on: r => VS.cat === r.key }), '', { wide: true })
    + vinsChart('Every sub-category', vinsTable('subs', VINS_GROUP_COLS('Sub-category'), subs), '', { wide: true })
    + '</div>';
}
function vinsProductsHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.i, { withStock: true });
  const name = i => vinsItemName(D, i);
  const bars = vinsBarRows(rows.filter(r => r.s > 0).slice(0, 10), w, D, '', name).map(b => Object.assign(b, { sw: vinsSwatch(D.items[b.key].color) }));
  const cols = [['key', 'Product', 'text', r => name(r.key)], ['asin', 'ASIN', 'text', r => D.items[r.key].asin], ['sku', 'SKU', 'text', r => D.items[r.key].sku || null], ...VINS_GROUP_COLS('').slice(1)];
  const t = rows.find(r => r.s > 0);
  return '<div class="vins-grid">'
    + vinsChart('Top products', vinsBars(bars), t ? `<b>${vinsE(name(t.key))}</b> sells most: ${vinsMoney(t.s)} (${vinsPct(t.share)} of sales in view)${vinsOk(t.ch) ? ', ' + vinsChg(t.ch) + ' ' + vinsE(vinsCmpWord(w)) : ''}.` : '', { wide: true })
    + vinsChart('Every product', vinsTable('products', cols, rows), VS.list ? 'Showing the ' + vinsE(VS.list.label) + ' list only.' : '', { wide: true })
    + '</div>';
}
function vinsStockHtml(D, ctx) {
  const F = VINS.fresh;
  const freshBtn = `<button type="button" class="ghost sa-btn-sm" data-vact="fresh"${F && F.busy ? ' disabled' : ''} title="Asks Amazon for the FBA inventory report now (a few minutes); kept only while this page is open">${F && F.busy ? 'Asking Amazon…' : 'Fresh stock from Amazon'}</button>`;
  if (!D.hasStock) return vinsChart('Stock', pkEmpty('No stock figures: this account cannot read the saved stock, or none is saved yet.') + `<p>${freshBtn}</p>`, '', { wide: true });
  const list = [];
  D.stock.forEach((s, i) => { if (ctx.mask[i]) list.push({ i, s, it: D.items[i] }); });
  const low = list.filter(x => x.s.l30 != null && x.s.l30 >= VINS_CFG.restockMinL30 && vinsOk(x.s.cover)).sort((a, b) => a.s.cover - b.s.cover).slice(0, 10);
  const maxC = Math.max(VINS_CFG.restockCoverDays * 2, ...low.map(x => Math.min(x.s.cover, 120)));
  const bars = low.map(x => ({ key: x.i, label: vinsItemName(D, x.i), val: Math.min(x.s.cover, 120), txt: vinsDaysTxt(x.s.cover), sw: vinsSwatch(x.it.color), f: 'color|' + x.it.color,
    tip: `<b>${vinsE(vinsItemName(D, x.i))}</b><br>${vinsInt(x.s.q)} in stock · ${vinsInt(x.s.l30)} sold in 30 days (${vinsPerDay(x.s.l30)}/day)<br>${vinsDaysTxt(x.s.cover)} of stock · last sale ${vinsE(x.s.last || '—')}` }));
  const atTxt = Object.entries(D.stockAt || {}).map(([b, at]) => VINS_BRAND[b] + ' ' + (pkWhen(at) || 'time unknown')).join(' · ');
  const nLow = list.filter(x => x.s.l30 != null && x.s.l30 >= VINS_CFG.restockMinL30 && x.s.cover < VINS_CFG.restockCoverDays).length;
  const cols = [['key', 'Product', 'text', x => vinsItemName(D, x.i)], ['asin', 'ASIN', 'text', x => x.it.asin], ['q', 'In stock', 'int', x => x.s.q], ['l30', 'Sold in 30 days', 'int', x => x.s.l30],
    ['pd', 'Per day', 'num', x => (x.s.l30 == null ? null : +(x.s.l30 / 30).toFixed(1))], ['cover', 'Days of stock', 'days', x => x.s.cover], ['last', 'Last sale', 'text', x => x.s.last || null]];
  list.sort((a, b) => (vinsOk(a.s.cover) ? a.s.cover : 1e9) - (vinsOk(b.s.cover) ? b.s.cover : 1e9));
  return '<div class="vins-grid">'
    + vinsChart('Fewest days of stock <small class="muted">(selling ' + VINS_CFG.restockMinL30 + '+ a month)</small>', low.length ? vinsBars(bars) : pkEmpty('No product selling ' + VINS_CFG.restockMinL30 + '+ a month is low.'),
      `${nLow} product${nLow === 1 ? '' : 's'} under ${VINS_CFG.restockCoverDays} days of stock at the last 30 days' pace. The bar is days of stock (capped at 120).`, { side: freshBtn, wide: true })
    + vinsChart('Every product with stock', vinsTable('stock', cols, list), 'Stock as of ' + vinsE(atTxt || '—') + (VS.list ? '. Showing the ' + vinsE(VS.list.label) + ' list only.' : '.'), { wide: true })
    + '</div>';
}
/* The period table: one row per group, one column per period (the window marked), a measure at a time. */
function vinsPeriodHtml(D, ctx) {
  const G = ctx.G, K = ctx.K, w = ctx.w, n = G.keys.length, want = G.gran === 'week' ? 14 : G.gran === 'month' ? 13 : 8;
  const ps = []; for (let p = Math.max(0, n - want); p < n; p++) ps.push(p);
  const m = VINS_MEASURE.find(x => x[0] === VS.met) || VINS_MEASURE[0];
  const by = VS.by === 'item' ? 'item' : VS.by;
  const map = vinsGroup(D, G, ctx.mask, VINS_KEYFN[by] || VINS_KEYFN.color);
  let groups = [...map.values()].sort((a, b) => (b.s[w.last] || 0) - (a.s[w.last] || 0));
  const total = groups.length > 1 ? vinsGroup(D, G, ctx.mask, () => 'Total').get('Total') : null;
  groups = groups.slice(0, 40);
  const label = g => (by === 'item' ? vinsItemName(D, g.key) : String(g.key));
  const sel = (k, list, cur) => `<select data-vsel="${k}" aria-label="${k === 'by' ? 'Rows' : 'Measure'}">${list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const side = `<span class="vins-sel">Rows ${sel('by', VINS_BY, VS.by)} Measure ${sel('met', VINS_MEASURE, VS.met)}</span>`;
  const head = ps.map(p => `<th class="num${p === w.last ? ' win' : p === w.prev ? ' cmp' : ''}">${vinsE(vinsShort(G.gran, G.keys[p]))}${G.thin[p] ? '<br><small>so far</small>' : ''}</th>`).join('');
  const row = (g, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th>${by === 'color' && cls !== 'tot' ? `<i class="vins-sw" style="background:${vinsE(vinsSwatch(g.key))}"></i>` : ''}${vinsE(cls === 'tot' ? 'Total' : label(g))}</th>`
    + ps.map(p => `<td class="num${p === w.last ? ' win' : p === w.prev ? ' cmp' : ''}">${vinsFmt(m[2], vinsVal(g, m[0], p, K))}</td>`).join('') + '</tr>';
  const html = `<div class="vins-tscroll"><table class="vins-table vins-ptable"><thead><tr><th>${vinsE((VINS_BY.find(x => x[0] === VS.by) || VINS_BY[1])[1])}</th>${head}</tr></thead><tbody>`
    + groups.map(g => row(g)).join('') + (total ? row(total, 'tot') : '') + '</tbody></table></div>';
  const unk = ['sp', 'as', 'acos', 'tacos'].includes(m[0]) ? ' "—" = no ad figures for that ' + G.gran + ' (Amazon keeps about 95 days).' : ['ss', 'cvr'].includes(m[0]) ? ' "—" = no sessions for that ' + G.gran + '.' : '';
  return vinsChart(m[1] + ' per ' + G.gran, html, `The ${vinsE(w.label)} column is the window${w.prev >= 0 ? ', ' + vinsE(w.prevLabel) + ' what it is compared with' : ''}.${unk}` + (map.size > 40 ? ` The first 40 of ${map.size} rows (Download Excel has them all).` : ''), { side, wide: true });
}

/* ---------- the data checks: the cross-check with Sales Dashboard, the prototype's checks, the held weeks ---------- */
function vinsChecksHtml(D, ctx, head) {
  const rows = [];
  if (head.sales != null) rows.push({ ok: head.ok, t: 'Total sales equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsMoney(head.sales)} for ${ctx.w.label} (${vinsBrandWord(VS.brand)}); the products add up to ${vinsMoney(head.split)} — `
    + (head.ok ? 'within 1%.' : `${vinsMoney(Math.abs(head.gap))} (${vinsPct(Math.abs(head.gapPct))}) apart: orders on SKUs the catalogue does not know, a day the nightly run has not caught up on, or Seller Central's own day totals, which Sales Dashboard prefers.`) });
  else rows.push({ ok: false, t: 'Total sales equal Sales Dashboard\'s', d: head.sd ? `Sales Dashboard has ${head.missing} day(s) of ${ctx.w.label} missing, so no total is compared.` : 'Sales Dashboard\'s figures have not loaded yet.' });
  if (head.units != null) rows.push({ ok: Math.abs(head.units - head.splitU) <= Math.max(1, head.units * VINS_CFG.gapOk * 2), t: 'Total units equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsInt(head.units)}; the products ${vinsInt(head.splitU)}.` });
  if (VS.brand === 'ALL' && D.brands.length > 1) {
    const one = b => (vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: b }) }), () => 'x')[0] || { s: 0 }).s;
    const a = one('SP'), b = one('CPC'), t = (vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: 'ALL' }) }), () => 'x')[0] || { s: 0 }).s;
    rows.push({ ok: Math.abs(a + b - t) < 1, t: 'Ridhi + CPC = Both', d: `${vinsMoney(a)} + ${vinsMoney(b)} = ${vinsMoney(t)}.` });
  }
  const held = (VINS.L && VINS.L.held) || [];
  rows.push({ ok: !held.length, t: 'Every week passed the nightly cross-check', d: held.length ? 'Flagged (the weekly cache disagreed with the daily one): ' + held.map(h => vinsLabel('week', h.wk) + ' (' + VINS_BRAND[h.b] + ')').join(', ') + '. Those weeks\' split may be off.' : 'Yes.' });
  vinsChecks(D, ctx).forEach(c => rows.push(c));
  const bad = rows.filter(r => !r.ok).length;
  return `<details class="card vins-checks"${bad && VS.checksOpen ? ' open' : ''}><summary><b>Data checks</b> <span class="ui-badge ${bad ? 'is-warn' : 'is-ok'}">${bad ? bad + ' to look at' : 'all fine'}</span></summary><ul>`
    + rows.map(r => `<li><span class="ui-badge ${r.ok ? 'is-ok' : 'is-warn'}">${r.ok ? 'OK' : 'Look'}</span> <b>${vinsE(r.t)}</b> <span class="muted">${vinsE(r.d)}</span></li>`).join('') + '</ul></details>';
}

/* ==================================================================================================================
 * EVERY CLICK (one delegated handler on the pane), the hover tips, and redrawing when the width changes a lot
 * ================================================================================================================== */
function vinsSetFilter(f) {
  const [k, a, b] = String(f).split('|');
  if (k === 'cs') { const same = VS.color === a && VS.size === b; VS.color = same ? '' : a; VS.size = same ? '' : b; }
  else if (['color', 'size', 'cat', 'fam'].includes(k)) VS[k] = VS[k] === a ? '' : a;
  VS.card = '';
}
function vinsCtl(t) {
  const el = s => t.closest(s);
  let e;
  if ((e = el('[data-vb]'))) { VS.brand = e.dataset.vb; VS.list = null; VS.card = ''; return vinsDraw(); }
  if ((e = el('[data-vg]'))) {
    VS.gran = e.dataset.vg;
    if (VS.gran === 'week' && VS.cmp === 'yoy') VS.cmp = 'prev';
    if (VS.gran !== 'week') vinsLoadMonths();
    return vinsDraw();
  }
  if ((e = el('[data-vc]'))) { if (!e.disabled) VS.cmp = e.dataset.vc; return vinsDraw(); }
  if ((e = el('[data-vtab]'))) { VS.tab = e.dataset.vtab; return vinsDraw(); }
  if ((e = el('[data-vclear]'))) {
    const k = e.dataset.vclear;
    if (k === 'all') { VS.cat = VS.fam = VS.color = VS.size = ''; VS.list = null; VS.card = ''; }
    else if (k === 'list') { VS.list = null; VS.card = ''; }
    else VS[k] = '';
    return vinsDraw();
  }
  if ((e = el('[data-vcard]'))) return vinsFocus(e.dataset.vcard);
  if ((e = el('[data-vmore]'))) { VS.more = VS.more === e.dataset.vmore ? '' : e.dataset.vmore; return vinsDraw(); }
  if ((e = el('[data-vsort]'))) {
    const [id, k] = e.dataset.vsort.split('|'), st = VS.sort[id];
    VS.sort[id] = st && st.k === k ? (st.dir < 0 ? { k, dir: 1 } : null) : { k, dir: -1 };
    if (!VS.sort[id]) delete VS.sort[id];
    return vinsDraw();
  }
  if ((e = el('[data-f]'))) { vinsSetFilter(e.dataset.f); return vinsDraw(); }
  if ((e = el('[data-vact]'))) {
    const a = e.dataset.vact;
    if (a === 'refresh') {
      vinsLoad(true).then(() => { VS.ver++; if (VS.gran !== 'week') vinsLoadMonths(); vinsDraw(); });
      return vinsDraw();
    }
    if (a === 'ai') return vinsAskAi();
    if (a === 'aiswap') { VS.aiOwn = !VS.aiOwn; return vinsDraw(); }
    if (a === 'fresh') { vinsStockFresh(); return vinsDraw(); }
  }
  return undefined;
}
// A card: the view it belongs to, filtered to it (its colour, size or category, or its list of products); again: everything back.
function vinsFocus(kind) {
  const c = (VS.cardsNow || []).find(x => x.kind === kind);
  if (!c) return vinsDraw();
  if (VS.card === kind) { VS.card = ''; VS.list = null; VS.cat = VS.fam = VS.color = VS.size = ''; return vinsDraw(); }
  VS.card = kind;
  VS.more = '';
  VS.cat = c.focus.cat || ''; VS.fam = ''; VS.color = c.focus.color || ''; VS.size = c.focus.size || '';
  const ids = c.items.map(x => x.i).filter(i => i != null);
  VS.list = c.focus.list && ids.length ? { name: c.focus.list, label: c.label, ids } : null;
  VS.tab = c.focus.tab;
  vinsDraw();
  const v = $('vinsView');
  if (v && v.scrollIntoView) v.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return undefined;
}
function vinsTipShow(t, x, y) {
  const tip = $('vinsTip');
  if (!tip) return;
  tip.innerHTML = t.dataset.tip;
  tip.hidden = false;
  const r = tip.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  let lx = x + 14, ly = y + 14;
  if (lx + r.width > vw - 8) lx = Math.max(8, x - r.width - 14);
  if (ly + r.height > vh - 8) ly = Math.max(8, y - r.height - 14);
  tip.style.left = lx + 'px';
  tip.style.top = ly + 'px';
  const svg = t.closest('svg'), xh = svg && svg.querySelector('.vins-xh');
  if (xh && t.dataset.x) { xh.setAttribute('x1', t.dataset.x); xh.setAttribute('x2', t.dataset.x); xh.setAttribute('visibility', 'visible'); }
}
function vinsTipHide() {
  const tip = $('vinsTip');
  if (tip) tip.hidden = true;
  document.querySelectorAll('#vinsPane .vins-xh').forEach(l => l.setAttribute('visibility', 'hidden'));
}
function vinsWire(root) {
  root.dataset.wired = '1';
  root.addEventListener('click', ev => { vinsTipHide(); vinsCtl(ev.target); });
  root.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-f],td[data-f]')) { ev.preventDefault(); vinsCtl(ev.target); } });
  root.addEventListener('change', ev => {
    const s = ev.target.closest('[data-vsel]');
    if (!s) return;
    const k = s.dataset.vsel;
    VS[k] = s.value;
    if (k === 'cat' || k === 'fam') VS.card = '';
    vinsDraw();
  });
  root.addEventListener('mousemove', ev => { const t = ev.target.closest('[data-tip]'); if (t) vinsTipShow(t, ev.clientX, ev.clientY); else vinsTipHide(); });
  root.addEventListener('mouseleave', vinsTipHide);
  root.addEventListener('focusin', ev => { const t = ev.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); vinsTipShow(t, r.left + r.width / 2, r.bottom); } });
  root.addEventListener('focusout', vinsTipHide);
  root.addEventListener('toggle', ev => { if (ev.target.matches('.vins-checks')) VS.checksOpen = ev.target.open; }, true);
  let tm = 0;
  window.addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (vinsVisible() && Math.abs(root.clientWidth - VS.w) > 40) vinsDraw(); }, 150); });
}

/* ---------- Download Excel: what is on screen, every row ---------- */
function vinsExportSpec() {
  const D = VS.D;
  if (!D) return null;
  const ctx = vinsCtx(D, vinsState());
  if (!ctx.G) return null;
  const w = ctx.w, head = vinsHeadline(Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), vinsSdOf(ctx.brands));
  const pct = v => (vinsOk(v) ? Math.round(v * 10000) / 100 : null), num = v => (vinsOk(v) ? v : null);
  const gcols = first => [[first, 'text', r => String(r.key)], ['Sales', 'money', r => r.s], ['Share %', 'pct', r => pct(r.share)], ['Previous sales', 'money', r => r.sP], ['Change %', 'pct', r => pct(r.ch)],
    ['Units', 'int', r => r.u], ['Ad spend', 'money', r => r.sp], ['Share of ad spend %', 'pct', r => pct(r.spshare)], ['ACoS %', 'pct', r => pct(r.acos)], ['TACOS %', 'pct', r => pct(r.tacos)],
    ['Sessions', 'int', r => r.ss], ['Conversion %', 'pct', r => pct(r.cvr)], ['Stock', 'int', r => r.q], ['Days of stock', 'num', r => (r.cover === Infinity ? null : num(r.cover))]];
  const sheets = [
    pkSheet('Colours', gcols('Colour'), vinsRows(D, ctx, it => it.color, { withStock: true })),
    pkSheet('Sizes', gcols('Size'), vinsRows(D, ctx, it => it.size, { withStock: true })),
    pkSheet('Categories', gcols('Category'), vinsRows(D, ctx, it => it.cat, { withStock: true })),
    pkSheet('Products', [...pkProdCols(r => ({ asin: D.items[r.key].noAsin ? '' : D.items[r.key].asin, sku: D.items[r.key].sku, brand: D.items[r.key].b, title: vinsName(D.items[r.key]) })),
      ['Brand', 'text', r => VINS_BRAND[D.items[r.key].b]], ['Colour', 'text', r => D.items[r.key].color], ['Size', 'text', r => D.items[r.key].size], ['Category', 'text', r => D.items[r.key].cat],
      ...gcols('Product').slice(1)], vinsRows(D, ctx, it => it.i, { withStock: true })),
    pkSheet('Actions', [['Action', 'text', x => x.label], ['Product or colour', 'text', x => x.name], ['Detail', 'text', x => x.text]],
      (VS.cardsNow || []).flatMap(c => c.items.map(x => ({ label: c.label, name: x.name, text: x.text })))),
  ];
  return { page: 'Variation Insights', brand: vinsBrandWord(VS.brand), from: w.days[0], to: w.days[1], winNote: vinsCmpWord(w) + ': ' + (w.prevLabel || '—'),
    sources: VINS_CACHES.map(([n, l]) => [l, (VINS.L.c[n] || {}).at || '']).concat([['Sales Dashboard', typeof SD !== 'undefined' ? SD.at : '']]),
    filters: [['Category', VS.cat], ['Colour family', VS.fam], ['Colour', VS.color], ['Size', VS.size], ['List', VS.list ? VS.list.label : '']],
    totals: [['Sales (Sales Dashboard)', head.sales, 'money'], ['Sales (the products added up)', head.split, 'money'], ['Not split by product', head.gap, 'money']].filter(x => x[1] != null),
    sheets, note: 'Read live from Sellora\'s backend; nothing on this screen is saved.' };
}
