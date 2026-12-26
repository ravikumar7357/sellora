/* ================= ADS · WHAT WAS CHANGED AT AMAZON, ON PPC HISTORY (26 Dec 2026) =================
 * PPC History shows every change made from Sellora. With Amazon's own record of changes beside it, it also shows what was changed in
 * Amazon's own screens: bids, budgets, placements, negatives, new keywords, what was paused or switched on. Matching the two records, so
 * that one change is one row: ads/amz-changes-calc.js.
 * It reads one cache, adChanges (the backend's nightly job `changes`), asked for once PPC History has its own changes, so the page draws as
 * soon as before. UNTIL THE BACKEND HAS SAVED IT, NOTHING HERE SHOWS: not a word, a filter or a row of the page is different.
 * What it cannot say, the page says: Amazon does not tell who made a change, and only Sponsored Products is read.
 * Main functions: achLoad, achAll (ppchAll, ads/ppc-history.js), achOn, achSay, achMore, achSource. */

const ACHS = { st: 'idle', at: 0, got: 0, d: null, err: {}, p: null, key: '', out: null };
const ACH_KEEP_MS = 30 * 60000;
const ACH_LIST = 300;                                      // words listed under an opened row of many
// The page's own lists learn Amazon's words when its record is there (and only then).
const ACH_VERBS = { 'made-at-amazon': 'Made at Amazon', 'in-amazon-history': 'In Amazon\'s change history' };
const ACH_KINDS = [['budget', 'Budget', 'review'], ['state', 'Enabled or archived', 'pause'], ['camp', 'Campaign set-up', 'exact']];
const ACH_HOW = ['Changes made in the Amazon Ads console itself are not in this record.',
  'Changes made in Amazon\'s own screens come from Amazon\'s record, read once a night: Sponsored Products only, and Amazon does not say who made them. A change sent from Sellora that is also in Amazon\'s record shows once, with both in its steps.'];
const achOn = () => !!ACHS.d;

/* ---------- reading ---------- */
function achLoad(again) {
  if (!again && ((ACHS.st === 'ready' && Date.now() - ACHS.at < ACH_KEEP_MS) || (ACHS.st === 'none' && Date.now() - ACHS.at < 60000))) return Promise.resolve();
  return ACHS.p || (ACHS.p = baCall({ cache: 'adChanges' }).then(r => {
    const c = (r && r.data) || {};
    if (c.d && Object.keys(c.d).some(b => ((c.d[b] || {}).e || []).length || (c.d[b] || {}).till)) { ACHS.d = c.d; ACHS.err = c.err || {}; ACHS.got++; achWords(); }
    ACHS.st = ACHS.d ? 'ready' : 'none';
  }, () => { if (ACHS.st !== 'ready') ACHS.st = 'none'; })                    // not written yet, or not to be read now: the page stays as it was
    .then(() => { ACHS.at = Date.now(); ACHS.p = null; if (ACHS.d) renderPpch(); }));
}
window.addEventListener('sellora-cache', e => {
  if (!e.detail || e.detail.name !== 'adChanges' || TAB_NOW !== 'ppch') return;
  e.detail.handled = true;
  achLoad(true);
});
function achWords() {
  const add = (id, k, t) => { const el = $(id); if (el) el.insertAdjacentHTML('beforeend', `<option value="${k}">${staEsc(t)}</option>`); };
  Object.keys(ACH_VERBS).forEach(k => { if (!PPCH_VERB[k]) { PPCH_VERB[k] = ACH_VERBS[k]; PPCH_DOT[k] = 'ok'; add('ppchFAct', k, ACH_VERBS[k]); } });
  ACH_KINDS.forEach(x => { if (!PPCH_KINDS.some(y => y[0] === x[0])) { PPCH_KINDS.push(x); add('ppchFKind', x[0], x[1]); } });
  if (typeof PK_PAGES !== 'undefined' && PK_PAGES.ppch) PK_PAGES.ppch.how = PK_PAGES.ppch.how.replace(...ACH_HOW);
}

