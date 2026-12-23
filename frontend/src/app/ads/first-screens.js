/* ================= ADS · FIRST SCREENS (23 Dec 2026, PR 18 of the Advertising plan) =================
 * Each page answers one question before anything is scrolled or opened: its title, one row (boxes or tabs) and one list or chart.
 * Everything else a page held stays on it, one step further in, in a FOLD: a line with its name and a few words, opened by a click.
 *   N-Gram Analysis   opens on Burning Money; Small search terms under the table
 *   Placement         opens on the placements that need a bid change (tabs: Needs a change, Lower, Raise, Wait, All); the boxes, the
 *                     chart and the two nightly tables are folds
 *   Dayparting        best hour, slowest hour, and the hours of the day; the week by the hour and the sales calendar are folds
 *   Inventory Guard   one list, open: out of stock, else low stock, else back in stock; the other lists, the next 14 days and every
 *                     product are folds
 *   Deal Calendar     the next 6 weeks, products with a plan first; the counts are a fold
 *   Live vs Last Year ahead or behind in one line, the same boxes, long money short ("$1.33M"); the table and the trend are folds
 *   PPC History       the list of changes first; results and counts under it
 * No figure is worked out differently: the pages' own functions draw their own parts, here is only where they stand.
 *
 * A FOLD is a <details class="af-fold" data-fold="name">, in index.html or drawn by its page (afFold). What a person opens stays open for
 * them in this browser (localStorage sellora.folds), page after page and day after day; nothing is saved anywhere else.
 * The look: runtime/ppc-layout.css, 19. Main functions: afFold, afBestHours, afHourTxt. */

const AF_KEY = 'sellora.folds';
const AF_OPEN = new Set((() => { try { const v = JSON.parse(localStorage.getItem(AF_KEY) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch (e) { return []; } })());
// One fold, for the pages that draw themselves. hint: a few words beside its name (what is in it, or its count).
const afFold = (id, title, hint, inner) => (inner ? `<details class="af-fold" data-fold="${id}"${AF_OPEN.has(id) ? ' open' : ''}><summary><b>${title}</b>${hint ? `<small>${hint}</small>` : ''}</summary><div class="af-in">${inner}</div></details>` : '');
// A fold opened or closed: kept for this browser. Charts in it were drawn while it was shut: they measure themselves again.
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (!d || !d.matches || !d.matches('details[data-fold]')) return;
    const id = d.dataset.fold;
    if (AF_OPEN.has(id) === d.open) return;
    if (d.open) AF_OPEN.add(id); else AF_OPEN.delete(id);
    try { localStorage.setItem(AF_KEY, JSON.stringify([...AF_OPEN])); } catch (x) { /* this visit only */ }
    if (d.open) window.dispatchEvent(new Event('resize'));
  }, true);
  // the folds that stand in index.html
  if (document.querySelectorAll) document.querySelectorAll('details[data-fold]').forEach(d => { if (AF_OPEN.has(d.dataset.fold)) d.open = true; });
}

/* ---------- the hours of a day (Dayparting) ---------- */
// "8 to 9 PM", "11 PM to 12 AM": one hour, in words.
const afHourTxt = h => {
  const n = x => (x % 12 || 12), half = x => (x % 24 < 12 ? 'AM' : 'PM');
  return half(h) === half(h + 1) ? `${n(h)} to ${n(h + 1)} ${half(h)}` : `${n(h)} ${half(h)} to ${n(h + 1)} ${half(h + 1)}`;
};
// The highest and the lowest of 24 figures (the earlier hour when two are equal); null when no hour has any.
function afBestHours(hours) {
  const v = (hours || []).map(x => Number(x) || 0);
  if (!v.some(x => x > 0)) return null;
  let best = 0, slow = 0;
  v.forEach((x, h) => { if (x > v[best]) best = h; if (x < v[slow]) slow = h; });
  return best === slow ? null : { best, slow };
}
// A small average: "57", "3.4" (one decimal under 10), "$1,914".
const afAvg = (v, money) => (money ? '$' : '') + (v >= 10 || v === 0 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en-US');
