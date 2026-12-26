/* ================= ADS · PLACEMENT: the Placement screen, and the Ad Console screen =================
 * Screens: two. Placement (tab 'plc', pane panePlc; core/nav.js calls ensurePlc): the brand picker (plcBrand), the
 * day / week / month control (plcGranSeg), Export (plcCsv), the message line (plcMsg), the spend-per-placement
 * strip (plcKpis), the stacked-bar chart (plcChart), the table (plcTable) and the worst offenders (plcWorst).
 * Ad Console (tab 'trends', pane paneTrends; nav.js calls ensureTrends): brand (tBrand), Day / Week / Month /
 * Quarter (tGranDay…), how much history (tSpan), Refresh / Stop (tRefresh), Export (tExport), the message line
 * (tMsg), the card (tKpis), the chart (tChart) and the side-by-side table (tSide, ads/side-by-side.js). The Ad Console's
 * store, TREND, and its nightly fill live in ads/account-trends.js.
 * Does — Placement: PLC is the nightly placement cache (baCall cache: 'placement'); plcAgg rolls it up per
 * placement, per day / week / month bucket and per worst campaign × placement, with Amazon's raw placement names
 * mapped to ours (PLC_LABEL); renderPlc draws the strip, the chart (plcChartSvg), the table and the offenders; the
 * plcCsv handler exports both tables. Ad Console: trendsRefresh rescans the Orders workbooks for daily sales and
 * asks Amazon for the ad reports in 31-day slices (ask now, collect later — tCollect downloads the finished ones,
 * in the same run or on a later visit); tSeries rolls the days into the chosen period (tPeriodKey) and marks which
 * periods have complete ad figures; renderTrends draws the card and the chart (tChart), and calls what draws the rest; T_ROWS holds
 * the 16 measures (tFmt formats them): the boxes and the side-by-side table show the main ones, the Excel file and the tExport
 * handler's CSV every one, period by period.
 * Main functions: plcMsg, ensurePlc, plcBucket, plcAgg, renderPlc, plcChartSvg, ensureTrends, tCell, tCall,
 * trendsRefresh, tCollect, tPeriodKey, tPeriodLabel, tSeries, tFmt, renderTrends, tChart, tSetGran, and the
 * control and Export handlers of both screens. */

/* ================= PLACEMENT =================
 * Where the ad was shown — top of search, rest of search, product page, off Amazon — day by day.
 *
 * SPEND WITH NO ORDERS (one name on every part of the page, 22 Nov review — it was "spend misallocation", "bought nothing",
 * "spend, nothing back" and "wasted spend") is ours, not Amazon's: money spent on clicks that produced no order at all.
 * It is counted per CAMPAIGN × PLACEMENT over the whole window, never per day, because ad sales are
 * attributed to the CLICK date and keep collecting orders for about a month. Counted daily, most
 * recent spend would look like it had no orders and the figure would improve on its own as the data matured.
 *
 * TWO WINDOWS, ON PURPOSE (22 Nov review). The top cards and the decisions (placement-decide.js) read the Ads backend's
 * settled 7-day report (days 8–37, 7-day sales); the chart and the two tables under it read the nightly placement report
 * (the last 30 days, 30-day sales). Each part says its window (PLC_WIN, plxWinTxt) and the line between the halves says the
 * totals differ; the two are never merged.
 */
// The lower half's window, in its headings and column tips.
const PLC_WIN = 'Last 30 days · 30-day sales';
// The one name for spend on clicks that produced no order at all.
const PLC_NOORD = 'Spend with no orders';
// The nightly placement cache: at = when built, d = per brand { byPlace, mis, byDate, worst }.
let PLC = { at: '', d: {}, loaded: false };
// The chart's bucket: day / week / month.
let PLC_GRAN = 'day';
// The order the four known placements are listed in, and their colours; anything else is grey.
const PLC_ORDER = ['Top of Search', 'Rest of Search', 'Product Page', 'Off Amazon'];
const PLC_COLOR = {
  'Top of Search': 'var(--accent)',
  'Product Page': 'var(--muted)',
  'Rest of Search': 'var(--act)',
  'Off Amazon': 'var(--brand)' };
const plcColor = p => PLC_COLOR[p] || 'var(--faint)';
/* Amazon's own wording, which is not the wording anybody uses. Verified against live rows:
 * `placementClassification` comes back as "Detail Page on-Amazon", not "Product Page".
 *
 * Mapped HERE, on the way to the screen, and never in the collector — the cache keeps Amazon's raw
 * value, so a wrong guess in this table is a one-line fix instead of a re-collection.
 *
 * Anything not listed passes through VERBATIM rather than becoming "Other". A placement Amazon adds
 * next year should appear under its own name and be noticed, not silently swept into a bucket. */
const PLC_LABEL = {
  'Top of Search on-Amazon': 'Top of Search',
  'Detail Page on-Amazon': 'Product Page',
  'Other on-Amazon': 'Rest of Search',
  'Off Amazon': 'Off Amazon',
};
// Our name for one of Amazon's raw placement values; unknown ones pass through as they are.
const plcName = raw => PLC_LABEL[raw] || String(raw || 'Unknown');
// Write the Placement message line (HTML allowed); bad = true shows it in red (class err), otherwise muted.
function plcMsg(t, bad) {
  const m = $('plcMsg');
  m.innerHTML = t || '';
  m.className = bad ? 'err' : 'muted';
}

// Called when the tab opens: the nightly placement cache (chart, totals, spend with no orders) and everything the decisions read
// (Search Term Analysis's load: the Ads backend's 7-day placement reports, Amazon's record, the review list),
// together, once; then draw both halves.
async function ensurePlc() {
  if (typeof PLX_F !== 'undefined' && PLX_F) PLX_F.read();
  if (typeof staRangeAdopt === 'function') staRangeAdopt();
  if (!PLC.loaded || !(ST.loaded && ST.extra && ST.plcIn)) {
    plcMsg('Loading the placements, Amazon\'s record of your campaigns and the review list…');
    // (26 Dec 2026: a read that fails is no longer "not collected yet". Its reason is said, and it is asked for again at the next opening, or by "Try again".)
    const one = PLC.loaded ? Promise.resolve() : baCall({ cache: 'placement' }).then(r => {
      PLC = { at: (r.data && r.data.at) || '', d: (r.data && r.data.d) || {}, loaded: true, err: '', fail: '' };
    }).catch(e => {
      PLC.fail = adsKit(() => pkUnreadWhy(e)) || '';
      PLC.loaded = !PLC.fail;
      PLC.err = PLC.fail ? '' : 'The nightly run has not collected placement data yet — it asks Amazon overnight and picks the report up on a later wake-up.';
    });
    const load = staLoad().catch(() => { /* the decisions say what is missing */ });
    if (!staHave()) staLoadScreen('plc');
    await Promise.all([one, load, staPlcLoad()]);
  }
  staTitlesLater();
  if (typeof staMoreWait === 'function') await staMoreWait('plc');
  adsKit(() => adsLoadOff('plc'));
  if (typeof plxOpenOn === 'function') plxOpenOn();   // the first opening: on the placements that need a bid change (PR 18)
  renderPlc();
  renderPlx();
}

// The brands chosen in the picker.
const plcBrands = () => ($('plcBrand').value === 'ALL' ? ['SP', 'CPC'] : [$('plcBrand').value]);
// Sunday-start weeks and calendar months, both read in UTC off a plain YYYY-MM-DD. These dates carry
// no zone; re-formatting them in one is how every date bug in this app has started.
const plcBucket = iso => {
  if (PLC_GRAN === 'month') return iso.slice(0, 7);
  if (PLC_GRAN === 'week') {
    const d = new Date(iso + 'T00:00:00Z');
    return new Date(d.getTime() - d.getUTCDay() * 86400000).toISOString().slice(0, 10);
  }
  return iso;
};

/** Totals per placement across the chosen brands, plus the buckets for the chart. */
// { place, mis, names, buckets, worst, first, last }: per-placement totals [impr, clicks, spend, orders, sales], the
// spend with no orders per placement, the placement names in display order, the chart buckets, and the worst
// campaign × placement rows by spend.
function plcAgg() {
  const brands = plcBrands();
  const place = {}, mis = {}, buckets = new Map(), worst = [];
  let first = '', last = '';
  const blank = () => [0, 0, 0, 0, 0];
  const addTo = (t, v) => { for (let i = 0; i < 5; i++) t[i] += v[i] || 0; };
  brands.forEach(b => {
    const pack = PLC.d[b];
    if (!pack) return;
    // Every read goes through plcName, so two raw values that mean the same thing land in one row
    // rather than two that each look half the size.
    Object.entries(pack.byPlace || {}).forEach(([p, v]) =>
      addTo(place[plcName(p)] || (place[plcName(p)] = blank()), v));
    Object.entries(pack.mis || {}).forEach(([p, v]) => {
      const n = plcName(p);
      mis[n] = (mis[n] || 0) + (v || 0);
    });
    Object.entries(pack.byDate || {}).forEach(([day, byP]) => {
      if (!first || day < first) first = day;
      if (!last || day > last) last = day;
      const k = plcBucket(day);
      const box = buckets.get(k) || (buckets.set(k, {}), buckets.get(k));
      Object.entries(byP).forEach(([p, v]) => {
        const n = plcName(p);
        addTo(box[n] || (box[n] = blank()), v);
      });
    });
    // The product, campaign and stock filters (shared with the decisions): the table of spend with no orders is per
    // campaign, so it follows them; the chart and the totals are not split by campaign (renderPlc says so).
    (pack.worst || []).forEach(w => {
      if (typeof plxCampPass === 'function' && staFOn() && !plxCampPass(b, w.cid || plxCidOf(b, w.cn))) return;
      worst.push({ ...w, p: plcName(w.p), brand: b });
    });
  });
  worst.sort((a, b) => b.sp - a.sp);
  const names = [...new Set([...PLC_ORDER.filter(p => place[p]), ...Object.keys(place)])];
  return { place, mis, names, buckets, worst, first, last };
}

