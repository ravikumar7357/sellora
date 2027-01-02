/* ================= SALES · SALES ANALYSIS: monthly sales by colour, article or SKU, back to the first order =================
 * Screens: Sales Analysis (ensureSa runs when the tab opens — core/nav.js).
 * Does: Rebuild from orders walks the brand's whole Orders workbook through the backend in chunks, adds up
 * every SKU's units and sales per month, joins the Catalog tab for colour, article and size, builds the
 * three views (by colour, by article, by SKU) ranked by the last two months' revenue, and saves the result
 * to Firestore (salesanalysis/{brand}, the SKU rows in sarows/{brand}_{n} or sarows/{brand}b_{n}) so later visits only read it
 * (saRebuild, saSave, loadSaCache). renderSa draws the chosen view as a month-by-month table, each cell coloured against
 * the same row's month before (saCellMark: up = green, down = red); Export writes the view as CSV.
 * Main functions: ensureSa, loadSaCache, saRebuild, saSave, renderSa, saCellMark, saMsg; the handlers of the pickers, the filter
 * box, Rebuild from orders and Export.
 * (28 Nov 2026) Insights above the table and the top-15 rows: sales/sales-analysis-insights.js (sai*) — the table's cells, colours and
 * maths and Export are unchanged. */

/* ================= SALES ANALYSIS =================
 *
 * Monthly sales by COLOUR, by ARTICLE or by SKU, back to the start of the order history — built
 * here, from this account's own Orders workbook and its Catalog tab. Nothing is read from any other
 * project; Amazon Hub's version was only ever the shape to copy.
 *
 * BUILT ON A BUTTON, THEN CACHED. The workbooks hold 174,000 and 193,000 rows and a single pass over
 * one has already been measured at 92 seconds before it started failing outright — so the backend
 * hands them over in chunks and this walks them, then stores the finished matrix in Firestore. A
 * month of orders does not change while you are looking at it; re-reading 190,000 rows on every
 * visit would be pure waiting.
 *
 * The three exclusions are the backend's, the same as for the Sales Dashboard's own workbook days: MCF orders, cancelled rows and
 * other marketplaces are all left out. (The two can still differ a little: for the days Seller Central has published, the Sales
 * Dashboard shows Amazon's own totals.)
 */
const SA_CHUNK = 250;   // SKU rows per sarows document
const SA_NAME = { SP: 'Ridhi', CPC: 'CPC' };
/* THE SAVED TABLE STAYS WHOLE UNTIL THE NEW ONE IS (2 Jan 2027). The SKU rows have two places that take turns, sarows/{brand}_{n}
 * and sarows/{brand}b_{n}. A rebuild writes its rows into the place the saved table does not use, and the summary document last:
 * it says which place its rows are in (skuSet), so everybody goes from the old table to the new one in a single step, and a
 * rebuild that breaks off on the way has changed nothing anybody reads. build is the same in the summary and in its rows. */
const saRowsId = (brand, skuSet, i) => `${brand}${skuSet || ''}_${i}`;
// The screen's state: the brand, view and metric picked, the built matrix (null until read or built), a busy
// flag and the last error.
let SA = { brand: 'SP', view: 'color', metric: 'pct', data: null, loading: false, err: '' };
const SA_MON = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const saEsc = str => String(str == null ? '' : str).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
// The message line under the controls (HTML allowed): grey normally, red when bad is true; blank clears it.
function saMsg(text, bad) {
  const msg = $('saMsg');
  msg.innerHTML = text || '';
  msg.className = bad ? 'err' : 'muted';
}

// Opening the tab: read the saved matrix for the brand if it is not here yet, then draw.
async function ensureSa() {
  if (typeof saiShell === 'function') saiShell();         // (28 Nov 2026) the insights' frame at once, skeletons in it
  if (!SA.data) await loadSaCache();
  renderSa();
}

