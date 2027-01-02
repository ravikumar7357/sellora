/* ================= INVENTORY · INVENTORY AGE: how old the FBA stock is, per parent or per SKU =================
 * Screens: Inventory Age (tab 'age'; core/nav.js calls ensureAge when it opens), in the Ad Console look (.ag-* in
 * styles.css). A meta line with each brand's snapshot time (ageWhen); the toolbar card with the Parent ASINs / Child ASINs
 * view pills (ageViewParent, ageViewChild), the brand picker (ageBrandView: Ridhi, CPC or both), the search box
 * (ageFilter), Export (ageCsv) and Refresh both brands (ageGo); ageMsg is its message line. Below it: a sentence
 * and two lines to begin with (ageSay, ageFirst; in Advertising's look only), five number boxes
 * that also set the table's focus (ageKpis), the age mix bars (ageMix), and the table card — its title (ageTitle,
 * ageSub), the focus pills (ageFocusSeg: all / aged 181+ / over a year / healthy) and the table (ageTable, 25 rows a page:
 * ageTablePg), whose parent rows open to their SKUs.
 * Does: keeps the last ageing snapshot per brand in Firestore (age/SP, age/CPC) so the tab opens already populated
 * (loadAgeCache, saveAgeCache). Refresh asks the backend (baCall, in sales/brand-analytics.js) to create Amazon's
 * FBA inventory age report for each brand, polls until it is ready, caches it and redraws. The report's overlapping
 * day buckets are reduced to the non-overlapping set (ageRange, totalCols); only buckets starting at AGED_FROM days
 * count as "aged". renderAge draws the table in the chosen view (children rolled up per parent, shown with the
 * hand-corrected parent names from Listing audit — PNAME, AUDIT_MANUAL — or one row per SKU), applies the filter
 * and the clicked sort, the focus and the opened parents; renderAgeKpis and renderAgeMix build the boxes and the mix
 * from the same rows; Export downloads exactly what is on screen as a CSV.
 * Main functions: ageMsg, ageRange, totalCols, loadAgeCache, saveAgeCache, ensureAge, renderAge, renderAgeWhen,
 * renderAgeFirst, agePanel (one product's details), renderAgeKpis, renderAgeMix, ageBucketCls, prettyAge, and the Refresh both brands (ageGo) and Export (ageCsv) handlers. */

/* ---------- FBA inventory age ---------- */
// Snapshots are CACHED in Firestore (age/SP, age/CPC) so the tab opens already populated; the
// Refresh button is the only thing that goes back to Amazon, and it does BOTH brands in one go.
// The snapshot per brand: { cols, rows, at, left } — null until loaded.
const AGE = { SP: null, CPC: null };
// Brand key → the name shown on screen.
const BRAND_NAME = { SP: 'Ridhi', CPC: 'CPC' };
// AGE_VIEW: 'parent' (children rolled up) or 'child' (one row per SKU). AGE_LOADED: the cache has been read once.
let AGE_VIEW = 'parent', AGE_LOADED = false;
// "Aged" = genuinely old stock, not everything on hand. Only buckets STARTING at this many days
// count toward the total; 0-90 and 91-180 are healthy inventory and are shown but not totalled.
const AGED_FROM = 181;
let AGE_SORT = { k: '_t', dir: -1 };          // clicked column + direction
let AGE_RENDER = { rows: [], defs: [], val: () => '' };   // last rendered view, for the CSV export

// Write the message line under the toolbar; bad = true shows it in red (class err), otherwise muted.
function ageMsg(t, bad) {
  const m = $('ageMsg');
  m.textContent = t;
  m.className = bad ? 'err' : 'muted';
}

/**
 * Amazon ships OVERLAPPING age buckets (e.g. 0-to-90 alongside 0-to-30 / 31-to-60 / 61-to-90).
 * Summing every column double-counts — which is why a total could exceed the units on hand. Parse
 * each column's day range and keep only the finest set that doesn't overlap; those are what's totalled.
 */
// Parse one column header's day range: "inv-age-0-to-90-days" → [0, 90], "365-plus" → [365, Infinity];
// null when the header has no range.
function ageRange(h) {
  // Normalise separators first — "inv-age-0-to-90-days" has hyphens AROUND the "to".
  const s = String(h).replace(/[^a-z0-9]+/gi, ' ').toLowerCase().trim();
  let m = s.match(/(\d+)\s*(?:to|through)\s*(\d+)/);
  if (m) return [+m[1], +m[2]];
  m = s.match(/(\d+)\s*(?:plus|\+|and over|older)/);
  return m ? [+m[1], Infinity] : null;
}
// From all the age column headers keep only the non-overlapping buckets (the widest ones), sorted by start day.
function totalCols(cols) {
  const span = r => (r[1] === Infinity ? 1e9 : r[1] - r[0]);
  const parsed = cols.map(c => ({ c, r: ageRange(c) })).filter(x => x.r);
  // COARSEST first: Amazon ships both wide buckets (0-90) and narrow ones (0-30/31-60/61-90). Either
  // set totals the same, so prefer the wide ones — that's the 6-column view the report itself shows.
  parsed.sort((a, b) => span(b.r) - span(a.r));
  const keep = [];
  for (const p of parsed) if (!keep.some(q => p.r[0] < q.r[1] && q.r[0] < p.r[1])) keep.push(p);
  return keep.sort((a, b) => a.r[0] - b.r[0]).map(x => x.c);
}
// OLD STOCK, ONE RULE (2 Jan 2027): of those buckets, the ones that start at `from` days or later. Inventory Guard counts its "181+ days old" with it
// too (ads/inv-guard.js igAge), so both pages say the same number, whatever buckets Amazon's report has.
const agedColsOf = (cols, from = AGED_FROM) => totalCols(cols).filter(c => ageRange(c)[0] >= from);

/* ----- Firestore cache ----- */
// A kept snapshot that could not be read: brand → the error. Without it a failed read looked like "No snapshot yet".
const AGE_UNREAD = {};
// Read both brands' cached snapshots (age/SP, age/CPC) into AGE, expanding the compact keys saveAgeCache wrote. only: these brands.
async function loadAgeCache(only) {
  for (const b of only || ['SP', 'CPC']) {
    try {
      // --- load data ---
      const snap = await getDoc(doc(db, 'age', b));
      delete AGE_UNREAD[b];
      if (!snap.exists()) continue;                                 // none saved yet: the page says so
      const d = snap.data(), cols = d.cols || [];
      // --- expand the compact row keys (see saveAgeCache) ---
      AGE[b] = {
        cols,
        at: d.at && d.at.toDate ? d.at.toDate() : null,
        left: Math.max(0, (d.all || 0) - (d.rows || []).length),     // SKUs of Amazon's report that are not in these rows
        rows: (d.rows || []).map(r => ({
          sku: r.s,
          asin: r.i,
          parent: r.p,
          product: r.n,
          available: r.v,
          storage: r.g || 0,
          age: Object.fromEntries(cols.map((c, k) => [c, (r.a || [])[k] || 0])),
        })),
      };
    } catch (e) { if (!AGE[b]) AGE_UNREAD[b] = e; }                 // (figures already on the page stay)
  }
  AGE_LOADED = true;
}
// The brands on screen whose snapshot could not be read, and why: [{ what, why }], for the page kit's words (core/page-kit.js pkUnread).
const ageLost = pick => Object.keys(AGE_UNREAD).filter(b => pick === 'ALL' || b === pick)
  .map(b => ({ what: `${BRAND_NAME[b]}'s last stock report`, why: pkUnreadWhy(AGE_UNREAD[b]) || 'your account is not allowed to read it' }));