// Draw the Placement screen: the spend strip, the chart, the table with its TOTAL row, the worst offenders, the message.
function renderPlc() {
  if (adsLeft('plc')) return;
  const esc = s => String(s == null ? '' : s)
    .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const money = v => '$' + Math.round(v || 0).toLocaleString('en-US');
  const nf = v => Math.round(v || 0).toLocaleString('en-US');
  // --- nothing collected yet ---
  if (!Object.keys(PLC.d).length) {
    $('plcKpis').innerHTML = '';
    $('plcChart').innerHTML = PLC.fail ? adsKit(() => pkError({ title: 'Could not load the spend by placement', why: PLC.fail + '.', retry: pkRetry('plc', ensurePlc) }))
      : `<div class="muted" style="padding:14px 0">${esc(PLC.err || 'No placement data for these brands yet.')}</div>`;
    $('plcTable').innerHTML = '';
    $('plcWorst').innerHTML = '';
    return;
  }

  // --- the spend strip: one legend chip per placement, with its spend ---
  const A = plcAgg();
  const totSpend = A.names.reduce((s, p) => s + A.place[p][2], 0);

  $('plcKpis').innerHTML = A.names.map(p =>
    `<div class="plx-lg"><small><i style="background:${plcColor(p)}"></i>${esc(p)}</small><b>${money(A.place[p][2])}</b></div>`).join('')
    + `<div class="plx-lg tot"><small>Total</small><b>${money(totSpend)}</b></div>`;

  // --- the chart ---
  plcChartSvg(A, esc, money);

  // --- the table ---
  const row = (label, t, misV, bold) => {
    const [i, c, sp, o, s] = t;
    const pctOf = totSpend > 0 ? Math.round(sp * 100 / totSpend) : 0;
    return `<tr${bold ? ' class="tot"' : ''}>`
      + `<td>${bold ? label : `<span class="plx-dot" style="background:${plcColor(label)}"></span>${label}`}</td>`
      + `<td class="num"${misV > 0 ? ' style="color:var(--bad-ink)"' : ''}>${money(misV)}`
        + `${sp > 0 && misV > 0 ? ` <span class="muted">(${Math.round(misV * 100 / sp)}%)</span>` : ''}</td>`
      + `<td class="num">${money(sp)}${bold ? '' : ` <span class="muted">(${pctOf}%)</span>`}</td>`
      + `<td class="num">${money(s)}</td>`
      + `<td class="num">${s > 0 ? (sp * 100 / s).toFixed(1) + '%' : '<span class="muted">—</span>'}</td>`
      + `<td class="num">${nf(c)}</td><td class="num">${nf(o)}</td>`
      + `<td class="num">${c > 0 ? '$' + (sp / c).toFixed(2) : '<span class="muted">—</span>'}</td>`
      + `<td class="num">${c > 0 ? (o * 100 / c).toFixed(1) + '%' : '<span class="muted">—</span>'}</td>`
      + '</tr>';
  };
  const tip = t => ' title="' + esc(PLC_WIN + (t ? ' · ' + t : '')) + '"';
  const head = '<thead><tr><th>Placement</th>'
    + `<th class="num"${tip('spend on clicks that produced no order at all, counted per campaign per placement across the whole window. Ours, not Amazon\'s')}>${PLC_NOORD}</th>`
    + `<th class="num"${tip()}>Ad Spend</th><th class="num"${tip()}>Ad Sales</th><th class="num"${tip()}>ACoS</th>`
    + `<th class="num"${tip()}>Clicks</th><th class="num"${tip()}>Orders</th><th class="num"${tip()}>CPC</th><th class="num"${tip()}>CVR</th>`
    + '</tr></thead>';
  const T = A.names.reduce((t, p) => {
    const v = A.place[p];
    return [t[0] + v[0], t[1] + v[1], t[2] + v[2], t[3] + v[3], t[4] + v[4]];
  }, [0, 0, 0, 0, 0]);
  const totMis = Object.values(A.mis).reduce((s, v) => s + v, 0);
  $('plcTable').innerHTML = head + '<tbody>'
    + A.names.map(p => row(esc(p), A.place[p], A.mis[p] || 0)).join('')
    + row('TOTAL', T, totMis, true) + '</tbody>';

  // --- worst offenders ---
  const PG = adsPage('plcWorst', A.worst.length, [PLC.at, A.worst.length]);
  $('plcWorst').innerHTML = A.worst.length
    ? '<thead><tr><th>Campaign</th><th>Placement</th><th>Brand</th>'
      + `<th class="num"${tip()}>Clicks</th><th class="num"${tip('campaign × placement, the whole window')}>${PLC_NOORD}</th></tr></thead><tbody>`
      + A.worst.slice(PG.from, PG.to).map(w => `<tr><td><div class="sta-pl"><b>${esc(w.cn)}</b>${staCopy(w.cn, 'campaign')}</div></td>`
        + `<td><span class="plx-dot" style="background:${plcColor(w.p)}"></span>${esc(w.p)}</td>`
        + `<td>${staBadge(staBrandName(w.brand), 'brand-' + w.brand)}</td>`
        + `<td class="num">${nf(w.c)}</td>`
        + `<td class="num" style="color:var(--bad-ink);font-weight:600">${money(w.sp)}</td></tr>`).join('')
      + '</tbody>'
    : '<tbody><tr><td class="muted" style="padding:12px">Nothing — every campaign and placement that '
      + 'took a click also produced at least one order.</td></tr></tbody>';
  adsPager('plcWorst', A.worst.length, 'campaign placements, the most spent first', renderPlc);

  // --- the chart's line ---
  $('plcChSub').innerHTML = `${money(totSpend)} spent, ${money(T[4])} back · <span style="color:var(--bad-ink);font-weight:700">${money(totMis)}</span> ${PLC_NOORD.toLowerCase()}`
    + (PLC.at ? ` · built ${esc(PLC.at)}` : '')
    + (typeof staFOn === 'function' && staFOn() ? ' · every campaign: this report is not split by campaign, so the filters do not narrow the chart or the totals (the table of spend with no orders follows them)' : '');
}

/* Hand-drawn stacked bars. This app deliberately loads no charting library — one <script> from a CDN
 * is a third party that can break every tab in it. */
// A clean axis step for a tallest bar of max: 1, 2 or 5 × 10^n, with at most lines gridlines above 0 (22 Nov review: it drew
// a line every $500 up to $9,500). 9,400 → 2,000 (0, 2k … 10k: six lines).
function plcNiceStep(max, lines) {
  const raw = Math.max(max, 1) / (lines || 5);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
// An axis figure: "$2k", "$500", "$1.5k".
const plcAxis = v => (v >= 1000 ? '$' + (Math.round(v / 100) / 10).toLocaleString('en-US') + 'k' : '$' + Math.round(v));
// Is a bucket not a whole day / week / month in the data? keys sorted; last = the report's last day. A day from today on
// (Amazon's own Pacific date) is still filling up; a week or month cut by the window's first or last day is part of one.
// Returns '' or the words for its label ("partial day", "partial week", "partial month").
function plcPartial(k, i, keys, first, last) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  if (PLC_GRAN === 'day') return k >= today ? 'partial day' : '';
  if (i !== 0 && i !== keys.length - 1) return '';
  const DAY = 86400000, t = iso => Date.parse(iso + 'T00:00:00Z');
  const from = PLC_GRAN === 'week' ? k : k + '-01';
  const to = PLC_GRAN === 'week' ? new Date(t(k) + 6 * DAY).toISOString().slice(0, 10)
    : new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return first > from || last < to || to >= today ? (PLC_GRAN === 'week' ? 'partial week' : 'partial month') : '';
}
// The chart's last draw (A, esc, money), so a new card width redraws it without the tables.
let PLC_CH = null;
// Draw the stacked bars into plcChart: one bar per bucket, one colour per placement, spend on the y axis. The SVG takes
// the card's full width (22 Nov review: it stopped at 640 px), and is drawn again when that width changes.
function plcChartSvg(A, esc, money) {
  PLC_CH = { A, esc, money };
  const keys = [...A.buckets.keys()].sort();
  if (!keys.length) {
    $('plcChart').innerHTML = '';
    return;
  }
  // --- the scale ---
  const H = 240, PAD_L = 46, PAD_B = 26, PAD_T = 18, PAD_R = 8;
  const W = Math.max(320, Math.floor(($('plcChart').clientWidth || 0)) || 640);
  const bw = (W - PAD_L - PAD_R) / keys.length;
  const tot = k => A.names.reduce((s, p) => s + ((A.buckets.get(k)[p] || [])[2] || 0), 0);
  const max = Math.max(...keys.map(tot), 1);
  // A clean step and a top four steps above the axis, at or over the tallest bar (UI 4: the same four-step grid as every chart).
  const raw = Math.max(max, 1) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * mag).find(m => m >= raw - 1e-9);
  const top = 4 * step;
  const y = v => PAD_T + (H - PAD_T - PAD_B) * (1 - v / top);
  // --- grid lines and the y axis: faint, horizontal only, four steps (page-kit.js pkGrid) ---
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const t = top * i / 4;
    g += `<line class="ck-gl ad-ch-grid" x1="${PAD_L}" x2="${W - PAD_R}" y1="${y(t)}" y2="${y(t)}"/>`
      + `<text x="${PAD_L - 8}" y="${y(t) + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${plcAxis(t)}</text>`;
  }
  // --- the bars and their labels ---
  const label = k => PLC_GRAN === 'month'
    ? k : (Number(k.slice(5, 7)) + '/' + Number(k.slice(8, 10)));
  // Labels at least ~34 px apart, or they collide into a grey smear.
  const every = Math.max(1, Math.ceil(34 / bw));
  let bars = '';
  keys.forEach((k, i) => {
    const gap = Math.min(6, bw * 0.25), x = PAD_L + i * bw + gap / 2, w = Math.max(1, bw - gap);
    let acc = 0;
    const box = A.buckets.get(k);
    const part = plcPartial(k, i, keys, A.first, A.last);
    A.names.forEach(p => {
      const v = (box[p] || [])[2] || 0;
      if (!v) return;
      const h = (H - PAD_T - PAD_B) * v / top;
      acc += h;
      bars += `<rect x="${x}" y="${y(0) - acc}" width="${w}" height="${h}" fill="${plcColor(p)}"${part ? ' fill-opacity=".45"' : ''}/>`;
    });
    if (part) bars += `<text class="plc-part" x="${x + w / 2}" y="${Math.max(10, y(0) - acc - 4)}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${part}</text>`;
    if (i % every === 0) {
      bars += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(label(k))}</text>`;
    }
  });
  $('plcChart').innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spend by placement, ${esc(PLC_WIN)}">`
    + `<rect class="ck-slot hide" y="${PAD_T}" width="${bw.toFixed(1)}" height="${H - PAD_T - PAD_B}"/>${g}${bars}</svg>`;
  // --- the hover tip (page-kit.js, the one tip of every chart): the period, every placement's spend ("no data" where it had
  // none in the figures), the total; reachable by keyboard ---
  const svg = $('plcChart').firstChild, slot = svg && svg.querySelector ? svg.querySelector('.ck-slot') : null;
  pkChartWire($('plcChart'), {
    svg, n: keys.length, W, at: i => PAD_L + i * bw + bw / 2,
    html: i => {
      const k = keys[i], box = A.buckets.get(k), part = plcPartial(k, i, keys, A.first, A.last);
      return pkTipHtml(label(k) + (part ? ' · ' + part : ''),
        A.names.map(p => ({ c: plcColor(p), t: p, v: box[p] && box[p][2] != null ? money(box[p][2]) : null, sq: true }))
          .concat([{ c: 'var(--ink)', t: 'Total', v: money(tot(k)) }]),
        part ? 'Not all of it is in yet.' : '');
    },
    mark: i => {
      if (!slot) return;
      slot.classList.toggle('hide', i < 0);
      if (i >= 0) slot.setAttribute('x', (PAD_L + i * bw).toFixed(1));
    },
  });
}
// A new card width (window resized, the menu opened or closed): the chart drawn again at that width, once per frame.
(function plcWatchWidth() {
  let was = 0, raf = 0;
  const again = () => {
    raf = 0;
    const el = $('plcChart');
    if (!PLC_CH || !el || $('panePlc').classList.contains('hide')) return;
    const w = Math.floor(el.clientWidth || 0);
    if (!w || w === was) return;
    was = w;
    plcChartSvg(PLC_CH.A, PLC_CH.esc, PLC_CH.money);
  };
  const soon = () => { if (!raf) raf = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : f => setTimeout(f, 16))(again); };
  if (typeof ResizeObserver === 'function' && $('plcChart')) new ResizeObserver(soon).observe($('plcChart'));
  else if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', soon);
})();