// Read the brand's saved matrix: the summary document, then its SKU rows chunk by chunk. SA.data stays null
// when nothing has been built yet (or the read failed — SA.err says why).
async function loadSaCache() {
  const brand = SA.brand;                                 // the other brand may be picked while this one is read: then this answer is dropped
  SA.err = '';
  try {
    const meta = await getDoc(doc(db, 'salesanalysis', brand));
    if (SA.brand !== brand) return;
    if (!meta.exists()) {
      SA.data = null;
      return;
    }
    const data = meta.data();
    // the SKU rows' chunks read together (28 Nov 2026: one after the other before), kept in their order
    const parts = await Promise.all(Array.from({ length: data.skuChunks || 0 }, (x, i) => getDoc(doc(db, 'sarows', saRowsId(brand, data.skuSet, i)))));
    if (SA.brand !== brand) return;
    if (data.build && !parts.every(chunk => chunk.exists() && chunk.data().build === data.build)) {
      throw new Error('two rebuilds were saved at the same moment and their rows are mixed — press Rebuild from orders once more');
    }
    let sku = [];
    parts.forEach(chunk => { if (chunk.exists()) sku = sku.concat(chunk.data().r || []); });
    SA.data = {
      months: data.months || [], labels: data.labels || [], at: data.at || '',
      color: data.color || [], article: data.article || [], sku,
    };
  } catch (e) {
    if (SA.brand !== brand) return;
    SA.err = readErrWhy(e);
    SA.data = null;
  }
}
// "Try again", when the saved table could not be read.
async function saAgain() {
  await loadSaCache();
  renderSa();
}

// Save a table that was just worked out: the SKU rows into the place not in use, then the summary that points to them.
async function saSave(brand, rec, skuRows) {
  const ref = doc(db, 'salesanalysis', brand);
  const old = await getDoc(ref);                          // asked now: somebody else may have rebuilt it since this page read it
  const skuSet = old.exists() && old.data().skuSet === 'b' ? '' : 'b';
  const build = Date.now();
  const skuChunks = Math.ceil(skuRows.length / SA_CHUNK) || 1;
  for (let i = 0; i < skuChunks; i++) {
    await setDoc(doc(db, 'sarows', saRowsId(brand, skuSet, i)), { r: skuRows.slice(i * SA_CHUNK, (i + 1) * SA_CHUNK), build });
  }
  await setDoc(ref, Object.assign({}, rec, { skuSet, skuChunks, build, by: ME.email, saved: serverTimestamp() }));
}

/**
 * Walk the whole Orders workbook, then work the report out here.
 *
 * The aggregation is done in the browser rather than the backend because Apps Script forgets
 * everything between requests — carrying a part-built matrix across twenty round trips would mean
 * storing it somewhere anyway. Here it is just a variable.
 */
