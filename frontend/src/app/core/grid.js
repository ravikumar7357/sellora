/* ================= CORE · THE GRID (UI 3, 17 Dec 2026) =================
 * Screens: none of its own. The Advertising pages' tables drawn with Tabulator 6.7.1 (MIT, a copied file served from our own
 * site: public/vendor/tabulator-6.7.1/, never npm, never a CDN). THE PAGE'S OWN CODE STILL MAKES EVERY ROW AND EVERY FIGURE:
 * it draws its <table> exactly as before (the tests read it), pkTableKit frames it, and pkGrid draws the same rows with
 * Tabulator in its place. The page's table stays in the page, hidden (class pkg-src), and stays the one that works:
 *   - every click, tick, choice and typing in the grid is passed to the same place in the page's table (pkGridEv), so the
 *     page's own handlers run exactly as they did (Next step, ticks, Show paths, Details, the side panel, sort);
 *   - any redraw or change of the page's table is seen (a MutationObserver) and the grid follows on the next frame.
 * What the grid adds: rows 36 px (compact) or 40 px (comfortable), one switch in the ⋯ menu and the Columns menu, kept in this
 * browser (localStorage sellora.grid.rows); the first column frozen (a product: name and ASIN on two lines; a long campaign
 * name keeps its END, "…" in the middle; the full text on hover); the agreed column order (name, verdict, next step, Spend,
 * Sales, ACoS, Orders, CPC, CVR, Impressions, then the page's other columns); a totals row pinned at the bottom (the page's
 * figures of the rows after filters, pkTableKit's o.totals: sums, ACoS / CPC / CVR from the sums, never averaged; and the
 * page's own "Total" row, when it draws one); pkTableKit's column picker (same key, sellora.cols.<page>); row hover, a ticked
 * row tinted, keyboard focus visible; header sort (the page's own: a header click is the page's header click), saved in the
 * address (#st?…&sort=ACoS~desc) and read back when the page opens. Only the page scrolls: the header sticks under the bar and
 * the totals row stays in view while the table runs past the bottom of the screen; long tables keep the page's 500-row pages.
 * NEVER BLANK: the library loads only when a page with a table opens; if it does not load (blocked, offline) or throws, the
 * page's own table is shown as today. Off switch: localStorage 'sellora.grid' = 'off' (or the layout's 'classic').
 * BIG TABLES (PAGING, 17 Dec 2026): the rows are handed to Tabulator a page of 25 at a time: the first page at once, the next
 * two in the background, later ones when scrolled to; and the look has no :has() rule (grid.js marks the cells instead).
 * Main names: pkGrid (called by pkTableKit), pkGridOrder, pkGridTotals, pkGridMid, pkGridLoad, pkGridNeed. Tests:
 * tests/sellora-grid-test.js (the wrapper and the pages' totals), tests/sellora-grid-chrome-test.js (headless Chrome: served
 * and blocked), tests/sellora-grid-paging-test.js and tests/sellora-grid-paging-chrome-test.js (paging). */

const PKG_LIB = { v: '6.7.1', js: 'vendor/tabulator-6.7.1/tabulator.min.js', css: 'vendor/tabulator-6.7.1/tabulator.min.css', own: 'pk-grid.css' };
const PKG_ROWS_KEY = 'sellora.grid.rows';   // 'compact' (36 px, the default) | 'comfortable' (40 px)
const PKG_OFF_KEY = 'sellora.grid';         // 'off': every table as the page draws it
const PKG_H = { compact: 36, comfortable: 40 };
// o.fit (the Advertising pages' new look, 23 Dec 2026): the columns share the table's own width, so nothing is pushed off to the side, and a
// row is 54 px, room for two lines. Every other page's tables are as before.
const PKG_FIT = { row: 54, name: 184, act: 220, text: 146, num: 86 };
const pkgRowH = G => (G && G.o && G.o.fit ? PKG_FIT.row : PKG_H[pkGridRowsMode()]);
// Tables that keep the page's own drawing: Campaigns (UI 5) is its own drill-down table, with its own totals, sort
// buttons and 500-row pages, and its links are clicked in place.
const PKG_OWN = ['campsTable'];
const PKG = { lib: null, grids: {}, open: '', openN: 0, pinT: 0, warned: false, wired: false };
const pkgLs = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* this visit only */ } } };
const pkGridRowsMode = () => (pkgLs.get(PKG_ROWS_KEY) === 'comfortable' ? 'comfortable' : 'compact');
// Off: switched off, or no browser to draw in (a test's stub page).
const pkGridOff = () => pkgLs.get(PKG_OFF_KEY) === 'off' || pkgLs.get('sellora.layout') === 'classic'
  || typeof window === 'undefined' || typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function'
  || typeof MutationObserver !== 'function' || typeof requestAnimationFrame !== 'function';

