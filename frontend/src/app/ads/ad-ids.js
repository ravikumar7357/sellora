/* ================= ADS · AMAZON'S AD IDS: one product ad in the bulk file (26 Dec 2026, Vishesh) =================
 * Amazon's bulk sheet pauses or turns on ONE product ad only by its Ad ID. The backend's job `adids` lists them once a day into the cache adIds (backend/src/modules/ads/timers/ad-ids.ts):
 *   { at, d: { SP: { at, ad: [[Ad ID, ad group, campaign, SKU, 'E' on | 'P' paused], …] }, CPC: … } }
 * WHILE THAT IS OFF (no cache, a brand missing, or a list older than AID_MAX_H hours) every page is as it was: aidOf answers null, and the words are those of before.
 * NOTHING IS GUESSED: an ad is found by its brand, campaign, ad group and SKU, all four, and only when exactly one is. Otherwise it stays out of the file, with why. So does the pause of
 * a SKU whose own stock is not known now, and one in a launch or ranking campaign (Search Term Analysis's rule), whoever ticks it.
 * The Ad ID is written into the change when it is made (stock.adId; stock.noId: why there is none), so the file, the same file again and its undo say the same ad whatever is read
 * later. One made without it does not get it afterwards: what it was suggested for (no stock) may be over by then. It is added anew from Today or Inventory Guard.
 * Used by ads/inv-guard.js (igItem, igBulkRow), ads/today.js (tdyOos) and through them the review list. Read only by those two pages, beside what they read already.
 * Main functions: aidLoad, aidOf, aidPut, aidWhyNot, aidSeen. */

const AID = { d: null, at: 0, p: null, ix: {} };
const AID_MAX_H = 72;                  // hours: three mornings missed, and the pages are as if it were off
const AID_KEEP_MS = 6 * 3600000;       // read again after this, while a page stays open
const AID_WAIT_MS = 10000;             // no page waits longer for it: it goes on without, and what comes later is used from then on
const AID_LAUNCH = 'Launch / ranking campaign: left alone';
const AID_OFF = 'A product ad needs its Ad ID in Amazon\'s bulk sheet, which Sellora\'s record does not hold yet: Apply, or pause it in Campaign Manager.';

/** Reads the list, once a visit. Never fails, and is never waited for long: not there or not to be read now is the same as off. */
function aidLoad(again) {
  if (!again && Date.now() - AID.at < (AID.d ? AID_KEEP_MS : 60000)) return Promise.resolve();
  if (!AID.p) {
    let t = 0;
    const read = Promise.resolve().then(() => baCall({ cache: 'adIds' })).then(aidIn, () => { /* off */ }).then(() => { AID.at = Date.now(); AID.p = null; clearTimeout(t); });
    AID.p = Promise.race([read, new Promise(r => { t = setTimeout(r, AID_WAIT_MS); })]);
  }
  return AID.p;
}
function aidIn(r) {
  const d = r && r.data && r.data.d;
  if (!d) return;
  AID.d = d;
  AID.ix = {};
  // (it knows each ad's own state: what went out in a file may be found in it, see aidSeen)
  if (ST_RL.items.some(x => x && x.status === 'exported' && !x.hand && (x.stock || {}).adId)) staRlSeen().then(() => staRlBadge()).catch(() => { /* at the next read */ });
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
  delete s.adId;
  delete s.noId;
  if (s.act === 'pause-ad' && !sure) s.noId = 'The stock of this SKU is not known now';
  else if (s.act === 'pause-ad' && STA_LAUNCH.test(it.cn || '')) s.noId = AID_LAUNCH;
  else if (a.id) s.adId = a.id;
  else s.noId = a.no;
  return it;
}
/** Is a change that went out in a file in Amazon's list, by its Ad ID, as it should be? Only in a list read after it went out. The ads' on and off letters say nothing of an ad whose
 *  campaign or ad group is paused; the list has the ad's own state. */
function aidSeen(x) {
  const s = x.stock || {}, p = s.adId && x.exportedAt > 0 ? aidPack(x.brand) : null, r = p && staReadMs(p.at) > x.exportedAt ? p.ad.find(y => y[0] === s.adId) : null;
  return !!r && r[4] === (s.act === 'pause-ad' ? 'P' : 'E');
}
/** Why a change of a product ad has no Ad ID, for the pages' "can't go in the file". */
const aidWhyNot = x => (x.stock || {}).noId || (/^(pause|enable)-ad$/.test((x.stock || {}).act) && aidPack(x.brand) ? 'It was put on the list without its Ad ID: remove it, then add it from Today or Inventory Guard' : AID_OFF);