// "Try again", and the next opening: only what could not be read is asked for again.
async function ageAgain() {
  pkAloud('age', '');                                               // said again if it fails again
  await loadAgeCache(Object.keys(AGE_UNREAD));
  renderAge();
}
/* NOTHING LEFT OUT WITHOUT A WORD (2 Jan 2027). One document holds at most 1 MB. The page kept the first 1,500 SKUs and told nobody, so after a reload the
 * totals could be lower than just after a Refresh. Now every SKU is kept while there is room (about 4,000 of them). Past that the product names go first,
 * from the SKUs with the fewest units (the report comes sorted by units); only then whole SKUs, and the page says how many (left). */
const AGE_DOC_MAX = 1000000;
const ageUtf8 = s => { let n = 1; for (const c of String(s)) { const p = c.codePointAt(0); n += p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4; } return n; };
// What one row weighs in the document, counted as Firestore does: the keys, the words, 8 for a number, 32 for the row itself.
const ageRowSize = r => 32 + 14 + ageUtf8(r.s) + ageUtf8(r.i) + ageUtf8(r.p) + ageUtf8(r.n) + 8 * (2 + r.a.length);
function ageFit(list, max = AGE_DOC_MAX) {
  const rows = list.slice();
  let size = rows.reduce((t, r) => t + ageRowSize(r), 0);
  for (let i = rows.length - 1; i >= 0 && size > max; i--) if (rows[i].n) { size -= ageUtf8(rows[i].n) - 1; rows[i] = { ...rows[i], n: '' }; }
  while (rows.length && size > max) size -= ageRowSize(rows.pop());
  return rows;
}
// Write one brand's snapshot to Firestore age/{brand} with compact keys. at: when Amazon was asked for the report, as the backend says it;
// left out = now. all: how many SKUs Amazon's report had; kept in the document only when some are left out.
async function saveAgeCache(brand, cols, rows, at, all) {
  const keep = ageFit(rows.map(r => ({
    s: r.sku,
    i: r.asin || '',
    p: r.parent || '',
    n: (r.product || '').slice(0, 40),
    v: r.available || 0,
    g: r.storage || 0,
    a: cols.map(c => (r.age && r.age[c]) || 0),
  }))), of = Math.max(all || 0, rows.length);
  await setDoc(doc(db, 'age', brand), Object.assign({ cols, rows: keep, at: at || serverTimestamp() }, of > keep.length ? { all: of } : {}));
}
// Called when the tab opens: load the parent names, then the cached snapshots (first time only), and draw.
// The first time, the loading card of the Advertising pages (ads/ads-loading.js) stands in the page's place, with this page's words;
// a Refresh never shows it, because the last snapshot stays on screen meanwhile.
async function ensureAge() {
  if (AGE_F) AGE_F.read();                                          // a link, a refresh, the Back button: the view it names
  const first = !AGE_LOADED;
  ageLoading(first ? 0 : -1);
  try {
    // Parent names corrected by hand live in Listing audit (parentnames + manually-added parents);
    // load them so this tab shows the same names, not the raw Amazon product string.
    await loadParentNames();
    await loadManualParents();
    if (!AGE_LOADED) {
      ageLoading(1);
      ageMsg('Loading the last snapshot…');
      await loadAgeCache();
      ageMsg('');
    } else if (Object.keys(AGE_UNREAD).length) await loadAgeCache(Object.keys(AGE_UNREAD));
  } finally { ageLoading(-1); }                                     // gone before the page draws, or says what failed
  renderAge();
  ageKnow();
}
// done: how many of the two reads are in; -1: the card goes. Only a look: without it the page says its words as before.
function ageLoading(done) {
  try {
    if (done < 0) adsLoadOff('age');
    else adsLoadOn('age', { words: ['Opening your inventory age', 'How long each product has been at Amazon', 'table'], after: '.ag-toolbar', steps: adsLoadSteps(['Product names', 'The last stock reports'], done) });
  } catch (e) { /* the page's own words say it */ }
}

/* ----- Refresh (both brands) ----- */
// A snapshot's time in words, as the meta line (renderAgeWhen) and the message below say it: "29 Dec, 14:05".
const ageStamp = at => at.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// A REPORT WITH NO ROWS IS NOT A SNAPSHOT (2 Jan 2027). The backend answers "done" with no rows when Amazon's file is empty, and when
// its download failed (modules/inventory/README.md, odd behaviour 2 and 3). It used to be drawn and saved over the last good
// figures, for everybody. Now nothing is drawn or saved, and this says so: the same rule as saveStockDoc (core/stock-doc.js).
function ageEmptyWhy(brand) {
  const had = AGE[brand], good = !!(had && had.rows && had.rows.length);
  return 'Amazon sent a report with no stock in it, so '
    + (good ? `the figures${had.at ? ' of ' + ageStamp(had.at) : ' you had'} stay` : 'nothing was saved')
    + '. Try again in a few minutes.';
}
// Refresh both brands: for each brand ask Amazon for a fresh ageing report, poll until it is ready, cache it
// and redraw; failures are collected and shown at the end.
$('ageGo').onclick = async () => {
  // --- busy ---
  $('ageGo').disabled = true;
  $('ageGo').innerHTML = '<span class="spin"></span>Refreshing…';
  // ONE REPORT FOR 30 MINUTES (24 Dec 2026): when someone asked for this brand's report a little while ago, the backend hands over that
  // one (shared). It also says when Amazon was asked (at): the snapshot wears that time. Old Apps Script says neither: now.
  const failed = [], shared = [];
  // --- one brand at a time: create the report, poll, cache, draw ---
  for (const brand of ['SP', 'CPC']) {
    try {
      ageMsg(`${BRAND_NAME[brand]}: asking Amazon to build the ageing report…`);
      const c = await baCall({ age: 'create', brand });
      if (!c.reportId) throw new Error(c.error || 'could not create report');
      let done = null;
      for (let i = 0; i < 32 && !done; i++) {                       // ~8 min ceiling per brand
        await new Promise(r => setTimeout(r, i === 0 ? 8000 : 15000));
        const d = await baCall({ age: 'poll', id: c.reportId, brand });
        if (d.status === 'done') done = d;
        else ageMsg(`${BRAND_NAME[brand]}: report building… (${Math.round((i * 15 + 8) / 6) / 10} min)`);
      }
      if (!done) throw new Error('report took too long');
      const cols = done.ageCols || [], rows = done.rows || [];
      if (!rows.length) throw new Error(ageEmptyWhy(brand));          // the last good figures and their time stay, here and as saved
      const asked = c.at && !isNaN(Date.parse(c.at)) ? new Date(c.at) : null;
      AGE[brand] = { cols, rows, at: asked || new Date(), left: Math.max(0, (Number(done.total) || 0) - rows.length) };
      delete AGE_UNREAD[brand];
      if (asked && c.shared) shared.push(`${asked.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} (${BRAND_NAME[brand]})`);
      renderAge();                                                  // drawn first: a save that fails does not hide new figures
      try { await saveAgeCache(brand, cols, rows, asked, Number(done.total) || 0); } catch (e) {
        failed.push(`${BRAND_NAME[brand]}: the new figures are on this screen but were not saved, so the next visit shows the ones before (${saveErrWhy(e)})`);
      }
    } catch (e) { failed.push(`${BRAND_NAME[brand]}: ${e.message || e}`); }
  }
  AGE_LOADED = true;
  // --- report what failed ---
  // Amazon's Reports API allows roughly ONE report per minute, so back-to-back refreshes hit a 429.
  // Say that plainly instead of dumping the raw SP-API error — the cached snapshot is still on screen.
  const quota = failed.some(f => /429|QuotaExceeded/i.test(f));
  ageMsg(quota
    ? 'Amazon’s report quota is used up (it allows about one report a minute). '
      + 'Wait ~10 minutes and refresh again — the snapshot below is the last successful pull.'
    : failed.concat(shared.length ? `Someone had just asked Amazon, so this is the report of ${shared.join(' and ')}. A new one can be made 30 minutes after that.` : []).join('  ·  '), failed.length > 0);
  // --- back to normal ---
  $('ageGo').disabled = false;
  $('ageGo').textContent = 'Refresh both brands';
};