/* ---------- the agreed column order ---------- */
// The figures, in order, by their heading (Ad sales = Sales; "Impr." = Impressions).
const PKG_FIGS = [/^(ad )?spend\b/i, /^(ad )?sales\b/i, /^acos\b/i, /^(ad )?orders\b/i, /^cpc\b/i, /^cvr\b/i, /^impr(\.|essions)?\b/i];
const PKG_VERDICT = /^(verdict|decision|classification)\b/i;
const PKG_NEXT = /^(next step|what to do|action|change|recommendation)$/i;
/**
 * The columns' order on screen: indexes into heads. lead: how many leading columns are the name (frozen; 1, or 2 when the first
 * heading is only a tick box); act: pkTableKit's action columns (o.act). Name, verdict, next step, Spend, Sales, ACoS, Orders,
 * CPC, CVR, Impressions, then every other column in the page's own order. A page without one of these just skips it.
 */
function pkGridOrder(heads, act, lead) {
  const n = heads.length, out = [], used = new Set();
  const take = i => { if (i >= 0 && i < n && !used.has(i)) { used.add(i); out.push(i); } };
  const L = Math.max(1, Math.min(n, lead || (n > 1 && !heads[0] ? 2 : 1)));
  for (let i = 0; i < L; i++) take(i);
  const ax = typeof pkActIx === 'function' ? pkActIx(heads, act) : [];
  const next = ax.length ? ax : heads.map((h, i) => (i >= L && PKG_NEXT.test(h) ? i : -1)).filter(i => i >= 0);
  heads.forEach((h, i) => { if (i >= L && PKG_VERDICT.test(h) && next.length) take(i); });
  next.forEach(take);
  PKG_FIGS.forEach(re => take(heads.findIndex((h, i) => i >= L && re.test(h))));
  heads.forEach((h, i) => take(i));
  return out;
}

/* ---------- the totals row ---------- */
// Each figure from the sums (pkFigs: ACoS = spend ÷ sales, CPC = spend ÷ clicks, CVR = orders ÷ clicks), by heading.
const PKG_TOT = [
  [/^(ad )?spend\b/i, f => pkMoney(f.sp)], [/^(ad )?sales\b/i, f => pkMoney(f.s)], [/^acos\b/i, f => pkPct(f.acos)], [/^(ad )?orders\b/i, f => pkInt(f.o)],
  [/^clicks\b/i, f => pkInt(f.c)], [/^cpc\b/i, f => pkMoney(f.cpc)], [/^cvr\b/i, f => pkPct(f.cvr)], [/^impr(\.|essions)?\b/i, f => pkInt(f.i)],
  [/^ctr\b/i, f => pkPct(f.ctr)], [/^roas\b/i, f => (f.sp > 0 && f.s != null ? (f.s / f.sp).toFixed(2) : PK_NA)], [/^units\b/i, f => pkInt(f.u)],
];
/**
 * The totals row's cells, by column index: { i: html }. t = { sp, s, o, c, i, u (sums; null = not read), n (rows), what } — the
 * page's rows after its filters (every row, not only the 500 shown). The first column says what it adds up.
 */
function pkGridTotals(heads, t) {
  if (!t) return null;
  const f = pkFigs(t) || {}, out = {};
  heads.forEach((h, i) => {
    const m = i > 0 && PKG_TOT.find(([re]) => re.test(h));
    if (m) out[i] = pkEsc(m[1](f));
  });
  out[0] = `<b>Total</b>${pkHas(t.n) ? ` <small>· ${pkInt(t.n)} ${pkEsc(t.what || 'rows')}</small>` : ''}`;
  return out;
}

/* ---------- names: a campaign keeps its end ---------- */
// "SP - Runner - Broad - Launch Q4 2026 - exact" → "SP - Runner…Launch Q4 2026 - exact": the part that tells campaigns apart stays.
function pkGridMid(s, max) {
  const t = String(s == null ? '' : s), m = Math.max(12, max || 44);
  if (t.length <= m) return t;
  const end = Math.ceil((m - 1) * 0.62), start = m - 1 - end;
  return t.slice(0, start).trimEnd() + '…' + t.slice(t.length - end).trimStart();
}

