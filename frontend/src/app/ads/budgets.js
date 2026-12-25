/* ================= ADS · BUDGETS: ad spend against a monthly plan, and the campaigns running out of budget (PR 8, 23 Dec 2026) =================
 * Screen: Advertising › Optimise › Budgets (tab 'budgets', pane paneBudgets, address #budgets; core/nav.js calls ensureBudgets).
 * It comes with Search Term Analysis's right (TAB_INHERIT), like Campaigns. And one card on the Overview, "Out of budget" (tOob).
 *
 * THE PAGE: four boxes (Spent this month, Monthly plan, Expected at month end, Out of budget), then the running campaigns, 25 a
 * page: daily budget, spend a day, share used and, from the nightly save, how many of the last 7 days reached 90%. No sentence on
 * the page: what each figure is, and what it leaves out, is in How Sellora decides (behind the ⓘ).
 * OUT OF BUDGET goes by each day's own budget (ads/budgets-calc.js budCamps says the whole rule). A campaign whose budget was just cut, and one
 * whose days are not known yet, is never counted: it says "Budget cut" or "Not known yet". Placement and Today go by the same answer.
 * CHANGES NOTHING AT AMAZON. The one thing it saves is the monthly plan people type here.
 *
 * WHERE THE FIGURES COME FROM (the maths: ads/budgets-calc.js)
 *   ad spend a day          the Overview's own store (TREND: every ad type), read the way the Overview reads it, so "Spent this
 *                           month" is the Overview's "This month"
 *   the plan                Firestore adsSettings/budget_SP and adsSettings/budget_CPC, one per brand: two documents of their own,
 *                           beside Search Term Analysis's lists (which are saved whole, so a plan inside them would be written over)
 *   daily budgets, states   adEntities (Amazon's record of the campaigns)
 *   spend per campaign      adBudgets, the nightly save (backend: the "budgets" timer); until it runs, tgtRecent, the last 7 days'
 *                           target report the Overview has read already. SPONSORED PRODUCTS only: Amazon's record in Sellora
 *                           holds no Sponsored Brands or Display campaign.
 * THE OVERVIEW'S CARD draws the same rows (budRows), so the two always agree. It asks once the Overview has what it shows
 * (adsSettled), and at most for one small cache the Overview has not read.
 * Main functions: ensureBudgets, renderBudgets, budCard, budRows, budPlanSave, budXlSpec. */

// The page's state: brand ('ALL' | 'SP' | 'CPC'), only ('' all running campaigns | 'out' | 'cut'), the search and the sort; plans: the two
// documents as read (planErr: why they could not be); spendErr: what could not be read of the ad spend; edit: the plan's boxes are open.
const BUD = { brand: 'ALL', only: '', q: '', sort: { k: 'share', d: -1 }, plans: {}, planIn: false, planErr: '', spendErr: '', edit: false, ready: false };
// The campaigns' three reads, shared by the page and the Overview's card.
const BUD_C = { st: 'idle', at: 0, ent: null, night: null, tgt: null, err: '' };
const BUD_CACHES = ['adEntities', 'adBudgets', 'tgtRecent'];
const BUD_KEEP_MS = 30 * 60000;
const budEsc = s => staEsc(s);
const budUse = () => (typeof PLX !== 'undefined' && PLX.BUDGET_USE) || 0.9;       // Placement's own line
const budBrandsOf = pick => (pick === 'SP' || pick === 'CPC' ? [pick] : adBrands());
const budMon = ym => ADS_MON[Number(ym.slice(5, 7)) - 1];

if (typeof PK_PAGES !== 'undefined') {
  PK_PAGES.budgets = { t: 'Budgets', q: 'Are we inside the plan, and which campaigns run out of budget?',
    how: 'Spent this month is the ad spend of every ad type (Sponsored Products, Brands and Display) from the 1st to the last finished day: the Overview\'s own figures. '
      + 'Expected at month end adds the average of the last 7 finished days for each day that is left, today included. '
      + 'The monthly plan is what you type here, one figure for each brand; a month with no figure of its own goes on with the last one typed. '
      + 'A campaign is out of budget when it used 90% or more of that day\'s own budget on both of the last two days: the same answer as on Placement. Every day\'s budget is saved the evening after it. '
      + 'Share used is the lower of those two days. Days at 90% counts the days of the last 7 that reached it. '
      + 'Budget cut: the budget was lowered in the last 14 days, so these are listed apart. A day that spent more than twice today\'s budget shows a cut too, because Amazon lets a day go to twice the budget at most. '
      + 'Not known yet: a day\'s budget was not saved, so Sellora does not say that it ran out. '
      + 'The table holds the running Sponsored Products campaigns: Sellora does not hold the budgets of Sponsored Brands and Display campaigns. '
      + 'Nothing here changes a budget at Amazon.',
    soon: ['Changing a daily budget from here: comes with Apply'] };
}