// The day / week / month control redraws with the new bucket; the brand picker redraws at once.
$('plcGranSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  PLC_GRAN = b.dataset.g;
  $('plcGranSeg').querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b));
  renderPlc();
});
$('plcBrand').addEventListener('change', renderPlc);

// Export: the decisions (placement-decide.js), the placement table, then the worst offenders, as one CSV.
$('plcCsv').onclick = () => {
  const A = plcAgg();
  const dec = plxCsvLines();
  if (!A.names.length && !dec.length) {
    plcMsg('Nothing to export.', true);
    return;
  }
  const cell = v => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // --- the placement table ---
  const lines = dec.concat(dec.length ? [''] : []).concat([['Placement', PLC_NOORD, 'Ad Spend', 'Ad Sales', 'ACOS %', 'Impressions',
    'Clicks', 'Orders', 'CPC', 'CVR %'].map(cell).join(',')]);
  A.names.forEach(p => {
    const [i, c, sp, o, s] = A.place[p];
    lines.push([p, A.mis[p] || 0, sp, s, s > 0 ? (sp * 100 / s).toFixed(1) : '', i, c, o,
      c > 0 ? (sp / c).toFixed(2) : '', c > 0 ? (o * 100 / c).toFixed(1) : ''].map(cell).join(','));
  });
  // --- the worst offenders ---
  lines.push('');
  lines.push(['Campaign', 'Placement', 'Brand', 'Clicks', PLC_NOORD].map(cell).join(','));
  A.worst.forEach(w => lines.push([w.cn, w.p, w.brand, w.c, w.sp].map(cell).join(',')));
  // --- download ---
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'placement-' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// Are there any figures to draw? And the loading screen until there are (ads/ads-loading.js; done: the steps finished).
const tHave = () => !!(TREND.at || Object.keys(TREND.d.SP).length || Object.keys(TREND.d.CPC).length);
const tLoadScreen = done => adsKit(() => adsLoadOn('trends', { steps: adsLoadSteps(['Saved figures', "Last night's figures"], done) }));
/* OPENS ON YESTERDAY, NEVER ON OLD FIGURES (22 Dec 2026).
 * A NEW VISIT is the page loaded again, or Amazon's day changed since the Overview was last opened (a tab left open overnight).
 * It opens on Yesterday, whatever range another Ads page was on; a range picked here stays until the next visit.
 * T_WAIT: the loading screen is up and renderTrends draws nothing, because what is held does not reach yesterday (tFresh). It
 * ends when last night's figures are in, or could not be had (tNightlyShow says so); T_SEEN is the day that last happened, so
 * the page is hidden for this at most once a day. */
let T_VISIT = '', T_WAIT = false, T_SEEN = '';
// The wait is over: the page may draw.
function tWaitEnd() {
  T_WAIT = false;
  T_SEEN = sdToday();
}
// Called when the Ad Console opens: load the cached snapshot, draw it when it is fresh, fold in last night's run (at most
// every ten minutes), and collect any ad reports Amazon has finished since last time.
async function ensureTrends() {
  const today = sdToday();
  if (T_VISIT !== today) {
    T_VISIT = today;
    tRangeApply('y');
  }
  // --- the cached snapshot: this browser's own copy when it is fresh, else the shared one ---
  if (!T_BUSY && !tFresh() && T_SEEN !== today && !tCopyLoad()) {
    T_WAIT = true;
    tLoadScreen(tHave() ? 1 : 0);
    tRangeBar();
    adsKit(() => ADSX.preload());   // what the page reads besides these figures starts now, not after them
    if (!tHave()) {
      tMsg('Loading…');
      await loadTrends();
      tMsg('');
      if (!tFresh() && T_WAIT) tLoadScreen(1);
    }
    if (tFresh()) tWaitEnd();
  }
  renderTrends();
  // --- last night's run ---
  // Fold in last night's run before anything else, so the tab is current on arrival rather than one
  // click later. Throttled: flicking between tabs must not re-read the sheets every time.
  if (!T_BUSY && (Date.now() - T_NIGHT_RUN > 600000 || tPtDay(T_NIGHT_RUN) !== today)) await tNightlyShow();
  // (another page ran it a moment ago, or read the stored figures: what was missing then is said here too)
  else if (!T_BUSY && tLost() && $('tMsg').className !== 'err') tMsg(tNightlyWords(''), true, true);
  if (T_WAIT) {                    // a run made by another page a moment ago, or a Refresh under way: nothing more to wait for
    tWaitEnd();
    renderTrends();
  }
  adsKit(() => adsLoadOff('trends'));
  // --- queued ad reports ---
  // One cheap sweep for reports Amazon has finished since last time. This is what makes the
  // ask-now-collect-later design work without anybody having to remember to come back and press
  // something: opening the tab is the reminder.
  if (TREND.pending.length) {
    tMsg(`Checking ${TREND.pending.length} ad report${TREND.pending.length === 1 ? '' : 's'} queued earlier…`);
    const got = await tCollect(1, false);
    tMsg(got
      ? `Collected ${got} ad report${got === 1 ? '' : 's'} that finished since last time.`
      : `${TREND.pending.length} ad report${TREND.pending.length === 1 ? '' : 's'} still building at Amazon's end — open this tab again in a few minutes.`);
  }
}

/* "BRINGING IN LAST NIGHT'S FIGURES…" ALWAYS ENDS (30 Nov audit: it never went away). It used to be replaced only when
 * tNightly came back, and cleared to nothing when the run brought nothing new — so a call that hung left it for good, and a
 * quiet run left no word at all. Now it ends one of three ways, each said: done ("Up to date …" or "nothing new …"), an error
 * with its reason, or a timeout after T_NIGHT_WAIT (the page keeps what was stored, and folds the run in if it comes later). */
const T_NIGHT_WAIT = 90000;
async function tNightlyShow() {
  tMsg('Bringing in last night\'s figures…');
  const run = tNightly();
  let res;
  try {
    res = await Promise.race([run.then(v => ({ v })), new Promise(r => setTimeout(() => r({ late: true }), T_NIGHT_WAIT))]);
  } catch (e) { res = { err: readErrWhy(e) }; }
  tWaitEnd();                      // whatever came of it: from here the page shows what it has, and says what is missing
  const stored = tStoredTxt();
  if (res.late) {
    tMsg(`Last night's figures are taking over ${Math.round(T_NIGHT_WAIT / 1000)} seconds to come back from the backend.${stored} They are folded in if they arrive.`, true, true);
    renderTrends();
    run.then(v => { if (!$('paneTrends').classList.contains('hide')) { renderTrends(); tMsg(tNightlyWords(v), tLost(), tLost()); } }, e => tMsg('Last night\'s figures could not be brought in: ' + readErrWhy(e) + '.' + stored, true, true));
    return;
  }
  try { renderTrends(); } catch (e) { res = { err: 'the page could not be drawn again: ' + String((e && e.message) || e) }; }
  if (res.err) tMsg(`Last night's figures could not be brought in: ${res.err}.${stored}`, true, true);
  else tMsg(tNightlyWords(res.v), tLost(), tLost());
}
// What the page shows meanwhile. (26 Dec 2026: it said "Showing what was stored" also with nothing stored, or when that could not be read)
function tStoredTxt() {
  return TREND.at ? ` Showing what was stored (sales as at ${TREND.at}).` : tHave() ? ' Showing what was stored.'
    : T_STORE_ERR ? ` The figures stored before could not be read: ${T_STORE_ERR}.` : ' There is nothing stored to show meanwhile.';
}
// Something the page needs could not be read: last night's run, or the figures stored before it.
const tLost = () => T_NIGHT_ERR.length > 0 || !!T_STORE_ERR;
// The message after a run: what it brought, and what could not be read.
function tNightlyWords(from) {
  const amz = T_MATCH.biz || T_MATCH.ads;
  const lost = T_STORE_ERR ? [{ what: 'the figures stored before', why: T_STORE_ERR }] : [];
  const miss = tLost() ? ' ' + (adsKit(() => pkUnread(lost.concat(T_NIGHT_BAD))) || `Could not be read: ${T_NIGHT_ERR.join('; ')}.`) : '';
  const behind = tBehind();
  return (from ? `${behind || miss ? 'Brought in' : 'Up to date —'} nightly run of ${from}.`
    + (amz ? ` Sales and ads are Amazon's own totals (as at ${amz.at || '?'}) wherever Amazon has published them.` : '')
    : miss ? (lost.length && !tHave() ? '' : tStoredTxt().trim()) : `Nothing new from last night's run — showing what was stored${TREND.at ? ` (sales as at ${TREND.at})` : ''}.`)
    + (behind ? ` Sales data ends ${tDayTxt(behind)} — the nightly job may be stuck.` : '') + miss;
}

// The day's array in TREND for one brand, created (all zeros) when it is not there yet.
const tCell = (brand, day) => {
  const b = TREND.d[brand] || (TREND.d[brand] = {});
  return b[day] || (b[day] = new Array(T_LEN).fill(0));
};

/**
 * baCall with retries, for the long grinding loops.
 *
 * A chunk that dies takes the whole refresh with it otherwise, and the commonest cause is not a bug
 * but Apps Script being briefly slow — the browser gives up, and the very same request succeeds a
 * moment later. Retrying the network layer costs nothing; giving up costs the whole run.
 */
// baCall, retried up to `tries` times on a bare network error (2 s, then 4 s, then 6 s apart); other errors throw at once.
async function tCall(params, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await baCall(params);
    } catch (e) {
      last = e;
      // A real answer from the backend ("no such workbook") will never succeed on a retry.
      if (!/failed to fetch|networkerror|load failed/i.test(String(e.message || e))) throw e;
      if (i < tries - 1) await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw last;
}

// Refresh (or Stop, when one is running): rescan the Orders workbooks for daily sales, then ask Amazon for the ad
// reports that can still change and collect the quick ones; every failure is reported at the end.
async function trendsRefresh() {
  if (T_BUSY) {
    T_STOP = true;
    tMsg('Stopping after the current step — everything fetched so far is saved.');
    return;
  }
  // --- busy ---
  T_BUSY = true;
  T_STOP = false;
  $('tRefresh').textContent = 'Stop';
  const failed = [];
  try {
    /* --- 1. sales, units and DISTINCT orders per day, from the Orders workbooks --- */
    // Each workbook is guarded on its own. One brand's sheet failing must not stop the other brand,
    // and above all must not stop the ad step — that is what happened before, and it looked from the
    // outside like the ads were broken when they had simply never been asked for.
    let books = 2;
    for (let book = 0; book < books && !T_STOP; book++) {
      const brand = book === 0 ? 'SP' : 'CPC';       // ORDERS_DATA_IDS is [Ridhi, CPC] on the backend
      try {
        TREND.d[brand] = {};                           // a full rescan replaces, so a deleted row disappears
        let start = 2, guard = 0, prevLast = '';
        for (;;) {
          // 8,000, not 20,000: this scan does more per row than the weekly one, and a request that
          // outlives the browser's patience dies as a bare network error with nothing to act on.
          // Smaller chunks mean more round trips and none of them in danger.
          const d = await tCall({ daily: 'sales', book, start, n: 8000, days: T_DAYS });
          books = d.books || books;
          Object.entries(d.dates || {}).forEach(([day, v]) => {
            const c = tCell(brand, day);
            c[T_I.sales] = Math.round((c[T_I.sales] + (v[0] || 0)) * 100) / 100;
            c[T_I.units] += v[1] || 0;
            c[T_I.orders] += v[2] || 0;
          });
          // One order's lines sit together in the sheet, so if a chunk starts with the same order the
          // previous one ended on, that order has just been counted twice. Take one back.
          if (prevLast && d.firstOrder && prevLast === d.firstOrder) {
            const day = Object.keys(d.dates || {})[0];
            if (day) {
              const c = tCell(brand, day);
              c[T_I.orders] = Math.max(0, c[T_I.orders] - 1);
            }
          }
          prevLast = d.lastOrder || prevLast;
          const done = Math.min(start + (d.read || 0) - 1, d.lastRow || 0);
          tMsg(`Sales — ${BRAND_NAME[brand]}, row ${done.toLocaleString('en-US')} of ${(d.lastRow || 0).toLocaleString('en-US')}…`);
          if (d.done || !d.next) break;
          start = d.next;
          if (++guard > 600) throw new Error('Orders scan did not terminate.');
        }
      } catch (err) {
        failed.push(`${BRAND_NAME[brand]} sales: ${err.message || err}`);
        tMsg(`Sales — ${BRAND_NAME[brand]} stopped: ${err.message || err}. Carrying on with the rest.`, true);
      }
    }
    tMatchApply();                                   // Amazon's own sales back over the days it holds
    TREND.at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    await saveTrends();
    renderTrends();

    /* --- 2. ad figures per day, in 31-day slices (the Ads API limit) ---
     *
     * ASK NOW, COLLECT LATER. Amazon builds these reports on its own schedule — a request can sit at
     * PENDING for well over ten minutes — so waiting for them inside one click was never going to be
     * reliable. The reportId survives, so it is stored and the download happens whenever the report
     * is actually ready: later in this run, on the next Refresh, or simply the next time the tab is
     * opened. Nothing is lost by walking away.
     */
    if (!T_STOP) {
      // --- the slices to ask for ---
      const today = new Date();
      const end0 = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - 86400000);
      const iso = x => x.toISOString().slice(0, 10);
      const slices = [];
      for (let off = 0; off < T_ADS_LOOKBACK; off += 31) {
        const e = new Date(end0.getTime() - off * 86400000);
        const s = new Date(e.getTime() - Math.min(30, T_ADS_LOOKBACK - off - 1) * 86400000);
        slices.push([iso(s), iso(e)]);
      }
      // Anything ending before this is finished changing and never needs asking for again.
      const settled = iso(new Date(end0.getTime() - T_AD_SETTLE_DAYS * 86400000));
      // --- ask Amazon for each slice not already settled or queued ---
      let skipped = 0;
      for (const brand of tBrands()) {
        for (const [s, e] of slices) {
          if (T_STOP) break;
          // Already collected AND old enough to have stopped moving — skip it. This is what turns a
          // full 95-day re-pull into "just the last month" on every run after the first.
          if (TREND.adDone[tSliceKey(brand, s, e)] && e < settled) {
            skipped++;
            continue;
          }
          // Already queued and waiting? Do not ask twice — a duplicate request is another few
          // minutes of Amazon's queue for an answer that is already on its way.
          if (TREND.pending.some(p => p.brand === brand && p.start === s && p.end === e)) continue;
          try {
            tMsg(`Ads — ${BRAND_NAME[brand]}, ${s} → ${e}: asking Amazon…`);
            const c0 = await tCall({ ads: 'ppcRange', brand, start: s, end: e });
            if (!c0.reportId) throw new Error('no report id');
            TREND.pending.push({ brand, start: s, end: e, id: c0.reportId, asked: Date.now() });
            await saveTrends();
          } catch (err) {
            failed.push(`${BRAND_NAME[brand]} ads ${s}: ${err.message || err}`);
          }
        }
      }
      if (skipped) tMsg(`Ads — ${skipped} window(s) already settled and skipped. Asking only for what can still change…`);
      // --- collect the quick ones, then record the window asked for ---
      // Wait a while for the ones that finish quickly, then leave the rest queued.
      await tCollect(20, true);
      TREND.adAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
      TREND.adFrom = slices.length ? slices[slices.length - 1][0] : TREND.adFrom;
      TREND.adTo = slices.length ? slices[0][1] : TREND.adTo;
      tMatchApply();                                 // and Amazon's own ad totals (all three types) back over these
      await saveTrends();
    }
    renderTrends();
    // --- report ---
    // Every failure is reported at the end, not just the last one — a run that half worked is the
    // hardest kind to debug from a single line of red text.
    const queued = TREND.pending.length
      ? ` ${TREND.pending.length} ad report${TREND.pending.length === 1 ? '' : 's'} still building at Amazon's end — they are queued, and get collected next time you open this tab.`
      : '';
    tMsg(T_STOP ? 'Stopped. Everything fetched so far is saved.'
      : (failed.length
        ? `Finished with ${failed.length} problem${failed.length === 1 ? '' : 's'} — ${failed.join(' · ')}.${queued}`
        : `Done. Sales as at ${TREND.at}.${queued}`), failed.length > 0);
  } catch (e) {
    const m = String(e.message || e);
    tMsg('Refresh failed: ' + m
      + (/permission/i.test(m) ? ' — your account needs the “Overview” permission (Settings → Access).' : ''), true);
    try { await saveTrends(); } catch (x) { /* nothing more to do */ }
  }
  // --- back to normal ---
  T_BUSY = false;
  T_STOP = false;
  $('tRefresh').textContent = 'Refresh';
}