/* ---------- sort in the address ---------- */
// The column the page sorts by, from its heading: the arrow it shows (▲ ↑ ascending, ▼ ↓ descending) or aria-sort.
function pkGridSortOf(heads, cells) {
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (!c) continue;
    const a = c.getAttribute ? c.getAttribute('aria-sort') : '';
    const txt = String(c.textContent || '').trim();
    const dir = a === 'ascending' || /[▲↑]$/.test(txt) ? 'asc' : a === 'descending' || /[▼↓]$/.test(txt) ? 'desc' : '';
    if (dir) return { name: heads[i], dir };
  }
  return null;
}
const pkGridSortTxt = s => (s ? s.name + '~' + s.dir : '');
function pkGridSortRead(v) {
  const m = /^(.+)~(asc|desc)$/.exec(String(v || ''));
  return m ? { name: m[1], dir: m[2], tries: 0 } : null;
}
// Can the page sort by this heading (a pointer over it)? Its own sort mark, or a control inside it that has one.
const PKG_SORT_SEL = '[data-sort],[data-igsort],[data-sk]';
const pkgSorts = th => !!(th && th.matches && (th.matches(PKG_SORT_SEL) || th.querySelector(PKG_SORT_SEL)));
// What a header click does: the page's own sort control in that heading.
const pkGridSortEl = th => (th && th.matches && th.matches('[data-sort]') ? th : th && th.querySelector ? th.querySelector('[data-sort],[data-igsort],[data-sk],button') || th : th);

/* ---------- the library: only when a page with a table opens ---------- */
function pkGridLoad() {
  if (typeof window !== 'undefined' && window.Tabulator) return Promise.resolve(true);
  if (PKG.lib) return PKG.lib;
  const one = (tag, attrs) => new Promise(res => {
    let done = false;
    const end = ok => { if (!done) { done = true; res(ok); } };
    try {
      const el = document.createElement(tag);
      Object.assign(el, attrs);
      el.onload = () => end(true);
      el.onerror = () => end(false);
      document.head.appendChild(el);
    } catch (e) { end(false); }
    setTimeout(() => end(false), 15000);
  });
  PKG.lib = Promise.all([one('script', { src: PKG_LIB.js, async: true }), one('link', { rel: 'stylesheet', href: PKG_LIB.css }), one('link', { rel: 'stylesheet', href: PKG_LIB.own })])
    .then(r => r[0] && r[1] && !!window.Tabulator);
  return PKG.lib;
}

/* ---------- reading the page's table ---------- */
// A cell's look carried over: its classes (not the frame's), its tooltip.
const pkgCls = el => String(el.className || '').split(/\s+/).filter(c => c && !/^(pk-colx|pk-pin|sta-stick)$/.test(c)).join(' ');
const pkgTip = (el, first) => {
  const t = el.getAttribute && el.getAttribute('title');
  if (t) return t;
  if (!first) return '';
  return String(el.textContent || '').replace(/\s+/g, ' ').trim();
};
// The cell's content, its parts that hold a button, a choice or a tick box marked (pk-grid.css lets them show whole: pkg-ctlbox
// a button or a choice, pkg-ctl a tick box). These marks replace pk-grid.css's :has() rules (PAGING below: with them Chrome
// re-checked the whole page for every row Tabulator measured). The marks are classes only: the parts keep their places, so a
// click still finds the same element of the page's table (pkgPath).
function pkgMarked(el) {
  const kids = el.children ? [...el.children] : [];
  const marks = kids.map(k => (!k.querySelector ? '' : k.querySelector('button,select') ? 'pkg-ctlbox' : k.querySelector('input') ? 'pkg-ctl' : ''));
  if (!marks.some(Boolean) || typeof el.cloneNode !== 'function') return el.innerHTML;
  const c = el.cloneNode(true);
  [...c.children].forEach((k, i) => { if (marks[i]) k.classList.add(marks[i]); });
  return c.innerHTML;
}
function pkgWrap(el, key, first, extra) {
  let html = pkgMarked(el);
  // a long plain name (a campaign): its end kept, the whole name on hover
  if (first && !/[<>]/.test(html) && html.length > 44) html = pkEsc(pkGridMid(el.textContent, 44));
  const tip = pkgTip(el, first);
  // a title line with a small line under it (Inventory Guard's product): pkg-two
  const two = el.children && [...el.children].some(k => k.tagName === 'SMALL') ? ' pkg-two' : '';
  return `<div class="pkg-c ${pkgCls(el)}${two}${extra ? ' ' + extra : ''}" data-pkg="${key}"${tip ? ` title="${pkEsc(tip)}"` : ''}>${html}</div>`;
}
// The body's rows → the grid's data. A row whose cells do not match the columns one to one (a group heading, "Nothing
// matches.", a row spanning columns) is drawn across the whole width, as the page draws it. The page's own "Total" row
// (tr.tot) goes to the pinned totals row.
function pkgRead(G, t, n) {
  const trs = t.tBodies ? [...t.tBodies].flatMap(b => [...b.rows]) : [];
  const data = [], tot = {};
  let hasTot = false;
  G.trs = trs;
  trs.forEach((tr, r) => {
    const cells = [...tr.cells];
    const spans = cells.map(td => Number((td.dataset || {}).pkspan) || td.colSpan || 1);
    const whole = spans.reduce((a, b) => a + b, 0);
    if (tr.classList.contains('tot') && whole === n) {
      let col = 0;
      cells.forEach((td, k) => { tot[col] = pkgWrap(td, r + ':' + k, false); col += spans[k]; });
      hasTot = true;
      return;
    }
    const d = { _i: r, _cls: tr.className || '', _sel: tr.classList.contains('sel') || !!tr.querySelector('input[type=checkbox][data-sel]:checked,input[type=checkbox][data-pkwtick]:checked') };
    if (whole !== n || cells.length === 1 || Math.max(...spans) > n / 2) {
      d._full = '<div class="pkg-full">' + cells.map((td, k) => pkgWrap(td, r + ':' + k, false, 'pkg-fc').replace('class="pkg-c', `style="flex:${spans[k]} 1 0" class="pkg-c`)).join('') + '</div>';
    } else {
      // a few cells spanning two or three columns (a campaign's own row): each in its first column, running over the empty ones
      let col = 0;
      cells.forEach((td, k) => { d['c' + col] = pkgWrap(td, r + ':' + k, col === 0, spans[k] > 1 ? 'pkg-span' : ''); if (spans[k] > 1) d['s' + col] = spans[k]; col += spans[k]; });
    }
    data.push(d);
  });
  return { data, tot: hasTot ? tot : null };
}

