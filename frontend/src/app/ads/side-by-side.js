/* ================= ADS · SIDE BY SIDE: the Overview's figures now, before and the change, in one row (23 Dec 2026) =================
 * Screen: Overview (tab 'trends', pane paneTrends), the card tSide under the two line charts. Palak ma'am, 22 Dec 2026: "compare side by
 * side, not up and down". It stands in place of the Performance Overview table, which had 16 measures down, one column per day and the
 * change in a row of its own under each figure. All 16 measures are still in the Excel file: now, before and the change (tSideSheet), and
 * period by period (ads-health.js adshXlSpec).
 *
 * WHAT IT SHOWS: nine measures (T_SIDE) in two groups. NOW is what the box above says, BEFORE the days it is compared with, and the
 * CHANGE is worked out from the two figures beside it, never from anything else: tCompare (ads/placement.js), the very same
 * comparison as the boxes and the words beside the date buttons. So a range whose last day has no ad figures yet compares its ad
 * figures over the days that have them, on both sides, and a chip says so. Days before that are not all held: a dash, with the reason
 * in its tip, never a part of them.
 * COMPARE WITH (tCmpList, ads/placement.js): the range's own days before, or another stretch as long, each choice with its days: "Last
 * week (Mon 14 Dec)". It changes the whole page.
 * Only reads what the page holds; nothing is asked for and nothing is saved.
 * Main functions: tSideRows, tSideDraw, tSideSheet, tSideHas. */

// The measures on view, [group, [T_ROWS key, name, which way is good]]. Order items count every order, so they stand with the sales.
const T_SIDE = [
  ['Sales', [['sales', 'All sales', 'up'], ['orders', 'Order items', 'up'], ['adSales', 'Ad sales', 'up'], ['organic', 'Organic sales', 'up'], ['organicPct', 'Organic share', 'up']]],
  ['Ads', [['spend', 'Ad spend', ''], ['acos', 'ACoS', 'down'], ['tacos', 'TACoS', 'down'], ['cpc', 'Cost per click', 'down']]],
];
// Has a measure a line in the table? (a box with one opens it)
const tSideHas = k => T_SIDE.some(g => g[1].some(m => m[0] === k));
// Lines made of ad sales, which Amazon keeps adding to for about a week after the click: "not final" on the newest days, and in grey while all the
// days are that new, as in the boxes above (ads/ads-charts.js LATE). The change of Ad sales is grey then too.
const T_SIDE_LATE = ['organic', 'organicPct', 'acos'];
// The ranges' names over the first column; any other stretch is called as the page calls it (tSpanName).
const T_SIDE_NOW = { y: 'Yesterday', 7: '7 days', 14: '14 days', 30: '30 days', 60: '60 days', lw: 'Last week', month: 'This month', '13w': '13 weeks', lm: 'Last month' };
const tCap = t => t.charAt(0).toUpperCase() + t.slice(1);

/* The figures of any measures, side by side: { now, was } (the two stretches of days, by the sales; was null when the days before are not
 * held), ads (the two stretches of the ad figures, or null), adShort: the ad figures cover other days than the sales, rows: [{ row, a, b,
 * why }]. a / b: now and before, over the same number of days; why: what is missing. keys: T_ROWS' own, in the order wanted. */
function tSideRows(A, salesEnd, keys) {
  const C = tCompare(A, salesEnd), S = C.sales, D = C.ads, adAny = A.covered.length > 0;
  const same = (x, y) => !!x && !!y && x.from === y.from && x.to === y.to;
  const now = S ? S.now : C.sh, adNow = D ? D.now : adAny ? { from: tKeyStart(A.covered[0]), to: tKeyEnd(A.covered[A.covered.length - 1]) } : null;
  if (adNow && now && adNow.from < now.from) adNow.from = now.from;            // a week's or month's first days can lie before a range of own dates
  const rows = keys.map(k => {
    const row = T_ROWS.find(r => r.k === k), c = row.ad ? D : S;
    if (c) return { row, a: row.get(c.a), b: row.get(c.b), why: '' };
    return { row, a: row.ad ? (adAny ? row.get(A.adTot) : null) : row.get(A.total), b: null,
      why: row.ad && !adAny ? 'No ad figures for these days yet' : row.ad ? 'No ad figures for all of the days before' : 'The days before are not all held' };
  });
  return { now, was: S ? S.was : D ? D.was : null, ads: D, adNow, adShort: adAny && !same(adNow, now), rows };
}