async function saRebuild() {
  const btn = $('saRebuild');
  const brand = SA.brand;                                 // the brand it was pressed for, whatever is picked while it runs
  let built = false;
  btn.disabled = true;
  btn.textContent = 'Reading…';
  SA.loading = true;
  SA.err = '';
  try {
    // --- 1. walk the Orders workbook in chunks: units and sales per SKU per month ---
    const book = brand === 'CPC' ? 1 : 0;
    const perSku = {};                       // sku → { 'YYYY-MM': [qty, amt] }
    let start = 2, guard = 0, lastRow = 0;   // the next row to read, the loop guard, the workbook's last row
    while (start && guard++ < 60) {          // a guard, not a limit: 60 × 20,000 is 1.2m rows
      const reply = await baCall({ sales: 'chunk', book, start, rows: 20000 });
      if (!reply.ok) throw new Error(reply.error || 'The orders workbook could not be read.');
      lastRow = reply.lastRow || lastRow;
      Object.entries(reply.d || {}).forEach(([sku, months]) => {
        const skuMonths = perSku[sku] || (perSku[sku] = {});
        Object.entries(months).forEach(([month, figures]) => {
          const pair = skuMonths[month] || (skuMonths[month] = [0, 0]);
          pair[0] += figures[0] || 0;
          pair[1] += figures[1] || 0;
        });
      });
      saMsg(`Reading the orders workbook… ${Math.min(start + 20000, lastRow).toLocaleString('en-US')}`
        + ` of ${lastRow.toLocaleString('en-US')} rows`);
      start = reply.next;
    }

    // --- 2. the catalogue: colour, article (sub-category), size and ASIN per SKU ---
    saMsg('Reading the catalogue…');
    const cat = await baCall({ sales: 'cat', brand });
    if (!cat.ok) throw new Error(cat.error || 'The Catalog tab could not be read.');
    const CAT = cat.map || {};

    // --- 3. the months, their labels, and each month's grand total ---
    // Months, newest first — the order the report is read in.
    const months = [...new Set(Object.values(perSku).flatMap(skuMonths => Object.keys(skuMonths)))].sort().reverse();
    const labels = months.map(month => `${SA_MON[Number(month.slice(5, 7))]} '${month.slice(2, 4)}`);

    // Every month's total units, which is what "% share" is a share OF.
    const grand = {};
    months.forEach(month => {
      grand[month] = 0;
    });
    Object.values(perSku).forEach(skuMonths => months.forEach(month => {
      if (skuMonths[month]) grand[month] += skuMonths[month][0];
    }));

    // --- 4. the three views: one row per SKU, per colour, per article ---
    // one cell per month, newest first: { qty, amt, pct of that month's units }
    const cells = get => months.map(month => {
      const figures = get(month) || [0, 0];
      return { qty: Math.round(figures[0]), amt: Math.round(figures[1]), pct: grand[month] ? figures[0] / grand[month] : 0 };
    });
    // Ranked by the revenue of the LAST TWO months, so the order moves with the business instead of
    // being frozen on whatever sold best two years ago. months[0] is the current month.
    const rank = series => (series[0] ? series[0].amt : 0) + (series[1] ? series[1].amt : 0);

    const skuRows = Object.keys(perSku).map(sku => {
      const info = CAT[sku] || {};
      const m = cells(month => perSku[sku][month]);
      return { name: sku, asin: info.asin || '', subcat: info.subcat || '', color: info.color || '',
        size: info.size || '', m, _r: rank(m) };
    }).sort((a, b) => b._r - a._r);

    // the SKUs grouped by one catalogue field (colour or article), each group's months added up
    const aggBy = pick => {
      const agg = {};
      Object.keys(perSku).forEach(sku => {
        // A SKU the Catalog tab has never heard of is NOT dropped — its sales are real. It lands in
        // "(unknown)", where a growing number is itself the signal that the catalogue needs a row.
        const key = String(pick(CAT[sku] || {}) || '').trim() || '(unknown)';
        const group = agg[key] || (agg[key] = { skus: new Set(), mm: {} });
        group.skus.add(sku);
        Object.entries(perSku[sku]).forEach(([month, figures]) => {
          const pair = group.mm[month] || (group.mm[month] = [0, 0]);
          pair[0] += figures[0];
          pair[1] += figures[1];
        });
      });
      return Object.entries(agg).map(([name, group]) => {
        const m = cells(month => group.mm[month]);
        return { name, skus: group.skus.size, m, _r: rank(m) };
      }).sort((x, y) => y._r - x._r);
    };
    const color = aggBy(info => info.color);
    const article = aggBy(info => info.subcat);
    [skuRows, color, article].forEach(list => list.forEach(row => {
      delete row._r;
    }));

    const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    built = true;

    // --- 5. save it, then draw: the table on screen is the saved one, so it changes only once the save went through ---
    saMsg('Saving…');
    await saSave(brand, { months, labels, at, color, article, rows: lastRow }, skuRows);
    if (SA.brand === brand) {
      SA.data = { months, labels, at, color, article, sku: skuRows };
      SA.err = '';
      renderSa();
    } else saMsg(`The ${SA_NAME[brand]} table is rebuilt and saved.`);
  } catch (e) {
    const of = SA.brand === brand ? '' : ` (${SA_NAME[brand]})`;
    if (built) saMsg(`The new table${of} was worked out but not saved: ${saEsc(saveErrWhy(e))}. The saved one is unchanged. Press Rebuild from orders to try again.`, true);
    else saMsg(`Could not build it${of}: ${saEsc(e.message || String(e))}`, true);
  }
  SA.loading = false;
  btn.disabled = false;
  btn.textContent = 'Rebuild from orders';
}

/* (19 Dec 2026) THE CELL COLOUR — Sellora's universal rule (it replaced the heat-map of each row's own PEAK months, where
 * a month that went UP could look red). Each month against the SAME row's month before (the column to its right, older):
 * higher = green, lower = red, about the same = no colour; a bigger change = a stronger shade (3 steps).
 *   % share   the change in points (rounded to 0.1): within ±0.5 pts → no colour; 0.6–1.4 → 1, 1.5–2.9 → 2, 3.0 or more → 3.
 *   units, $  the change as a % of the older month (rounded): within ±10% → no colour; under 25% → 1, under 50% → 2,
 *             50% or more → 3. No colour when the older month sold nothing (nothing to compare with), nor for the month
 *             still running (built mid-month: its units and money are part of a month; its SHARE is fair, so it is coloured).
 *   the oldest month has no month before it: no colour.
 * The tooltip says it: "Nov '26: 7.0% (+1.3 pts vs Oct '26)". The classes sa-up1..3 / sa-dn1..3 use Sellora's own green
 * (--accent) and red (--bad), light and dark. Answers { cls: ' sa-up2' or '', title }. */
