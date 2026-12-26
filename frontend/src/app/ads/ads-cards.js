/* ================= ADS · THE NEW CARDS OF THE OVERVIEW, AND TWO SMALL BARS (23 Dec 2026, step 9 of the Advertising plan) =================
 * Screen: Overview (tab 'trends', pane paneTrends), under the boxes and Money at stake:
 *   SALES BY DAY  (tDays)   one chart of 14 days up to the last day on screen: each day's sales in two parts, through ads and without, and
 *                           the ad spend as a line over them. The days picked above are lit when they are fewer than the 14.
 *   ACTIONS AT A GLANCE (tFirst)  the first four actions of the Today page, with their money, and "Open Today". For whoever may open Today.
 *   AD TYPES      (tTypes)  Sponsored Products, Brands and Display apart, for the dates picked: ad spend, its share, ad sales, ACoS against the
 *                           good range, each against the same days before. The Overview adds the three up; most other pages count only
 *                           Sponsored Products, so this card says where the difference is.
 * The two line charts and the bar chart the page had before stand in one fold under them, "More charts" (tMore).
 * TWO BARS other pages use too: adsRange, an ACoS on a line from 0 to 60% with the good range marked (the ACoS boxes, the campaigns), and
 * adsSaleBar, sales through ads and without, with the ad spend marked (Product Performance).
 *
 * NOTHING NEW IS JUDGED OR ASKED FOR. The days are the Overview's own store (TREND), the ad types the per-day campaign reports it adds up
 * (matchAds, T_MATCH), the actions the Today page's: its list of this visit, else the day's list kept for everybody (history/adstoday),
 * else what the Overview's own checks say. That kept list is one small document, read once the page has its figures (adsSettled).
 * The sums are in ads/cards-calc.js. Reads only; saves nothing.
 * Main functions: ovcDraw (called by ADSX.draw), ovcDays, ovcFirst, ovcTypes, adsRange, adsSaleBar. */

if (typeof ADS_PARTS !== 'undefined') ADS_PARTS.trends.push('tDays', 'tFirst', 'tTypes');   // emptied with the Overview when it is left (ads/ads-leave.js)
if (typeof PK_PAGES !== 'undefined' && PK_PAGES.trends) {
  PK_PAGES.trends.how += ' Sales by day: the days up to the last one picked; sales without ads are all sales less the sales Amazon credits to ads, and a day whose ad figures are not in is drawn whole. '
    + 'Actions at a Glance is the start of the Today page. Ad types adds up the days that have every brand\'s report, each type as Amazon counts its sales. ACoS, ROAS and organic share of the newest days say "not final", and stand in grey while all the days picked are from the last week: Amazon keeps adding sales to earlier clicks for about a week. The small lines are dotted over those days. The mark on the ACoS line stands between 0 and 60%, with the good range shaded: from three quarters of the target ACoS up to the target (Lists & settings; 25 to 35% while a brand has none), and for both brands together the two weighted by their ad sales.';
  // the kit's own sentence, in this page's words (the kit is every page's, so it is said here and not there)
  PK_PAGES.trends.how = PK_PAGES.trends.how.replace('Money at stake is Search Term Analysis\'s figure for the same settled days', 'Potential Budget Recovery is Search Term Analysis\'s figure for the same 30 days, final figures');
}

/* ---------- the two bars ---------- */
/** An ACoS on its line. v: the ACoS in %, or null; o: { band: { low, high }, box: true for a box (a tick, with the range in words under the line; else a
 *  bar, for a row) }. Its words are for screen readers and the tip; the page writes the figure itself. */