/* ---------- reading ---------- */
// Every day's ad spend, as the Overview reads it: this browser's copy of today, else the stored one, then last night's run (at most
// every ten minutes). A run that takes too long is not waited for: the page draws what it has, and again when it comes in.
async function budSpendLoad() {
  if (!tFresh() && !tCopyLoad() && !tHave()) await loadTrends();
  if (T_BUSY || !(Date.now() - T_NIGHT_RUN > 600000 || tPtDay(T_NIGHT_RUN) !== sdToday())) return;
  const run = tNightly();
  let late = false;
  try {
    await Promise.race([run, new Promise(r => setTimeout(() => { late = true; r(); }, T_NIGHT_WAIT))]);
    BUD.spendErr = late ? 'last night\'s ad spend is still on its way' : T_NIGHT_ERR.find(x => /^ad figures/.test(x)) || '';
  } catch (e) { BUD.spendErr = String((e && e.message) || e); }
  if (late) run.then(() => { BUD.spendErr = ''; budRedraw(); }, () => { /* said already */ });
}
// The two plans (adsSettings/budget_SP, budget_CPC), once a visit.
async function budPlanLoad(again) {
  if (BUD.planIn && !again) return;
  try {
    for (const b of adBrands()) {
      const s = await getDoc(doc(db, 'adsSettings', 'budget_' + b));
      BUD.plans[b] = s.exists() ? s.data() : null;
    }
    BUD.planIn = true;
    BUD.planErr = '';
  } catch (e) { BUD.planErr = readErrWhy(e); }
}
// The campaigns: Amazon's record and the nightly save; the last 7 days' target report only while the nightly save is not there.
let BUD_C_P = null;
function budCampLoad(again) {
  if (!again && BUD_C.st === 'ready' && Date.now() - BUD_C.at < BUD_KEEP_MS) return Promise.resolve();
  if (!BUD_C_P) {
    BUD_C_P = (async () => {
      if (BUD_C.st !== 'ready') BUD_C.st = 'loading';
      let err = '';
      // one that Search Term Analysis's own load found not written yet is not asked for again (one it did read is shared: baCall)
      const get = name => (!again && (ST.src[name] || {}).off ? Promise.resolve(null) : baCall({ cache: name })).then(r => (r && r.data) || null, e => {
        const m = String((e && e.message) || e);
        if (!/nothing cached/i.test(m)) err = err || m;       // a cache not written yet is not an error
        return null;
      });
      const [ent, night] = await Promise.all([get('adEntities'), get('adBudgets')]);
      const tgt = adBrands().every(b => budNightOn(night, b, sdToday())) ? null : await get('tgtRecent');
      // a read that failed keeps what an earlier one brought
      BUD_C.ent = ent || BUD_C.ent;
      BUD_C.night = night || BUD_C.night;
      BUD_C.tgt = tgt || BUD_C.tgt;
      BUD_C.err = err;
      BUD_C.at = Date.now();
      BUD_C.st = err && !(BUD_C.ent && (BUD_C.night || BUD_C.tgt)) ? 'failed' : 'ready';
    })().finally(() => { BUD_C_P = null; });
  }
  return BUD_C_P;
}
// The running campaigns of a brand pick, worked out once per read: the page and the Overview's card both draw these.
let BUD_ROWS = { key: '', M: null };
function budRows(pick) {
  const key = [pick, BUD_C.at, sdToday()].join('|');
  if (BUD_ROWS.key !== key) BUD_ROWS = { key, M: budCamps({ today: sdToday(), brands: budBrandsOf(pick), use: budUse(), ent: BUD_C.ent, night: BUD_C.night, tgt: BUD_C.tgt }) };
  return BUD_ROWS.M;
}
// The month of a brand pick (the store may have been filled again since: worked out anew at each drawing).
const budMonthOf = pick => budMonth({ today: sdToday(), adFrom: TREND.adFrom, adTo: TREND.adTo, brands: budBrandsOf(pick), plans: BUD.plans,
  spend: (b, d) => (((TREND.d[b] || {})[d]) || [])[T_I.spend] });

// Newer data behind the page (the backend's live updates): read again and drawn, on the page and on the Overview's card.
let BUD_NEWER_T = 0;
window.addEventListener('sellora-cache', e => {
  const n = e.detail && e.detail.name, here = TAB_NOW === 'budgets', spend = here && (n === 'ads' || n === 'matchAds');
  if (!spend && !(BUD_CACHES.includes(n) && BUD_C.st === 'ready')) return;
  if (here || TAB_NOW === 'trends') e.detail.handled = true;
  clearTimeout(BUD_NEWER_T);
  BUD_NEWER_T = setTimeout(async () => {
    if (spend) { T_NIGHT_RUN = 0; await budSpendLoad().catch(() => { /* said on the page */ }); }
    await budCampLoad(true);
    budRedraw();
  }, 900);
});
// Draw again whichever of the two is on screen.
function budRedraw() {
  if (BUD.ready && !$('paneBudgets').classList.contains('hide')) renderBudgets();
  if (!$('paneTrends').classList.contains('hide')) budCard();
}