function saCellMark(metric, value, older, label, olderLabel, running) {
  const nf = x => Math.round(Number(x) || 0).toLocaleString('en-US');
  const show = x => metric === 'amt' ? '$' + nf(x) : metric === 'pct' ? ((Number(x) || 0) * 100).toFixed(1) + '%' : nf(x) + ' units';
  const head = label + ': ' + show(value);
  if (older == null) return { cls: '', title: head + ' (no older month)' };
  let step = 0, up = false, note = '';
  if (metric === 'pct') {
    const d = Math.round(((Number(value) || 0) - (Number(older) || 0)) * 1000) / 10, a = Math.abs(d);
    note = (d >= 0 ? '+' : '-') + a.toFixed(1) + ' pts vs ' + olderLabel;
    up = d > 0;
    step = a <= 0.5 ? 0 : a < 1.5 ? 1 : a < 3 ? 2 : 3;
  } else {
    if (running) return { cls: '', title: head + ' so far (month not finished; ' + olderLabel + ': ' + show(older) + ')' };
    const ob = Math.round(Number(older) || 0), diff = Math.round(Number(value) || 0) - ob;
    const ds = (diff >= 0 ? '+' : '-') + (metric === 'amt' ? '$' : '') + nf(Math.abs(diff));
    if (!ob) return { cls: '', title: head + ' (' + ds + ' vs ' + olderLabel + ', which had none)' };
    const p = Math.round(diff / ob * 100), a = Math.abs(p);
    note = ds + ', ' + (p >= 0 ? '+' : '-') + a + '% vs ' + olderLabel;
    up = p > 0;
    step = a <= 10 ? 0 : a < 25 ? 1 : a < 50 ? 2 : 3;
  }
  return { cls: step ? ' sa-' + (up ? 'up' : 'dn') + step : '', title: head + ' (' + note + ')' };
}

// Draw the chosen view: one row per colour, article or SKU, one column per month, each cell coloured against the same
// row's month before (saCellMark). The first 400 rows only; Export covers them all.
function renderSa() {
  // --- formatters ---
  const esc = saEsc;
  const nf = value => Math.round(Number(value) || 0).toLocaleString('en-US');
  // --- nothing to draw yet ---
  // (28 Nov 2026) the insights above the table (sales/sales-analysis-insights.js) follow the brand / view / metric
  if (typeof saiRender === 'function') saiRender();
  const legend = $('saLegend');                         // (19 Dec 2026) the colour key above the table, only with a table
  if (legend) legend.hidden = !SA.data;
  if (!SA.data && typeof saiAfterTable === 'function') saiAfterTable({ shown: [], rest: 0 }, SA.view);
  if (SA.err && !SA.data) {
    const text = pkUnread([{ what: `the saved table of ${SA_NAME[SA.brand]}`, why: SA.err }]);
    saMsg('');
    $('saTable').innerHTML = `<tbody><tr><td class="ui-empty"><span${pkAloud('sa', text)}>${esc(text)}</span> ${pkRetryBtn('sa', saAgain)}</td></tr></tbody>`;
    return;
  }
  if (!SA.data) {
    saMsg('');
    $('saTable').innerHTML = '<tbody><tr><td class="ui-empty">'
      + 'Nothing built for this brand yet. Press <b>Rebuild from orders</b> — it reads the whole Orders '
      + 'workbook once (a minute or so) and remembers the result.</td></tr></tbody>';
    return;
  }

  // --- the rows of the view, filtered by the search box ---
  const data = SA.data;
  const metric = SA.metric;
  const rowsAll = data[SA.view] || [];
  const search = $('saFilter').value.trim().toLowerCase();
  const rows = rowsAll.filter(row => !search || String(row.name || '').toLowerCase().includes(search)
    || (SA.view === 'sku' && (`${row.subcat} ${row.color} ${row.size}`).toLowerCase().includes(search)));

  // --- the columns: the identifying ones first, then one per month ---
  const idCols = SA.view === 'sku'
    ? [['name', 'SKU'], ['subcat', 'Sub-Category'], ['color', 'Color'], ['size', 'Size']]
    : [['name', SA.view === 'color' ? 'Color' : 'Article'], ['skus', 'SKUs']];

  // a cell's value and its text, for the metric picked
  const valOf = cell => metric === 'amt' ? (cell.amt || 0) : metric === 'pct' ? (cell.pct || 0) : (cell.qty || 0);
  const fmt = cell => metric === 'amt' ? '$' + nf(cell.amt)
    : metric === 'pct' ? ((cell.pct || 0) * 100).toFixed(1) + '%' : nf(cell.qty);
  // (19 Dec 2026) the month still running (built mid-month): its units and money are not coloured (saCellMark)
  const running = String(data.at || '').slice(0, 7) === String(data.months[0] || '');

  // --- head and body ---
  const head = '<thead><tr>'
    + idCols.map((col, i) => `<th${i === 0 ? ' class="frz"' : ''}>${esc(col[1])}</th>`).join('')
    + data.labels.map(label => `<th class="num">${esc(label)}</th>`).join('') + '</tr></thead>';

  // (28 Nov 2026) the TOP 15 rows by default (the table's own order); a search, "Show other N", an insight card or a bar shows the others
  const lim = typeof saiLimit === 'function' ? saiLimit(rows, search) : { shown: rows.slice(0, 400), rest: 0 };
  const body = lim.shown.map(row => {
    const cells = row.m || [];
    // (28 Nov 2026) the catalogue-less group "(unknown)" shown as "No colour in catalog (N SKUs)", its SKUs in the tooltip — to fix them
    const unk = i => (i === 0 && row.name === '(unknown)' && typeof saiLabel === 'function' && SA.view !== 'sku'
      ? ` title="${esc('Not in the Catalog tab: ' + (typeof saiUnknownSkus === 'function' ? saiUnknownSkus(data, SA.view).join(', ') : ''))}"` : '');
    const ids = idCols.map(([key], i) => `<td${i === 0 ? ' class="frz"' : ''}${unk(i)}>${esc(i === 0 && unk(i) ? saiLabel(row, SA.view) : row[key] == null ? '' : row[key])}</td>`).join('');
    // each month against the same row's month before: the next cell (months run newest first)
    const monthCells = cells.map((cell, i) => {
      const mark = saCellMark(metric, valOf(cell), i + 1 < cells.length ? valOf(cells[i + 1]) : null,
        data.labels[i], data.labels[i + 1], running && i === 0);
      return `<td class="num${mark.cls}" title="${esc(mark.title)}">${fmt(cell)}</td>`;
    }).join('');
    return `<tr data-sa-row="${esc(row.name)}">${ids}${monthCells}</tr>`;
  }).join('');

  $('saTable').innerHTML = head + '<tbody>' + (body
    || '<tr><td colspan="9" class="ui-empty">Nothing matches that search.</td></tr>')
    + '</tbody>';
  if (typeof saiAfterTable === 'function') saiAfterTable(lim, SA.view);
  // --- the message line ---
  saMsg(`${nf(rows.length)} row(s)${rows.length > 400 ? ' · showing the first 400 · Export covers all of them' : ''}`
    + ` · ${data.months.length} month(s) · built ${esc(data.at)}`
    + ' · MCF, cancelled orders and other marketplaces are excluded.');
}