/* ---------- PAGING (17 Dec 2026): the first page of rows at once, the next two in the background, the rest when reached ----------
 * Tabulator measures every row it draws, so a table handed all its rows at once (then 100 a page on Search Term Analysis, 500 on
 * others) took seconds to appear, and again on every page. Now the grid hands them over a page at a time (PKG_PAGE rows,
 * about one screen):
 *   - the first page as the table opens (or the rows down to the bottom of the screen, when it is redrawn while scrolled down);
 *   - the next PKG_AHEAD pages right after, in the background, so scrolling on finds them drawn;
 *   - any later page only when the person scrolls to within PKG_AHEAD pages of the last row drawn.
 * Nothing is read again for it: every row is already in the page (its own code made them from the data it read once), and a
 * row drawn stays drawn until the page draws its table again. The totals row stays the page's own figure for EVERY row after its
 * filters (pkTableKit's o.totals, or the page's own Total row), never a sum of the rows drawn so far. The page's own pager (25
 * rows on the Advertising pages since 22 Dec 2026, or the size picked there; 500 elsewhere) is unchanged: each of its pages opens the same way. Main names: pkGridNeed, pkgRowsTop, pkgMore. */
const PKG_PAGE = 25, PKG_AHEAD = 2;
/**
 * How many rows to draw: the rows from the top of the rows down to the bottom of the screen (one page at least), plus `ahead`
 * pages, never more than there are. top: where the rows start on screen (px; negative once scrolled past), vh: the screen's
 * height, rowH: one row's height, total: the rows the page has.
 */
function pkGridNeed(top, vh, rowH, total, ahead) {
  const onScreen = Math.max(0, Math.ceil((vh - top) / Math.max(1, rowH || 36)));
  return Math.max(0, Math.min(total, Math.max(PKG_PAGE, onScreen) + (ahead || 0) * PKG_PAGE));
}
// Where the grid's rows start on screen (the page's own table's place while the grid is still being built off screen).
function pkgRowsTop(G) {
  const hold = G.built && G.host ? G.host.querySelector('.tabulator-tableholder') : null;
  const el = hold || (G.t && G.t.parentElement);
  return el && el.getBoundingClientRect ? el.getBoundingClientRect().top + (hold ? 0 : 48) : 0;
}
const pkgNeedNow = (G, ahead) => pkGridNeed(pkgRowsTop(G), window.innerHeight || 800, pkgRowH(G), (G.all || []).length, ahead);
// The next pages, while the screen is within PKG_AHEAD pages of the last row drawn: added below the rows drawn, one page at a
// time (each in its own moment, so scrolling stays smooth) — or, when the screen is already past the last row drawn (a jump to
// the end), every row down to it at once, so no empty space shows.
function pkgMore(G) {
  if (!G.built || G.dead || G.adding || !G.tab || !G.all || G.shown >= G.all.length || !G.host || G.host.classList.contains('hide') || !G.host.offsetParent) return;
  const ahead = pkgNeedNow(G, PKG_AHEAD);
  if (ahead <= G.shown) return;
  const want = Math.max(Math.min(ahead, G.shown + PKG_PAGE), pkgNeedNow(G, 0));
  const add = G.all.slice(G.shown, want), tab = G.tab;
  G.shown = want;
  G.data = G.all.slice(0, want);
  G.adding = true;
  pkgHold(G);
  tab.addData(add, false).then(() => { G.adding = false; pkgFree(G); if (G.tab === tab) { pkgAfter(G); pkgMoreSoon(G); } }, () => { G.adding = false; pkgFree(G); });
}
// Hold the table's place while Tabulator empties and fills it again (a redraw, a rebuild, rows added): the page never gets
// shorter for a moment, so the browser never pulls the screen up (17 Dec 2026: ticking a row far down Search Term Analysis
// sent the screen back to the top of the page). Freed once the rows are back.
function pkgHold(G) {
  const el = G.t && G.t.parentElement;
  if (!el || !el.style || el.dataset.pkghold != null) return;
  el.dataset.pkghold = el.style.minHeight || '';
  el.style.minHeight = el.offsetHeight + 'px';
}
function pkgFree(G) {
  const el = G.t && G.t.parentElement;
  if (!el || !el.style || el.dataset.pkghold == null) return;
  el.style.minHeight = el.dataset.pkghold;
  delete el.dataset.pkghold;
}
// In the background: when the browser has a moment (at most half a second later).
function pkgMoreSoon(G) {
  if (G.moreT) return;
  const go = () => { G.moreT = 0; if (PKG.grids[G.id] === G) pkgMore(G); };
  G.moreT = typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 500 }) : setTimeout(go, 30);
}