/* ---------- the card ---------- */
// Draw the card. A: what renderTrends worked out; salesEnd: the last day with sales for every brand in view.
function tSideDraw(A, salesEnd) {
  const el = $('tSide');
  if (!el || adsLeft('trends')) return;
  if (!A.keys.length) {
    el.innerHTML = '<div class="ts-head"><b class="ui-card-title">Compare side by side</b></div><p class="muted ts-none">' + (T_STORE_ERR || T_NIGHT_BAD.length ? 'The figures could not be read: the message at the top says why.'
      : 'Nothing stored yet. Press Refresh: sales come back in a couple of minutes, the ad figures take longer.') + '</p>';
    return;
  }
  const T = tSideRows(A, salesEnd, T_SIDE.flatMap(g => g[1].map(m => m[0]))), list = tCmpList(), cur = tCmp(), words = list.find(x => x[0] === cur)[1];
  const key = tRangeKey(), behind = key === 'y' && tBehind();
  const nowName = behind ? 'Last day with sales' : key === 'lw' && tWeekBehind() ? 'Last full week' : T_SIDE_NOW[key] || tCap(tSpanName(A.keys.length));
  // a range of own dates is named by its days already: not twice
  const days = d => (d ? adsEsc(adsDaysTxt(d.from, d.to)) : ''), own = !behind && !T_SIDE_NOW[key] && !!tRange().from;
  // a choice and its days: "Last week (Mon 14 Dec)"
  const withDays = (w, k) => { const d = T.now && tBefore(T.now, k); return adsEsc(w) + (d ? ` (${days(d)})` : ''); };
  const pick = list.length > 1
    ? `<label class="ts-cmp"${list.some(x => x[0] === 'w4') ? ' title="Last month is 4 weeks back, so the weekdays are the same"' : ''}><span>Compare with</span><select id="tCmpSel">${list.map(([k, w]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${withDays(w, k)}</option>`).join('')}</select></label>`
    : `<span class="ts-cmp ts-one"><span>Compared with</span><b>${withDays(tCmpSaid(words), cur)}</b></span>`;
  // what the ad figures cover, when that is not the same days as the sales
  const adTip = T.ads ? `Ad figures, ad sales, organic sales and organic share: ${adsDaysTxt(T.ads.now.from, T.ads.now.to)} against ${adsDaysTxt(T.ads.was.from, T.ads.was.to)}, the days that have them`
    : T.adNow ? `There are ad figures from ${adsDaysTxt(T.adNow.from, T.adNow.to)} only` : '';
  const chip = T.adShort ? `<span class="adx-chip ts-ad" title="${adsEsc(adTip)}">Ads: ${days(T.adNow)}</span>` : '';
  const spOnly = tAdTag() === ' · all types' ? '' : '<span class="adx-chip ts-sp" title="Last night\'s report of all ad types is missing: the ad figures count Sponsored Products only">Sponsored Products only</span>';
  const fin = T.adNow ? adsFinalTxt(T.adNow.from, T.adNow.to) : 'final figures', open = fin !== 'final figures', whole = fin === 'still coming in';
  const late = open ? '<span class="adx-chip" title="Amazon keeps adding sales to earlier clicks for about a week, so the newest ad sales still grow (and ACoS still falls)">still coming in</span>' : '';
  const soft = open ? '<span class="adx-chip adx-chip-soft" title="Amazon keeps adding sales to earlier clicks for about a week, so on the newest days this still reads too high">not final</span>' : '';
  let i = 0;
  const line = ([k, name, good]) => {
    const { row, a, b, why } = T.rows[i++], bar = v => (k === 'organicPct' && v != null ? `<i class="ts-bar" style="--w:${Math.max(0, Math.min(100, v)).toFixed(1)}%" aria-hidden="true"></i>` : '');
    const wait = T_SIDE_LATE.includes(k), cls = [k === 'organicPct' ? 'ts-key' : '', wait && whole ? 'ts-late' : ''].filter(Boolean).join(' ');
    const chg = pkDiff(a, b, { pts: row.pct, good: (wait || k === 'adSales') && whole ? '' : good, cls: { good: 'ui-badge is-ok', bad: 'ui-badge is-bad', neutral: 'ui-badge', flat: 'ui-badge' } });
    const none = tip => `<span class="muted" title="${adsEsc(tip)}">—</span>`;
    return `<tr data-k="${k}"${cls ? ` class="${cls}"` : ''}><th scope="row">${name}${k === 'adSales' ? late : wait ? soft : ''}</th>`
      + `<td class="num ts-now">${a == null ? none(why || 'Nothing to divide by on these days') : `${bar(a)}<b>${tFmt(row, a)}</b>`}</td>`
      + `<td class="num ts-was">${b == null ? none(why || 'Nothing to divide by on these days') : `${bar(b)}<span>${tFmt(row, b)}</span>`}</td>`
      + `<td class="num ts-chg">${chg || none(why || 'Nothing to compare with')}</td></tr>`;
  };
  el.innerHTML = `<div class="ts-head"><b class="ui-card-title">Compare side by side</b>${chip}${spOnly}${pick}</div>`
    + `<table class="ts-t"><thead><tr><th scope="col">Measure</th><th scope="col" class="num ts-now"><b>${adsEsc(own ? 'Your own dates' : nowName)}</b><small>${days(T.now)}</small></th>`
    + `<th scope="col" class="num"><b>${adsEsc(words)}</b><small>${T.was ? days(T.was) : 'not all held'}</small></th><th scope="col" class="num">Change</th></tr></thead><tbody>`
    + T_SIDE.map(([g, list1]) => `<tr class="ts-grp"><th scope="colgroup" colspan="4">${g}</th></tr>${list1.map(line).join('')}`).join('')
    + `</tbody></table><div class="ts-foot"><button type="button" class="ghost ts-xl" title="Now, before and the change of every measure, and each ${T_GRAN} on its own line">All ${T_ROWS.length} measures in Excel</button></div>`;
}
if ($('tSide')) {
  $('tSide').addEventListener('change', e => {
    if (e.target.id !== 'tCmpSel') return;
    T_CMP = e.target.value;
    renderTrends();                                                   // the boxes and the words beside the dates follow
    const s = $('tCmpSel');
    if (s) s.focus({ preventScroll: true });
  });
  // The page's own Download Excel (in the ⋯ menu).
  $('tSide').addEventListener('click', e => { if (e.target.closest('.ts-xl')) $('tXl').click(); });
}

/* ---------- the Excel sheet: all 16 measures ---------- */
// A sheet for the Overview's Excel file: each measure now, before and its change (per cent; points for a ratio), and the days of each.
function tSideSheet(A, salesEnd) {
  const T = tSideRows(A, salesEnd, T_ROWS.map(r => r.k)), typ = r => (r.money || r.money2 ? 'money' : r.pct ? 'pct' : r.dec ? 'num' : 'int');
  const dates = (row, x) => { const c = row.ad ? (T.ads ? T.ads[x] : x === 'now' ? T.adNow : null) : x === 'now' ? T.now : T.was; return c ? `${c.from} to ${c.to}` : null; };
  return pkSheet('Side by side', [['Measure', 'text', x => x.row.t], ['Now', 'num', x => (x.a == null ? null : { v: x.a, t: typ(x.row) })], ['Before', 'num', x => (x.b == null ? null : { v: x.b, t: typ(x.row) })],
    ['Change %', 'pct', x => (x.row.pct || x.a == null || !x.b ? null : (x.a / x.b - 1) * 100)], ['Change in points', 'num', x => (!x.row.pct || x.a == null || x.b == null ? null : x.a - x.b)],
    ['Days now', 'text', x => dates(x.row, 'now')], ['Days before', 'text', x => dates(x.row, 'was')]], T.rows);
}