// The pickers: a new brand reads that brand's saved matrix first; view and metric just redraw.
['saBrand', 'saView', 'saMetric'].forEach(id => $(id).addEventListener('change', async () => {
  const brand = $('saBrand').value;
  SA.view = $('saView').value;
  SA.metric = $('saMetric').value;
  if (brand !== SA.brand) {
    SA.brand = brand;
    SA.data = null;
    await loadSaCache();
  }
  renderSa();
}));
// The search box waits a quarter of a second after the last keystroke.
let SA_FILTER_T = null;
$('saFilter').addEventListener('input', () => {
  clearTimeout(SA_FILTER_T);
  SA_FILTER_T = setTimeout(renderSa, 250);
});
$('saRebuild').onclick = saRebuild;

// Export: the view on screen (every row that matches the search, not just 400) as CSV, one column per month.
$('saExport').onclick = () => {
  if (!SA.data) return;
  const data = SA.data;
  const metric = SA.metric;
  const cell = value => {
    const str = String(value == null ? '' : value);
    return /[",\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  };
  const valOf = figures => metric === 'amt' ? (figures.amt || 0)
    : metric === 'pct' ? Number(((figures.pct || 0) * 100).toFixed(2)) : (figures.qty || 0);
  const search = $('saFilter').value.trim().toLowerCase();
  const rows = (data[SA.view] || []).filter(row => !search || String(row.name || '').toLowerCase().includes(search)
    || (SA.view === 'sku' && String(row.subcat || '').toLowerCase().includes(search)));
  const idHdr = SA.view === 'sku' ? ['SKU', 'Sub-Category', 'Color', 'Size']
    : [SA.view === 'color' ? 'Color' : 'Article', 'SKUs'];
  const lines = [idHdr.concat(data.labels).map(cell).join(',')];
  rows.forEach(row => {
    const idv = SA.view === 'sku' ? [row.name, row.subcat, row.color, row.size] : [row.name, row.skus];
    lines.push(idv.concat((row.m || []).map(valOf)).map(cell).join(','));
  });
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `sales-${SA.view}-${SA.brand}-${SA.metric}-${dToday()}.csv`;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
};

