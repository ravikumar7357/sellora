/* ================= ADS · SMALL SEARCH TERMS, BY WORD (23 Dec 2026, step 9 of the Advertising plan) =================
 * Word patterns (N-Gram), the card "Small search terms" (ngSmall). A search term with under 3 clicks and no order says nothing on its
 * own, and Amazon's reports hold more than a hundred thousand of them: together, close to half of the ad spend. Grouped by the words
 * they share they can be acted on. The card gives their money, their share of the ad spend, and the words that took the most; a word
 * opens its pattern in the table under it, where the choice to negate or lower bids is made as for any other pattern.
 * The backend keeps these terms as a total and as words only (dec.ts: a word shared by 5 terms and $5 or more), never one by one.
 * Read from the same report as the page's table, so nothing more is asked for. A product, campaign or stock filter cannot split them:
 * the card then says so. The sums: crdSmall (ads/cards-calc.js). Main functions: smtDraw (called by renderNg), smtOpen. */

const SMT_MAX = 12;
if (typeof ADS_PARTS !== 'undefined') ADS_PARTS.ngram.push('ngSmall');   // emptied with the page when it is left (ads/ads-leave.js)

// M: the page's model, X: its patterns (ngBuild), f: its filters.
function smtDraw(M, X, f) {
  const el = $('ngSmall');
  if (!el) return;
  const brands = f.brand === 'ALL' ? M.brands : [f.brand], tot = adsBrandTotals(M);
  // only words that have a pattern in the table: one starting or ending with "for" or "and" has none
  const has = new Set(X.rows.map(g => g.key));
  const sets = brands.map(b => {
    const p = staTermsOf(b, M.win) || {};
    return { brand: b, n: p.dropped, sp: p.dropSpend, ad: (tot[b] || {}).sp, grams: (p.grams || []).filter(g => has.has('w:' + b + '|' + g[0])) };
  });
  const S = crdSmall(sets, SMT_MAX), V = X.V || staView(M);
  el.classList.toggle('hide', !(S.sp >= 1));
  if (!(S.sp >= 1)) { el.innerHTML = ''; return; }
  const share = S.ad > 0 ? Math.min(100, S.sp / S.ad * 100) : null, max = S.words.reduce((m, w) => Math.max(m, w.sp), 0);
  const head = `<div class="smt-h"><div><b class="smt-t">Small search terms</b><small>under 3 clicks and no order each${share == null ? '' : ', together ' + Math.round(share) + '% of ad spend'}</small></div>
    <div class="smt-n"><b>${staMoney0(S.sp)}</b><small>${staInt(S.n)} terms</small></div></div>`;
  const row = w => `<li><button type="button" class="smt-w" data-smt="${staEsc(w.brand)}" data-g="${staEsc(w.g)}" title="Show “${staEsc(w.g)}” in the table"><span class="smt-g">${staEsc(w.g)}${
    brands.length > 1 ? `<i class="smt-br">${staEsc(staBrandName(w.brand))}</i>` : ''}</span><span class="smt-bar" aria-hidden="true"><i style="width:${(w.sp / max * 100).toFixed(1)}%"></i></span><b>${staMoney0(w.sp)}</b><small>${staInt(w.n)} terms</small></button></li>`;
  el.innerHTML = head + (V.on ? '<p class="smt-none">The words are not shown while a product, campaign or stock filter is on: these terms cannot be split by it.</p>'
    : S.words.length ? `<ol class="smt-l" aria-label="Words that took the most money in small search terms">${S.words.map(row).join('')}</ol>`
    : '<p class="smt-none">Their words are kept for the 30 days with final figures only. Pick that window to see them.</p>');
}
// A word: its pattern alone in the table, whatever its class.
function smtOpen(brand, gram) {
  if ([...$('ngBrand').options].some(o => o.value === brand)) $('ngBrand').value = brand;
  $('ngFilter').value = gram;
  NGS.size = Math.min(3, gram.split(' ').length);
  ngSetCls('');
  NGS.prot = false;
  ['ngMinI', 'ngAcosLo', 'ngAcosHi'].forEach(id => { $(id).value = ''; });
  NGS.pg = 0;
  renderNg();
  const t = $('ngTable').closest('.sta-tcard');
  if (t) t.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
$('ngSmall').addEventListener('click', e => { const b = e.target.closest('[data-smt]'); if (b) smtOpen(b.dataset.smt, b.dataset.g); });