/* ---------- the grid ---------- */
/**
 * pkGrid(id, o): the page's table (element id), framed by pkTableKit, drawn with Tabulator. o = pkTableKit's options:
 * { page, act, picker, totals: { sp, s, o, c, i, u, n, what } (the rows after filters), lead (leading name columns) }.
 * Called by pkTableKit after each draw; later changes to the table are followed on their own. → the grid's record, or null
 * (off, or the library not loaded yet: the page's own table shows meanwhile).
 */
function pkGrid(id, o) {
  if (pkGridOff() || PKG_OWN.includes(id)) return null;
  const t = typeof $ === 'function' ? $(id) : null;
  if (!t || !t.tagName || !t.parentElement) return null;
  pkgWire();
  let G = PKG.grids[id];
  if (!G || G.t !== t) {
    if (G) pkgDrop(id);
    G = PKG.grids[id] = { id, t, o: o || {}, tab: null, built: false, dead: false, sig: '', want: null };
    G.obs = new MutationObserver(() => pkgSoon(G));
    G.obs.observe(t, { childList: true, subtree: true, attributes: true, characterData: true });
  }
  G.o = o || G.o || {};
  // the sort the page was opened with (its address: pkHashSet keeps "sort" while the page rewrites its filters), once per opening
  const tab = typeof TAB_NOW !== 'undefined' ? TAB_NOW : '';
  if (tab && PKG.open !== tab) { PKG.open = tab; PKG.openN++; }
  if (G.openN !== PKG.openN) { G.openN = PKG.openN; G.want = tab && typeof pkHashGet === 'function' ? pkGridSortRead(pkHashGet(tab).sort) : null; }
  if (G.dead) return null;
  if (typeof window !== 'undefined' && window.Tabulator) pkgSync(G);
  else pkGridLoad().then(ok => { if (ok) pkgSync(G); else { G.dead = true; pkgShowOwn(G); } });
  return G;
}
function pkgSoon(G) {
  if (G.soon) return;
  G.soon = true;
  requestAnimationFrame(() => { G.soon = false; if (PKG.grids[G.id] === G && !G.dead && window.Tabulator) pkgSync(G); });
}
// The page's own table back on screen (no library, an error, nothing to draw).
function pkgShowOwn(G) {
  pkgFree(G);
  if (G.t.classList.contains('pkg-src')) G.t.classList.remove('pkg-src');
  if (G.host) G.host.classList.add('hide');
  if (G.obs) G.obs.takeRecords();
}
function pkgDrop(id) {
  const G = PKG.grids[id];
  if (!G) return;
  pkgFree(G);
  try { if (G.obs) G.obs.disconnect(); if (G.tab) G.tab.destroy(); } catch (e) { /* gone */ }
  if (G.host && G.host.parentElement) G.host.remove();
  if (G.t && G.t.classList) G.t.classList.remove('pkg-src');
  delete PKG.grids[id];
}
function pkgSync(G) {
  const t = G.t;
  if (!t.isConnected) { pkgDrop(G.id); return; }
  try {
    const hc = pkHeadCols(t), heads = pkHeads(t), n = heads.length;
    if (n < 2 || !t.tBodies || !t.tBodies.length) { pkgShowOwn(G); return; }
    // the sort asked for by the address: the page's own header clicked (at most twice: once for the column, once for the way)
    const now = pkGridSortOf(heads, hc);
    if (G.want) {
      const w = G.want, i = heads.indexOf(w.name);
      if (i < 0 || w.tries >= 2 || (now && now.name === w.name && now.dir === w.dir)) G.want = null;
      else { w.tries++; const el = pkGridSortEl(hc[i]); if (el && el.click) { el.click(); return; } G.want = null; }
    }
    const lead = G.o.lead || (n > 1 && !heads[0] ? 2 : 1);
    const order = pkGridOrder(heads, G.o.act, lead);
    const hidden = hc.map((c, i) => (c && c.classList && c.classList.contains('pk-colx') ? i : -1)).filter(i => i >= 0);
    const read = pkgRead(G, t, n);
    const figs = pkGridTotals(heads, G.o.totals);
    const tot = figs || read.tot ? Object.assign({}, read.tot || {}, figs || {}) : null;
    if (tot && figs && read.tot && read.tot[0]) tot[0] = read.tot[0];   // the page's own words for its total
    G.tot = tot;
    const mode = pkGridRowsMode();
    const sig = JSON.stringify([heads, order, hidden, lead, mode, !!tot]);
    if (!G.host) {
      G.host = document.createElement('div');
      G.host.className = 'pkg';
      G.host.addEventListener('click', e => pkGridEv(G, e), true);
      G.host.addEventListener('change', e => pkGridEv(G, e), true);
      G.host.addEventListener('input', e => pkGridEv(G, e), true);
      t.parentElement.insertBefore(G.host, t.nextSibling);
    }
    if (G.host.previousElementSibling !== t) t.parentElement.insertBefore(G.host, t.nextSibling);   // the page moved its table
    G.hc = hc;
    G.host.dataset.rows = mode;
    if (sig !== G.sig || !G.tab) {
      if (G.tab) { pkgHold(G); try { G.tab.destroy(); } catch (e) { /* rebuilt below */ } }
      G.sig = sig;
      G.built = false;
      G.all = read.data;
      G.shown = pkgNeedNow(G, 0);   // PAGING: the first page (the rows down to the screen's bottom), the rest after
      G.data = G.all.slice(0, G.shown);
      const first = G.data;
      // built off screen at the table's width; the page's table stays until the grid is drawn (an error: it simply stays)
      G.host.classList.add('pkg-wait');
      G.host.style.width = t.parentElement.clientWidth + 'px';
      const tab = G.tab = new window.Tabulator(G.host, pkgOptions(G, heads, hc, order, hidden, lead, mode, !!tot));
      tab.on('tableBuilt', () => {
        if (G.tab !== tab) return;
        G.built = true;
        G.host.classList.remove('pkg-wait');
        G.host.style.width = '';
        if (!G.t.classList.contains('pkg-src')) G.t.classList.add('pkg-src');
        G.obs.takeRecords();
        if (G.data !== first) tab.replaceData(G.data);   // the page drew its table again while the grid was being built
        tab.redraw(true);
        pkgFree(G);
        pkgAfter(G);
        pkgMoreSoon(G);   // the next pages, in the background
      });
      setTimeout(() => { if (G.tab === tab && !G.built) { G.dead = true; pkgShowOwn(G); } }, 5000);
    } else {
      // the headings' own content (a sort arrow, the tick-all box), then the rows
      G.host.querySelectorAll('.pkg-h[data-pkg]').forEach(el => { const c = hc[Number(el.dataset.pkg.slice(2))]; if (c && el.innerHTML !== c.innerHTML) el.innerHTML = c.innerHTML; });
      // PAGING: the rows drawn before stay drawn (a tick or an opened row never shortens the table under the person), and at
      // least the rows down to the bottom of the screen; the next pages in the background
      G.all = read.data;
      G.shown = Math.min(G.all.length, Math.max(G.shown || 0, pkgNeedNow(G, 0)));
      G.data = G.all.slice(0, G.shown);
      if (G.built) {
        const tab = G.tab;
        pkgHold(G);
        tab.replaceData(G.data).then(() => { pkgFree(G); if (G.tab === tab) { pkgAfter(G); pkgMoreSoon(G); } }, () => pkgFree(G));
      }
    }
    if (G.built && !t.classList.contains('pkg-src')) t.classList.add('pkg-src');
    G.host.classList.remove('hide');
    // the address: the column the page sorts by
    pkgSortSave(now);
    G.obs.takeRecords();
  } catch (e) {
    if (!PKG.warned) { PKG.warned = true; console.warn('Sellora grid: the page\'s own table is shown', e); }
    G.dead = true;
    pkgShowOwn(G);
  }
}
function pkgSortSave(now) {
  const tab = typeof TAB_NOW !== 'undefined' ? TAB_NOW : '';
  if (!tab || typeof pkHashGet !== 'function') return;
  const h = pkHashGet(tab), v = pkGridSortTxt(now);
  if ((h.sort || '') === v) return;
  if (v) h.sort = v; else delete h.sort;
  pkHashSet(tab, h);
}
function pkgOptions(G, heads, hc, order, hidden, lead, mode, hasTot) {
  const act = typeof pkActIx === 'function' ? pkActIx(heads, G.o.act) : [];
  const columns = order.map((ci, pos) => {
    const c = hc[ci], num = !!(c && c.classList && c.classList.contains('num'));
    const col = {
      title: heads[ci] || ' ', field: 'c' + ci, headerSort: false, resizable: true, frozen: pos < lead, visible: !hidden.includes(ci),
      hozAlign: num ? 'right' : 'left', headerHozAlign: num ? 'right' : 'left', vertAlign: 'middle',
      minWidth: pos < lead ? (heads[ci] ? 220 : 40) : 64, maxWidth: pos < lead ? 340 : act.includes(ci) ? 420 : 300,
      cssClass: [num ? 'pkg-num' : '', pos === lead - 1 ? 'pkg-first' : ''].filter(Boolean).join(' ') || undefined,
      titleFormatter: () => `<div class="pkg-h${pkgSorts(c) ? ' pkg-sorts' : ''}" data-pkg="h:${ci}">${c ? c.innerHTML : ''}</div>`,
      formatter: cell => { const el = cell.getElement(), wide = (cell.getData() || {})['s' + ci] > 1; el.classList.toggle('pkg-over', !!wide); el.dataset.l = heads[ci]; if (num) el.classList.toggle('pkg-nil', !/>[^<\s]/.test(cell.getValue() || '')); return cell.getValue() || ''; },
    };
    if (hasTot) { col.bottomCalc = () => (G.tot && G.tot[ci] != null ? G.tot[ci] : ''); col.bottomCalcFormatter = cell => { cell.getElement().dataset.l = heads[ci]; return cell.getValue() || ''; }; }
    if (G.o.fit) {
      const tick = pos < lead && !heads[ci], name = pos < lead && !tick, a = act.includes(ci);
      const open = heads[ci] === 'Open';   // PPC History's: one short button
      col.minWidth = tick ? 40 : open ? 80 : name ? PKG_FIT.name : num ? PKG_FIT.num : a ? PKG_FIT.act : PKG_FIT.text;
      if (tick) col.maxWidth = 40; else if (open) col.maxWidth = 100; else delete col.maxWidth;
      col.widthGrow = num ? 0.25 : a ? 2 : 3;   // the words get the room, the figures little
    }
    return col;
  });
  return {
    data: G.data, columns, index: '_i', layout: G.o.fit ? 'fitColumns' : 'fitDataStretch', renderVertical: 'basic', rowHeight: G.o.fit ? PKG_FIT.row : PKG_H[mode],
    columnHeaderVertAlign: 'bottom', placeholder: '', movableColumns: false, headerVisible: true,
    rowFormatter: row => {
      const el = row.getElement(), d = row.getData();
      el.className = String(el.className).split(/\s+/).filter(x => /^tabulator-/.test(x)).join(' ') + ' ' + (d._cls || '') + (d._sel ? ' pkg-sel' : '') + (d._full ? ' pkg-row-full' : '');
      const had = el.querySelector(':scope > .pkg-full');
      if (had) had.remove();
      if (d._full) el.insertAdjacentHTML('beforeend', d._full);
    },
  };
}
// After a draw: the rows switch in the ⋯ menu, the header and the totals placed.
function pkgAfter(G) {
  pkgMenu(G);
  pkGridPin();
}