/**
 * Download every queued report that Amazon has finished, and leave the rest queued.
 *
 * `rounds` is how many times to come back and check; with `wait` it pauses 15s between them. Called
 * with rounds=1 and no wait when the tab opens (a single cheap sweep), and with a larger number at
 * the end of a Refresh so the quick ones land in the same click.
 *
 * A report is only dropped from the queue once it has been downloaded, has FAILED outright, or is a
 * day old. Anything else stays — being slow is not the same as being lost, and re-asking would just
 * put a fresh request at the back of the same queue.
 */
// Collect the finished reports in TREND.pending into TREND.d (replacing each report's window); returns how many.
async function tCollect(rounds, wait) {
  if (!TREND.pending.length) return 0;
  let done = 0;
  for (let r = 0; r < rounds && TREND.pending.length && !T_STOP; r++) {
    // --- one pass over the queue ---
    for (const job of [...TREND.pending]) {
      if (T_STOP) break;
      try {
        const s = await tCall({ ads: 'ppcStatus', brand: job.brand, id: job.id });
        if (/fail|cancel/i.test(s.status || '')) {
          TREND.pending = TREND.pending.filter(p => p.id !== job.id);
          continue;
        }
        if (!s.ready) continue;
        const d = await tCall({ ads: 'ppcFetch', brand: job.brand, id: job.id, gran: 'day' });
        // The window is cleared only now, when its replacement is actually in hand. Clearing at
        // request time — which is what this used to do — wiped good figures for however long the
        // report took, and for ever if it never arrived.
        Object.keys(TREND.d[job.brand] || {}).forEach(day => {
          if (day >= job.start && day <= job.end) {
            const c = TREND.d[job.brand][day];
            c[T_I.impr] = c[T_I.clicks] = c[T_I.spend] = c[T_I.adOrders] = c[T_I.adSales] = 0;
          }
        });
        Object.entries(d.dates || {}).forEach(([day, v]) => {
          const c = tCell(job.brand, day);
          c[T_I.impr] += v[0] || 0;
          c[T_I.clicks] += v[1] || 0;
          c[T_I.spend] = Math.round((c[T_I.spend] + (v[2] || 0)) * 100) / 100;
          c[T_I.adOrders] += v[3] || 0;
          c[T_I.adSales] = Math.round((c[T_I.adSales] + (v[4] || 0)) * 100) / 100;
        });
        tMatchApply();                               // this report is Sponsored Products alone: Amazon's totals go back on top
        TREND.pending = TREND.pending.filter(p => p.id !== job.id);
        // Marked collected. Whether it is ever asked for again depends on its age, not on this flag
        // alone — a window inside the attribution period is re-fetched even though it is "done".
        TREND.adDone[tSliceKey(job.brand, job.start, job.end)] = 1;
        done++;
        await saveTrends();
        renderTrends();
      } catch (e) { /* still building, or a blip — it stays queued and gets another go */ }
    }
    // --- drop the stale, then wait for the next pass ---
    // A day old and still not ready means it never will be; drop it so the queue cannot grow for ever.
    TREND.pending = TREND.pending.filter(p => !p.asked || Date.now() - p.asked < 86400000);
    if (!TREND.pending.length || r === rounds - 1) break;
    tMsg(`Waiting on ${TREND.pending.length} report${TREND.pending.length === 1 ? '' : 's'} Amazon is still building — ${done} collected so far…`);
    if (wait) await new Promise(x => setTimeout(x, 15000));
  }
  return done;
}