// Toolbar events: typing in the filter or changing the brand redraws; the two view buttons switch the view.
// (the search waits until the typing stops: the whole page was drawn again at every key)
{ let t = 0; $('ageFilter').addEventListener('input', () => { clearTimeout(t); t = setTimeout(renderAge, 200); }); }
$('ageBrandView').addEventListener('change', renderAge);
$('ageViewParent').onclick = () => { AGE_VIEW = 'parent'; renderAge(); };
$('ageViewChild').onclick = () => { AGE_VIEW = 'child'; renderAge(); };

// AGE_FOCUS: which rows the table shows — 'all', 'aged' (some stock 181+ days), 'year' (some stock 366+ days) or 'healthy'
// (nothing past 180 days). The number boxes and the pills over the table both set it.
// AGE_OPEN: the parent rows opened to their SKUs, keyed parent|brand.
let AGE_FOCUS = 'all';
const AGE_OPEN = new Set();
// "Over a year" = buckets STARTING at this many days (366-455, 456+); 331-365 is still under a year.
const AGE_YEAR_FROM = 366;
$('ageFocusSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-f]');
  if (b) { AGE_FOCUS = b.dataset.f; renderAge(); }
});

/* THE FILTERS IN THE ADDRESS, and as saved views (2 Jan 2027, as on the Advertising pages: core/page-kit.js pkFilters): "#age?brand=CPC&view=child&show=year".
 * A link opens the same view; only what is not the default stands in it. Something the page does not know falls back to the default. */
const AGE_F_DEF = { brand: 'ALL', view: 'parent', show: 'all', by: '_t', dir: 'down' };
const AGE_F = typeof pkFilters === 'function' ? pkFilters('age', {
  get: () => ({ brand: $('ageBrandView').value, q: $('ageFilter').value.trim(), view: AGE_VIEW, show: AGE_FOCUS, by: AGE_SORT.k, dir: AGE_SORT.dir > 0 ? 'up' : 'down' }),
  set: (o, reset) => {
    if ('brand' in o || reset) $('ageBrandView').value = ['SP', 'CPC'].includes(o.brand) ? o.brand : 'ALL';
    if ('q' in o || reset) $('ageFilter').value = String(o.q || '');
    if ('view' in o || reset) AGE_VIEW = o.view === 'child' ? 'child' : 'parent';
    if ('show' in o || reset) AGE_FOCUS = ['aged', 'year', 'healthy'].includes(o.show) ? o.show : 'all';
    if ('by' in o || 'dir' in o || reset) AGE_SORT = { k: String(o.by || '_t'), dir: o.dir === 'up' ? 1 : -1 };
  },
  def: AGE_F_DEF, views: 'ageViews', redraw: () => renderAge(),
}) : null;
// Another view's link, followed while this page is open (as on Budgets, ads/budgets.js): the whole view it names, and nothing of the one before.
window.addEventListener('hashchange', () => {
  if (!AGE_F || !AGE_LOADED || TAB_NOW !== 'age' || $('paneAge').classList.contains('hide') || tabFromHash() !== 'age') return;
  AGE_F.set(Object.assign({}, AGE_F_DEF, pkHashGet('age')), true);
  renderAge();
});

// The colour an age bucket wears, by its first day, green → red: ag-b0 0-90 … ag-b5 456+ (styles.css, INVENTORY AGE).
function ageBucketCls(c) {
  const r = ageRange(c), d = r ? r[0] : 0;
  return 'ag-b' + (d < 91 ? 0 : d < 181 ? 1 : d < 331 ? 2 : d < AGE_YEAR_FROM ? 3 : d < 456 ? 4 : 5);
}
// Shared formatters for this tab.
const ageNf = v => Number(v || 0).toLocaleString('en-US');
const ageUsd = v => '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ageEsc = s => String(s == null ? '' : s)
  .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const agePct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// A snapshot older than this many days wears amber, here and in the dot beside the title (runtime/ppc-layout.js stockState).
const AGE_OLD_DAYS = 7;
// What the dot says of this page: each brand on screen, its report's day and time in words, whether it is old, and whether it could not be read (lost).
// null until the kept ones are read.
function ageReports() {
  if (!AGE_LOADED) return null;
  const pick = $('ageBrandView').value;
  return (pick === 'ALL' ? ['SP', 'CPC'] : [pick]).map(b => {
    const at = AGE[b] && AGE[b].at;
    return { name: BRAND_NAME[b], lost: !at && b in AGE_UNREAD, day: at ? at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '', at: at ? ageStamp(at) : '', old: !!at && Date.now() - at.getTime() > AGE_OLD_DAYS * 864e5 };
  });
}
// The meta line's right side: when each brand on screen was last pulled; amber once older than a week.
function renderAgeWhen(pick) {
  const list = pick === 'ALL' ? ['SP', 'CPC'] : [pick];
  $('ageWhen').innerHTML = list.map(b => {
    const at = AGE[b] && AGE[b].at;
    if (!at) return `<span>${BRAND_NAME[b]}: ${b in AGE_UNREAD ? 'could not be read' : 'no snapshot yet'}</span>`;
    const old = Date.now() - at.getTime() > AGE_OLD_DAYS * 864e5;
    const t = ageStamp(at);
    return `<span class="${old ? 'is-old' : ''}" title="${ageEsc(at.toLocaleString())}">${BRAND_NAME[b]} updated <b>${t}</b></span>`;
  }).join('  ·  ');
}

/* THE PRODUCT'S NAME AND PHOTO (2 Jan 2027): the same ones as on Product Performance (core/product.js). They come after the page is drawn and never hold it up:
 * the names of Listing Health, the photos for who may see them there (pxImages asks), and each SKU's colour and size from Sellora's own stock copy. */
const AGE_MORE = {};                                                // brand → stockMore (core/stock-doc.js)
const ageMoreOf = r => (AGE_MORE[r.brand] && AGE_MORE[r.brand].v[r.sku]) || {};
let AGE_KNOWN = false;
async function ageKnow() {
  if (AGE_KNOWN || !(AGE.SP || AGE.CPC)) return;
  AGE_KNOWN = true;
  const jobs = [pxImages, async () => { if (!H_LOADED) await loadHealthCache(); }].concat(['SP', 'CPC'].filter(b => AGE[b])
    .map(b => async () => { const m = await stockMore(b); if (m) AGE_MORE[b] = m; }));
  await Promise.all(jobs.map(f => f().catch(() => { /* the title Amazon gives stays */ })));
  pdAgain();
}
PD_AGAIN.push(() => { if (TAB_NOW === 'age' && AGE_LOADED) renderAge(); });
// What to call a parent: the name typed by hand or Listing Health's, a parent added by hand in Listing audit, its category, the stock copy's sub-category, then Amazon's title.
function ageCalled(o) {
  const e = { key: o.parent, parent: o.parent, asins: o.kids.map(k => String(k.asin || '').toUpperCase()).filter(Boolean), brand: o.brand };
  return pxNameOf(e) || AUDIT_MANUAL?.[o.brand]?.[o.parent]?.name || pxCatOf(e) || o.kids.map(k => ageMoreOf(k).s).find(Boolean) || o.product || '';
}
// "Blue · 72 in" of one SKU, or ''.
const ageLook = r => { const m = ageMoreOf(r); return [m.c, m.z].filter(Boolean).join(' · ') || pxSize(String(r.asin || '').toUpperCase()); };

