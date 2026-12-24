/* ================= ADS · LAST NIGHT'S LISTS: Today's list and the Campaign builder's ready words, made by the server (24 Dec 2026, PR 13) =================
 * Screens: none of its own. Today (ads/today.js) and the Campaign builder (ads/builder.js) open on these while their figures are read.
 * WHY: both pages work out their list in the browser, from about 20 reports. That takes a while, and Today could only open on the list that the last
 * person to visit had left. Now the server makes both once the night's reports are in, so they open at once and everybody sees the same.
 *
 * THE SAME CODE MAKES THEM. niteMake() below is run by the server (scripts/night-run.js loads this very page there, without a screen): it
 * loads as Today loads (tdyLoad), builds with tdyMake and cbModel, and keeps what those pages keep. No rule is written a second time.
 *
 * WHERE: two nightly caches, read as every other: adTodayList and adReadyWords. While the server's switch is off they do not exist, the
 * backend answers "nothing cached", and both pages work as before.
 *   both     { v: the version of the page's code that made it (niteV), when: ms, just before its figures were read, at: in words, tg: the targets
 *            it was judged by (atgKey), b: { … } }
 *   today    b: { ALL | SP | CPC: { day, data, from, to, na, u, s, stake, list } } as history/adstoday keeps it (tdyBrief): one for each pick of the
 *            page; a pick is left out when one of its brands had no ad figures that night. u: 1 when unit costs are saved, so that it was made with
 *            them: an account that may not see them does not open on it (tdyKept, for the list a visit kept as well), its count in the menu apart.
 *            s: 1 when it was made with the FBA stock (the server always has it): the same for an account that may not read the stock
 *   words    b: { SP | CPC: { from, to, n: words with an order, box: { ready, find, test, win, own: { n, s } }, words: [[ … NITE_W ]], u: 1 when unit
 *            costs were gone by } }. UNIT COSTS STAY WITH WHO MAY SEE THEM: a target ACoS that comes from one is not in the list (0; its start bid
 *            comes with the figures), and an account without that right, whose own list goes by other targets, is not shown such a brand's words
 * USED ONLY when it was made by this same version of the page, with the targets saved now, in the last NITE_H hours, and reads as it should.
 * Otherwise the page does as before.
 *
 * WHAT PEOPLE DO IN THE DAY STAYS THEIRS. The server never writes a document that people write: a snooze or a dismissal (history/adsmarks), a list Today
 * kept (history/adstoday) and the review list are only read. The page lays what was snoozed or dismissed since over the night's list, takes
 * out the words a launch or the review list has by now, and of the night's list and a person's newer one it opens on the newer.
 * Main functions: niteMake (the server's), niteLoad, niteToday (today.js), niteWords (builder.js), niteHold (the keyboard stays where it was). */

const NITE = { made: false, today: { name: 'adTodayList', p: null, d: null }, words: { name: 'adReadyWords', p: null, d: null } };
const NITE_H = TDY_SAVED_H;      // older than this: not shown (as the list Today keeps)
const NITE_BOX = ['ready', 'find', 'test', 'win', 'own'];
// A ready word as it is kept: these, in this order (builder-calc.js cbWords says what each is; name: its product's short name).
const NITE_W = ['key', 't', 'o', 'c', 'sp', 's', 'pk', 'box', 'kinds', 'offx', 'cps', 'tgt', 'name'];
// The version of the page's code (scripts/night-version.js puts it in the built page); '' in a page built without it: no night's list is used then.
const niteV = () => String((typeof window !== 'undefined' && window.SELLORA_NIGHT_V) || '');