/* ---------- rolling days up into the chosen period ---------- */
// Weeks run Sunday→Saturday to match Seller Central; months and quarters are calendar.
// The period key of one day under T_GRAN: the day itself, its week's Sunday, 'yyyy-MM' or 'yyyy-Qn'.
function tPeriodKey(day) {
  const d = new Date(day + 'T00:00:00Z');
  if (T_GRAN === 'day') return day;
  if (T_GRAN === 'week') return new Date(d.getTime() - d.getUTCDay() * 86400000).toISOString().slice(0, 10);
  if (T_GRAN === 'month') return day.slice(0, 7);
  return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1);
}
// The first and last day of period k under T_GRAN, by the calendar.
function tKeyStart(k) {
  if (T_GRAN === 'day' || T_GRAN === 'week') return k;
  if (T_GRAN === 'month') return k + '-01';
  const [y, q] = k.split('-Q').map(Number);
  return `${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`;
}
function tKeyLast(k) {
  if (T_GRAN === 'day') return k;
  if (T_GRAN === 'week') return sdShift(k, 6);
  if (T_GRAN === 'month') { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
  const [y, q] = k.split('-Q').map(Number);
  return new Date(Date.UTC(y, q * 3, 0)).toISOString().slice(0, 10);
}
// The last day of period k the page counts, never after yesterday (the running period holds its finished days).
function tKeyEnd(k) {
  const e = tKeyLast(k), y = sdShift(sdToday(), -1);
  return e > y ? y : e;
}
// The column title of one period key: "Aug '26", "Q3 '26", the week label, or "Aug 3".
function tPeriodLabel(k) {
  if (T_GRAN === 'month') {
    const [y, m] = k.split('-');
    return W_MON[Number(m) - 1] + " '" + y.slice(2);
  }
  if (T_GRAN === 'quarter') {
    const [y, q] = k.split('-');
    return q + " '" + y.slice(2);
  }
  if (T_GRAN === 'week') return wLabel(k);
  const d = new Date(k + 'T00:00:00Z');
  return W_MON[d.getUTCMonth()] + ' ' + d.getUTCDate();
}

// The brands in view: the picker's, among those this account may see.
function tInView() {
  const brand = $('tBrand').value;
  return brand === 'ALL' ? adBrands() : [brand].filter(b => adBrands().includes(b));
}
// Roll TREND's days into periods for the chosen brands: { keys, agg, adKnown, from, to }. o = { n } for the last n periods, or
// { from, to } for only the days in that range (every period they touch, its edges holding just those days); left out, the
// page's own choice (tRange). TODAY IS NEVER IN IT (22 Dec 2026): every range ends yesterday. A few hours of sales with no ad
// figures beside them made "7 days" six days and a bit, and the running week's TACoS wrong.
function tSeries(o) {
  const r = o || tRange();
  // --- add the days up per period ---
  const brands = tInView(), today = sdToday();
  const agg = {}, adDays = {}, allDays = {};
  brands.forEach(b => Object.entries(TREND.d[b] || {}).forEach(([day, v]) => {
    if (day >= today || (r.from && (day < r.from || day > r.to))) return;
    const k = tPeriodKey(day);
    const t = agg[k] || (agg[k] = new Array(T_LEN).fill(0));
    for (let i = 0; i < T_LEN; i++) t[i] += v[i] || 0;
    allDays[k] = (allDays[k] || 0) + 1;
    if (TREND.adFrom && day >= TREND.adFrom && day <= TREND.adTo) adDays[k] = (adDays[k] || 0) + 1;
  }));
  // --- which periods have complete ad figures ---
  // A period only counts as having ad figures if EVERY day of it is inside the fetched window. A
  // half-covered week would report a spend for seven days that was really earned in three, and the
  // ratios built on it — TACOS, ACOS, organic share — would all be quietly wrong.
  const adKnown = {};
  Object.keys(agg).forEach(k => { adKnown[k] = !!adDays[k] && adDays[k] === allDays[k]; });
  const keys = Object.keys(agg).sort();
  if (r.from) return { keys, agg, adKnown, from: r.from, to: r.to };
  const span = r.n || 26;
  // "Last 1" is the last FULL period (yesterday, last week…): the running one alone has no ad figures yet — and a period
  // whose days run past the last day with sales figures is not full either (30 Nov audit: a stuck nightly, sales to 23 Nov,
  // and "Last full week" read the week of 23–29 Nov at ▼63%).
  const se = tSalesEnd(brands);
  // (the two limits worked out once, not again for every period: asking what day it is in California is slow, and "Yesterday" asked it once for
  // every day the page holds, in every chart: 24 Dec 2026, Speed)
  const running = tPeriodKey(today), short = se ? tPeriodKey(sdShift(se, 1)) : '';
  const pool = span === 1 ? keys.filter(k => k < running && (!se || k < short)) : keys;
  return { keys: pool.slice(-span), agg, adKnown };
}

/* THE CHANGE IS THE RANGE'S OWN (22 Dec 2026). "30 days" used to show the last day against the day before it beside a figure for
 * 30 days. Now the days on screen are compared with as many days just before them, both added up in full:
 *   Yesterday              the same day last week (a Sunday against a Sunday)
 *   7 … 90 days            the 7 … 90 days before
 *   weeks, months, quarters  the same days of as many weeks, months or quarters before
 *   This month             the same days of last month
 *   Last month             the month before it, whole
 *   Custom dates           as many days just before
 * "Compare with" (over the side-by-side table, tCmpList) can swap that for the days just before, or for last month (4 weeks back).
 * Only the days with figures count: a range whose last days have none (Amazon's ads or sessions still to come) is compared
 * over the days it has, with the same days of the stretch before. */
// The same day n months earlier; a month's last day stays the last day (30 Sep → 31 Aug), any other never passes it.
function tMonthsBack(day, n) {
  const [y, m, d] = day.split('-').map(Number), len = (yy, mm) => new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 - n, 1)), ty = t.getUTCFullYear(), tm = t.getUTCMonth(), L = len(ty, tm);
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(d === len(y, m - 1) ? L : Math.min(d, L)).padStart(2, '0')}`;
}
/* COMPARE WITH (23 Dec 2026): what the whole page is compared with, the boxes, the words beside the dates and the side-by-side table
 * alike, so one page never says two things. '' is the range's own (the list above); a pick lasts until another range is picked. */
let T_CMP = '';
// How many days the page's range has when it is whole; 0 for months and quarters picked by hand.
function tRangeLen() {
  const r = tRange();
  if (r.from) return Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
  return T_GRAN === 'day' ? r.n : T_GRAN === 'week' ? r.n * 7 : 0;
}
/* The choices for the page's range, [key, words], its own first. Always as many days as the range has, so the sums can be compared.
 * EVERYDAY WORDS (Vishesh, 23 Dec 2026): "Last week", "Day before", "Last month", each with its days beside it on the page. "Last month"
 * is 4 weeks back, so a Monday stands beside a Monday; for "This month" it is the same dates of last month. */
function tCmpList() {
  const r = tRange(), n = tRangeLen(), before = n === 1 ? 'Day before' : n === 7 ? 'Week before' : `${n} days before`, w4 = ['w4', 'Last month'];
  if (tOneDay()) return [['', 'Last week'], ['before', before], w4];
  if (r.mtd) return [['', 'Last month'], ['before', before]];
  if (r.lm) return [['', 'Month before']];
  const own = ['', r.from || T_GRAN === 'day' ? before : r.n === 1 ? `${T_GRAN.charAt(0).toUpperCase() + T_GRAN.slice(1)} before` : `${r.n} ${T_GRAN}s before`];
  return n && n < 28 ? [own, w4] : [own];                          // 28 days or more: the 4 weeks before would share days with the range
}
// A choice in a sentence: "last week", "the day before", "the 14 days before".
const tCmpSaid = w => (/^Last /.test(w) ? '' : 'the ') + w.charAt(0).toLowerCase() + w.slice(1);
// The one in use: the pick, where the range on screen offers it.
const tCmp = () => (tCmpList().some(x => x[0] === T_CMP) ? T_CMP : '');
// The days { from, to } of the page's range are compared with. c: another choice than the one in use (its days in the list).
function tBefore(days, c = tCmp()) {
  const r = tRange(), by = f => ({ from: f(days.from), to: f(days.to) });
  if (c === 'w4') return by(d => sdShift(d, -28));
  if (c === 'before') return by(d => sdShift(d, -tRangeLen()));
  if (tOneDay()) return by(d => sdShift(d, -7));
  if (r.mtd || r.lm) return by(d => tMonthsBack(d, 1));
  if (tRangeLen()) return by(d => sdShift(d, -tRangeLen()));
  return by(d => tMonthsBack(d, r.n * (T_GRAN === 'month' ? 1 : 3)));
}
// The days on screen, first to last, as one stretch { from, to } (keys: tSeries' periods); null when there are none.
function tShown(keys) {
  if (!keys.length) return null;
  const r = tRange(), a = tKeyStart(keys[0]), z = tKeyEnd(keys[keys.length - 1]);
  return { from: r.from && r.from > a ? r.from : a, to: r.to && r.to < z ? r.to : z };
}
// The figures of a stretch of days, brands in view added up; null when a brand's figures start after its first day (a stretch
// only partly held is never compared).
function tDaySum(days) {
  const t = new Array(T_LEN).fill(0);
  let found = 0, short = false;
  tInView().forEach(b => {
    const held = Object.keys(TREND.d[b] || {});
    if (!held.length) return;
    if (held.reduce((x, d) => (d < x ? d : x)) > days.from) { short = true; return; }
    held.forEach(d => { if (d >= days.from && d <= days.to) { found++; for (let i = 0; i < T_LEN; i++) t[i] += TREND.d[b][d][i] || 0; } });
  });
  return found && !short ? t : null;
}
// A stretch against the one it is compared with: { now, was } (days) and { a, b } (their figures), or null. ad: the ad figures
// are read, so both stretches must be inside the days they cover.
function tVersus(days, ad) {
  if (!days || !days.from || days.from > days.to) return null;
  const was = tBefore(days);
  if (ad && !(TREND.adFrom && was.from >= TREND.adFrom && days.to <= TREND.adTo)) return null;
  const a = tDaySum(days), b = tDaySum(was);
  return a && b ? { now: days, was, a, b } : null;
}
/* What the page's figures are compared with: { sh, sales, ads }. sh: the days on screen; sales / ads: tVersus over the days that have
 * sales (salesEnd, the last of them) and over the periods that have ad figures, which must run from the first one: null when there is
 * nothing to compare with. a: what renderTrends worked out. The boxes and the side-by-side table both read this. */
function tCompare(a, salesEnd) {
  const { keys, covered } = a, sh = tShown(keys), upTo = to => (sh ? { from: sh.from, to: to && to < sh.to ? to : sh.to } : null);
  return { sh, sales: tVersus(upTo(salesEnd), false),
    ads: covered.length && covered.every((k, i) => k === keys[i]) ? tVersus(upTo(tKeyEnd(covered[covered.length - 1])), true) : null };
}

// Derived metrics are computed from the SUMS, never averaged from each period's ratio — a quiet week
// would otherwise pull the overall ACOS around as hard as the biggest one.
// `ad: 1` marks a row that only means anything where the ad figures were actually fetched. Those
// return null outside that window instead of zero — a dash says "not known", a zero says "nothing
// was spent", and for months outside Amazon's retention only the first is true.
// The 16 measures: key, title, format (money / money2 / pct / dec), whether ad-dependent, and the value from a period's array.
const T_ROWS = [
  // An ad row's name is a getter: it carries tAdTag() — "· all types" or "· SP only", whichever the figures are.
  { k: 'sales', t: 'Sales', money: 1, get: v => v[T_I.sales] },
  { k: 'spend', get t() { return 'Ad Spend' + tAdTag(); }, money: 1, ad: 1, get: v => v[T_I.spend] },
  { k: 'tacos', get t() { return 'TACOS' + tAdTag(); }, pct: 1, ad: 1, get: v => (v[T_I.sales] ? v[T_I.spend] / v[T_I.sales] * 100 : null) },
  { k: 'adSales', get t() { return 'Ad Sales' + tAdTag(); }, money: 1, ad: 1, get: v => v[T_I.adSales] },
  { k: 'acos', get t() { return 'ACOS' + tAdTag(); }, pct: 1, ad: 1, get: v => (v[T_I.adSales] ? v[T_I.spend] / v[T_I.adSales] * 100 : null) },
  { k: 'organic', get t() { return tAdTag() === ' · all types' ? 'Organic Sales (no ad credit)' : 'Organic Sales (not SP-credited)'; }, money: 1, ad: 1, get: v => Math.max(0, v[T_I.sales] - v[T_I.adSales]) },
  { k: 'organicPct', get t() { return tAdTag() === ' · all types' ? 'Organic % (no ad credit)' : 'Organic % (not SP-credited)'; }, pct: 1, ad: 1,
    get: v => (v[T_I.sales] ? Math.max(0, v[T_I.sales] - v[T_I.adSales]) / v[T_I.sales] * 100 : null) },
  { k: 'roas', get t() { return 'ROAS' + tAdTag(); }, dec: 2, ad: 1, get: v => (v[T_I.spend] ? v[T_I.adSales] / v[T_I.spend] : null) },
  { k: 'cpc', get t() { return 'CPC' + tAdTag(); }, money2: 1, ad: 1, get: v => (v[T_I.clicks] ? v[T_I.spend] / v[T_I.clicks] : null) },
  { k: 'orders', t: 'Order items', get: v => v[T_I.orders] },
  { k: 'adOrders', get t() { return 'Ad Orders' + tAdTag(); }, ad: 1, get: v => v[T_I.adOrders] },
  { k: 'units', t: 'Units', get: v => v[T_I.units] },
  { k: 'clicks', get t() { return 'Clicks' + tAdTag(); }, ad: 1, get: v => v[T_I.clicks] },
  { k: 'impr', get t() { return 'Impressions' + tAdTag(); }, ad: 1, get: v => v[T_I.impr] },
  { k: 'ctr', get t() { return 'CTR' + tAdTag(); }, pct: 1, ad: 1, get: v => (v[T_I.impr] ? v[T_I.clicks] / v[T_I.impr] * 100 : null) },
  { k: 'cvr', get t() { return 'CVR' + tAdTag(); }, pct: 1, ad: 1, get: v => (v[T_I.clicks] ? v[T_I.adOrders] / v[T_I.clicks] * 100 : null) },
];

/* ONE DAY IS COMPARED WITH THE SAME DAY LAST WEEK (22 Dec 2026): a Sunday against the Saturday before it says more about the
 * weekend than about the ads (20 Dec 2026: sales up 0.1 % on the Saturday, down 4.0 % on the Sunday before). Only when Yesterday
 * is on screen alone. */
const tOneDay = () => T_GRAN === 'day' && tRange().n === 1;
// "Sun 20 Dec": a day with its weekday (the comparison is by weekday).
const tWeekday = d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()] + ' ' + tDayTxt(d);
// Format one table value by its row's kind; null is a muted dash.
function tFmt(row, v) {
  if (v == null) return '<span class="muted">—</span>';
  if (row.money) return '$' + Math.round(v).toLocaleString('en-US');
  if (row.money2) return '$' + v.toFixed(2);
  if (row.pct) return v.toFixed(1) + '%';
  if (row.dec) return v.toFixed(row.dec);
  return Math.round(v).toLocaleString('en-US');
}

// Draw the Ad Console: the card over the visible span and the chart; then the boxes, the side-by-side table and the rest (ADSX.draw).
function renderTrends() {
  if (adsLeft('trends')) return;
  const esc = s => String(s == null ? '' : s)
    .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  tRangeBar();
  if (T_WAIT) { adsKit(() => tWhenPaint()); return; }              // old figures are never drawn: the loading screen stays (ensureTrends)
  if (tHave()) adsKit(() => adsLoadOff('trends'));   // before the charts, so they can measure themselves
  // --- the periods and their totals ---
  const { keys, agg, adKnown } = tSeries();
  adsKit(() => tWhenPaint(keys));
  const total = new Array(T_LEN).fill(0);
  keys.forEach(k => { for (let i = 0; i < T_LEN; i++) total[i] += agg[k][i]; });

  /**
   * A second total over ONLY the periods that have ad figures.
   *
   * Every ad ratio has to divide by the sales of the same days it spent on — mixing a covered period
   * with an uncovered one divides real spend by inflated sales and understates TACOS. That much was
   * always true. What was wrong was the response: blanking the entire row the moment ONE period was
   * uncovered. Today is always uncovered until the night's reports land, so a 26-day view with 25
   * good days showed nothing at all.
   *
   * Now the ad figures are totalled over the covered days and the header says how many that is. The
   * ratios stay honest because both sides of every division come from the same set.
   */
  const covered = keys.filter(k => adKnown[k]);
  const adTot = new Array(T_LEN).fill(0);
  covered.forEach(k => { for (let i = 0; i < T_LEN; i++) adTot[i] += agg[k][i]; });
  const adAny = covered.length > 0;
  const adAll = keys.length > 0 && covered.length === keys.length;

  // --- the card ---
  /* KPIs — the whole visible span. */
  const kpi = (label, val, colour) =>
    `<div class="metric"><div class="v" style="font-size:15px${colour ? ';color:' + colour : ''}">${val}</div><div class="l">${label}</div></div>`;
  const tac = adAny && adTot[T_I.sales] ? adTot[T_I.spend] / adTot[T_I.sales] * 100 : null;
  const tacHot = tac != null && ttgHigh(tac, ttgPer(tInView(), covered, tRange()));
  const aco = adAny && adTot[T_I.adSales] ? adTot[T_I.spend] / adTot[T_I.adSales] * 100 : null;
  const ctr = adAny && adTot[T_I.impr] ? adTot[T_I.clicks] / adTot[T_I.impr] * 100 : null;
  const money = v => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'));
  const unit = T_GRAN + (covered.length === 1 ? '' : 's');
  // Said plainly whenever the ad figures speak for a shorter span than the sales beside them. Sales
  // and Orders are not ad-dependent and always cover the whole view.
  const adNote = !TREND.adFrom ? ' · no ad figures pulled yet'
    : adAll ? ` · ads cover ${esc(TREND.adFrom)} → ${esc(TREND.adTo)}`
    : adAny ? ` · ad figures over ${covered.length} of ${keys.length} ${T_GRAN}s (to ${esc(TREND.adTo)})`
    : ` · no ad figures in this span (ads cover ${esc(TREND.adFrom)} → ${esc(TREND.adTo)})`;
  // Where the span reaches back past the first day the three types are in, say so: those days hold Sponsored Products alone.
  const allFrom = tAllTypesFrom($('tBrand').value === 'ALL' ? tBrands() : [$('tBrand').value]);
  const spOnly = allFrom && TREND.adFrom && TREND.adFrom < allFrom && keys.length && keys[0] < allFrom
    ? ` · before ${esc(allFrom)} the ad figures are Sponsored Products only` : '';
  const adLbl = l => ((adAll || !adAny) ? l : `${l} · ${covered.length}${T_GRAN[0]}`).replace(/^(Ad Spend|TACOS|Ad Sales|ACOS|CTR)$/, '$1' + tAdTag());
  // The "Data as of" bar (ads/ads-numbers.js), one look on every Ads page.
  adsAsOfPaint('tAsOf', $('tBrand').value === 'ALL' ? tBrands() : [$('tBrand').value], $('tBrand').value);
  // Sales figures that stop before yesterday (a stuck nightly) are said here, on the line the boxes repeat.
  const behind = tBehind();
  const behindTxt = behind ? ` · <b class="ui-neg">sales data ends ${esc(tDayTxt(behind))}</b>` : '';
  $('tKpis').innerHTML = `<div class="kpi" style="flex-basis:100%">
    <div class="kpihead"><span class="kpiname">${esc(BRAND_NAME[$('tBrand').value] || 'Both brands')} — ${tSpanName(keys.length)}${keys.length && !(tRange().from && !tRange().mtd && !tRange().lm) ? ' · ' + esc(tRangeText(tShown(keys))) : ''}</span>
      <span class="kpiwhen">${TREND.at ? 'sales as at ' + esc(TREND.at) : 'not pulled yet'}${behindTxt}${adNote}${spOnly}</span></div>
    <div class="metrics">
      ${kpi('Sales', money(total[T_I.sales]))}
      ${kpi(adLbl('Ad Spend'), money(adAny ? adTot[T_I.spend] : null))}
      ${kpi(adLbl('TACOS'), tac == null ? '—' : tac.toFixed(1) + '%', tacHot ? 'var(--bad-ink)' : '')}
      ${kpi(adLbl('Ad Sales'), money(adAny ? adTot[T_I.adSales] : null))}
      ${kpi(adLbl('ACOS'), aco == null ? '—' : aco.toFixed(1) + '%', aco != null && aco > 60 ? 'var(--bad-ink)' : '')}
      ${kpi(adLbl('Organic %'), adAny && adTot[T_I.sales] ? (Math.max(0, adTot[T_I.sales] - adTot[T_I.adSales]) / adTot[T_I.sales] * 100).toFixed(1) + '%' : '—')}
      ${kpi(adLbl('CTR'), ctr == null ? '—' : ctr.toFixed(2) + '%')}
      ${kpi('Orders', Math.round(total[T_I.orders]).toLocaleString('en-US'))}
    </div></div>`;

  // --- the chart ---
  tChart(keys, agg, adKnown);

  // --- the boxes, the two line charts, the side-by-side table and Campaign performance (ads/ads-charts.js) ---
  // Last, and fenced off: whatever happens in there, everything above is already on screen.
  try { ADSX.draw({ keys, agg, adKnown, total, adTot, covered }); } catch (e) { console.warn('[ads-charts]', e); }
  // The Out of budget card (ads/budgets.js): its own rows, on its own.
  try { budCard(); } catch (e) { console.warn('[budgets]', e); }
}

/* ---------- the chart: sales and ad spend as bars, TACOS as a line ---------- */
// Hand-drawn SVG rather than a charting library: the page loads no external scripts, and this needs
// exactly one chart shape. Two scales, because a percentage and a dollar figure share no axis.
// Draw the Ad Console chart into tChart: sales and ad-spend bars per period on a dollar scale, TACOS as a line on a % scale.
// adKnown (from tSeries) marks the periods whose ad figures were fetched; the others get no spend bar and no TACOS point.
function tChart(keys, agg, adKnown) {
  if (!keys.length) {
    $('tChart').innerHTML = '';
    return;
  }
  // --- the scales ---
  const W = Math.max(680, keys.length * 46), H = 260;
  const padL = 62, padR = 48, padT = 14, padB = 34;
  const iw = W - padL - padR, ih = H - padT - padB;
  const maxMoney = Math.max(1, ...keys.map(k => agg[k][T_I.sales]));
  const adOk = k => !adKnown || adKnown[k];
  const tac = k => (agg[k][T_I.sales] && adOk(k) ? agg[k][T_I.spend] / agg[k][T_I.sales] * 100 : null);
  const maxPct = Math.max(5, ...keys.map(k => tac(k) || 0));
  const x = i => padL + (i + 0.5) * (iw / keys.length);
  const yM = v => padT + ih - (v / maxMoney) * ih;
  const yP = v => padT + ih - (v / maxPct) * ih;
  const bw = Math.max(4, (iw / keys.length) * 0.34);
  const esc = s => String(s)
    .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const money = v => '$' + Math.round(v).toLocaleString('en-US');

  // --- grid lines and the two y axes ---
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = padT + ih - (i / 4) * ih;
    g += `<line class="ad-ch-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--line)"/>`
      + `<text class="ad-ch-axis" x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${money(maxMoney * i / 4)}</text>`
      + `<text class="ad-ch-pct" x="${W - padR + 8}" y="${y + 4}" font-size="10" fill="var(--act-ink)">${(maxPct * i / 4).toFixed(0)}%</text>`;
  }
  // --- the bars ---
  keys.forEach((k, i) => {
    const v = agg[k];
    g += `<rect class="ad-ch-sales" x="${x(i) - bw}" y="${yM(v[T_I.sales])}" width="${bw}" height="${Math.max(0, padT + ih - yM(v[T_I.sales]))}" fill="var(--series-grey)" rx="1.5">`
      + `<title>${esc(tPeriodLabel(k))} — Sales ${money(v[T_I.sales])}</title></rect>`;
    // No spend bar where the ad figures are not known: the table shows a dash there, and a bar would say how much.
    if (!adOk(k)) return;
    g += `<rect class="ad-ch-spend" x="${x(i)}" y="${yM(v[T_I.spend])}" width="${bw}" height="${Math.max(0, padT + ih - yM(v[T_I.spend]))}" fill="var(--series-indigo)" rx="1.5">`
      + `<title>${esc(tPeriodLabel(k))} — Ad spend ${money(v[T_I.spend])}</title></rect>`;
  });
  // --- the TACOS line and its points ---
  // The TACOS line skips periods with no sales, or no ad figures, rather than dropping to zero — a gap
  // is honest, a plunge to the axis is a story that did not happen.
  let path = '', started = false;
  keys.forEach((k, i) => {
    const t = tac(k);
    if (t == null) {
      started = false;
      return;
    }
    path += (started ? ' L' : ' M') + x(i) + ' ' + yP(t);
    started = true;
  });
  g += `<path class="ad-ch-tacos" d="${path}" fill="none" stroke="var(--act)" stroke-width="2"/>`;
  keys.forEach((k, i) => {
    const t = tac(k);
    if (t == null) return;
    g += `<circle class="ad-ch-dot" cx="${x(i)}" cy="${yP(t)}" r="2.6" fill="var(--act)"><title>${esc(tPeriodLabel(k))} — TACOS ${t.toFixed(1)}%</title></circle>`;
  });
  // --- the x axis labels ---
  // Labels thin out rather than overlap once the periods get tight.
  const step = Math.ceil(keys.length / 14);
  keys.forEach((k, i) => {
    if (i % step) return;
    g += `<text class="ad-ch-label" x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(tPeriodLabel(k))}</text>`;
  });
  $('tChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:none">${g}</svg>`;
}