/* ---------- opening the page ---------- */
const budQuery = () => ({ brand: BUD.brand !== 'ALL' ? BUD.brand : '', show: BUD.only, q: BUD.q,
  sort: BUD.sort.k !== 'share' || BUD.sort.d !== -1 ? BUD.sort.k + (BUD.sort.d > 0 ? '.up' : '') : '' });
// Read the address (reset: every key it does not hold goes back to its default, for Back and Forward inside the page).
function budFromHash(reset) {
  const h = adsKit(() => pkHashGet('budgets')) || {};
  if (reset || Object.keys(h).length) {
    BUD.brand = ['SP', 'CPC'].includes(h.brand) ? h.brand : 'ALL';
    BUD.only = ['out', 'cut'].includes(h.show) ? h.show : '';
    BUD.q = h.q || '';
    const s = /^(n|budget|day|share|hot)(\.up)?$/.exec(h.sort || '');
    BUD.sort = s ? { k: s[1], d: s[2] ? 1 : -1 } : { k: 'share', d: -1 };
  }
  if (adBrands().length === 1) BUD.brand = adBrands()[0];
  if ($('budBrand')) $('budBrand').value = BUD.brand;
  if ($('budQ')) $('budQ').value = BUD.q;
}
window.addEventListener('hashchange', () => {
  if (TAB_NOW !== 'budgets' || $('paneBudgets').classList.contains('hide') || String(location.hash || '').slice(1).split('?')[0] !== 'budgets') return;
  budFromHash(true);
  if (BUD.ready) renderBudgets();
});
async function ensureBudgets() {
  budFromHash(false);
  if (BUD.ready) renderBudgets();
  // what is not in yet, side by side, each ticked on the loading screen when it is
  let n = 0;
  const names = ['Ad spend, day by day', 'Your monthly plan', 'Campaign budgets'], in_ = [false, false, false];
  const show = () => { if (!BUD.ready) adsKit(() => adsLoadOn('budgets', { of: 3, n, steps: names.map((t, i) => ({ t, s: in_[i] ? 'done' : 'now' })) })); };
  show();
  await Promise.all([budSpendLoad().catch(e => { BUD.spendErr = String((e && e.message) || e); }), budPlanLoad(), budCampLoad()]
    .map((p, i) => p.then(() => { in_[i] = true; n++; show(); })));
  BUD.ready = true;
  adsKit(() => adsLoadOff('budgets'));
  renderBudgets();
}