// The SKUs (each with its brand) rolled up into their parents.
function ageParents(rows, cols) {
  const g = {};
  rows.forEach(r => {
    const key = (r.parent || r.asin || r.sku) + '|' + r.brand;
    const o = g[key] || (g[key] = {
      key,
      parent: r.parent || r.asin || '—',
      brand: r.brand,
      product: r.product,
      children: 0,
      available: 0,
      storage: 0,
      age: {},
      kids: [],
    });
    o.children++;
    o.available += r.available || 0;
    o.storage += r.storage || 0;
    o.kids.push(r);
    cols.forEach(c => { o.age[c] = (o.age[c] || 0) + (r.age[c] || 0); });
  });
  // Show the hand-corrected parent name (from Listing audit) in the Product column when there is
  // one; otherwise keep the Amazon product string this snapshot already holds.
  Object.values(g).forEach(o => {
    const fixed = PNAME[o.brand]?.[o.parent]?.v || AUDIT_MANUAL?.[o.brand]?.[o.parent]?.name;
    if (fixed) o.product = fixed;
    o.name = ageCalled(o);
    o.kids.forEach(k => { k.name = o.name; });                     // a SKU wears its parent's name
  });
  return Object.values(g);
}

/* WHAT THE PAGE SAYS FIRST, in Advertising's look (2 Jan 2027). One sentence with the boxes' own figures (the search counts, the focus does not), and two lines
 * to begin with in "Actions at a Glance", the card of the Overview (core/page-kit.js pkGlance). The lines look at all the stock of the brands on screen,
 * whatever is searched, and each is a link to its own rows. */
const AGE_IC = {
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17.5v.01"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6.5v11"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19 13 11"/>',
};
const ageUsd0 = v => '$' + ageNf(Math.round(v || 0));
// "1 unit has", "12 units have"
const ageUnits = (n, one, many) => `${ageNf(n)} unit${n === 1 ? ' ' + one : 's ' + many}`;
// t: the boxes' sums (ageTally). Storage is Amazon's estimate for the whole of the stock, so the words say so: it is never the cost of the old units.
function ageSay(t, q) {
  if (!t.n || !(t.avail || t.units)) return '';
  const p = t.avail ? t.aged / t.avail * 100 : 0, all = `the ${ageUnits(t.avail, q ? 'found' : 'there', q ? 'found' : 'there')}`;
  const head = t.aged ? `${ageUnits(t.aged, 'has', 'have')} sat at Amazon for over six months.` : 'Nothing has sat at Amazon for over six months.';
  const lines = [t.aged && t.avail ? `That is ${p < 1 ? 'under 1' : Math.round(p)}% of ${all}.` : t.avail ? `${ageUnits(t.avail, 'is', 'are')} there.` : '',
    t.storage >= 0.5 ? `Storage for all ${q ? 'of these' : 'the stock'}, old and new, is about ${ageUsd0(t.storage)} a month.` : '', 'Press a box to see only those products.'];
  return `<h2>${ageEsc((q ? `“${q}”: ` : '') + head)}</h2><p>${ageEsc(lines.filter(Boolean).join(' '))}</p>`;
}
// The lines: { href, open (the parent to open), … } for pkGlance. ps: the parents, stamped.
function ageFirstList(ps, pick) {
  const L = [], at = pick === 'ALL' ? {} : { brand: pick }, old = ps.filter(r => r._y > 0), year = old.reduce((s, r) => s + r._y, 0);
  const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${AGE_IC[k]}</svg>`;
  if (year) {
    L.push({ href: pkHref('age', { ...at, show: 'year' }), tip: 'Show the parents that hold them', tone: 'down', icon: ic('alert'),
      name: `${ageUnits(year, 'is', 'are')} over a year old`, sub: `In ${ageNf(old.length)} of ${ageNf(ps.length)} parent${ps.length === 1 ? '' : 's'}`, v: '' });
  }
  const top = ps.reduce((a, r) => (r.storage > (a ? a.storage : 0) ? r : a), null);
  if (top && top.storage >= 0.5) {
    L.push({ href: pkHref('age', { ...at, q: top.parent }), open: top.key, tip: `${top.product || top.parent}: see its SKUs`, tone: 'join', icon: ic('coin'),
      name: `${top.name || top.parent} costs the most storage`, sub: `${ageUnits(top.available, 'at Amazon', 'at Amazon')} in ${ageNf(top.children)} SKU${top.children === 1 ? '' : 's'}, ${ageNf(top._t)} of them over six months old`, v: `${ageUsd0(top.storage)} a month` });
  }
  return L;
}
function renderAgeFirst(ps, pick) {
  const el = $('ageFirst'), list = ageFirstList(ps, pick), at = pick === 'ALL' ? {} : { brand: pick };
  el.innerHTML = pkGlance({ title: 'Actions at a Glance', list, of: list.length, none: 'Nothing is over a year old, and the report has no storage cost.',
    more: { href: pkHref('age', { ...at, show: 'aged' }), t: 'All stock over six months old', tip: 'Show the parents that hold it' } });
  // A line followed: its parent is open, and the table comes into view once it is drawn (the address is the link's own).
  el.onclick = e => {
    const a = e.target.closest('a[href]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    const x = list.find(l => l.href === a.getAttribute('href'));
    if (x && x.open) AGE_OPEN.add(x.open);
    setTimeout(() => $('ageCard').scrollIntoView({ block: 'start' }), 60);
  };
}

/* ONE PRODUCT'S DETAILS (2 Jan 2027), in the details panel of the Advertising pages (core/page-kit.js pkDrawerOpen: Esc closes it, the focus goes back). A
 * product's name opens it: a parent's in the table, a SKU's under its parent or in Child ASINs; a click anywhere else on a parent still shows its SKUs.
 * It says which SKUs hold the oldest stock, how old the units are, and what Sellora's own stock copy knows besides (unsellable, AWD, the months on
 * the way). What that copy does not say is "not known", never 0. */
const AGE_DR_TOP = 12;
const ageKeyOf = r => (r.kids ? 'p|' + r.key : 's|' + r.brand + '|' + r.sku);
// The parent or SKU a key names, among what the table shows.
function ageFind(key) {
  for (const r of AGE_RENDER.rows) {
    if (ageKeyOf(r) === key) return r;
    const k = (r.kids || []).find(x => ageKeyOf(x) === key);
    if (k) return AGE_RENDER.stamp({ ...k });
  }
  return null;
}
// The stock copy's facts for some SKUs added up: { u, in, to, r: { month: units } }; each null when the copy does not know it.
function ageMoreSum(skus) {
  const on = (((skus[0] && AGE_MORE[skus[0].brand]) || {}).on) || {}, M = skus.map(ageMoreOf), add = f => M.reduce((t, m) => t + (f(m) || 0), 0), now = new Date().toISOString().slice(0, 7);
  const r = {};
  M.forEach(m => Object.entries(m.r || {}).forEach(([ym, n]) => { if (ym >= now) r[ym] = (r[ym] || 0) + n; }));
  return { u: on.unsellable ? add(m => m.u) : null, in: on.awd ? add(m => m.w && m.w[0]) : null, to: on.awd ? add(m => m.w && m.w[1]) : null, r: on.months ? r : null };
}
const ageMonth = ym => new Date(ym + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
function agePanel(r) {
  const S = AGE_RENDER.stamp, skus = (r.kids || [r]).map(k => S({ ...k })).sort((a, b) => b._y - a._y || b._t - a._t || b.available - a.available), all = S({ ...r }), m = ageMoreSum(skus);
  const fig = (t, v) => `<div><small>${t}</small><b>${v == null ? 'not known' : v}</b></div>`, n = v => (v == null ? null : ageNf(v));
  const row = k => `<tr><td><b>${ageEsc(ageLook(k) || k.product || k.sku)}</b><small>${ageEsc(k.sku)}</small></td><td class="num">${ageNf(k.available)}</td><td class="num">${ageNf(k._t)}</td><td class="num">${ageNf(k._y)}</td><td class="num">${k.storage ? ageUsd(k.storage) : '—'}</td></tr>`;
  const more = skus.length - AGE_DR_TOP, months = m.r && Object.keys(m.r).sort();
  return { key: 'age:' + ageKeyOf(r), title: r.name || r.product || r.parent,
    sub: `${BRAND_NAME[r.brand]} · ${ageUnits(r.available, 'at Amazon', 'at Amazon')} · ${ageNf(all._t)} over six months old`,
    head: pkProduct(r.kids ? r.parent : r.asin, skus.map(k => k.sku), r.product || r.name, '', r.kids ? {} : { parent: r.parent }),
    titles: { why: r.kids ? 'Its SKUs, the oldest stock first' : 'Its stock', numbers: 'How old the units are', product: 'Also known about its stock' },
    why: `<div class="ag-dtw"><table class="ag-dt"><thead><tr><th>SKU</th><th class="num">Available</th><th class="num">Over six months</th><th class="num">Over a year</th><th class="num">Storage a month</th></tr></thead><tbody>${skus.slice(0, AGE_DR_TOP).map(row).join('')}</tbody></table></div>`
      + (more > 0 ? `<p class="ag-dtn">and ${ageNf(more)} more SKU${more === 1 ? '' : 's'}. Click the product's row in the table to see every one.</p>` : ''),
    numbers: `<div class="pk-figrow ag-dtf">${AGE_RENDER.cols.map(c => fig(prettyAge(c), `${ageNf(r.age[c] || 0)} <i>${agePct(r.age[c] || 0, all._b)}%</i>`)).join('')}</div>`,
    product: `<div class="pk-figrow ag-dtf">${fig('Unsellable', n(m.u))}${fig('In AWD', n(m.in))}${fig('On the way to AWD', n(m.to))}${months && months.length ? months.map(ym => fig('Expected ' + ageMonth(ym), ageNf(m.r[ym]))).join('') : fig('Expected by month', m.r ? 'none' : null)}</div>`
      + '<p class="ag-dtn">From Sellora’s own copy of Amazon’s stock. AWD is Amazon’s long-term warehouse.</p>' };
}
function ageOpen(key) {
  const r = ageFind(key);
  if (r) pkDrawerOpen(agePanel(r));
}