// Switch the Ad Console's period (day / week / month / quarter), mark the button, redraw.
// The "Last N" stretches each period offers — the page's list and each Ad Console chart's own.
const T_SPANS = { day: [1, 7, 14, 30, 60, 90], week: [1, 4, 7, 13, 26, 52], month: [1, 3, 6, 12, 24], quarter: [1, 2, 4, 8] };
const T_SPAN_DAYS = { day: 1, week: 7, month: 30.44, quarter: 91.31 };
// The "Last N" under period `to` closest to the same stretch of time as n under `from` (26 weeks → 6 months → 90 days),
// never under min (a chart needs at least two periods).
function tSpanFit(from, n, to, min) {
  if (n === 'custom' || n === 'mtd' || n === 'lm') return n;
  const want = n * (T_SPAN_DAYS[from] || 7) / (T_SPAN_DAYS[to] || 7);
  const list = (T_SPANS[to] || T_SPANS.week).filter(v => v >= (min || 1));
  return list.reduce((b, v) => (Math.abs(v - want) < Math.abs(b - want) ? v : b), list[0]);
}
// The options of a "Last N" list for period g, with n chosen, from min up: "Last week" (1, the last full one), "Last 26 weeks"…
function tSpanOptions(g, n, min) {
  return (T_SPANS[g] || T_SPANS.week).filter(v => v >= (min || 1)).map(v => `<option value="${v}"${v === n ? ' selected' : ''}>`
    + `${v === 1 ? (g === 'day' ? 'Yesterday' : g === 'week' ? 'Last week' : 'Last full ' + g) : `Last ${v} ${g}s`}</option>`).join('')
    + (min > 1 ? '' : `<option value="mtd"${n === 'mtd' ? ' selected' : ''}>This month</option><option value="lm"${n === 'lm' ? ' selected' : ''}>Last month</option>`)
    + `<option value="custom"${n === 'custom' ? ' selected' : ''}>Custom dates…</option>`;
}
// The first and last day the store holds (any brand), and the custom range it starts on: 30 days, up to yesterday.
function tDayBounds() {
  let lo = '', hi = '';
  Object.values(TREND.d || {}).forEach(m => Object.keys(m || {}).forEach(d => {
    if (!lo || d < lo) lo = d;
    if (!hi || d > hi) hi = d;
  }));
  const y = sdShift(sdToday(), -1), to = hi && hi < y ? hi : y, from = sdShift(to, -29);
  return { lo, hi, from: lo && from < lo ? lo : from, to };
}
// Two picked days as a range { n: 'custom', from, to }, in order; a missing or broken one falls back to the starting range, and
// a day not over yet to yesterday.
function tDates(a, b) {
  const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const d = ok(a) && ok(b) ? null : tDayBounds();
  let from = ok(a) ? a : d.from, to = ok(b) ? b : d.to;
  if (from > to) [from, to] = [to, from];
  const y = sdShift(sdToday(), -1);
  return { n: 'custom', from: from > y ? y : from, to: to > y ? y : to };
}
// Last month, its 1st to its last day.
function tLastMonth() { const to = sdShift(sdToday().slice(0, 8) + '01', -1); return { from: to.slice(0, 8) + '01', to }; }
// The page's stretch: { n } for "Last N", its own two days for "Custom dates…", this month's finished days (mtd; on the 1st
// there are none yet, and the page shows its last finished period), or last month whole (lm).
function tRange() {
  const v = $('tSpan').value;
  if (v === 'mtd') { const D = adsKit(() => pkRangeDays('month', sdToday())); return D ? { n: 'custom', mtd: true, from: D.from, to: D.to } : { n: 1 }; }
  if (v === 'lm') return Object.assign({ n: 'custom', lm: true }, tLastMonth());
  return v === 'custom' ? tDates($('tFrom').value, $('tTo').value) : { n: Number(v) || 26 };
}
// A range as it reads: "3 Oct – 31 Oct", with the year on a day of another year.
function tRangeText(r) {
  const yr = sdToday().slice(0, 4);
  const f = s => {
    const x = new Date(s + 'T00:00:00Z');
    return x.getUTCDate() + ' ' + W_MON[x.getUTCMonth()] + (s.slice(0, 4) === yr ? '' : " '" + s.slice(2, 4));
  };
  return r.from === r.to ? f(r.from) : f(r.from) + ' – ' + f(r.to);
}
// Fill a pair of date boxes: the days the store holds, and the range (or the starting one) when they are empty.
function tDatesFill(f, t, r) {
  if (!f || !t) return;
  const b = tDayBounds();
  [f, t].forEach(x => {
    if (b.lo) x.min = b.lo;
    x.max = sdShift(sdToday(), -1);
  });
  if (!f.value) f.value = (r && r.from) || b.from;
  if (!t.value) t.value = (r && r.to) || b.to;
}
// How the page's stretch reads: "last 26 weeks" — or, for "Last 1", "last week" / "yesterday". When yesterday's sales
// are not in, the day on screen is the last one that has them (tSeries), and it is not called yesterday; the same for a week.
const tBehind = () => tSalesBehind($('tBrand').value === 'ALL' ? tBrands() : [$('tBrand').value]);
const tWeekBehind = () => { const e = tSalesEnd(tInView()); return !!e && e < sdShift(wKeyOfDate(sdToday()), -1); };
function tSpanName(n) {
  const r = tRange();
  if (r.mtd) return 'this month';
  if (r.lm) return 'last month';
  if (r.from) return tRangeText(r);
  if (r.n === 1) return T_GRAN === 'week' && !tWeekBehind() ? 'last week' : T_GRAN !== 'day' ? 'the last full ' + T_GRAN : tBehind() ? 'the last day with sales' : 'yesterday';
  return `last ${n} ${T_GRAN}${n === 1 ? '' : 's'}`;
}
/* Stage 5: the Ads pages' date ranges on the Overview, each one of the page's own period and "Last N": Yesterday = Day ·
 * Last 1, 7–60 days = Day · Last n, Last week = Week · Last 1 (the last full one), This month = Day · its days from the 1st, 13 weeks = Week ·
 * Last 13 (twelve full weeks and this one to yesterday); and last month whole, this page's own (lm). A chip shows the days it reads
 * (the store's own periods, as the boxes count them); picking one sets the period and the stretch, and keeps it for the visit. */