/* ---------- making them: run by the server, never by a page that is open ---------- */
async function niteMake() {
  const when = Date.now();
  NITE.made = true;              // (made from the reports, never from last night's lists)
  // Amazon's listing statuses first: the page asks for them last and lays newer ones over older, here they are waited for once
  if (typeof lmEnsure === 'function') {
    await lmEnsure();
    if (LM.busy) await LM.busy;
    // (no listing cache at all: that check is left out, as on the page. A part of it missing, in the moment it is written anew: no half a count)
    if (LM.err && LM.state !== 'empty') throw new Error('the listing statuses: ' + LM.err);
  }
  await tdyLoad();
  if (TDY.st !== 'ready') throw new Error(TDY.err || 'the figures could not be read');
  if (!ST.extra) throw new Error('a report could not be read: ' + (ST.extraErr || 'no answer'));
  if (STS.where !== 'fs') throw new Error('the saved targets could not be read: ' + (STS.err || 'no answer'));
  if (MK.where !== 'fs') throw new Error('the snoozed and dismissed suggestions could not be read');
  if (ST_RL.where !== 'fs') throw new Error('the review list could not be read: ' + (ST_RL.err || 'no answer'));
  for (let i = 0; i < 120 && ADSH.read(['SP', 'CPC']).list.some(f => f.st === 'wait'); i++) await new Promise(r => setTimeout(r, 250));
  const head = { v: niteV(), when, at: new Date(when).toISOString(), tg: atgKey() };
  const today = Object.assign({}, head, { b: {} }), words = Object.assign({}, head, { b: {} });
  ['ALL', 'SP', 'CPC'].forEach(pick => { const x = niteTodayOf(pick); if (x) today.b[pick] = x; });
  await pxCatFill();             // the products' names, as the builder has them once its page is in
  Object.assign(CB, { brand: 'ALL', win: '30' });
  const M = cbModel();
  ['SP', 'CPC'].forEach(b => { const x = niteWordsOf(M, b); if (x) words.b[b] = x; });
  return { today, words };
}
// One pick's list, as Today builds and keeps it; null when a brand of it had no ad figures.
function niteTodayOf(pick) {
  TDY.brand = pick;
  TDY.R = null;
  const T = tdyMake(), H = TDY.H;
  if (H.wait) throw new Error('a source of the checks did not arrive');
  if (H.gone.length) return null;
  return { day: sdToday(), data: H.at || '', from: H.win ? H.win.from : '', to: H.win ? H.win.to : '', na: H.na.length, u: ST.costs ? 1 : 0, s: ADSH.stockReady(), stake: Math.round(T.stake), list: tdyBrief(T) };
}
// One brand's boxes and ready words; null when it had no search terms or Amazon's list of keywords could not be read (Win would miss words).
function niteWordsOf(M, b) {
  const H = M.S.have[b] || {}, all = M.words.filter(w => w.brand === b);
  if (!H.terms || !M.run[b] || M.stale[b]) return null;
  const cost = w => (M.tgtOf(b, w.pk) || {}).src === 'cost';
  return { from: H.from || '', to: H.to || '', n: all.length, box: cbBoxes(all), u: all.some(cost) ? 1 : 0,
    words: all.filter(w => !w.why).map(w => { const x = Object.assign({}, w, { offx: w.offx ? 1 : 0, tgt: cost(w) ? 0 : w.tgt, name: cbName(M, b, w.pk) }); return NITE_W.map(k => x[k]); }) };
}

/* ---------- reading them ---------- */
// One of the two, read once a visit and again after half an hour. Never an error for the page: without it the page waits for its figures.
function niteLoad(k) {
  const N = NITE[k];
  if (NITE.made) return Promise.resolve();
  if (N.p && Date.now() - N.t < 1800000) return N.p;
  N.t = Date.now();
  // (asked of the backend itself: the copy this browser keeps of a cache could be yesterday's)
  return (N.p = Promise.resolve(niteV() && onNewBackend('cache=' + N.name) ? baCallNet({ cache: N.name }) : null)
    .then(r => { N.d = (r && r.data) || null; }, () => { N.d = null; }));
}
// The same for a page that can do without it: a few seconds at most, should the backend not answer. late: what to do when it comes after that.
function niteSoon(k, late) {
  let over = false;
  return Promise.race([niteLoad(k).then(() => { if (over) adsKit(late); }), new Promise(r => setTimeout(() => { over = true; r(); }, 3000))]);
}
/** Wait for this before asking for the reports: the night's list is on its way then. A browser lets only six reads of one server go at a time, and behind
 *  the reports it would come when they do. It costs them nothing: they wait for the backend's address as well (baApiWait), and this is over with it. */
const niteAhead = () => (!NITE.made && niteV() && onNewBackend('cache=' + NITE.today.name) ? baApiWait() : Promise.resolve());
/** The page is about to be drawn anew by itself: whoever is at one of its buttons with the keyboard is at the same one after it. (Also the target
 *  line's Change, data-settgt: saving the target draws Today's list again a moment after the window has shut and given the keyboard back to it.) */