function adsRange(v, o) {
  const b = o.band, x = crdAcos(v, b), at = p => (p / CRD_TOP * 100).toFixed(1) + '%';
  const say = `${x ? `ACoS ${v.toFixed(1)}%: ${x.t.toLowerCase()}. ` : 'No ad sales, so no ACoS. '}Good range ${b.low} to ${b.high}%`;
  return `<span class="ac-r${o.box ? ' is-box' : ''} is-${x ? x.k : 'none'}" style="--a:${at(b.low)};--z:${at(b.high)};--w:${x ? x.w.toFixed(1) : 0}%" role="img" aria-label="${adsEsc(say)}" title="${adsEsc(say)}">`
    + `<span class="ac-t"><u></u>${x ? '<i></i>' : ''}</span>${o.box ? `<small style="left:clamp(46px,${at((b.low + b.high) / 2)},calc(100% - 46px))">${b.low} to ${b.high}%</small>` : ''}</span>`;
}
/** A row's sales as one bar: through ads, then without, and a mark at the ad spend. max: the longest bar's sales. ad null: not split. */
function adsSaleBar(sales, ad, spend, max) {
  if (!(sales > 0) || !(max > 0)) return '';
  const s = crdSplit(sales, ad), w = v => (Math.max(0, Math.min(1, v / max)) * 100).toFixed(1) + '%', money = v => '$' + Math.round(v).toLocaleString('en-US');
  const say = s.ad == null ? `Sales ${money(s.sales)}; no ad figures for it` : `Through ads ${money(s.ad)}, without ads ${money(s.rest)}${spend == null ? '' : `, ad spend ${money(spend)}`}`;
  return `<span class="sb-b" title="${adsEsc(say)}" role="img" aria-label="${adsEsc(say)}">${s.ad == null ? `<i class="sb-no" style="width:${w(s.sales)}"></i>` : `<i class="sb-ad" style="width:${w(s.ad)}"></i><i class="sb-rest" style="width:${w(s.rest)}"></i>`}`
    + `${s.ad != null && spend > 0 ? `<u style="left:${w(spend)}"></u>` : ''}</span>`;
}

/* ---------- the Overview's cards ---------- */
// a: what renderTrends worked out, kept for a redraw; w: the chart's width when it was drawn; asked: is the kept list on its way or in?
const OVC = { a: null, w: 0, ro: null, asked: false, first: '' };
const ovcPick = () => { const b = tInView(); return b.length === 1 ? b[0] : 'ALL'; };
const ovcLive = () => !!$('paneTrends') && !$('paneTrends').classList.contains('hide') && !adsLeft('trends');
const ovcMoney = v => '$' + Math.round(v).toLocaleString('en-US');

// Each card on its own: one that cannot draw is hidden, the others stay.
function ovcOne(id, fn) {
  const el = $(id);
  if (!el) return;
  let on = false;
  try { on = !!OVC.a.keys.length && fn(el, OVC.a) !== false; } catch (e) { console.warn('[ads-cards]', id, e); }
  el.classList.toggle('hide', !on);
  if (!on) el.innerHTML = '';
}
// The row of two: gone when both are, one across when one is.
function ovcRow() {
  const off = ['tDays', 'tFirst'].map(id => $(id).classList.contains('hide'));
  $('tDaysRow').classList.toggle('hide', off[0] && off[1]);
  $('tDaysRow').classList.toggle('is-one', off[0] !== off[1]);
}
function ovcDraw(a) {
  OVC.a = a;
  $('tDaysRow').classList.remove('hide');          // on the page before the chart measures itself
  $('tDays').classList.remove('hide');
  $('tDaysRow').classList.toggle('is-one', !TAB_OK('today'));
  ovcOne('tDays', ovcDays);
  ovcOne('tFirst', ovcFirst);
  ovcRow();
  ovcOne('tTypes', ovcTypes);
}