// Draw the whole screen from AGE: the meta line, the number boxes, the age mix and the table for the chosen brands, view,
// search, focus and sort.
function renderAge() {
  // --- view buttons and focus pills ---
  $('ageViewParent').classList.toggle('on', AGE_VIEW === 'parent');
  $('ageViewChild').classList.toggle('on', AGE_VIEW === 'child');
  $('ageFocusSeg').querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === AGE_FOCUS));

  if (AGE_F) AGE_F.write();

  // --- which brands; the first-run card when nothing is cached yet ---
  const pick = $('ageBrandView').value;
  renderAgeWhen(pick);
  const brands = (pick === 'ALL' ? ['SP', 'CPC'] : [pick]).filter(b => AGE[b]);
  // --- what could not be read, with "Try again": in the page's place when nothing else is there, else over the figures ---
  const lost = ageLost(pick), say = lost.length ? pkUnread(lost) : '', aloud = say ? pkAloud('age', say) : '';      // (read aloud once, not at every filter)
  $('ageUnread').classList.toggle('hide', !lost.length);
  $('ageUnread').innerHTML = !lost.length ? '' : !brands.length
    ? pkError({ title: lost.length > 1 ? 'Could not load the stock reports' : `Could not load ${lost[0].what}`, why: [...new Set(lost.map(x => x.why))].map(w => w.charAt(0).toUpperCase() + w.slice(1) + '.').join(' '), retry: pkRetry('age', ageAgain) })
    : `<p class="ag-lost"${aloud}><span class="err">${pkEsc(say)}</span> The figures below are without it. ${pkRetryBtn('age', ageAgain)}</p>`;
  $('ageCard').classList.toggle('hide', !brands.length);            // (no table to show: no empty card with its pills)
  if (!brands.length) {
    $('ageResult').classList.remove('hide');
    $('ageKpis').innerHTML = lost.length === (pick === 'ALL' ? 2 : 1) ? '' : '<div class="ag-first"><b>No snapshot yet</b>Hit “Refresh both brands” to pull the FBA '
      + 'inventory age report from Amazon. It takes a few minutes per brand; after that the tab opens straight away.</div>';
    $('ageSay').innerHTML = $('ageFirst').innerHTML = '';
    $('ageMix').classList.add('hide');
    $('ageMix').innerHTML = '';
    $('ageTitle').textContent = '';
    $('ageSub').textContent = '';
    $('ageTable').innerHTML = '';
    $('ageTablePg').innerHTML = '';
    return;
  }

  // --- the age columns, the "aged" and "over a year" totals ---
  // Only the non-overlapping buckets are shown AND totalled — the redundant narrow ones are dropped.
  const allCols = [...new Set(brands.flatMap(b => AGE[b].cols))];
  const cols = totalCols(allCols);
  const startOf = c => { const r = ageRange(c); return r ? r[0] : 0; };
  const agedCols = agedColsOf(allCols);
  const yearCols = agedColsOf(allCols, AGE_YEAR_FROM);
  const sumOf = (r, cs) => cs.reduce((s, c) => s + (r.age[c] || 0), 0);
  const stamp = r => {
    r._t = sumOf(r, agedCols);
    r._y = sumOf(r, yearCols);
    r._b = sumOf(r, cols);                                        // every unit in a bucket — the age mix's whole
    r._p = r.available ? r._t / r.available : 0;                  // aged share of what is available
    return r;
  };
  const multiBrand = brands.length > 1;
  const unit = AGE_VIEW === 'parent' ? 'parents' : 'SKUs';

  // --- rows: one per SKU, each tagged with its brand ---
  let rows = brands.flatMap(b => AGE[b].rows.map(r => ({ ...r, brand: b })));

  const parents = ageParents(rows, cols);
  renderAgeFirst(parents.map(stamp), pick);
  if (AGE_VIEW === 'parent') rows = parents;

  // --- search, then the totals per row ---
  // The boxes and the age mix are built from these rows (search applied, focus not), so clicking a box never moves the boxes.
  const q = $('ageFilter').value.trim().toLowerCase();
  if (q) rows = rows.filter(r => ((r.sku || '') + ' ' + (r.asin || '') + ' ' + (r.parent || '') + ' '
    + (r.product || '') + ' ' + (r.name || '') + ' ' + (r.kids || []).map(k => k.sku + ' ' + (k.asin || '')).join(' ')).toLowerCase().includes(q));
  rows.forEach(stamp);

  // --- focus: what the table shows ---
  const FOCUS = {
    all: () => true,
    aged: r => r._t > 0,
    year: r => r._y > 0,
    healthy: r => r._t === 0 && r._b > 0,
  };
  const shown = rows.filter(FOCUS[AGE_FOCUS] || FOCUS.all);

  // --- column definitions ---
  // Column definitions drive the header, the body, the sorting and the CSV — one source of truth. nocsv: on screen only.
  const defs = [];
  if (AGE_VIEW === 'parent') {
    defs.push({ k: 'parent', t: 'Parent ASIN', frz: 1 });
    if (multiBrand) defs.push({ k: 'brand', t: 'Brand', map: r => BRAND_NAME[r.brand] });
    defs.push({ k: 'children', t: 'Children', num: 1 });
  } else {
    defs.push({ k: 'sku', t: 'SKU', frz: 1 });
    if (multiBrand) defs.push({ k: 'brand', t: 'Brand', map: r => BRAND_NAME[r.brand] });
    defs.push({ k: 'asin', t: 'ASIN', mono: 1 }, { k: 'parent', t: 'Parent ASIN', mono: 1 });
  }
  defs.push({ k: 'product', t: 'Product', map: r => r.name, csv: r => r.product });      // the CSV keeps Amazon's title, as it always had
  // On screen the two figures that matter most sit next to the product, before the buckets; the CSV keeps its old
  // order (buckets, then these two — csvLast), so a sheet built on the export does not shift.
  defs.push({ k: 'available', t: 'Available', num: 1 });
  defs.push({ k: '_t', t: `Total aged ${AGED_FROM}+`, num: 1, bold: 1, csvLast: 1 });
  defs.push({ k: 'storage', t: 'Est. storage $', csvT: 'Est. Storage $', num: 1, money: 1, csvLast: 2 });
  defs.push({ k: '_p', t: 'Age mix', mix: 1, nocsv: 1 });
  cols.forEach(c => defs.push({ k: c, t: prettyAge(c), csvT: ageCsvTitle(c), num: 1, age: 1, aged: startOf(c) >= AGED_FROM,
    cls: ageBucketCls(c) }));

  // --- sort by the clicked column (numbers numerically, text alphabetically) ---
  const val = (r, d) => d.age ? (r.age[d.k] || 0) : (d.map ? d.map(r) : r[d.k]);
  const sd = defs.find(d => d.k === AGE_SORT.k) || defs.find(d => d.k === '_t');
  const cmp = (a, b) => {
    const x = val(a, sd), y = val(b, sd);
    const c = (typeof x === 'number' && typeof y === 'number')
      ? x - y
      : String(x || '').localeCompare(String(y || ''));
    return c * (sd.k === AGE_SORT.k ? AGE_SORT.dir : -1);
  };
  shown.sort(cmp);

  AGE_RENDER = { rows: shown, defs, val, brands, cols, stamp, q, by: sd.t };     // remembered for the CSV and the Excel file
  // 25 rows a page, as on the Advertising pages (ads/ads-numbers.js); another view, brand, search, focus or sort starts at page 1. The boxes, the TOTAL row,
  // the tints and the export count every row, on whatever page it is.
  const page = adsPage('ageTable', shown.length, [AGE_VIEW, pick, q, AGE_FOCUS, sd.k, AGE_SORT.dir]);

  // --- boxes and age mix ---
  $('ageResult').classList.remove('hide');
  renderAgeKpis(rows, brands, unit, cols);
  renderAgeMix(rows, brands, cols);

  // --- the table card's title and line ---
  const TITLES = {
    all: AGE_VIEW === 'parent' ? 'Every parent ASIN' : 'Every SKU',
    aged: `${AGE_VIEW === 'parent' ? 'Parents' : 'SKUs'} holding stock aged ${AGED_FROM}+ days`,
    year: `${AGE_VIEW === 'parent' ? 'Parents' : 'SKUs'} holding stock over a year old`,
    healthy: `${AGE_VIEW === 'parent' ? 'Parents' : 'SKUs'} with nothing past 180 days`,
  };
  const left = brands.reduce((t, b) => t + (AGE[b].left || 0), 0);
  $('ageTitle').textContent = TITLES[AGE_FOCUS] || TITLES.all;
  $('ageSub').textContent = `${ageNf(shown.length)} of ${ageNf(rows.length)} ${unit} · sorted by ${sd.t}`
    + `${(sd.k === AGE_SORT.k ? AGE_SORT.dir : -1) < 0 ? ', largest first' : ', smallest first'}`
    + (AGE_VIEW === 'parent' ? ' · click a parent to see its SKUs, its name for the details' : ' · click a name for the details')
    + (left ? ` · ${ageNf(left)} SKU${left === 1 ? '' : 's'} with the fewest units did not fit and ${left === 1 ? 'is' : 'are'} not in these figures` : '');

  // --- build table: cell pieces ---
  const dash = '<span class="ag-dash">—</span>';
  const n = v => (v ? ageNf(v) : dash);
  const money = v => (v ? ageUsd(v) : dash);
  // Each aged column's largest figure on screen, so a chip's tint says how big it is next to the rest.
  const colMax = {};
  defs.filter(d => d.aged).forEach(d => { colMax[d.k] = Math.max(0, ...shown.map(r => r.age[d.k] || 0)); });
  const heat = (v, d) => {
    const f = colMax[d.k] ? v / colMax[d.k] : 0;
    return `<span class="ag-heat ${d.cls} ag-h${f > .66 ? 4 : f > .33 ? 3 : f > .1 ? 2 : 1}">${ageNf(v)}</span>`;
  };
  // The row's own age mix: one segment per bucket, as wide as its share of the row's units.
  const mini = r => {
    if (!r._b) return dash;
    const tip = cols.filter(c => r.age[c]).map(c => `${prettyAge(c)}: ${ageNf(r.age[c])} (${agePct(r.age[c], r._b)}%)`).join('\n');
    return `<div class="ag-mini" title="${ageEsc(tip)}">` + cols.filter(c => r.age[c])
      .map(c => `<i class="${ageBucketCls(c)}" style="flex:${r.age[c]}"></i>`).join('') + '</div>';
  };
  const tot = r => {
    if (!r._t) return dash;
    const p = Math.round(r._p * 100);
    const lvl = p >= 50 ? 'is-hi' : p >= 20 ? 'is-mid' : '';
    return `<span class="ag-tot"><b>${ageNf(r._t)}</b>${r.available ? `<small class="${lvl}">${p}% of available</small>` : ''}</span>`;
  };
  const chev = '<span class="ag-chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></span>';

  // One cell. kid = a SKU row under an opened parent.
  const cell = (r, d, kid) => {
    const v = val(r, d);
    const num = d.num ? 'num' : '';
    const frz = d.frz ? 'frz ' : '';
    if (d.frz) {
      if (kid) return `<td class="frz"><span class="ag-id">${ageEsc(r.sku)}</span></td>`;
      const lead = AGE_VIEW === 'parent' ? chev : '';
      return `<td class="frz">${lead}<span class="ag-id">${ageEsc(v)}</span></td>`;
    }
    if (d.k === 'brand') return kid ? '<td></td>' : `<td><span class="ag-brand is-${r.brand}">${ageEsc(v)}</span></td>`;
    if (d.k === 'children') return kid ? '<td></td>' : `<td class="num"><span class="ag-kids">${ageNf(v)}</span></td>`;
    if (d.mono) return `<td>${v ? `<span class="ag-id">${ageEsc(v)}</span>` : dash}</td>`;
    if (d.k === 'product') {
      // under an open parent the SKU's colour and size say which one it is (its name is the line above)
      const look = AGE_VIEW === 'parent' && !kid ? '' : ageLook(r), main = kid ? look || r.product : v, sub = kid ? r.asin : look;
      const as = (r.kids ? [r.parent].concat(r.kids.map(k => k.asin)) : [r.asin]).map(a => String(a || '').toUpperCase());
      return `<td><div class="ag-prodc">${pxPic(as, v, true, r.product || v)}<div><button type="button" class="ag-prod" data-ago="${ageEsc(ageKeyOf(r))}" aria-haspopup="dialog" title="${ageEsc(r.product || v)}">${ageEsc(main) || '—'}</button>${sub ? `<small>${ageEsc(sub)}</small>` : ''}</div></div></td>`;
    }
    if (d.mix) return `<td class="ag-mixc">${mini(r)}</td>`;
    if (d.age) return d.aged
      ? `<td class="${num}">${v ? heat(v, d) : dash}</td>`
      : `<td class="${num} ag-fresh">${n(v)}</td>`;
    if (d.k === '_t') return `<td class="${num}">${tot(r)}</td>`;
    if (d.money) return `<td class="${frz}${num}">${money(v)}</td>`;
    return `<td class="${frz}${num}">${n(v)}</td>`;
  };

  // --- build table: header (a group row over the age columns, then the titles) ---
  const firstAge = defs.findIndex(d => d.age);
  const nFresh = defs.filter(d => d.age && !d.aged).length, nAged = defs.filter(d => d.aged).length;
  const grp = firstAge < 0 ? '' : '<tr class="ag-grp">'
    + `<th colspan="${firstAge}"></th>`
    + (nFresh ? `<th colspan="${nFresh}" class="ag-g-ok"><span>Healthy · under ${AGED_FROM} days</span></th>` : '')
    + (nAged ? `<th colspan="${nAged}" class="ag-g-aged"><span>Aged · ${AGED_FROM}+ days</span></th>` : '')
    + (defs.length - firstAge - nFresh - nAged > 0 ? `<th colspan="${defs.length - firstAge - nFresh - nAged}"></th>` : '')
    + '</tr>';
  const sortDir = sd.k === AGE_SORT.k ? AGE_SORT.dir : -1;
  const head = '<thead>' + grp + '<tr>' + defs.map(d => {
    const on = d.k === sd.k;
    const arw = on ? `<span class="ag-arw">${sortDir < 0 ? '↓' : '↑'}</span>` : '';
    return `<th data-k="${ageEsc(d.k)}" class="${d.frz ? 'frz ' : ''}${d.num ? 'num ' : ''}${on ? 'is-sorted' : ''}"`
      + `>${ageEsc(d.t)}${arw}</th>`;
  }).join('') + '</tr></thead>';

  // --- build table: body (an opened parent is followed by its SKUs, largest aged first) ---
  const body = shown.slice(page.from, page.to).map(r => {
    if (AGE_VIEW !== 'parent') return '<tr>' + defs.map(d => cell(r, d, false)).join('') + '</tr>';
    const open = AGE_OPEN.has(r.key);
    let h = `<tr class="ag-prow${open ? ' is-open' : ''}" data-key="${ageEsc(r.key)}" tabindex="0" aria-expanded="${open}">`
      + defs.map(d => cell(r, d, false)).join('') + '</tr>';
    if (open) {
      const kids = r.kids.map(k => stamp({ ...k })).sort((a, b) => b._t - a._t || b.available - a.available);
      h += kids.map(k => '<tr class="ag-kid">' + defs.map(d => cell(k, d, true)).join('') + '</tr>').join('');
    }
    return h;
  }).join('');

  // --- build table: TOTAL row ---
  const all = { age: {}, available: 0, storage: 0, children: 0 };
  shown.forEach(r => {
    all.available += r.available || 0;
    all.storage += r.storage || 0;
    all.children += r.children || 0;
    cols.forEach(c => { all.age[c] = (all.age[c] || 0) + (r.age[c] || 0); });
  });
  stamp(all);
  const foot = shown.length ? '<tfoot><tr>' + defs.map((d, i) => {
    if (i === 0) return `<td class="frz">TOTAL${page.on ? `<small class="ag-allrows">all ${ageNf(shown.length)} ${unit}</small>` : ''}</td>`;
    if (d.mix) return `<td class="ag-mixc">${mini(all)}</td>`;
    if (d.k === '_t') return `<td class="num">${tot(all)}</td>`;
    if (!d.num) return '<td></td>';
    const v = d.age ? all.age[d.k] : all[d.k];
    return `<td class="num">${d.money ? money(v) : n(v)}</td>`;
  }).join('') + '</tr></tfoot>' : '';

  const empty = `<tr><td colspan="${defs.length}" class="ag-empty"><b>Nothing to show</b>`
    + (q || AGE_FOCUS !== 'all'
      ? `No ${unit} match${q ? ` “${ageEsc(q)}”` : ''}${AGE_FOCUS !== 'all' ? ' in this focus — pick “All stock” above' : ''}.`
      : `No ${unit} in this snapshot.`) + '</td></tr>';
  $('ageTable').innerHTML = head + '<tbody>' + (body || empty) + '</tbody>' + foot;
  adsPager('ageTable', shown.length, unit, renderAge);

  // --- events: click a header to sort by it (a second click flips it); click a parent row to open its SKUs ---
  $('ageTable').querySelectorAll('thead th[data-k]').forEach(th => {
    th.onclick = () => {
      const k = th.dataset.k;
      AGE_SORT = { k, dir: AGE_SORT.k === k ? -AGE_SORT.dir : -1 };
      renderAge();
    };
  });
  $('ageTable').querySelectorAll('[data-ago]').forEach(b => { b.onclick = () => ageOpen(b.dataset.ago); });      // a product's name: its details
  $('ageTable').querySelectorAll('tr.ag-prow').forEach(tr => {
    const flip = () => {
      const k = tr.dataset.key;
      AGE_OPEN.has(k) ? AGE_OPEN.delete(k) : AGE_OPEN.add(k);
      renderAge();
    };
    tr.onclick = e => { if (!e.target.closest('[data-ago]')) flip(); };
    tr.onkeydown = e => { if (e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); flip(); } };
  });
}