/* ---------- the grid's controls are the page's ---------- */
// The page's element at the same place: data-pkg="h:<column>" a heading, "<row>:<cell>" a body cell; then the same child path.
function pkgOrig(G, root) {
  const k = root.dataset.pkg;
  if (k.startsWith('h:')) return (G.hc || [])[Number(k.slice(2))] || null;
  const [r, c] = k.split(':').map(Number), tr = (G.trs || [])[r];
  return tr && tr.cells ? tr.cells[c] || null : null;
}
function pkgPath(root, el) {
  const p = [];
  while (el && el !== root) { const par = el.parentElement; if (!par) return null; p.unshift([...par.children].indexOf(el)); el = par; }
  return el === root ? p : null;
}
const pkgWalk = (el, p) => p.reduce((x, i) => (x && x.children ? x.children[i] : null), el);
// The fields of a cell as the page's: ticks, choices, typed values, what is disabled.
function pkgFields(root, orig) {
  const a = root.querySelectorAll('input,select,textarea'), b = orig.querySelectorAll('input,select,textarea');
  if (a.length !== b.length) return;
  a.forEach((x, i) => { const y = b[i]; if ('checked' in y) x.checked = y.checked; if (x.value !== y.value && x.type !== 'checkbox' && x.type !== 'radio') x.value = y.value; x.disabled = y.disabled; });
}
function pkGridEv(G, e) {
  const tg = e.target, root = tg && tg.closest ? tg.closest('[data-pkg]') : null;
  if (!root || !G.host.contains(root)) return;
  const orig = pkgOrig(G, root);
  if (!orig) return;
  const p = pkgPath(root, tg), o = (p && pkgWalk(orig, p)) || orig;
  e.stopPropagation();
  const box = tg.matches('input[type=checkbox],input[type=radio]');
  const field = tg.matches('select,option,textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])');
  if (e.type === 'click') {
    if (field) return;                                   // a choice or typing: passed on as its change / input
    if (!box) e.preventDefault();                        // the page's element does it (a link, a button, a row click)
    if (root.dataset.pkg.startsWith('h:') && !box && !tg.closest('a,button,input,label')) { const s = pkGridSortEl(orig); if (s && s.click) s.click(); }
    else if (o.click) o.click();
    pkgFields(root, orig);
    return;
  }
  if (box) return;                                       // a tick went over as its click
  if ('value' in o && 'value' in tg) o.value = tg.value;
  o.dispatchEvent(new Event(e.type, { bubbles: true }));
}