/* ---------- the list ---------- */
/** Sellora's changes of the range, and Amazon's own laid beside them. The same list again until something in it changed. */
function achAll(own) {
  if (PPCH.at) achLoad();
  if (!ACHS.d) return own;
  // older than the range: they explain a change of Amazon's, and show only when that was made inside it
  const old = new Map(PPCH.older.concat(ST_RL.where === PPCH.where ? ST_RL.items : []).filter(Boolean).map(x => [x.id, x]));
  own.forEach(x => old.delete(x.id));
  const more = [...old.values()];
  const key = [ACHS.got, PPCH.at, PPCH.from].concat(own.concat(more).map(x => [x.id, x.status, x.up || 0, (x.trail || []).length].join())).join('|');
  if (ACHS.key !== key) { ACHS.key = key; ACHS.out = achJoin({ own, more, packs: ACHS.d, from: PPCH.from, now: Date.now(), trailOf: ppchTrailOf }); }
  return ACHS.out.items;
}

/* ---------- what the page says ---------- */
/** Once the page is drawn: its line and its counts take in Amazon's changes. pick: the brand picked, or 'ALL'. Without Amazon's record the
 *  page keeps its own words, whatever they are. */
function achSay(pick) {
  if (!ACHS.d) return;
  const say = (id, pairs) => { const el = $(id); if (el) el.innerHTML = pairs.reduce((h, [a, b]) => h.replace(a, () => b), el.innerHTML); };
  say('ppchMsg', [['Sellora\'s record ·', 'Sellora\'s record and Amazon\'s ·'], [/<span><span class="sta-dash">Changes made in the Amazon Ads console[^<]*<\/span><\/span>$/, `<span>${achLine(pick)}</span>`]]);
  say('ppchSum', [['Changes made from Sellora in this range', 'Changes made from Sellora and at Amazon in this range']]);
}
function achLine(pick) {
  const bs = Object.keys(ACHS.d).filter(b => pick === 'ALL' || b === pick), P = b => ACHS.d[b] || {}, till = bs.map(b => P(b).till || 0).filter(Boolean), low = Math.max(0, ...bs.map(b => P(b).low || 0));
  const n = ACHS.out ? ACHS.out.items.filter(x => x.amz && (pick === 'ALL' || x.brand === pick)).length : 0;
  const out = [`<b>${staInt(n)}</b> made at Amazon${till.length ? `, its record as of <b>${staEsc(ppchWhen(Math.min(...till) * 1000))}</b>` : ''}${low * 1000 > PPCH.from + 864e5 ? `, back to ${staEsc(staDay(low * 1000))}` : ''}. Sponsored Products only; Amazon does not say who made them.`];
  bs.forEach(b => {
    const p = P(b), name = staEsc(staBrandName(b));
    if (ACHS.err[b]) out.push(`<span class="sta-bad" title="${staEsc(ACHS.err[b])}">${name}: Amazon's changes could not all be read last night, so some may be missing until the next one</span>`);
    else if (!p.till) out.push(`${name}: Amazon's changes are being read for the first time`);
  });
  return out.join(' ');
}
// The export's line on where Amazon's rows come from.
const achSource = () => (ACHS.d ? [['Amazon\'s own record of changes', Object.keys(ACHS.d).filter(b => ACHS.d[b].till).map(b => `${staBrandName(b)} as of ${ppchStamp(ACHS.d[b].till * 1000)}`).join(' · ') + ' · Sponsored Products']] : []);
// Under an opened row made at Amazon: the change in full (the table's columns are narrow), and every word of a row of many.
function achMore(m) {
  const x = m.x;
  if (!x.amz) return '';
  const l = x.amz.all, n = l.length - ACH_LIST, at = [x.cn || 'Campaign ' + x.cid, x.agn].filter(Boolean), what = [at.includes(m.label) ? '' : m.label, x.what === x.amz.name ? '' : x.what].filter(Boolean).join(', ');
  return `<div class="rsl-more"><p><b>${staEsc(x.amz.name)}</b>${l.length ? `, ${staInt(l.length)} together, in ${staEsc(at.join(' · '))}: ${staEsc(l.slice(0, ACH_LIST).join(', '))}${n > 0 ? ` and ${staInt(n)} more (the export has them)` : ''}`
    : `${what ? ': ' + staEsc(what) : ''}, in ${staEsc(at.join(' · '))}`}</p></div>`;
}