// One set of rows added up: what the boxes and the sentence over them say.
function ageTally(rs, cols) {
  const fresh = cols.filter(c => (ageRange(c) || [0])[0] < AGED_FROM);
  return rs.reduce((a, r) => {
    a.n++;
    a.avail += r.available || 0;
    a.aged += r._t || 0;
    a.year += r._y || 0;
    a.storage += r.storage || 0;
    a.units += r._b || 0;
    a.fresh += fresh.reduce((s, c) => s + (r.age[c] || 0), 0);
    if (r._t > 0) a.agedRows++;
    if (r._y > 0) a.yearRows++;
    if (r._t === 0 && r._b > 0) a.okRows++;
    return a;
  }, { n: 0, avail: 0, aged: 0, year: 0, storage: 0, units: 0, fresh: 0, agedRows: 0, yearRows: 0, okRows: 0 });
}

/**
 * Five number boxes, built from the SAME rows the table is drawn from (search included, focus not — so clicking a box
 * never moves the boxes). With both brands on screen each box says how the figure splits between them. A box is a button:
 * four of them set the focus, Est. storage sorts by storage.
 */
function renderAgeKpis(rows, brands, unit, cols) {
  const tally = rs => ageTally(rs, cols);
  const t = tally(rows);
  $('ageSay').innerHTML = ageSay(t, $('ageFilter').value.trim());
  const per = brands.map(b => ({ b, t: tally(rows.filter(r => r.brand === b)) }));
  // "Ridhi 15,941 · CPC 10,283" when both brands are on screen; otherwise the fallback line.
  const split = (f, fmt, fallback) => brands.length > 1
    ? per.map(p => `<b>${BRAND_NAME[p.b]}</b> ${fmt(f(p.t))}`).join(' · ')
    : fallback;

  const box = (o) => `<button type="button" class="ag-box ${o.cls}${o.on ? ' on' : ''}" ${o.attr}>
      <div class="ag-l"><span class="ag-ic"><svg viewBox="0 0 24 24">${AGE_IC[o.ic]}</svg></span>${o.label}</div>
      <div class="ag-v"><b>${o.v}</b>${o.chip ? `<span>${o.chip}</span>` : ''}</div>
      <div class="ag-note">${o.note}</div>
      <div class="ag-go">${o.go}</div>
    </button>`;

  const sortedByStorage = AGE_SORT.k === 'storage';
  $('ageKpis').innerHTML = [
    box({ cls: 'is-brand', ic: 'box', label: 'Available units', attr: 'data-f="all"', on: false,
      v: ageNf(t.avail), note: split(x => x.avail, ageNf, `${ageNf(t.n)} ${unit}`), go: `All ${ageNf(t.n)} ${unit} →` }),
    box({ cls: 'is-act', ic: 'clock', label: `Aged ${AGED_FROM}+ days`, attr: 'data-f="aged"', on: AGE_FOCUS === 'aged',
      v: ageNf(t.aged), chip: `${agePct(t.aged, t.avail)}% of available`,
      note: split(x => x.aged, ageNf, 'units past six months'), go: `${ageNf(t.agedRows)} ${unit} hold some →` }),
    box({ cls: 'is-bad', ic: 'alert', label: 'Over a year old', attr: 'data-f="year"', on: AGE_FOCUS === 'year',
      v: ageNf(t.year), chip: `${agePct(t.year, t.avail)}%`,
      note: split(x => x.year, ageNf, `units ${AGE_YEAR_FROM}+ days at Amazon`), go: `${ageNf(t.yearRows)} ${unit} hold some →` }),
    box({ cls: 'is-vio', ic: 'coin', label: 'Est. storage charge', attr: 'data-sort="storage"', on: sortedByStorage,
      v: t.storage ? ageUsd(t.storage) : '—', note: split(x => x.storage, v => ageUsd(v).replace(/\.\d\d$/, ''), 'from Amazon’s age report'),
      go: sortedByStorage ? 'Sorted by storage ✓' : 'Sort by storage →' }),
    box({ cls: 'is-ok', ic: 'leaf', label: `Healthy (under ${AGED_FROM} days)`, attr: 'data-f="healthy"', on: AGE_FOCUS === 'healthy',
      v: `${agePct(t.fresh, t.units)}%`, chip: `${ageNf(t.fresh)} units`,
      note: split(x => agePct(x.fresh, x.units), v => v + '%', 'of the units in Amazon’s age buckets'),
      go: `${ageNf(t.okRows)} ${unit} with nothing aged →` }),
  ].join('');

  // --- events: a box sets the focus (clicking the one already on goes back to all), or sorts by storage ---
  $('ageKpis').querySelectorAll('.ag-box').forEach(b => {
    b.onclick = () => {
      if (b.dataset.sort) AGE_SORT = { k: b.dataset.sort, dir: -1 };
      else AGE_FOCUS = (AGE_FOCUS === b.dataset.f && b.dataset.f !== 'all') ? 'all' : b.dataset.f;
      renderAge();
    };
  });
}