/* ---------- sales by day ---------- */
function ovcDays(el, a) {
  const pick = ovcPick(), spans = { SP: dscSpan(TREND, 'SP'), CPC: dscSpan(TREND, 'CPC') }, sh = tShown(a.keys), end = tSalesEnd(tInView());
  if (!sh || !end) return false;
  // up to the last day on screen that has sales
  const to = sh.to < end ? sh.to : end;
  const M = crdDays(to, CRD_DAYS, d => dscDay(TREND, pick, d, spans).x);
  if (!M.days.some(x => x.known)) return false;
  const n = Math.round((Date.parse(sh.to) - Date.parse(sh.from)) / 864e5) + 1, lit = d => n < CRD_DAYS && d >= sh.from && d <= sh.to;
  const key = (c, t) => `<span><i class="${c}"></i>${t}</span>`;
  el.innerHTML = `<div class="ovc-h"><div><h3 class="ui-card-title">Sales by day</h3><small>${CRD_DAYS} days, ${adsEsc(adsDaysTxt(M.days[0].d, to))}</small></div>`
    + `<div class="ovc-key">${key('is-ad', 'Through ads')}${key('is-rest', 'Without ads')}${key('is-sp', 'Ad spend')}</div></div><div class="ovc-plot" id="tDaysPlot"></div>`;
  ovcPlot($('tDaysPlot'), M, lit);
  if (!OVC.ro && typeof ResizeObserver === 'function') {
    OVC.ro = new ResizeObserver(() => {
      const p = $('tDaysPlot');
      if (p && p.clientWidth && Math.abs(p.clientWidth - OVC.w) > 3 && OVC.a) requestAnimationFrame(() => { if (ovcLive() && $('tDaysPlot')) ovcDays($('tDays'), OVC.a); });
    });
    OVC.ro.observe(el);
  }
  return true;
}
function ovcPlot(el, M, lit) {
  const W = Math.round(el.clientWidth);
  OVC.w = W;
  if (W < 160) return;                                             // not laid out yet: the ResizeObserver draws it once it has a width
  const n = M.days.length, H = 264, L = 46, R = 8, T = 12, B = 30, top = crdTop(M.max * 1.02), slot = (W - L - R) / n, bw = Math.max(6, Math.min(30, slot * 0.62));
  const x = i => L + (i + 0.5) * slot, y = v => T + (1 - v / top) * (H - T - B), f = v => v.toFixed(1), short = v => (v >= 1e6 ? '$' + (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M' : v >= 1000 ? '$' + (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : '$' + Math.round(v));
  let g = '';
  [0, 0.5, 1].forEach(k => { g += `<line class="ck-gl" x1="${L}" x2="${W - R}" y1="${f(y(top * k))}" y2="${f(y(top * k))}"/><text x="${L - 8}" y="${f(y(top * k) + 4)}" text-anchor="end">${short(top * k)}</text>`; });
  // a bar with a round top: a = its foot, z = its top
  const bar = (i, a, z, cls, round) => {
    const h = y(a) - y(z), r = round ? Math.min(4, bw / 2, h) : 0, l = x(i) - bw / 2;
    return h < 0.3 ? '' : `<path class="${cls}" d="M${f(l)},${f(y(a))}V${f(y(z) + r)}q0,${f(-r)} ${f(r)},${f(-r)}h${f(bw - 2 * r)}q${f(r)},0 ${f(r)},${f(r)}V${f(y(a))}Z"/>`;
  };
  M.days.forEach((d, i) => {
    if (lit(d.d)) g += `<rect class="ovc-lit" x="${f(L + i * slot)}" y="${T - 6}" width="${f(slot)}" height="${H - T - B + 6}" rx="6"/>`;
    if (!d.known) g += `<text class="ovc-none" x="${f(x(i))}" y="${f(y(0) - 6)}" text-anchor="middle">–</text>`;
    else if (d.ad == null) g += bar(i, 0, d.sales, 'ovc-b is-no', true);
    else g += bar(i, 0, d.ad, 'ovc-b is-ad', !(d.rest > 0)) + bar(i, d.ad, d.sales, 'ovc-b is-rest', true);
    const day = Number(d.d.slice(8)), first = i === 0 || day === 1;
    g += `<text class="ovc-x${lit(d.d) ? ' is-lit' : ''}" x="${f(x(i))}" y="${H - 14}" text-anchor="middle">${day}</text>${first ? `<text class="ovc-m" x="${f(x(i))}" y="${H - 1}" text-anchor="middle">${W_MON[Number(d.d.slice(5, 7)) - 1]}</text>` : ''}`;
  });
  // the ad spend: a line from day to day, broken where a day has no ad figures
  let run = '';
  M.days.forEach((d, i) => {
    if (d.spend == null) { run = ''; return; }
    if (run) g += `<line class="ovc-sp" x1="${run}" x2="${f(x(i))}" y1="${f(y(M.days[i - 1].spend))}" y2="${f(y(d.spend))}"/>`;
    g += `<circle class="ovc-dot" cx="${f(x(i))}" cy="${f(y(d.spend))}" r="3"/>`;
    run = f(x(i));
  });
  const at = M.days[0].d, to = M.days[n - 1].d;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${adsEsc(`Sales by day through ads and without, with the ad spend, ${adsDaysTxt(at, to)}`)}"><rect class="adx-band hide" y="${T - 6}" height="${H - T - B + 6}" width="${f(slot)}"/>${g}<rect class="adx-hit" x="${L}" y="0" width="${W - L - R}" height="${H}"/></svg>`;
  const svg = el.firstChild, band = svg && svg.querySelector ? svg.querySelector('.adx-band') : null;
  pkChartWire(el, {
    svg, n, W, at: x,
    html: i => {
      const d = M.days[i];
      if (!d.known) return pkTipHtml(adsDaysTxt(d.d), [], 'No sales figures for this day');
      return pkTipHtml(adsDaysTxt(d.d), [{ c: 'var(--ovc-ad)', t: 'Through ads', v: d.ad == null ? null : ovcMoney(d.ad), sq: true }, { c: 'var(--ovc-rest)', t: 'Without ads', v: d.rest == null ? null : ovcMoney(d.rest), sq: true },
        { c: 'var(--ovc-sp)', t: 'Ad spend', v: d.spend == null ? null : ovcMoney(d.spend) }, { c: 'transparent', t: 'All sales', v: ovcMoney(d.sales), sq: true }], d.ad == null ? 'The ad figures of this day are not in yet' : '');
    },
    mark: i => { if (band) { band.classList.toggle('hide', i < 0); if (i >= 0) band.setAttribute('x', f(L + i * slot)); } },
  });
}

/* ---------- actions at a glance ---------- */
// The first actions to do: { list: [{ id, n, v, tags, c: what is ready }], of: how many Today has (null: not known), when: whose list it is } or null while
// nothing is ready. The Today page's own list first, so both pages say the same.
function ovcFirstOf(pick) {
  const brief = x => ({ id: x.id, n: x.n, v: x.v, tags: x.tags, c: tdyReadyOf(x) });
  const T0 = tdyListOf(pick);
  if (T0) return { list: T0.list.map(brief), of: T0.list.length, when: 'as Today shows it now' };
  if (!OVC.asked || OVC.asked === 'busy') return null;
  const kept = atgReady() ? tdyKept(pick) : null;
  if (kept) {
    const list = tdyBriefLeft(kept.list, kept.when, mkOf).map(x => ({ id: x.i, n: x.n, v: x.v, c: tdyCountIn(x.c), tags: String(x.t || '').split('|').filter(Boolean).map(t => t.split('~')) }));
    return { list, of: list.length, when: `Today's list, made ${mkDay(kept.when)} at ${new Date(kept.when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` };
  }
  // no list yet: what this page's own checks say, by the same rules (the search-term, word and placement actions come once Today is opened)
  const c = ADSX.state(), L = ADSH.list();
  if (c.st === 'failed' || (c.st === 'ready' && !c.rows.length)) return { list: [], of: 0, when: '', none: true };
  if (c.st !== 'ready' || !L.length || L.some(f => f.st === 'wait')) return null;
  const T = tdyBuild(tdyRowsOf(L), { words: tdyWords, mark: mkOf, hash: mkHash });
  return { list: T.list.map(brief), of: null, when: 'from this page\'s own checks' };
}
function ovcFirst(el) {
  if (!TAB_OK('today')) return false;
  if (!OVC.asked) {
    // small reads, once the page has its figures: the day's list, the night's (ads/night-list.js) and what was put away
    OVC.asked = 'busy';
    adsSettled().then(() => Promise.all([tdySavedLoad(), niteSoon('today', ovcFirstAgain), mkLoad()])).catch(() => { /* none: the page's own checks */ }).then(() => { OVC.asked = 'in'; ovcFirstAgain(); });
  }
  const pick = ovcPick(), F = ovcFirstOf(pick), to = adsEsc(pkHref('today', pick === 'ALL' ? {} : { brand: pick }));
  if (F && F.none) return false;
  const list = F ? F.list.slice(0, 4) : [];
  const row = x => {
    const K = TDY_KINDS[x.id], why = x.tags && x.tags[0] ? x.tags[0][0] : '', sub = x.id === 'oosSpend' && x.tags[1] ? x.tags[1][0] : why || K.s;
    return `<li><a class="ovf-a" href="${to}" title="${adsEsc(`${K.s}${x.v >= 0.5 ? ` · ${staMoney0(x.v)} ${tdyMoneyL(K, x.n, x.c)}` : ''}`)}"><span class="ovf-ic is-${K.g}">${tdyIc(K.ic)}</span>`
      + `<span class="ovf-t"><b>${adsEsc(ovcFirstName(K, x.n, x.c))}</b><small>${adsEsc(sub)}</small></span><span class="ovf-v">${x.v >= 0.5 ? staMoney0(x.v) : ''}</span></a></li>`;
  };
  const html = `<div class="ovc-h"><h3 class="ui-card-title">Actions at a Glance</h3></div>`
    + (!F ? `<ul class="ovf" aria-busy="true">${'<li><span class="ovf-a"><span class="ovf-ic"></span><span class="ovf-t"><span class="adh-skel"></span></span></span></li>'.repeat(4)}</ul>`
      : list.length ? `<ul class="ovf">${list.map(row).join('')}</ul>` : '<p class="ovf-none">Nothing to do in the ads right now.</p>')
    + `<div class="ovf-f"><span>${F && F.of > list.length ? `${list.length} of ${F.of}` : ''}</span><a class="adt-sk-see" href="${to}"${F && F.when ? ` title="${adsEsc(F.when.charAt(0).toUpperCase() + F.when.slice(1))}"` : ''}>Open Today</a></div>`;
  if (OVC.first !== html || !el.innerHTML) { OVC.first = html; el.innerHTML = html; }
  return true;
}
// An action in one line, as Today says it: "9 bids ready to lower", else "Pause ads on 61 out-of-stock SKUs", "Reduce bids on 41 products"; a title that
// starts with its own act stays.
const ovcFirstName = (K, n, c) => { const t = tdyHead(K, n, c); return /^(Ads|Bids) on /.test(t) ? K.w + ' ' + t.charAt(0).toLowerCase() + t.slice(1) : t; };
// The list may have changed (it was read, the checks have run, an action was put away): drawn again when it says something else. Called
// by the checks themselves too (ads/ads-health.js paint).
function ovcFirstAgain() {
  if (!OVC.a || !ovcLive() || !$('tFirst')) return;
  ovcOne('tFirst', ovcFirst);
  const one = $('tDaysRow').classList.contains('is-one');
  ovcRow();
  if ($('tDaysRow').classList.contains('is-one') !== one) ovcOne('tDays', ovcDays);
}

/* ---------- ad types ---------- */
function ovcTypes(el, a) {
  const D = T_MATCH.ads && T_MATCH.ads.d, sh = tShown(a.keys), bs = tInView();
  if (!D || !sh || !atgReady()) return false;                                      // last night's report by ad type is not in: no card
  const N = crdTypes(D, bs, sh.from, sh.to);
  if (!N) return false;
  // the same days of the stretch before, only when all of them are held
  const was = tBefore({ from: N.from, to: N.to }), P = N.n === Math.round((Date.parse(N.to) - Date.parse(N.from)) / 864e5) + 1 ? crdTypes(D, bs, was.from, was.to) : null, W = P && P.n === P.of ? P : null;
  const band = atgBand(bs, b => ADSX.trendSum([b], N.from, N.to).adSales);
  const CLS = { good: 'ui-badge is-ok', bad: 'ui-badge is-bad', neutral: 'ui-badge', flat: 'ui-badge' }, tip = W ? `${adsDaysTxt(N.from, N.to)} against ${adsDaysTxt(was.from, was.to)}` : '';
  const chg = (x, y, o) => (W ? pkDiff(x, y, Object.assign({ cls: CLS, tip }, o)) || '' : '');
  const row = (k, name) => {
    const x = N[k], y = W ? W[k] : null, ac = crdTypeAcos(x), sha = crdTypeShare(x, N.all), r = crdAcos(ac, band);
    const none = !(x.sp > 0 || x.s > 0);
    return `<tr class="ovt-${k}${none ? ' is-none' : ''}"><th scope="row"><i aria-hidden="true"></i>${name}</th>`
      + `<td class="num" data-l="Ad spend"><b>${none ? '$0' : ovcMoney(x.sp)}</b>${none ? '' : chg(x.sp, y && y.sp, { good: '' })}</td>`
      + `<td class="ovt-sh" data-l="Share of ad spend">${k === 'all' ? '' : `<span class="ovt-bar"><i style="width:${(sha || 0).toFixed(1)}%"></i></span><span>${sha == null ? '—' : sha.toFixed(1) + '%'}</span>`}</td>`
      + `<td class="num" data-l="Ad sales"><b>${none ? '$0' : ovcMoney(x.s)}</b>${none ? '' : chg(x.s, y && y.s, { good: fin === 'still coming in' ? '' : 'up' })}</td>`
      + `<td class="ovt-ac" data-l="ACoS">${none ? '<span class="muted">not used</span>' : `${adsRange(ac, { band })}<b>${ac == null ? '—' : ac.toFixed(1) + '%'}</b><small class="ac-w${r ? ' is-' + r.k : ''}">${r ? r.t : 'No ad sales'}</small>`}</td></tr>`;
  };
  const short = N.n < N.of ? ` · ${N.n} of ${N.of} days in` : '';
  // the newest days' ad sales are still coming in: this ACoS is said to be not final, and in grey while all the days are that new (as in the boxes)
  const fin = adsFinalTxt(N.from, N.to), wait = fin && fin !== 'final figures' ? ' · ACoS not final' : '';
  const how = 'Amazon counts Sponsored Products sales within 7 days of the click, and adds sales after a view for some Brands and Display campaigns. The Overview adds the three up; Search Term Analysis, Campaigns, Placement and Product Performance count Sponsored Products only.';
  el.innerHTML = `<div class="ovc-h"><div><h3 class="ui-card-title">Ad types</h3><small>${adsEsc(adsDaysTxt(N.from, N.to))}${short}${W ? `, compared with ${adsEsc(adsDaysTxt(was.from, was.to))}` : ''}${wait}</small></div><span class="adx-i" title="${adsEsc(how)}">i</span></div>`
    + `<div class="ovt-wrap"><table class="ovt${fin === 'still coming in' ? ' is-late' : ''}"><thead><tr><th scope="col">Ad type</th><th scope="col" class="num">Ad spend</th><th scope="col">Share of ad spend</th><th scope="col" class="num">Ad sales</th><th scope="col">ACoS, good range ${atgTxt(band)}</th></tr></thead><tbody>`
    + CRD_TYPES.map(([k, t]) => row(k, t)).join('') + row('all', 'All ad types') + '</tbody></table></div>';
  return true;
}