const T_RANGE = { y: ['day', 1], 7: ['day', 7], 14: ['day', 14], 30: ['day', 30], 60: ['day', 60], lw: ['week', 1], month: ['day', 'mtd'], '13w': ['week', 13], lm: ['day', 'lm'] };
// The ranges behind the row's More button, in its order (runtime/ppc-layout.js, 10.); the others are on view: Yesterday, 7, 14 and 30 days, This month.
const T_MORE = ['lw', 'lm', '60', '13w'];
const tMoreAttr = k => (T_MORE.includes(k) ? ` data-more="${T_MORE.indexOf(k) + 1}"` : '');
function tRangeKey() {
  const r = tRange();
  if (r.mtd) return 'month';
  if (r.lm) return 'lm';
  return r.from ? '' : Object.keys(T_RANGE).find(k => T_RANGE[k][0] === T_GRAN && T_RANGE[k][1] === r.n) || '';
}
// The days a range reads now: its periods' first and last day (a week to its Saturday, never past yesterday); null when none.
function tRangeDays(k) {
  const [g, n] = T_RANGE[k], keep = T_GRAN, M = n === 'mtd' ? pkRangeDays('month', sdToday()) : n === 'lm' ? tLastMonth() : null;
  if (n === 'mtd' && !M) return null;
  T_GRAN = g;
  try {
    const s = tSeries(M || { n });
    if (!s.keys.length) return null;
    const last = s.keys[s.keys.length - 1], y = sdShift(sdToday(), -1);
    return { from: s.keys[0], to: g === 'week' ? [sdShift(last, 6), y].sort()[0] : last };
  } finally { T_GRAN = keep; }
}
function tRangeBar() {
  const el = $('tRangeSeg');
  if (!el) return;
  el.innerHTML = adsKit(() => pkRangeChips({ cur: tRangeKey(), of: k => {
    // while old figures wait to be replaced, the days are the calendar's, not the ones the old store ends on
    const D = T_WAIT ? pkRangeDays(k) : tRangeDays(k);
    if (D && k === 'y') {
      const real = D.from === sdShift(sdToday(), -1);
      return { attr: 'data-trange="y"', small: (real ? '' : 'latest: ') + tWeekday(D.from),
        title: real ? '' : `Yesterday's sales are not in yet: ${tWeekday(D.from)} is the last day that has them` };
    }
    if (!D && k === 'month' && !pkRangeDays('month', sdToday())) return { off: 'today is the 1st, so no day of this month is over yet', soon: 'from tomorrow' };
    return D ? { attr: `data-trange="${k}"${tMoreAttr(k)}`, from: D.from, to: D.to, kind: 'calendar' } : { off: 'no figures for these days yet', soon: 'no figures yet' };
  } })) || '';
  // Last month is this page's own (the other pages' reports have none), so the shared list does not hold it: its button here.
  const L = T_WAIT ? tLastMonth() : tRangeDays('lm'), on = tRangeKey() === 'lm';
  if (L && el.innerHTML) el.innerHTML += `<button type="button" class="segbtn${on ? ' on' : ''}" data-trange="lm"${tMoreAttr('lm')} aria-pressed="${on}">Last month${adsKit(() => pkChipDates('calendar', L.from, L.to)) || ''}</button>`;
}
/* THE DATES IN WORDS beside the buttons (ads/ads-dates.js): the days on screen and the days they are compared with, as the boxes
 * compare them (tVersus): "1 to 20 Dec compared with 1 to 20 Nov". Sales that stop before the range does: up to the last day that
 * has them. A range whose days before are not all held is not compared with anything, and nothing is said. */