// The age mix card: one stacked bar per brand on screen (units per bucket, green → red), then a legend with each bucket's
// units and share across everything on screen. Built from the same rows as the boxes.
function renderAgeMix(rows, brands, cols) {
  const startOf = c => { const r = ageRange(c); return r ? r[0] : 0; };
  const sum = (rs, c) => rs.reduce((s, r) => s + (r.age[c] || 0), 0);
  const bar = (name, rs) => {
    const per = cols.map(c => ({ c, v: sum(rs, c) })), whole = per.reduce((s, x) => s + x.v, 0);
    const segs = per.filter(x => x.v).map(x =>
      `<i class="${ageBucketCls(x.c)}" style="flex:${x.v}" title="${ageEsc(`${name} · ${prettyAge(x.c)}: ${ageNf(x.v)} units (${agePct(x.v, whole)}%)`)}"></i>`
    ).join('');
    return `<div class="ag-mixrow"><span>${name}</span><div class="ag-stack">${segs}</div><em><b>${ageNf(whole)}</b> units</em></div>`;
  };
  const whole = cols.reduce((s, c) => s + sum(rows, c), 0);
  const legend = cols.map(c => {
    const v = sum(rows, c);
    return `<div class="ag-lg ${ageBucketCls(c)}${startOf(c) >= AGED_FROM ? ' is-aged' : ''}">`
      + `<small><i></i>${prettyAge(c)}</small><b>${ageNf(v)}<span>${agePct(v, whole)}%</span></b></div>`;
  }).join('');
  $('ageMix').classList.remove('hide');
  $('ageMix').innerHTML = `<div class="ag-mixhead"><b>Age mix</b>`
    + `<small>Units in each of Amazon’s age buckets — the further right, the closer to long-term storage fees</small></div>`
    + brands.map(b => bar(BRAND_NAME[b], rows.filter(r => r.brand === b))).join('')
    + `<div class="ag-legend">${legend}</div>`;
}