function niteHold(el) {
  const at = typeof document !== 'undefined' ? document.activeElement : null;
  if (!at || at === el || !el.contains || !el.contains(at) || !at.attributes) return;
  const a = [...at.attributes].find(x => /^data-(tdy|cb|settgt)/.test(x.name)), id = [...at.attributes].find(x => x.name === 'data-id');
  if (!a) return;
  const s = `[${a.name}="${CSS.escape(a.value)}"]${id ? `[data-id="${CSS.escape(id.value)}"]` : ''}`;
  Promise.resolve().then(() => { if (el.contains(document.activeElement)) return; const b = el.querySelector(s + ':not([disabled])'); if (b) b.focus({ preventScroll: true }); });
}
// Is it one to go by now? any: whatever targets it was made with (Today's count in the menu, as with the list Today keeps).
function niteOk(k, any) {
  const d = NITE[k].d, age = d ? Date.now() - d.when : NaN;
  return !!d && !!d.b && d.v === niteV() && age > -600000 && age < NITE_H * 3600000 && (any || d.tg === atgKey());
}
// May this account see all brands of a pick?
const niteMay = pick => { const bs = adBrands(); return pick === 'ALL' ? bs.length > 1 : bs.includes(pick); };
/** Today's list of a brand pick ('ALL', 'SP', 'CPC') in the shape of history/adstoday, or null. */
function niteToday(pick, any) {
  const d = NITE.today.d, x = niteOk('today', any) && niteMay(pick) ? d.b[pick] : null;
  if (x && x.u !== 0 && !any && !tdyCosts()) return null;
  if (x && x.s !== 0 && !any && !tdyStock()) return null;      // made with the FBA stock: its own list has no stock checks, and it may not see what they say
  if (!x || !Array.isArray(x.list) || !Number.isFinite(x.stake) || x.list.some(a => !a || !TDY_KINDS[a.i] || !(a.n > 0) || !Number.isFinite(a.v))) return null;
  return Object.assign({}, x, { when: d.when, tg: d.tg, night: 1 });
}
/** The Campaign builder's Words tab of some brands: { M: what cbWordsDraw needs of a model, words: the ready ones, B: the boxes (cbBoxes), all: words with an
 *  order, when }, or null. taken: cbTaken of the review list as it is now: a word that a launch has by now is no longer ready. */
function niteWords(brands, taken) {
  const d = NITE.words.d;
  if (!niteOk('words') || !brands.length || !brands.every(b => niteMay(b) && d.b[b])) return null;
  const words = [], nm = new Map(), B = {};
  let all = 0;
  NITE_BOX.forEach(k => { B[k] = { n: 0, s: 0 }; });
  for (const b of brands) {
    const x = d.b[b];
    if (x.u && !tdyCosts()) return null;
    if (!Array.isArray(x.words) || !NITE_BOX.every(k => x.box && x.box[k] && Number.isFinite(x.box[k].n) && Number.isFinite(x.box[k].s))) return null;
    all += x.n || 0;
    NITE_BOX.forEach(k => { B[k].n += x.box[k].n; B[k].s += x.box[k].s; });
    for (const a of x.words) {
      if (!Array.isArray(a) || a.length !== NITE_W.length) return null;
      const w = { brand: b, why: '' };
      NITE_W.forEach((k, i) => { w[k] = a[i]; });
      if (!(w.o > 0) || !(w.c > 0) || !Number.isFinite(w.sp) || !Number.isFinite(w.s) || !(w.tgt > 0 || (w.tgt === 0 && x.u)) || !Array.isArray(w.kinds)) return null;
      if (!w.tgt) w.tgt = Infinity;      // its target comes with the figures: no start bid until then (cbBid)
      Object.assign(w, { k: b + '|' + w.key, acos: w.s > 0 ? Math.min(w.sp / w.s * 100, w.tgt) : null, cpc: w.sp / w.c, fams: new Map([[w.pk, { o: w.o }]]) });
      nm.set(b + '|' + w.pk, w.name);
      if (taken.has(w.k)) { B.ready.n--; B.ready.s -= w.s; } else words.push(w);
    }
  }
  words.sort(cbByOrders);
  return { M: { prods: cbProducts(words), byKey: new Map(words.map(w => [w.k, w])), nm, fam: new Map(), top: new Map() }, words, B, all, when: d.when };
}
