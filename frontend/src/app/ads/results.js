/* ================= ADS · RESULTS OF CHANGES, ON PPC HISTORY (23 Dec 2026, step 9 of the Advertising plan) =================
 * The card "Results of changes" (ppchRes): how many changes worked, had no clear effect or made things worse, and how many still wait
 * for their 14 days. A figure is a filter: the table under it then shows those changes alone. And the table's Result column with each
 * change's own result; an opened row says it in full. The sums, and what each word means: ads/results-calc.js.
 * It reads one cache, adCampDays (the backend's nightly budgets save), asked for once PPC History has its changes, so the page draws as
 * soon as before. Until the backend has saved it, the card says so and the column stays empty: nothing is guessed.
 * Main functions: rslLoad, rslFill (called by renderPpch), rslCard, rslCell, rslMore. */

const RSLS = { st: 'idle', at: 0, d: null, err: '', p: null };
const RSL_KEEP_MS = 30 * 60000;
const RSL_BADGE = { worked: 'ok', none: '', worse: 'bad', few: '', wait: 'info' };
if (typeof ADS_PARTS !== 'undefined') ADS_PARTS.ppch.push('ppchRes');   // emptied with the page when it is left (ads/ads-leave.js)
if (typeof PK_PAGES !== 'undefined') {
  PK_PAGES.ppch.how += ` A result compares the ${RSL.DAYS} days before a change with the ${RSL.DAYS} days after it, on the whole campaign, and against how the brand's other campaigns moved in the same days. `
    + `Worked: a lower ACoS without losing sales, or more ad sales without a higher ACoS. Made worse: the other way round. A move counts from ${RSL.MOVE * 100}%, and from more when orders are few, so luck is not read as a result. `
    + `Under ${RSL.CLICKS} clicks before or after, it is not judged. A result comes ${RSL.DAYS + RSL.SETTLE + 1} days after the change, once Amazon has counted the last sales, and does not change after that. Changes made close together in one campaign share one result.`;
}
const RSL_DF = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });      // tPtDay's day, its formatter made once: this runs for every change on the page
const rslDay = ms => (ms > 0 && ms < 8.64e15 ? RSL_DF.format(Number(ms)) : '');

/* ---------- reading ---------- */
function rslLoad(again) {
  if (!again && ((RSLS.st === 'ready' && Date.now() - RSLS.at < RSL_KEEP_MS) || (RSLS.st === 'none' && Date.now() - RSLS.at < 60000))) return Promise.resolve();
  return RSLS.p || (RSLS.p = baCall({ cache: 'adCampDays' }).then(r => {
    RSLS.d = (r && r.data && r.data.d) || null;
    RSLS.st = RSLS.d ? 'ready' : 'none';
    RSLS.err = '';
  }, e => {
    const m = String((e && e.message) || e);
    RSLS.err = /nothing cached/i.test(m) ? '' : m;           // not written yet is not an error
    if (RSLS.st !== 'ready') RSLS.st = 'none';               // a read that failed keeps what an earlier one brought
  }).then(() => { RSLS.at = Date.now(); RSLS.p = null; renderPpch(); }));
}
window.addEventListener('sellora-cache', e => {
  if (!e.detail || e.detail.name !== 'adCampDays' || TAB_NOW !== 'ppch') return;
  e.detail.handled = true;
  rslLoad(true);
});
/** Every change of the page gets its result (m.res; none when it never reached Amazon). Called by renderPpch with all its models. */
function rslFill(models) {
  if (PPCH.at) rslLoad();
  const all = rslAll(models.map(m => m.x), RSLS.d, rslDay);
  models.forEach(m => { m.res = all.get(m.id) || null; });
}