// The CSV keeps the column titles it always had ("91 To 180 Days"), so a sheet built on the export still lines up.
function ageCsvTitle(h) {
  return h.replace(/[-_]/g, ' ').replace(/^inv(entory)? age /i, '').replace(/\b\w/g, m => m.toUpperCase());
}
/** "inv-age-91-to-180-days" → "91–180 days", "inv-age-456-plus-days" → "456+ days" */
// Turn a raw age column header into the column title shown on screen (and in the CSV).
function prettyAge(h) {
  const r = ageRange(h);
  if (r) return r[1] === Infinity ? `${r[0]}+ days` : `${r[0]}–${r[1]} days`;
  return ageCsvTitle(h);
}

/** Download exactly what's on screen (current view, filter and sort) as a CSV Excel opens natively. */
// Export: build the CSV from the last rendered rows and columns (AGE_RENDER) and download it.
$('ageCsv').onclick = () => {
  if (!AGE_RENDER.rows.length) return;
  const { rows, val } = AGE_RENDER;
  // The Age mix bar is on screen only; Total aged and Est. storage go back to the end, where the CSV always had them.
  const shown = AGE_RENDER.defs.filter(d => !d.nocsv);
  const defs = [...shown.filter(d => !d.csvLast), ...shown.filter(d => d.csvLast).sort((a, b) => a.csvLast - b.csvLast)];
  // --- one CSV cell: quote it when it holds a comma, a quote or a line break ---
  const cell = v => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // --- header line, then one line per row ---
  const lines = [defs.map(d => cell(d.csvT || d.t)).join(',')];   // csvT: the CSV's own, older column titles
  rows.forEach(r => lines.push(defs.map(d => cell(d.csv ? d.csv(r) : val(r, d))).join(',')));
  // --- download (the leading BOM makes Excel read it as UTF-8) ---
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `inventory-age-${AGE_VIEW}-${stamp}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
};

/* Download Excel (2 Jan 2027): what the table shows, every page of it, as the Advertising pages make theirs (core/page-kit.js pkExport): a Summary, the
 * parents, and the SKUs under them (the SKUs alone in the Child ASINs view). The CSV stays as it was. */
function ageXlSpec() {
  const R = AGE_RENDER;
  if (!R.rows.length) return null;
  const parent = AGE_VIEW === 'parent', skus = parent ? R.rows.flatMap(r => r.kids.map(k => R.stamp({ ...k }))) : R.rows;
  const figs = [['Available', 'int', r => r.available || 0], [`Total aged ${AGED_FROM}+`, 'int', r => r._t], ['Over a year old', 'int', r => r._y], ['Est. storage $', 'money', r => r.storage || 0]]
    .concat(R.cols.map(c => [prettyAge(c), 'int', r => r.age[c] || 0]));
  const brand = ['Brand', 'text', r => BRAND_NAME[r.brand]], name = ['Name', 'text', r => r.name || null], title = ['Product', 'text', r => r.product || null];
  const sheets = [pkSheet('SKUs', [['SKU', 'text', r => r.sku], ['ASIN', 'text', r => r.asin || null], ['Parent ASIN', 'text', r => r.parent || null], brand, name, ['Colour and size', 'text', r => ageLook(r) || null], title, ...figs], skus)];
  if (parent) sheets.unshift(pkSheet('Parents', [['Parent ASIN', 'text', r => r.parent], brand, ['SKUs', 'int', r => r.children], name, title, ...figs], R.rows));
  const sum = f => skus.reduce((t, r) => t + (f(r) || 0), 0), left = R.brands.reduce((t, b) => t + (AGE[b].left || 0), 0);
  return { page: 'Inventory Age', brand: R.brands.map(b => BRAND_NAME[b]).join(' + '), winNote: 'No date window: the stock on the day of each report',
    sources: R.brands.map(b => [`${BRAND_NAME[b]}'s stock report`, AGE[b].at ? ageStamp(AGE[b].at) : '']),
    filters: [['Search', R.q], ['Show', { aged: `Aged ${AGED_FROM}+`, year: 'Over a year', healthy: 'Healthy only' }[AGE_FOCUS] || ''], ['Sorted by', R.by]],
    totals: figs.slice(0, 4).map(([h, t, f]) => [h, sum(f), t]), sheets, note: left ? `${ageNf(left)} SKUs with the fewest units did not fit when the report was saved and are not in this file` : '' };
}
if (typeof pkExportReg === 'function') pkExportReg('age', ageXlSpec);