/* ---------- only the page scrolls: the header under the bar, the totals at the bottom of the screen ---------- */
function pkgLine(host) {
  let line = 0;
  line = (typeof navTopH === 'function' ? navTopH() : 0);                          // the app's pinned top bar (core/nav.js navTopH)
  const pane = host.closest('[id^="pane"]');
  const bar = pane && (pane.querySelector('.sx-bar') || pane.querySelector('.px-toolbar'));
  if (bar && getComputedStyle(bar).position === 'sticky') line = Math.max(line, bar.getBoundingClientRect().bottom);
  return line;
}
function pkGridPin() {
  if (typeof document === 'undefined') return;
  const vh = window.innerHeight || 0;
  Object.values(PKG.grids).forEach(G => {
    const host = G.host;
    if (!host || G.dead || host.classList.contains('hide') || !host.offsetParent) return;
    const head = host.querySelector('.tabulator-header'), foot = host.querySelector('.tabulator-footer');
    const r = host.getBoundingClientRect(), hh = head ? head.offsetHeight : 0, fh = foot ? foot.offsetHeight : 0, room = Math.max(0, r.height - hh - fh);
    const line = pkgLine(host);
    const down = r.top < line && r.bottom - hh > line ? Math.min(line - r.top, room) : 0;
    // the totals come up only once a few rows of the table are on screen (never over its first row)
    const up = r.bottom > vh && r.top + hh + fh + 3 * pkgRowH(G) < vh ? Math.min(r.bottom - vh, room - down) : 0;
    if (head) { head.style.transform = down > 0 ? `translateY(${Math.round(down)}px)` : ''; head.classList.toggle('pkg-pinned', down > 0); }
    if (foot) { foot.style.transform = up > 0 ? `translateY(${-Math.round(up)}px)` : ''; foot.classList.toggle('pkg-pinned', up > 0); }
    // PAGING: scrolled near the last row drawn → the next pages (never in the same moment as a draw: the screen first)
    if (G.all && G.shown < G.all.length) pkgMoreSoon(G);
  });
}
const pkgPinSoon = () => { if (!PKG.pinT) PKG.pinT = requestAnimationFrame(() => { PKG.pinT = 0; pkGridPin(); }); };