/* ---------- drawing ---------- */
const rslPct = v => (v == null ? '—' : Math.round(v) + '%');
// The card: over the changes the page's other filters leave (never narrowed by its own pick).
function rslCard(models) {
  const el = $('ppchRes');
  if (!el) return;
  const got = models.filter(m => m.res), by = Object.fromEntries(RSL_KINDS.map(([k]) => [k, []]));
  got.forEach(m => { if (by[m.res.k]) by[m.res.k].push(m); });
  const off = !RSLS.d, head = '<h3 class="sta-h" title="The 14 days before each change against the 14 days after it, on its whole campaign">Results of changes</h3>';
  let h;
  if (RSLS.st === 'idle' || (RSLS.p && off && RSLS.st !== 'none')) h = `${head}<p class="rsl-none" role="status">Comparing the days before and after…</p>`;
  else if (!got.length) h = `${head}<p class="rsl-none">No change on this page has reached Amazon yet, so there is nothing to compare.</p>`;
  else if (off) {
    h = `${head}<p class="rsl-none">${RSLS.err ? 'The campaigns\' days could not be read just now: ' + staEsc(RSLS.err)
      : `No results yet for ${staInt(got.length)} change${got.length === 1 ? '' : 's'} at Amazon. They need every campaign's figures day by day, which the nightly budgets save brings once it is switched on.`}</p>`;
  } else {
    const next = by.wait.map(m => m.res.ready).sort()[0];
    const camps = l => { const n = new Set(l.flatMap(m => (m.x.cid ? [m.x.cid] : (m.x.dp && m.x.dp.cids) || []))).size; return `in ${staInt(n)} campaign${n === 1 ? '' : 's'}`; };
    h = head + '<div class="rsl-row" role="group" aria-label="Show changes by result">' + RSL_KINDS.map(([k, t]) => {
      const l = by[k], on = PPCH.res === k;
      return `<button type="button" class="rsl-b is-${k}${on ? ' on' : ''}" data-rsl="${k}" aria-pressed="${on}"${l.length || on ? '' : ' disabled'}><b>${staInt(l.length)}</b><span>${t}</span><small>${
        !l.length ? '&nbsp;' : k === 'wait' ? (next && next > sdToday() ? 'next on ' + adsDaysTxt(next, next).slice(4) : 'next tonight') : camps(l)}</small></button>`;
    }).join('') + '</div>';
  }
  if (el.dataset.h !== h || !el.firstChild) { el.dataset.h = h; el.innerHTML = h; }   // (emptied when the page is left: drawn again on coming back)
}
// A change's own result, in its row.
function rslCell(m) {
  const r = m.res;
  if (!r || r.k === 'off') return `<td class="rsl-td">${staDash}</td>`;
  if (r.k === 'undone' || r.k === 'old') return `<td class="rsl-td"><small class="sta-s" title="${staEsc(r.why)}">${r.k === 'undone' ? 'Taken back early' : 'Too long ago'}</small></td>`;
  const t = rslName(r.k), sm = x => `<small class="sta-s">${x}</small>`;
  if (r.k === 'wait') return `<td class="rsl-td">${staBadge(t, RSL_BADGE.wait)}${sm(r.ready > sdToday() ? 'result on ' + adsDaysTxt(r.ready, r.ready).slice(4) : 'result tonight')}</td>`;
  // one line (the grid's rows are 36 px); the ad sales and the reason are in its tip, and whole in the opened row
  if (r.k === 'few') return `<td class="rsl-td" title="${staEsc(r.why)}">${staBadge(t, RSL_BADGE.few)}</td>`;
  const b = rslAcos(r.b), a = rslAcos(r.a);
  return `<td class="rsl-td" title="${staEsc(`${r.why}. Ad sales ${staMoney0(r.b.s)} to ${staMoney0(r.a.s)}`)}">${staBadge(t, RSL_BADGE[r.k])}${sm(b == null && a == null ? 'no ad sales' : `ACoS ${rslPct(b)} to <b>${rslPct(a)}</b>`)}</td>`;
}
// Under an opened row, above its steps: the result in words, with the days and every figure.
function rslMore(m) {
  const r = m.res;
  if (!r || !r.b) return '';
  const col = (t, d, x) => `<tr><th scope="row">${t}<small>${staEsc(adsDaysTxt(d[0], d[1]))}</small></th><td>${staMoney0(x.sp)}</td><td>${staInt(x.c)}</td><td>${staInt(x.o)}</td><td>${staMoney0(x.s)}</td><td>${rslPct(rslAcos(x))}</td></tr>`;
  const way = (v, up, down) => `${Math.abs(Math.round(v * 100))}% ${v >= 0 ? up : down}`;
  const vs = r.ds == null || r.da == null ? '' : ` Against the brand's other campaigns in the same days: ACoS ${way(r.da, 'higher', 'lower')}, ad sales ${way(r.ds, 'more', 'less')}.`;
  return `<div class="rsl-more"><p><b>${staEsc(r.why)}</b>.${vs}${r.n ? ` ${staInt(r.n)} other change${r.n === 1 ? ' was' : 's were'} made in this campaign in these days, so the result is for all of them.` : ''}</p>
    <table><thead><tr><th>Whole campaign</th><th>Spend</th><th>Clicks</th><th>Orders</th><th>Ad sales</th><th>ACoS</th></tr></thead><tbody>${col('14 days before', r.days.b, r.b)}${col('14 days after', r.days.a, r.a)}</tbody></table></div>`;
}
// The result in the export's columns.
const rslName = k => (RSL_KINDS.find(x => x[0] === k) || [])[1] || '';
const rslXl = () => [['Result', 'text', m => (m.res ? rslName(m.res.k) : '')], ['Result, why', 'text', m => (m.res && m.res.why) || ''],
  ['ACoS before', 'pct', m => (m.res && m.res.b ? rslAcos(m.res.b) : null)], ['ACoS after', 'pct', m => (m.res && m.res.a ? rslAcos(m.res.a) : null)],
  ['Ad sales before', 'money', m => (m.res && m.res.b ? m.res.b.s : null)], ['Ad sales after', 'money', m => (m.res && m.res.a ? m.res.a.s : null)]];

$('ppchRes').addEventListener('click', e => {
  const b = e.target.closest('[data-rsl]');
  if (!b) return;
  PPCH.res = PPCH.res === b.dataset.rsl ? '' : b.dataset.rsl;
  PPCH.pg = 0;
  renderPpch();
  const again = $('ppchRes').querySelector(`[data-rsl="${b.dataset.rsl}"]`);
  if (again) again.focus();
});