function tWhenPaint(keys) {
  const k = tRangeKey();
  if (T_WAIT) { const D = k === 'lm' ? tLastMonth() : k ? pkRangeDays(k) : null, was = D && tBefore(D); adsWhen('tWhen', D && D.from, D && D.to, { was }); return; }
  const sh = tShown(keys);
  if (!sh) { adsWhen('tWhen'); return; }
  const end = tSalesEnd(tInView()), d = end && end >= sh.from && end < sh.to ? { from: sh.from, to: end } : sh, c = tVersus(d, false);
  adsWhen('tWhen', d.from, d.to, { was: c && c.was });
}
// Set a range as the page's period and stretch (no redraw); tRangePick redraws.
function tRangeApply(k) {
  const x = T_RANGE[k];
  if (!x || (k === 'month' && !pkRangeDays('month', sdToday()))) return false;
  T_CMP = '';
  T_GRAN = x[0];
  ['Day', 'Week', 'Month', 'Quarter'].forEach(y => { if ($('tGran' + y)) $('tGran' + y).classList.toggle('on', y.toLowerCase() === x[0]); });
  $('tSpan').innerHTML = tSpanOptions(x[0], x[1]);
  $('tSpan').value = String(x[1]);
  if ($('tCustom')) $('tCustom').classList.add('hide');
  return true;
}
function tRangePick(k) {
  if (!tRangeApply(k)) return;
  adsKit(() => (k === 'lm' ? pkRangeDrop() : pkRangeSet(k)));   // last month: no other page has it, so they keep their own
  renderTrends();
}
// A period or stretch picked by hand that is one of the seven: kept as the visit's range too.
const tRangeKeep = () => { const k = tRangeKey(); if (k) adsKit(() => pkRangeSet(k)); };
if ($('tRangeSeg')) $('tRangeSeg').addEventListener('click', e => { const b = e.target.closest('[data-trange]'); if (b && !b.disabled) tRangePick(b.dataset.trange); });
function tSetGran(g) {
  const from = T_GRAN;
  T_CMP = '';
  T_GRAN = g;
  ['Day', 'Week', 'Month', 'Quarter'].forEach(x => $('tGran' + x).classList.toggle('on', x.toLowerCase() === g));
  // A new period keeps about the same stretch of time — 26 weeks become 6 months, not 26 months.
  if (from !== g) {
    const s = $('tSpan');
    s.innerHTML = tSpanOptions(g, tSpanFit(from, s.value === 'custom' ? 'custom' : Number(s.value) || 26, g));
  }
  tRangeKeep();
  renderTrends();
}
// The four period buttons; brand and span redraw at once; Refresh.
['Day', 'Week', 'Month', 'Quarter'].forEach(x => { $('tGran' + x).onclick = () => tSetGran(x.toLowerCase()); });
// "Custom dates…" shows the two days (the last 30 days to start with); either one changing redraws, like the list.
function tSpanChange() {
  T_CMP = '';
  const on = $('tSpan').value === 'custom', box = $('tCustom');
  if (box) {
    box.classList.toggle('hide', !on);
    if (on) tDatesFill($('tFrom'), $('tTo'));
  }
  tRangeKeep();
  renderTrends();
}
$('tBrand').addEventListener('change', renderTrends);
$('tSpan').addEventListener('change', tSpanChange);
['tFrom', 'tTo'].forEach(id => { if ($(id)) $(id).addEventListener('change', renderTrends); });
$('tRefresh').onclick = trendsRefresh;
// Back on a tab left open since an earlier day, with the Overview on it: a new visit (ensureTrends), not that day's figures.
if (typeof document !== 'undefined' && document && document.addEventListener) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && T_VISIT && T_VISIT !== sdToday() && !$('paneTrends').classList.contains('hide')) ensureTrends();
  });
}
// Export: the metrics × periods table as a CSV, with the ratios to two decimals and the counts rounded.
$('tExport').onclick = () => {
  if (T_WAIT) return;                                // nothing on screen yet to export
  const { keys, agg } = tSeries();
  const total = new Array(T_LEN).fill(0);
  keys.forEach(k => { for (let i = 0; i < T_LEN; i++) total[i] += agg[k][i]; });
  const cell = v => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const raw = (row, v) => {
    const x = row.get(v);
    return x == null ? '' : (row.pct || row.dec || row.money2 ? Number(x).toFixed(2) : Math.round(x));
  };
  const lines = [['Metric', 'Total / Avg', ...keys.map(tPeriodLabel)].map(cell).join(',')];
  T_ROWS.forEach(row => lines.push([row.t, raw(row, total), ...keys.map(k => raw(row, agg[k]))]
    .map(cell).join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `account-trends-${T_GRAN}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