/* ---------- rows: compact or comfortable ---------- */
const pkGridRowsTxt = () => (pkGridRowsMode() === 'compact' ? 'Rows: compact · make them taller' : 'Rows: comfortable · make them compact');
const pkGridRowsHtml = role => `<button type="button" class="sta-linkbtn pkg-rowsbtn" data-pkgrows="1"${role ? ' role="menuitem"' : ''} title="The tables' row height (36 or 40 px), kept in this browser">${pkGridRowsTxt()}</button>`;
function pkGridRowsFlip() {
  pkgLs.set(PKG_ROWS_KEY, pkGridRowsMode() === 'compact' ? 'comfortable' : 'compact');
  document.querySelectorAll('[data-pkgrows]').forEach(b => { b.textContent = pkGridRowsTxt(); });
  Object.values(PKG.grids).forEach(G => { if (!G.dead && window.Tabulator) pkgSync(G); });
}
// The switch in the page's ⋯ menu (Sellora's layout), after its downloads.
function pkgMenu(G) {
  const pane = G.host && G.host.closest('[id^="pane"]'), menu = pane && pane.querySelector('.sx-menu');
  if (menu && !menu.querySelector('[data-pkgrows]')) menu.insertAdjacentHTML('beforeend', pkGridRowsHtml(true));
}

/* ---------- wiring: once ---------- */
function pkgWire() {
  if (PKG.wired || typeof window === 'undefined') return;
  PKG.wired = true;
  window.addEventListener('scroll', pkgPinSoon, { passive: true });
  window.addEventListener('resize', pkgPinSoon);
  document.addEventListener('click', e => { const b = e.target && e.target.closest ? e.target.closest('[data-pkgrows]') : null; if (b) { e.preventDefault(); pkGridRowsFlip(); } });
}
