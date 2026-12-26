/* ================= ADS · AMAZON'S AD IDS: one product ad in the bulk file (26 Dec 2026, Vishesh) =================
 * Amazon's bulk sheet pauses or turns on ONE product ad only by its Ad ID. The backend's job `adids` lists them once a day into the cache adIds (backend/src/modules/ads/timers/ad-ids.ts):
 *   { at, d: { SP: { at, ad: [[Ad ID, ad group, campaign, SKU, 'E' on | 'P' paused], …] }, CPC: … } }
 * WHILE THAT IS OFF (no cache, a brand missing, or a list older than AID_MAX_H hours) every page is as it was: aidOf answers null, and the words are those of before.
 * NOTHING IS GUESSED: an ad is found by its brand, campaign, ad group and SKU, all four, and only when exactly one is. Otherwise it stays out of the file, with why.
 * The Ad ID is written into the change when it is made (stock.adId; stock.noId: why there is none), so the file, the same file again and its undo say the same ad whatever is read
 * later. One made without it does not get it afterwards: what it was suggested for (no stock) may be over by then. It is added anew from Today or Inventory Guard.
 * Used by ads/inv-guard.js (igItem, igBulkRow), ads/today.js (tdyOos) and through them the review list. Read only by those two pages, beside what they read already.
 * Main functions: aidLoad, aidOf, aidPut, aidWhyNot. */

const AID = { d: null, at: 0, p: null, ix: {} };
const AID_MAX_H = 72;                  // hours: three mornings missed, and the pages are as if it were off
const AID_KEEP_MS = 6 * 3600000;       // read again after this, while a page stays open
const AID_OFF = 'A product ad needs its Ad ID in Amazon\'s bulk sheet, which Sellora\'s record does not hold yet: Apply, or pause it in Campaign Manager.';

/** Reads the list, once a visit. Never fails: not there or not to be read now is the same as off. */
function aidLoad(again) {
  if (!again && Date.now() - AID.at < (AID.d ? AID_KEEP_MS : 60000)) return Promise.resolve();
  return AID.p || (AID.p = Promise.resolve().then(() => baCall({ cache: 'adIds' })).then(r => { const d = r && r.data && r.data.d; if (d) { AID.d = d; AID.ix = {}; } }, () => { /* off */ })
    .then(() => { AID.at = Date.now(); AID.p = null; }));
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('sellora-cache', e => { if (e.detail && e.detail.name === 'adIds' && AID.at) { e.detail.handled = true; aidLoad(true); } });
}
// A brand's list, when there is one that is new enough.
function aidPack(b) {
  const p = (AID.d || {})[b], t = p && Array.isArray(p.ad) ? staReadMs(p.at) : 0;
  return t && Date.now() - t < AID_MAX_H * 3600000 ? p : null;
}
const aidKey = (cid, ag, sku) => [cid, ag, sku].map(v => String(v == null ? '' : v)).join('\n');
function aidIndex(b, p) {
  if (!AID.ix[b] || AID.ix[b].p !== p) {
    const m = new Map();
    p.ad.forEach(r => { const k = aidKey(r[2], r[1], r[3]); (m.get(k) || m.set(k, []).get(k)).push(r); });
    AID.ix[b] = { p, m };
  }
  return AID.ix[b].m;
}
/** The one product ad a change means. act: pause-ad | enable-ad. → { id } · { no: why not } · null: no list, all as before. */
function aidOf(b, cid, ag, sku, act) {
  const p = aidPack(b);
  if (!p) return null;
  const l = (cid && ag && sku && aidIndex(b, p).get(aidKey(cid, ag, sku))) || [];
  if (!l.length) return { no: 'Its Ad ID is not in Amazon\'s list: change it in Campaign Manager' };
  if (l.length > 1) return { no: 'Amazon lists this SKU more than once in its ad group: change it in Campaign Manager' };
  const [id, , , , st] = l[0];
  if (!/^\d+$/.test(id)) return { no: 'Its Ad ID does not read as a number: change it in Campaign Manager' };
  // the list was read after the ads' on/off letters, and says that it is done already
  if (st === (act === 'pause-ad' ? 'P' : 'E') && staReadMs(p.at) > (staReadMs((pkAgPack(b) || {}).stAt || ST.at) || 0)) return { no: act === 'pause-ad' ? 'Paused at Amazon since' : 'Turned on at Amazon since' };
  return { id: String(id) };
}
/** Writes it into a change of a product ad that is being made (a review item, not saved yet). sure: is the stock of this very SKU known? Never a pause without that. */
function aidPut(it, sure) {
  const s = (it && it.stock) || {}, a = /^(pause|enable)-ad$/.test(s.act) ? aidOf(it.brand, it.cid, it.ag, s.sku, s.act) : null;
  if (!a) return it;
  if (s.act === 'pause-ad' && !sure) s.noId = 'The stock of this SKU is not known';
  else if (a.id) s.adId = a.id;
  else s.noId = a.no;
  return it;
}
/** Why a change of a product ad has no Ad ID, for the pages' "can't go in the file". */
const aidWhyNot = x => (x.stock || {}).noId || (aidPack(x.brand) ? 'It was put on the list without its Ad ID: remove it, then add it from Today or Inventory Guard' : AID_OFF);