/* ---------- drawing: the four boxes ---------- */
const BUD_ICON = {
  spent: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 15h2"/>',
  plan: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  expect: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M8 17l3-3 2 2 3-3"/>',
  out: '<rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 11v2M6 10v4"/>',
};
// The small line in a box: the values from left to right (Overview's own drawing: ads-charts.js spark).
function budLine(vals) {
  if (vals.length < 2) return '<span class="adx-spark"></span>';
  const hi = Math.max(...vals), lo = Math.min(0, ...vals), y = v => (hi > lo ? 29 - (v - lo) / (hi - lo) * 26 : 29);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${(i / (vals.length - 1) * 100).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="adx-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path class="adx-a" d="${d} L100,32 L0,32 Z"/><path d="${d}"/></svg>`;
}
const budPct = v => (v == null ? '—' : Math.round(v) + '%');
// What the count goes by, for the ⓘ of the box and of the Overview's card. C: budRows, or null.
const budRule = C => `Running Sponsored Products campaigns that used ${Math.round(budUse() * 100)}% or more of that day's own budget on both of the last two days${C && C.to ? ` (${adsDaysTxt(budShift(C.to, -1), C.to)})` : ''}.`
  + (C && C.cut ? ` ${staInt(C.cut)} more had their budget cut in the last ${BUD_CUT_DAYS} days: they are listed apart.` : '')
  + (C && C.few ? ` ${staInt(C.few)} ${C.few === 1 ? 'is' : 'are'} not known yet: the budget of one of the two days was not saved.` : '');
// No brand on screen has its last two days' budgets, so nothing can be said: "—", never 0. One of two: that one is named.
const budBlind = C => !Object.keys(C.src).some(b => C.src[b] && !C.wait.includes(b));
const budAvg = C => !Object.values(C.src).includes('night');       // no nightly save at all: Share used is the 7 days' average
const budOf = C => (budBlind(C) ? 'not known yet: it takes two nights of saved budgets' : `of ${staInt(C.running)} running campaigns`);
const budFew = C => (budBlind(C) || !C.few ? '' : C.wait.length ? `${C.wait.map(staBrandName).join(' and ')} not known yet` : `${staInt(C.few)} not known yet`);
// A campaign's cut in a few words: "was $50.00 on 21 Dec", or, cut before the budgets were saved, "spent $48.20 on 19 Dec".
const budCutTxt = r => (r.cut.v ? `was ${staMoney(r.cut.v)}` : `spent ${staMoney(r.cut.sp)}`) + (r.cut.day ? ` on ${tDayTxt(r.cut.day)}` : ' a day');
// The last two days, for the tip of a share: "23 Dec: $10.40 of $10.00, 24 Dec: …".
const budTwoTxt = r => r.two.map(([d, sp, own]) => `${tDayTxt(d)}: ${staMoney(sp)} of ${own ? staMoney(own) : 'a budget that was not saved'}`).join(', ');
function budBoxesHtml(M, C) {
  const both = BUD.brand === 'ALL' && budBrandsOf(BUD.brand).length > 1, bs = budBrandsOf(BUD.brand);
  const box = (k, name, tip, val, note, foot, o) => {
    const x = o || {}, tag = x.act ? 'button' : 'div';
    return `<${tag} class="adx-box${x.act ? '' : ' adx-static'}${x.on ? ' on' : ''} bud-${k}"${x.act ? ` type="button" ${x.act}` : ''}>`
      + `<span class="adx-l"><span class="adx-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${BUD_ICON[k]}</svg></span><span class="adx-lt">${name}</span><span class="adx-i" title="${budEsc(tip)}">i</span></span>`
      + `<span class="adx-v">${val}</span><span class="adx-note${x.tone ? ' is-' + x.tone : ''}">${note}</span>${foot}</${tag}>`;
  };
  const each = f => (both ? ' ' + bs.map(b => `${staBrandName(b)}: ${f(b)}.`).join(' ') : '');
  const days = M.last ? adsDaysTxt(M.first, M.last) : '';
  // --- spent ---
  const spent = box('spent', 'Spent this month', `Ad spend of every ad type, ${days || 'from the 1st'}: the Overview's own figure.${each(b => staMoney0(M.per[b].spent))}${M.late ? ` The first days of the month are missing: the ad figures start on ${tDayTxt(M.late)}.` : ''}`,
    `<b>${M.known ? staMoney0(M.spent) : '—'}</b>`, !M.known ? 'no ad figures yet' : days ? budEsc(days) : 'no finished day yet', budLine(M.days.map(x => x[1])));
  // --- the plan ---
  const set = bs.filter(b => M.plans[b]), old = set.filter(b => M.plans[b].from !== M.ym);
  const said = p => `${staMoney0(p.plan)}, typed ${p.by ? 'by ' + p.by.split('@')[0] + ' ' : ''}${p.at ? 'on ' + tDayTxt(tPtDay(p.at)) : ''}${p.from !== M.ym ? ` for ${budMon(p.from)}` : ''}`.replace(/ +/g, ' ').trim();
  const planTip = set.length ? 'What you plan to spend on ads this month. ' + set.map(b => `${staBrandName(b)}: ${said(M.plans[b])}.`).join(' ') : 'What you plan to spend on ads in the whole month, one figure for each brand.';
  const same = old.length ? ` <span class="adx-chip" title="No plan was typed for ${budMon(M.ym)}, so the last one goes on">${budMon(old.map(b => M.plans[b].from).sort()[0])}'s plan</span>` : '';
  const btn = t => `<button type="button" class="sta-btn sm bud-set" data-budedit="1">${t}</button>`;
  const plan = BUD.planErr && !BUD.planIn ? box('plan', 'Monthly plan', planTip, '<b>—</b>', `could not be read: ${budEsc(BUD.planErr)}`, '<span class="adx-spark"></span>')
    : M.plan == null ? box('plan', 'Monthly plan', planTip, btn('Set the plan'), 'Not set yet', '<span class="adx-spark"></span>')
    : box('plan', 'Monthly plan', planTip, `<b>${staMoney0(M.plan)}</b>${same}`,
      M.none.length ? `${staBrandName(set[0])} only. ${M.none.map(staBrandName).join(' and ')} not set yet` : `${budPct(M.use)} used, day ${M.done} of ${M.len}`,
      M.use == null ? '<span class="adx-spark"></span>' : `<span class="bud-bar" role="img" aria-label="${budPct(M.use)} of the plan is used, ${budPct(M.gone)} of the month is gone"><i class="${M.use > 100 ? 'is-bad' : M.use > M.gone + 5 ? 'is-warn' : ''}" style="width:${Math.min(100, M.use).toFixed(1)}%"></i>`
        + `<u style="left:${Math.min(100, M.gone).toFixed(1)}%" title="Today: ${budPct(M.gone)} of the month is gone"></u></span>`);
  // --- expected at the end of the month: what is spent, and the last 7 days' average for each day that is left ---
  let run = 0;
  const over = M.over != null && Math.abs(M.over) >= 1 ? M.over : null;
  const expect = box('expect', 'Expected month end', `What is spent so far, and ${staMoney0(M.day)} a day (the average of ${adsDaysTxt(M.dayFrom, M.dayTo) || 'the last 7 days'}) for the ${M.left} ${M.left === 1 ? 'day' : 'days'} left, today included.${each(b => staMoney0(M.per[b].expect))}`,
    `<b>${M.known ? staMoney0(M.expect) : '—'}</b>`, !M.known ? 'no ad figures yet' : over != null ? `${staMoney0(Math.abs(over))} ${over > 0 ? 'over' : 'under'} the plan` : M.over != null ? 'right on the plan' : `at ${staMoney0(M.day)} a day`,
    budLine(M.days.map(x => (run += x[1]))), { tone: over == null ? '' : over > 0 ? 'bad' : 'good' });
  // --- campaigns out of budget: a press shows only them ---
  const has = C && C.running > 0;
  const out = box('out', 'Out of budget', `${budRule(C)}${both && has ? each(b => (!C.src[b] ? 'no figures' : C.wait.includes(b) ? 'not known yet' : String(C.per[b].out))) : ''}${C && C.trend.length > 1 ? ' The line: campaigns that reached it on each day.' : ''}`,
    `<b${has && C.out ? ' class="ui-neg"' : ''}>${has && !budBlind(C) ? staInt(C.out) : '—'}</b>`, has ? [budOf(C), budFew(C)].filter(Boolean).join('. ') : 'no campaign figures yet', budLine(C ? C.trend.slice(-14).map(x => x[1]) : []),
    { act: `data-budshow="${BUD.only === 'out' ? '' : 'out'}" aria-pressed="${BUD.only === 'out'}"`, on: BUD.only === 'out' });
  return `<div class="adx-boxes">${spent}${plan}${expect}${out}</div>`;
}

/* ---------- drawing: the table ---------- */
// [key, heading, tip]; "Days at 90%" only once the nightly save holds a budget to count with.
const budCols = C => [['n', 'Campaign', 'Sort by name'], ['budget', 'Daily budget', 'The budget at Amazon now'], ['day', 'Spend a day', `The average of the last 7 days${C.from ? ': ' + adsDaysTxt(C.from, C.to) : ''}`],
  ['share', 'Share used', budAvg(C) ? 'Spend a day ÷ daily budget' : 'Of each day\'s own budget, on the last two days: the lower of the two']].concat(C.rows.some(r => r.of) ? [['hot', 'Days at 90%', 'Of the last 7 days whose budget was saved, how many reached 90% of it']] : []);
function budList(C) {
  const q = BUD.q.toLowerCase(), k = BUD.sort.k;
  const val = r => (k === 'n' ? r.n : k === 'hot' ? (r.of ? r.hot : null) : r[k]);
  return C.rows.filter(r => (!BUD.only || r[BUD.only]) && (!q || r.n.toLowerCase().includes(q) || r.cid.includes(q)))
    .sort((a, z) => pkSortCmp(val(a), val(z), BUD.sort.d) || (z.share || 0) - (a.share || 0) || pkSortCmp(a.n, z.n, 1));
}
function budRowHtml(r, hot, C) {
  const tone = r.out ? 'bad' : r.share >= 75 ? 'warn' : 'ok';
  return `<tr class="bud-row"><td class="sta-stick bud-name"><a class="camps-down" href="${budEsc(pkHref('camp', { cp: r.key }))}" title="Open ${budEsc(r.n)} on Campaigns">${budEsc(r.n)}</a>`
    + `<span class="bud-sub">${staBadge(staBrandName(r.b), 'brand-' + r.b)}${r.out ? staBadge('Out of budget', 'bad') : r.cut ? `${staBadge('Budget cut', '')}<small>${budCutTxt(r)}</small>` : r.up ? staBadge('Budget raised', '') : r.few && !C.wait.includes(r.b) ? staBadge('Not known yet', '') : ''}</span></td>`
    + `<td class="num">${r.budget == null ? '—' : staMoney(r.budget)}</td><td class="num">${staMoney(r.day)}</td>`
    + `<td class="bud-share"${r.two.length ? ` title="${budEsc(budTwoTxt(r))}"` : ''}><span class="bud-use"><span class="bud-bar" aria-hidden="true"><i class="is-${tone}" style="width:${Math.min(100, r.share || 0).toFixed(1)}%"></i></span><b class="is-${tone}">${budPct(r.share)}</b></span></td>`
    + (hot ? `<td class="num">${r.of ? `<b>${r.hot}</b> of ${r.of}` : '—'}</td>` : '') + '</tr>';
}
function budTableHtml(C, list, pg) {
  const cols = budCols(C), hot = cols.length > 4;
  const th = ([k, t, tip]) => {
    const on = BUD.sort.k === k;
    return `<th class="${k === 'n' ? 'sta-stick bud-name' : k === 'share' ? 'bud-share' : 'num'} camps-sort${on ? ' on' : ''}" aria-sort="${on ? (BUD.sort.d > 0 ? 'ascending' : 'descending') : 'none'}" title="${budEsc(tip)}">`
      + `<button type="button" class="camps-sortbtn" data-budsort="${k}">${t}${on ? (BUD.sort.d > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
  };
  const none = BUD.q ? pkEmpty(`No campaign matches "${BUD.q}".`, '<button type="button" class="sta-btn sm" data-budclear="1">Show all campaigns</button>')
    : BUD.only ? pkEmpty(BUD.only === 'cut' ? `No budget was cut in the last ${BUD_CUT_DAYS} days.` : budBlind(C) ? 'Not known yet: it takes two nights of saved budgets.' : 'No campaign is out of budget.', '<button type="button" class="sta-btn sm" data-budclear="1">Show all campaigns</button>') : pkEmpty('No running campaign.');
  return `<thead><tr>${cols.map(th).join('')}</tr></thead><tbody>${list.slice(pg.from, pg.to).map(r => budRowHtml(r, hot, C)).join('') || `<tr><td colspan="${cols.length}">${none}</td></tr>`}</tbody>`;
}

/* ---------- drawing: the page ---------- */
function renderBudgets() {
  if (!$('paneBudgets') || adsLeft('budgets')) return;
  const pick = BUD.brand;
  if ($('budBrand')) $('budBrand').value = pick;
  adsKit(() => adsAsOfPaint('budAsOf', budBrandsOf(pick), pick));
  const M = budMonthOf(pick), C = BUD_C.st === 'ready' ? budRows(pick) : null;
  // what could not be read, one short line each (nothing else is ever written here)
  const bad = [M.known ? '' : `The ad spend could not be read${BUD.spendErr ? ': ' + BUD.spendErr : ''}.`,
    M.known && BUD.spendErr ? `The newest ad spend could not be read: ${BUD.spendErr}.` : '',
    C && C.miss.length && C.running ? `No campaign figures yet for ${C.miss.map(staBrandName).join(' and ')}.` : ''].filter(Boolean);
  $('budMsg').innerHTML = bad.map(t => `<span class="sta-bad">${budEsc(t)}</span>`).join('');
  $('budBoxes').innerHTML = budBoxesHtml(M, C);
  const seg = $('budShow');
  if (seg) seg.innerHTML = [['', 'All running'], ['out', 'Out of budget'], ['cut', `Budget cut${C && C.cut ? ' ' + staInt(C.cut) : ''}`]].map(([k, t]) => `<button type="button" class="segbtn${BUD.only === k ? ' on' : ''}" data-budshow="${k}" aria-pressed="${BUD.only === k}">${t}</button>`).join('');
  if (!C || !C.rows.length) {
    $('budTable').innerHTML = `<tbody><tr><td>${BUD_C.st === 'failed' ? pkError(BUD_C.err, 'data-budretry="1"')
      : pkEmpty('No campaign budgets in Sellora yet. They come with the nightly ad reports.')}</td></tr></tbody>`;
    $('budTablePg').innerHTML = '';
  } else {
    const list = budList(C), pg = adsPage('budTable', list.length, [pick, BUD.only, BUD.q, BUD.sort]);
    $('budTable').innerHTML = budTableHtml(C, list, pg);
    adsPager('budTable', list.length, 'campaigns', renderBudgets);
  }
  adsKit(() => pkHashSet('budgets', budQuery()));
}

/* ---------- the monthly plan: typed here ---------- */
// The boxes: this month and the next one, one box a brand. A month with no figure of its own shows the one it goes on with, in grey.
function budEditDraw() {
  const el = $('budEdit');
  el.classList.toggle('hide', !BUD.edit);
  if (!BUD.edit) { el.innerHTML = ''; return; }
  const bs = budBrandsOf('ALL'), now = budYm(sdToday()), months = [now, budYmShift(now, 1)];
  const cell = (ym, b) => {
    const own = (((BUD.plans[b] || {}).months || {})[ym] || {}).plan, on = budPlanOf(BUD.plans[b], ym);
    return `<label class="bud-in"><span class="bud-inl">${staBrandName(b)}</span><span class="bud-inb"><i aria-hidden="true">$</i><input type="text" inputmode="decimal" autocomplete="off" data-budin="${b}|${ym}" value="${own > 0 ? staInt(own) : ''}"`
      + ` placeholder="${on ? staInt(on.plan) : 'not set'}" aria-label="${staBrandName(b)}, plan for ${budMon(ym)} ${ym.slice(0, 4)}, in dollars"></span></label>`;
  };
  el.innerHTML = '<form class="bud-form" novalidate><b class="ui-card-title">Monthly plan</b>'
    + months.map(ym => `<div class="bud-m"><b>${budMon(ym)} ${ym.slice(0, 4)}</b>${bs.map(b => cell(ym, b)).join('')}</div>`).join('')
    + '<div class="bud-acts"><button type="submit" class="bud-save">Save</button><button type="button" class="ghost" data-budcancel="1">Cancel</button><span class="bud-emsg" role="status"></span></div></form>';
  const first = el.querySelector('input');
  if (first) first.focus({ preventScroll: true });
}
const budEditMsg = (t, bad) => { const m = $('budEdit').querySelector('.bud-emsg'); if (m) { m.textContent = t; m.classList.toggle('is-bad', !!bad); } };
// One brand's document: read again first, so that a month typed on another computer a moment ago stays; only the months that changed are written.
async function budPlanWrite(b, put) {
  const ref = doc(db, 'adsSettings', 'budget_' + b), s = await getDoc(ref);
  const out = budPlanPut(s.exists() ? s.data() : null, put, String((ME && ME.email) || ''), Date.now());
  await setDoc(ref, JSON.parse(JSON.stringify(out)));
  BUD.plans[b] = out;
}
async function budPlanSave() {
  const put = {};
  let bad = null;
  $('budEdit').querySelectorAll('[data-budin]').forEach(i => {
    const [b, ym] = i.dataset.budin.split('|'), v = budNum(i.value), was = (((BUD.plans[b] || {}).months || {})[ym] || {}).plan || null;
    if (Number.isNaN(v)) { bad = bad || i; return; }
    // a box nobody changed is left alone (what it shows has no cents)
    if (v !== was && !(was && v === Math.round(was))) (put[b] = put[b] || {})[ym] = v;
  });
  if (bad) { budEditMsg('Type an amount in dollars, like 30000.', true); bad.focus(); return; }
  if (Object.keys(put).length) {
    const btn = $('budEdit').querySelector('.bud-save');
    btn.disabled = true;
    budEditMsg('Saving…');
    try { for (const b of Object.keys(put)) await budPlanWrite(b, put[b]); } catch (e) {
      btn.disabled = false;
      budEditMsg(saveErrWords(e), true);
      renderBudgets();            // a brand saved before the other one failed shows already
      return;
    }
    BUD.planIn = true;
    BUD.planErr = '';
    adsKit(() => pkMsg('The monthly plan is saved.'));
  }
  BUD.edit = false;
  budEditDraw();
  renderBudgets();
}

/* ---------- the Overview's card ---------- */
// Drawn with every drawing of the Overview (placement.js renderTrends). The reads start when the Overview has what it shows.
let BUD_CARD_ASKED = false;
if (typeof ADS_PARTS !== 'undefined') ADS_PARTS.trends.push('tOob');   // emptied with the Overview when it is left (ads/ads-leave.js)
function budCard() {
  const el = $('tOob');
  if (!el) return;
  if (!TAB_OK('budgets') || BUD_C.st === 'failed') { el.classList.add('hide'); el.innerHTML = ''; return; }
  const pick = $('tBrand').value || 'ALL', C = BUD_C.st === 'ready' ? budRows(pick) : null;
  if (C && !C.running) { el.classList.add('hide'); el.innerHTML = ''; return; }   // no campaign figures yet: no card
  el.classList.remove('hide');
  if ((!C || Date.now() - BUD_C.at > BUD_KEEP_MS) && !BUD_CARD_ASKED) {
    BUD_CARD_ASKED = true;
    adsSettled().then(() => budCampLoad()).then(() => { BUD_CARD_ASKED = false; if (!$('paneTrends').classList.contains('hide') && !adsLeft('trends')) budCard(); });
  }
  const to = o => budEsc(pkHref('budgets', Object.assign({ brand: pick !== 'ALL' ? pick : '' }, o)));
  const top = C ? C.rows.filter(r => r.out).sort((a, z) => z.share - a.share) : [];
  // a long name is cut in the middle, not at its end: that is where campaigns that begin alike differ
  const three = top.slice(0, 3), ends = budEnds(three.map(r => r.n));
  el.innerHTML = `<span class="adx-l"><span class="adx-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${BUD_ICON.out}</svg></span>Out of budget<span class="adx-i" title="${budEsc(budRule(C))}">i</span></span>`
    + (C ? `<b class="bud-n${C.out ? ' is-bad' : ''}">${budBlind(C) ? '—' : staInt(C.out)}</b><span class="bud-of">${budOf(C)}</span>` : '<b class="bud-n"><span class="adh-skel adh-skel-w"></span></b>')
    + `<span class="bud-top">${three.map((r, i) => `<a class="adt-sk-chip" href="${to({ show: 'out', q: r.n })}" title="${budEsc(r.n)}. ${budEsc(budTwoTxt(r))}"><span class="bud-nm">${ends[i].map(t => `<i>${budEsc(t)}</i>`).join('')}</span><b>${budPct(r.share)}</b></a>`).join('')}`
    + (C && C.cut ? `<a class="adt-sk-chip bud-cut" href="${to({ show: 'cut' })}" title="Their budget was lowered in the last ${BUD_CUT_DAYS} days, so they are not counted as out of budget"><span>Budget just cut</span><b>${staInt(C.cut)}</b></a>` : '')
    + (C && budFew(C) ? `<span class="bud-few">${budFew(C)}</span>` : '') + '</span>'
    + (C ? `<a class="adt-sk-see" href="${to(C.out ? { show: 'out' } : {})}">${C.out ? 'See all' : 'Open Budgets'}</a>` : '');
}

/* ---------- the Excel file: every campaign of the filters on screen ---------- */
function budXlSpec() {
  if (!BUD.ready) return null;
  const M = budMonthOf(BUD.brand), C = BUD_C.st === 'ready' ? budRows(BUD.brand) : null, bs = budBrandsOf(BUD.brand), r1 = v => (v == null ? null : Math.round(v * 10) / 10);
  const camps = pkSheet('Campaigns', [['Brand', 'text', r => staBrandName(r.b)], ['Campaign', 'text', r => r.n], ['Daily budget', 'money', r => r.budget], ['Spend a day', 'money', r => r.day],
    ['Share used', 'pct', r => r1(r.share)], ['Out of budget', 'text', r => (r.out ? 'Yes' : r.few ? 'Not known yet' : 'No')], ['Budget cut', 'text', r => (r.cut ? budCutTxt(r) : '')], ['Days at 90%', 'int', r => (r.of ? r.hot : null)], ['Days with a saved budget', 'int', r => (r.of ? r.of : null)]], C ? budList(C) : []);
  const month = pkSheet('Month', [['Brand', 'text', b => staBrandName(b)], ['Spent this month', 'money', b => M.per[b].spent], ['Monthly plan', 'money', b => (M.plans[b] ? M.plans[b].plan : null)], ['Expected at month end', 'money', b => M.per[b].expect]], bs);
  return { page: 'Budgets', brand: BUD.brand === 'ALL' ? 'Both brands' : staBrandName(BUD.brand), from: M.first, to: M.last || M.first,
    winNote: C && C.from ? `spend a day: the average of ${adsDaysTxt(C.from, C.to)}${budAvg(C) ? '' : `; share used: the lower of ${adsDaysTxt(budShift(C.to, -1), C.to)}, each day against its own budget`}` : '', sources: [['ad spend', TREND.adAt || TREND.at || ''], ['Amazon\'s record (adEntities)', (BUD_C.ent || {}).at || '']],
    filters: [['Campaigns', BUD.only === 'cut' ? 'Budget cut' : BUD.only ? 'Out of budget' : 'All running'], ['Search', BUD.q]],
    totals: [['Spent this month', M.spent, 'money'], ['Monthly plan', M.plan, 'money'], ['Expected at month end', M.expect, 'money'], ['Out of budget', C && !budBlind(C) ? C.out : null, 'int']],
    note: 'Spent this month: every ad type. The campaigns: Sponsored Products.', sheets: [camps, month] };
}
adsKit(() => pkExportReg('budgets', budXlSpec));

/* ---------- the page's controls: once ---------- */
(() => {
  const pane = $('paneBudgets');
  if (!pane) return;
  $('budBrand').addEventListener('change', e => { BUD.brand = e.target.value; renderBudgets(); });
  let qT = 0;
  $('budQ').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { BUD.q = e.target.value.trim(); renderBudgets(); }, 180); });
  const edit = on => { BUD.edit = on; budEditDraw(); };
  // (the bar's own button and segment: the layout moves them, with their handlers)
  $('budPlanBtn').addEventListener('click', () => edit(!BUD.edit));
  $('budShow').addEventListener('click', e => { const s = e.target.closest('[data-budshow]'); if (s) { BUD.only = s.dataset.budshow; renderBudgets(); } });
  pane.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t || t.closest('#budShow') || t.closest('#budPlanBtn')) return;
    if (t.closest('[data-budedit]')) { edit(true); return; }
    if (t.closest('[data-budcancel]')) { edit(false); return; }
    const s = t.closest('[data-budshow]');
    if (s) { BUD.only = s.dataset.budshow; renderBudgets(); return; }
    const o = t.closest('[data-budsort]');
    if (o) { const k = o.dataset.budsort; BUD.sort = BUD.sort.k === k ? { k, d: -BUD.sort.d } : { k, d: k === 'n' ? 1 : -1 }; renderBudgets(); return; }
    if (t.closest('[data-budclear]')) { BUD.q = ''; BUD.only = ''; $('budQ').value = ''; renderBudgets(); return; }
    if (t.closest('[data-budretry]')) { BUD_C.st = 'idle'; ensureBudgets(); }
  });
  pane.addEventListener('input', e => { if (e.target.matches('[data-budin]')) budEditMsg(''); });       // what was wrong is being put right
  pane.addEventListener('submit', e => { if (e.target.closest('.bud-form')) { e.preventDefault(); budPlanSave(); } });
  pane.addEventListener('keydown', e => { if (e.key === 'Escape' && BUD.edit && e.target.closest('#budEdit')) { e.stopPropagation(); edit(false); } });
  applyBrandPicker('budBrand');
  adsKit(() => pkLayoutPaint(pane));
})();
