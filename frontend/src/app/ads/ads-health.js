/* ================= ADS · AD CONSOLE · RECOMMENDATION: suggestions from ACoS and stock, last 30 days, ranked =================
 * Screens: Ad Console (tab 'trends', pane paneTrends), the Recommendation bar (tHealth). Nothing here runs by itself: ADSX.draw
 * (ads/ads-charts.js) calls ADSH.draw inside a try, and again once the campaign figures have arrived.
 * Does: reads what Search Terms reads — the 30-day search-term, target and ad-group caches — plus the FBA stock where the
 * account may read it, Amazon's listing status (the Image Manager snapshot) likewise, the weekly store and the Ad Console's
 * own daily store, and runs ten checks over the brands in view. Each one, when it finds something, makes one polite
 * suggestion — never an order: lower bids, pause a campaign, stop a search term, restock, send stock before it runs out,
 * pause ads still spending on a product out of stock, fix a listing Amazon took out of search while its ads spend, look at
 * products whose ad spend is above all their sales (TACoS over 100%, no costs needed), raise bids, turn a paused ad back
 * on — with the money involved, the evidence, how it was
 * checked and where the figures came from. A check passes, or cannot run because a right or the data it needs is missing —
 * said, never guessed. Suggestions rank by priority, then by the money involved. The bar stays closed until opened and shows
 * the top suggestion in one line; open, it shows three figures (suggestions, ACoS against the range, money burned), the top
 * suggestion, then the list.
 * THE RULES are the ACoS range of each campaign's own brand (atgOf, ads/ads-numbers.js: its target in Lists & settings, 25 to 35% while
 * it has none): over the target — lower bids; under three quarters of it is room to grow — raise bids, never above the target, and only
 * where the products have stock to spare. The three checks that read it wait until the saved targets are in. Nothing is judged on fewer than 10 orders; launch, ranking and
 * seasonal campaigns (by name) are left out of "lower bids". A campaign or search term is called spend-without-sales only
 * after enough clicks that "no order" is very unlikely to be chance at the account's own conversion rate. Stock comes first:
 * an advertised product out of stock or running low is a suggestion of its own, and a campaign is never told to grow on stock
 * it does not have. Unit costs play no part here.
 * DATA NOTES. A brand whose nightly report failed at Amazon is simply missing from the caches, so each brand's spend in them
 * is checked against the Ad Console's own daily figures; a shortfall, or figures more than two days old, is said above the
 * suggestions — not counted as one.
 * SPEED. The data starts loading the moment the Ad Console is asked for (or the pointer reaches it in the menu), all at
 * once; the checks that need only the campaign figures show first and the search-term one joins when that cache lands.
 * The checks run again only when what they read changes — another period (Day / Week / Month) changes none of it.
 * Once loaded, the three caches are handed to Search Terms, so it opens without fetching them again.
 * THE TABLES list every row (up to 300): the first five, then "Show N more" opens the rest in place. Rows carry the stock of
 * what they advertise, tinted light red (out of stock), light orange (under 7 days) or light yellow (under 15 days) at each
 * product's pace over its last four finished weeks; a campaign row opens that campaign in Campaign performance, and "Show
 * these in Campaign performance" narrows it to the campaigns a suggestion names. A total row closes each table.
 * MONEY AT STAKE (tStake, over the page): the waste the suggestions name, counted once per campaign, up to all of it added up,
 * with a chip per suggestion and the day each source reaches ("Data as of").
 * PAUSE THESE (21 Dec 2026, admins only): by the "Out of stock, still spending" chip, a list of the out-of-stock product ads
 * behind it, by campaign, and a Pause for exactly those product ads (never a campaign), through the page kit's shared Apply path
 * only (pkStateItem → pkApplyItems), after a confirm that names each one. Disabled, with what it waits for, until Apply is
 * switched on AND config/adsApply says the backend's ads:'apply' route is live (pzLocks).
 * READ-ONLY otherwise: nothing else here saves anything, or changes anything at Amazon.
 * Main functions: ADSH.draw — and inside it load, checks, render, stakePaint, pzOpen. */
const ADSH = (() => {
  // Priority: its words, its rank, and what it means (the ⓘ on the bar).
  const SEV = {
    crit: { t: 'Critical', r: 0, tip: 'Sales have stopped.' },
    high: { t: 'High', r: 1, tip: 'Money is going out with little coming back, or a product has run out of stock.' },
    med: { t: 'Medium', r: 2, tip: 'Worth a look soon.' },
    low: { t: 'Low', r: 3, tip: 'An opportunity.' },
  };
  // Where a figure came from — the tags under each suggestion.
  const SRC = {
    ADS: 'Amazon Ads reports — Sponsored Products only, sales credited within 30 days of a click. The nightly caches Search Term Analysis reads.',
    STOCK: 'FBA stock as Listing Health last saved it.',
    AMZ: 'Amazon\'s listing status as the Image Manager last saved it — the snapshot Listing Health reads too.',
    WEEKLY: 'Weekly sales and ad spend per product (the PPC & Organic store) over the last four finished weeks.',
    DERIVED: 'Worked out here from the figures above.',
  };
  const SHOW = 6;                 // suggestions listed before "Show all"
  const EV_ROWS = 5;              // evidence rows shown before "Show N more"
  const EV_CAP = 300;             // evidence rows listed at most (the rest are counted)
  const LOW_COVER = 15;           // days of stock under which an advertised product is "running low" (the yellow tint)
  const TINT = { out: 0, soon: 7, low: LOW_COVER };   // the stock tints: out of stock, under 7 days, under 15 days
  const STALE_DAYS = 2;           // caches older than this many days count as stale
  const MIN_ORDERS = 10;          // orders a campaign needs in the 30 days before its ACoS is judged
  const BURN_EXPECT = 2;          // a search term is spend-without-sales once its clicks would usually have brought this many orders
  const BURN_MAX_CLICKS = 40;     // … but never asks for more clicks than this
  const PAUSE_EXPECT = 3;         // the same for a whole campaign, more surely: the orders its clicks would usually have brought
  const PAUSE_MIN_CLICKS = 15;    // … never on fewer clicks than this
  const PAUSE_MAX_CLICKS = 60;    // … and never asking for more than this
  const RAISE_COVER = 30;         // days of stock a campaign's selling products need before a bid increase is suggested
  const COVER_MIN = 80;           // % of a brand's ad spend the campaign and search-term caches should hold
  const COVER_MIN_SPEND = 100;    // a brand that spent less than this on ads in the 30 days is not checked
  const TACOS_MIN_SPEND = 50;     // ad spend over the four weeks below which "ad spend above sales" is not judged
  const TRI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>';
  const CHEV = '<svg class="adh-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/></svg>';

  // st = idle / loading / ready; src = each source's own state (terms, tgts, stock: loading / ready / failed / none);
  // terms, tgts = the two caches per brand; flat = the search terms per brand with their lower-case text, made once;
  // stock = per brand { sku → FBA units }; stockAt = per brand when Listing Health saved it; stSum = each brand's search-term
  // spend, added up once; at = when the search-term cache was built; miss = what failed; ver = bumped as each source lands;
  // sig = what the bar last drew; all = "Show all"; open = the bar is open; seen = it has been opened once.
  // exp = the suggestions whose table is opened to every row.
  // amz = Amazon's listing status per "<brand>|<sku>" (the Image Manager snapshot, AMZ.map); amzAt = when each brand's was saved.
  // sta = Search Term Analysis's own data for Money at stake ({ st: idle / loading / ready / failed, err }), see staWarm.
  const HS = { st: 'idle', src: { terms: 'idle', tgts: 'idle', stock: 'idle', amz: 'idle' }, terms: null, tgts: null, flat: null, stock: null, stockAt: {}, rsv: {},
    amz: null, amzAt: {}, sta: { st: 'idle', err: '' },
    stSum: null, at: '', miss: {}, ver: 0, sig: '', all: false, open: false, seen: false, memo: new Map(), exp: new Map(), tabs: {}, back: [] };

  /* ---------- small helpers ---------- */
  const esc = s => String(s == null ? '' : s)
    .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const can = t => ME.admin || ME.tabs.includes(t);
  const dollars = v => (v < 0 ? '−' : '') + '$' + Math.round(Math.abs(v)).toLocaleString('en-US');
  const pct = v => (v == null ? '—' : v.toFixed(1) + '%');
  const plural = (n, one, many) => (n === 1 ? one : (many || one + 's'));
  const quote = t => '“' + esc(t) + '”';
  const cnt = n => Number(n).toLocaleString('en-US');
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const pct0 = v => (v == null ? '…' : Math.round(v) + '%');
  // A day as "5 Oct": a yyyy-mm-dd day as it is written, a Date in this computer's own time.
  // The light tint a stock level { st, days, fc } gets: out of stock (nothing in FBA and nothing in FC transfer), under 7 days, under 15 days — none
  // above, or when not known.
  const tint = s => (!s || s.st == null ? '' : s.st <= TINT.out && !(s.fc > 0) ? 'adh-k0' : s.days == null ? '' : s.days < TINT.soon ? 'adh-k7' : s.days < TINT.low ? 'adh-k15' : '');
  // { st, days, fc } of one SKU from the FBA stock (days: FBA and FC transfer together, at its product's pace over the last four finished weeks:
  // adsStockDays), or null.
  function stockInfo(b, sku, a) {
    const m = HS.stock && HS.stock[b];
    if (!m || !sku || !has(m, sku)) return null;
    const st = Number(m[sku]) || 0;
    ADSX.paceFresh();
    const p = a ? ADSX.lines(a) : null;
    const fc = fcOf(b, sku);
    return { st, days: adsStockDays(st, fc, p ? p.perDay : 0), perDay: p ? p.perDay : null, fc };
  }
  // Units of a SKU on their way between Amazon's warehouses (FC transfer), from the same stock; null when that brand's stock does not
  // carry it. A SKU at 0 with units in transfer is not out of stock: Inventory Guard's own rule (ads/inv-guard.js, "In FC transfer").
  function fcOf(b, sku) {
    const R = HS.rsv && HS.rsv[b];
    return R ? Number((R[sku] || [])[0]) || 0 : null;
  }
  const dayTxt = d => (d instanceof Date ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }));

  /* ---------- the data: once per session, all at once, each part shown as it lands ---------- */
  async function load() {
    const landed = () => {
      HS.ver++;
      paint();
    };
    const grab = async name => {
      try {
        const r = await baCall({ cache: name });
        const d = (r && r.data) || {};
        return { d: d.d || {}, at: d.at || '' };
      } catch (e) {
        HS.miss[name] = (e && e.message) || String(e);
        return null;
      }
    };
    const jobs = [];
    // --- the two caches: Search Terms' copy when it already has them ---
    if (ST.loaded) {
      HS.terms = ST.terms || {};
      HS.tgts = ST.tgts || {};
      HS.at = ST.at || '';
      HS.src.terms = HS.src.tgts = 'ready';
    } else {
      HS.src.terms = HS.src.tgts = 'loading';
      jobs.push(grab('srchTerm').then(x => {
        if (x) {
          HS.terms = x.d;
          HS.at = x.at;
        }
        HS.src.terms = x ? 'ready' : 'failed';
        landed();
      }));
      jobs.push(grab('targeting').then(x => {
        if (x) HS.tgts = x.d;
        HS.src.tgts = x ? 'ready' : 'failed';
        landed();
      }));
    }
    // --- FBA stock: only for an account the database lets read it ---
    const restock = () => { try { ADSX.campRedraw(); } catch (e) { /* its chips wait for the next redraw */ } };
    if (CP.loaded && Object.keys(CP.stock).length) {
      HS.stock = CP.stock;
      HS.stockAt = CP.stockAt || {};
      HS.rsv = CP.rsv || {};
      HS.src.stock = 'ready';
      Promise.resolve().then(restock);
    } else if (can('health') || can('age')) {
      HS.src.stock = 'loading';
      jobs.push(Promise.all(['SP', 'CPC'].map(async b => {
        try {
          const snap = await stockSnap(b);
          if (!snap.exists()) return null;
          const d = snap.data();
          return [b, d.m || {}, d.at && d.at.toDate ? d.at.toDate() : null, d.rsv || null];
        } catch (e) { return null; }
      })).then(list => {
        const got = list.filter(Boolean);
        if (got.length) {
          HS.stock = Object.fromEntries(got.map(([b, m]) => [b, m]));
          HS.stockAt = Object.fromEntries(got.map(([b, , at]) => [b, at]));
          HS.rsv = Object.fromEntries(got.map(([b, , , rsv]) => [b, rsv]));
        }
        HS.src.stock = got.length ? 'ready' : 'failed';
        landed();
        restock();
      }));
    } else HS.src.stock = 'none';
    // --- Amazon's listing status (taken out of search?): the Image Manager's snapshot, read once — the same one Listing
    //     Health reads (amzEnsure, listing/listing-rules.js), only for an account the database lets read it. It is read for
    //     the Listing screens anyway, dozens of requests: so not here, in the middle of this page's own (22 Dec 2026, Speed) ---
    if (typeof amzEnsure === 'function' && (can('img') || can('lerr'))) {
      HS.src.amz = 'loading';
      statuses(landed);
    } else HS.src.amz = 'none';
    await Promise.all(jobs);
    HS.st = 'ready';
    landed();
  }

  // Amazon's listing statuses: the ones this browser kept from the last time, at most a day old (their date is said with the
  // suggestion), then — once the page has its figures (adsSettled) — the newest, drawn again when they are in, and kept.
  const AMZ_KEEP = 24 * 3600000;
  async function statuses(landed) {
    const use = (map, at) => { HS.amz = map; HS.amzAt = at; HS.src.amz = map ? 'ready' : 'failed'; landed(); };
    const key = baKeyOf('adsStatuses');
    try {
      const k = AMZ.map ? null : await baIdbDo('readonly', s => s.get(key));
      if (k && k.at && ['SP', 'CPC'].every(b => Date.now() - (k.at[b] || 0) < AMZ_KEEP)) use(new Map(JSON.parse(k.text).map(([sku, st]) => [sku, { st }])), k.at);
    } catch (e) { /* none kept: the newest, below */ }
    try {
      if (!AMZ.map) await adsSettled();
      if (!AMZ.map) {
        await amzEnsure();
        for (let i = 0; AMZ.busy && i < 120; i++) await new Promise(r => setTimeout(r, 250));   // another screen is reading it
      }
      if (!AMZ.map) { if (!HS.amz) use(null, {}); return; }
      use(AMZ.map, { SP: AMZ.snapAt.SP || 0, CPC: AMZ.snapAt.CPC || 0 });
      if (typeof LM !== 'undefined' && LM.busy) {   // a newer pass on its way (listing-match.js) is laid over AMZ.map
        await LM.busy;
        use(AMZ.map, { SP: AMZ.snapAt.SP || 0, CPC: AMZ.snapAt.CPC || 0 });
      }
      baIdbDo('readwrite', s => s.put({ t: Date.now(), at: HS.amzAt, text: JSON.stringify([...AMZ.map].map(([sku, v]) => [sku, v.st])) }, key));
    } catch (e) { if (!HS.amz) use(null, {}); }
  }

  // Hand the three caches to Search Terms once they are all here, exactly as its own ensureSt would have set them — so it
  // opens without downloading them again. Only when it has not loaded its own, and only with all three complete.
  function share(c) {
    try {
      if (ST.loaded || c.st !== 'ready' || HS.src.terms !== 'ready' || HS.src.tgts !== 'ready') return;
      ST.terms = HS.terms;
      ST.tgts = HS.tgts;
      ST.ag = c.ag;
      ST.at = HS.at;
      ST.loaded = true;
    } catch (e) { /* Search Terms loads its own, as before */ }
  }

  // The search terms of one brand, each with its brand and its lower-case text, made once per load (not on every check).
  function flat(b) {
    if (!HS.terms) return [];
    if (!HS.flat) HS.flat = {};
    return HS.flat[b] || (HS.flat[b] = ((HS.terms[b] || {}).rows || []).map(r => Object.assign({ brand: b, lt: String(r.t).toLowerCase().trim() }, r)));
  }

  // The search-term spend of one brand: its rows and what the nightly run folded away under its click floor. Once per load.
  function stSpendOf(b) {
    if (!HS.terms) return 0;
    if (!HS.stSum) HS.stSum = {};
    if (!has(HS.stSum, b)) {
      const p = HS.terms[b] || {};
      HS.stSum[b] = (p.rows || []).reduce((t, r) => t + (r.sp || 0), 0) + (Number(p.dropSpend) || 0);
    }
    return HS.stSum[b];
  }

  /* ---------- the checks: ACoS and stock only ---------- */
  // Seven checks, each a suggestion when it finds something: lower bids, pause a campaign, stop a search term, restock,
  // send stock before it runs out, raise bids, turn a paused ad back on. Every check returns { id, name, st: 'found' |
  // 'pass' | 'na' | 'wait', … }; a suggestion also carries sev, cat, title, act (the suggestion, in one sentence), why,
  // money { v, l, kind: 'waste' | 'risk' | 'gain' | 'plain' }, full (every row behind it, not only the EV_CAP listed: the Today
  // page counts from it), kv (three figures), ev (evidence: a table, a jump to
  // Campaign performance, or both), how, src (tags) and link (the screen to act in). A data note (st: 'note') is not a
  // suggestion: it says what the suggestions cannot see — a brand missing from the 30-day figures, or figures that are old.
  function checks(c) {
    const out = [];
    const brands = c.brands;
    // the range a brand's rows are judged by, and the same in words for the brands in view (one figure where they share it)
    const bandOf = b => atgOf(b), W = atgWords(brands), tgtIn = atgReady();
    const TGT = b => (atgOf(b).set ? 'the target' : 'the good range');      // of one row: "above the target of 16%"
    const eachTgt = atgEach(brands), tgtSaid = eachTgt ? ` Target ACoS in Lists & settings: ${eachTgt}.` : '';
    const topA = n => (W.one ? `${W.top} ACoS` : `${n === 1 ? 'its' : 'their'} target ACoS`);
    // --- each ASIN's pace over its last four finished weeks (ADSX.lines), for days of stock ---
    ADSX.paceFresh();
    const beOf = a => ADSX.lines(a);
    // --- the ad-group rows of the brands in view, and the names ---
    const agRows = [];
    brands.forEach(b => ((c.ag[b] || {}).rows || []).forEach(x => agRows.push(Object.assign({ brand: b }, x))));
    const cname = (b, cid) => ((c.ag[b] || {}).names || {})[cid] || (((HS.terms || {})[b] || {}).names || {})[cid] || cid;
    const stockOf = x => {
      const m = HS.stock && HS.stock[x.brand];
      return m && x.sku && has(m, x.sku) ? Number(m[x.sku]) || 0 : null;
    };
    // Out of stock as Inventory Guard counts it: nothing in FBA and nothing in FC transfer. Where the transfer is not known the SKU counts,
    // and the suggestion says so.
    const isOut = x => stockOf(x) === 0 && !(fcOf(x.brand, x.sku) > 0);
    const fcGap = brands.filter(b => HS.stock && HS.stock[b] && !(HS.rsv && HS.rsv[b]));
    const fcSaid = list => { const n = fcGap.filter(b => list.some(r => r.brand === b)).map(b => BRAND_NAME[b] || b); return n.length ? ` FC transfer is not known for ${n.join(' and ')}: check Seller Central before pausing, some units may be on their way.` : ''; };
    // Days of stock at the product's own pace, FBA and FC transfer together (adsStockDays); null when the pace is not known.
    const daysOf = (x, st) => {
      const p = x.a ? beOf(x.a) : null;
      return st == null ? null : adsStockDays(st, fcOf(x.brand, x.sku), p ? p.perDay : 0);
    };
    // The days an advice to spend more may count on ("raise bids", "turn back on"): FBA alone, never the units in FC transfer (adsRaiseDays).
    const upOf = (x, st) => {
      const p = x.a ? beOf(x.a) : null;
      return st == null ? null : adsRaiseDays(st, p ? p.perDay : 0);
    };
    // --- the search terms of the brands in view ---
    const terms = [].concat(...brands.map(flat));
    // --- how much of each brand's ad spend the two caches hold, against the Ad Console's daily figures over the same 30 days.
    //     A brand whose report failed at Amazon is missing from them: the checks below would be short by it, so it is said
    //     (a data note) and, when every brand in view is missing, the checks that read that cache do not run ---
    const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
    const cover = [];
    brands.forEach(b => {
      const tp = (HS.terms || {})[b] || {};
      const to = isDay(tp.to) ? tp.to : c.ad.to;
      const from = isDay(tp.from) ? tp.from : (isDay(c.ad.to) ? sdShift(c.ad.to, -29) : '');
      if (!isDay(from) || !isDay(to)) return;
      const tr = ADSX.trendSum([b], from, to).spend;
      if (!(tr >= COVER_MIN_SPEND)) return;
      const ag = ((c.ag[b] || {}).rows || []).reduce((t, x) => t + (x.sp || 0), 0);
      const st = HS.src.terms === 'ready' && HS.terms ? stSpendOf(b) : null;
      cover.push({ b, name: BRAND_NAME[b] || b, from, to, tr, ag, st, agP: ag / tr * 100, stP: st == null ? null : st / tr * 100 });
    });
    const namesOf = list => list.map(x => x.name).join(' and ');
    const allOut = k => cover.length > 0 && cover.length === brands.length && cover.every(x => x[k] != null && x[k] <= 0);
    const noAg = allOut('ag') ? `no campaign figures for ${namesOf(cover)}` : '';
    // A check that needs a source still on its way waits (st: 'wait') rather than saying it cannot run.
    const termsWait = HS.src.terms === 'loading' || HS.src.terms === 'idle';
    const noTerms = termsWait ? 'wait' : (!HS.terms ? 'the search-term cache could not be read'
      : allOut('st') ? `no search-term figures for ${namesOf(cover)}` : '');
    const stockWait = HS.src.stock === 'loading' || HS.src.stock === 'idle';
    const noStock = 'needs the FBA stock (Listing Health or Inventory Age right)';
    const notRun = (id, name, why) => out.push(why === 'wait' ? { id, name, st: 'wait' } : { id, name, st: 'na', why });
    const rows = c.rows;
    // A campaign that is running: an ad in it is enabled, or its status is not known.
    const live = r => !r.st || !r.st.size || r.st.has('E') || r.st.has('?');
    // The running campaigns with enough orders to judge their ACoS.
    const judged = rows.filter(r => live(r) && r.o >= MIN_ORDERS && r.acos != null);
    // When Listing Health saved each brand's FBA stock — and, for the SKU a stock suggestion names, a gentle word when it is old.
    const savedOf = b => { const d = HS.stockAt && HS.stockAt[b]; return d instanceof Date && !isNaN(d.getTime()) ? d : null; };
    const saved = brands.filter(savedOf);
    const stockText = saved.map(b => (saved.length > 1 ? (BRAND_NAME[b] || b) + ' ' : '') + dayTxt(savedOf(b))).join(', ');
    const stockOld = b => {
      const d = savedOf(b), age = d ? Math.floor((Date.now() - d.getTime()) / 864e5) : 0;
      return d && age > STALE_DAYS ? ` — though that stock figure is from ${dayTxt(d)} (${age} days ago), so a refresh of Listing Health would confirm it` : '';
    };
    const stockKv = ['FBA stock saved', stockText ? esc(stockText) : 'not known'];
    const stockHow = stockText ? ` FBA stock as Listing Health saved it: ${stockText}.` : '';
    // Each campaign's advertised SKUs that sold in the 30 days, with their FBA stock and days of it.
    const campStock = {};
    agRows.forEach(x => {
      if (!x.sku || !(x.o > 0)) return;
      const k = x.brand + '|' + x.cid, st = stockOf(x);
      (campStock[k] || (campStock[k] = [])).push({ sku: x.sku, st, fc: fcOf(x.brand, x.sku), days: daysOf(x, st), up: upOf(x, st) });
    });
    // The tightest stock among a campaign's selling SKUs: { sku, st, days, n } or null when none is known.
    const tight = r => {
      const s = (campStock[r.brand + '|' + r.cid] || []).filter(x => x.st != null);
      if (!s.length) return null;
      const rank = x => (x.st <= 0 && !(x.fc > 0) ? -1 : x.days == null ? 1e9 : x.days);
      return Object.assign({ n: new Set(s.map(x => x.sku)).size }, s.slice().sort((p, q) => rank(p) - rank(q))[0]);
    };
    // Whole days left, rounded down (6.6 days is "6", so the number always agrees with its tint).
    const daysCell = s => (!s ? '—' : s.st <= 0 && !(s.fc > 0) ? '0' : s.days == null ? '—' : cnt(Math.max(1, Math.floor(s.days))));
    const fcTip = s => (s && s.fc > 0 ? ` — ${cnt(s.fc)} more in FC transfer, counted in the days left` : '');
    const stockCells = s => (s ? [`<span title="${esc(s.sku)}${s.n > 1 ? ` — the tightest of the ${s.n} products it sells` : ''}${fcTip(s)}">${cnt(s.st)}</span>`, daysCell(s)] : ['—', '—']);
    // One evidence row for a campaign: its name, the figures, the stock of what it sells; tinted by that stock, and
    // opening the campaign in Campaign performance.
    const campRow = (r, figs) => {
      const s = tight(r);
      return { c: [esc(r.name || r.cid)].concat(figs, stockCells(s)), t: tint(s), k: r.brand + '|' + r.cid, d: r };
    };
    const sum = (list, f) => list.reduce((t, r) => t + (f(r) || 0), 0);
    // A product's ASIN, linked to its Amazon page (the page kit's link; plain text where the kit is not loaded).
    const asinCell = a => (a && typeof pkAsinLink === 'function' ? pkAsinLink(a) : esc(a || ''));
    const stockHead = ['FBA stock', 'Days left'];
    // [key, $] pairs → { key: $ added up }: the money of a suggestion per campaign, for Money at stake.
    const perMap = pairs => {
      const m = {};
      pairs.forEach(([k, v]) => { if (v > 0) m[k] = (m[k] || 0) + v; });
      return m;
    };

    /* 1 · lower bids: running campaigns above the range */
    const NAME_LO = `Every campaign with enough orders is at or under ${topA(1)}`;
    const high = judged.filter(r => atgIs(r.acos, bandOf(r.brand)) === 'high');
    const lower = high.filter(r => !r.invest).map(r => Object.assign({ over: Math.max(0, r.sp - r.s * bandOf(r.brand).high / 100) }, r))
      .sort((p, q) => q.over - p.over);
    const invHigh = high.filter(r => r.invest);
    if (noAg || !tgtIn) notRun('lower', NAME_LO, noAg || 'wait');
    else if (!lower.length) out.push({ id: 'lower', name: NAME_LO, st: 'pass' });
    else {
      const top = lower[0], over = lower.reduce((t, r) => t + r.over, 0);
      out.push({ id: 'lower', name: NAME_LO, st: 'found', sev: 'high', cat: 'Lower bids',
        title: `${cnt(lower.length)} ${plural(lower.length, 'campaign is', 'campaigns are')} running above ${topA(lower.length)}`,
        act: `It may be worth lowering bids on ${quote(top.name || top.cid)} first — its ACoS is ${pct(top.acos)} on ${dollars(top.sp)} of spend over 30 days.`,
        why: `Above ${W.one ? W.top : 'its target'}, each ad sale costs more than your ${W.set ? 'target' : 'good range'} allows. Easing bids a little at a time (say 10–15%) and looking again after a week usually brings ACoS down without losing the sales that convert.`
          + (invHigh.length ? ` ${cnt(invHigh.length)} launch, ranking or seasonal ${plural(invHigh.length, 'campaign is', 'campaigns are')} above ${W.top} too and ${invHigh.length === 1 ? 'is' : 'are'} left out here, as ${invHigh.length === 1 ? 'it may be' : 'they may be'} meant to cost more for a while.` : ''),
        money: { v: over, l: `spent above ${topA(lower.length)}, 30 days`, kind: 'waste' },
        per: perMap(lower.map(r => [r.brand + '|' + r.cid, r.over])), full: lower,
        kv: [['Campaigns', cnt(lower.length)], ['Their ad spend', dollars(lower.reduce((t, r) => t + r.sp, 0))], [`Spent above ${W.top}`, dollars(over)]],
        ev: { head: ['Campaign', 'ACoS', 'Spend', 'Ad sales', 'Orders', `Above ${W.one ? W.top : 'target'}`].concat(stockHead), num: [1, 2, 3, 4, 5, 6, 7], n: lower.length,
          rows: lower.slice(0, EV_CAP).map(r => campRow(r, [pct(r.acos), dollars(r.sp), dollars(r.s), cnt(Math.round(r.o)), dollars(r.over)])),
          tot: ['Total', pct(sum(lower, r => r.sp) / sum(lower, r => r.s) * 100), dollars(sum(lower, r => r.sp)), dollars(sum(lower, r => r.s)),
            cnt(Math.round(sum(lower, r => r.o))), dollars(over), '', ''],
          jump: lower.map(r => r.brand + '|' + r.cid), text: `${lower.length === 1 ? 'It is the red row' : 'They are the red rows'} in Campaign performance, below.` },
        how: `Running campaigns with ${MIN_ORDERS} or more orders in the 30 days and an ACoS over ${W.top}. "Above ${W.one ? W.top : 'target'}" is the spend beyond ${W.one ? W.top : 'that share'} of their ad sales.${tgtSaid} Launch, ranking and seasonal campaigns (by their names) are left out.`,
        src: ['ADS', 'DERIVED'] });
    }

    /* 2 · pause: running campaigns that spend and never sell — only once that is very unlikely to be bad luck */
    const agClicks = agRows.reduce((t, x) => t + (x.c || 0), 0), agOrders = agRows.reduce((t, x) => t + (x.o || 0), 0);
    const cvrC = agClicks > 0 ? agOrders / agClicks : 0;
    const needC = cvrC > 0 ? Math.min(PAUSE_MAX_CLICKS, Math.max(PAUSE_MIN_CLICKS, Math.ceil(PAUSE_EXPECT / cvrC))) : PAUSE_MAX_CLICKS;
    const NAME_PA = 'No running campaign spends without a sale';
    if (noAg) notRun('pause', NAME_PA, noAg);
    else {
      const dead = rows.filter(r => live(r) && r.sp > 0 && !(r.o > 0) && !(r.s > 0) && (r.cl || 0) >= needC).sort((p, q) => q.sp - p.sp);
      if (!dead.length) out.push({ id: 'pause', name: NAME_PA, st: 'pass' });
      else {
        const top = dead[0], sp = dead.reduce((t, r) => t + r.sp, 0);
        const odds = cvrC > 0 ? Math.round(1 / Math.pow(1 - cvrC, needC)) : null;
        out.push({ id: 'pause', name: NAME_PA, st: 'found', sev: 'high', cat: 'Pause',
          title: `${cnt(dead.length)} ${plural(dead.length, 'campaign')} spent with no sales`,
          act: `Pausing ${quote(top.name || top.cid)} could be worth considering — ${dollars(top.sp)} on ${cnt(top.cl)} clicks over 30 days without an order.`,
          why: `At your ${(cvrC * 100).toFixed(1)}% conversion rate, ${needC} clicks would usually bring about ${PAUSE_EXPECT} orders${odds ? ` — none at all happens by chance only about 1 time in ${odds}` : ''}. A look at its targets first, or a pause, stops the spend.`,
          money: { v: sp, l: 'their spend, 30 days', kind: 'waste' },
          per: perMap(dead.map(r => [r.brand + '|' + r.cid, r.sp])), full: dead,
          kv: [['Campaigns', cnt(dead.length)], ['Their spend', dollars(sp)], ['Clicks before judging', String(needC)]],
          ev: { head: ['Campaign', 'Clicks', 'Spend', 'Orders'].concat(stockHead), num: [1, 2, 3, 4, 5], n: dead.length,
            rows: dead.slice(0, EV_CAP).map(r => campRow(r, [cnt(r.cl), dollars(r.sp), '0'])),
            tot: ['Total', cnt(sum(dead, r => r.cl)), dollars(sp), '0', '', ''],
            jump: dead.map(r => r.brand + '|' + r.cid), text: `${dead.length === 1 ? 'It is marked' : 'They are marked'} "Spend, no sales" in Campaign performance, below.` },
          how: `Running campaigns with spend and no order in the 30 days after ${needC} or more clicks — enough for ${PAUSE_EXPECT} orders at the account's own conversion rate (orders ÷ clicks over every campaign in view), and never fewer than ${PAUSE_MIN_CLICKS}.`,
          src: ['ADS', 'DERIVED'] });
      }
    }

    /* 3 · stop a search term: spend and no order — only once that is very unlikely to be bad luck */
    const NAME_B = 'No search term spends without orders';
    if (noTerms) notRun('burn', NAME_B, noTerms);
    else {
      const clicks = terms.reduce((t, r) => t + (r.c || 0), 0), orders = terms.reduce((t, r) => t + (r.o || 0), 0);
      const cvr = clicks > 0 ? orders / clicks : 0;
      const need = cvr > 0 ? Math.min(BURN_MAX_CLICKS, Math.max(CP_MIN_CLICKS, Math.ceil(BURN_EXPECT / cvr))) : BURN_MAX_CLICKS;
      const odds = cvr > 0 ? Math.round(1 / Math.pow(1 - cvr, need)) : null;
      const list = terms.filter(r => r.sp > 0 && !(r.o > 0) && r.c >= need).sort((p, q) => q.sp - p.sp);
      if (!list.length) out.push({ id: 'burn', name: NAME_B, st: 'pass' });
      else {
        const top = list[0], burned = list.reduce((t, r) => t + r.sp, 0);
        out.push({ id: 'burn', name: NAME_B, st: 'found', sev: 'med', cat: 'Pause',
          title: `${cnt(list.length)} search ${plural(list.length, 'term')} spent with no order`,
          act: `Adding ${quote(top.t)} as a negative in ${esc(cname(top.brand, top.cid))} might be worth it — ${dollars(top.sp)} on ${top.c} clicks and no order.`,
          why: `At your ${(cvr * 100).toFixed(1)}% conversion rate, ${need} clicks would usually bring about ${BURN_EXPECT} orders${odds ? ` — none at all happens by chance only about 1 time in ${odds}` : ''}. A negative stops paying for that search without touching the rest.`,
          money: { v: burned, l: 'spent with no order, 30 days', kind: 'waste' },
          per: perMap(list.map(r => [r.brand + '|' + r.cid, r.sp])), full: list,
          kv: [['Search terms', cnt(list.length)], ['Spend', dollars(burned)], ['Clicks before judging', String(need)]],
          ev: { head: ['Search term', 'Campaign', 'Clicks', 'Spend'], num: [2, 3],
            n: list.length, rows: list.slice(0, EV_CAP).map(r => ({ c: [esc(r.t), esc(cname(r.brand, r.cid)), String(r.c), dollars(r.sp)], k: r.brand + '|' + r.cid, d: r })),
            tot: ['Total', '', cnt(sum(list, r => r.c)), dollars(burned)] },
          how: `Search terms with no order after ${need} or more clicks in the 30 days: enough for ${BURN_EXPECT} orders at the account's own conversion rate (orders ÷ clicks over every search term in view), and never fewer than ${CP_MIN_CLICKS}.`,
          src: ['ADS', 'DERIVED'], link: { tab: 'St', v: 'burn', t: 'Open Search Term Analysis · Burning Money' } });
      }
    }

    /* 4 and 5 · stock: out of stock, and about to run out */
    const liveAds = agRows.filter(x => x.st === 'E' && x.sku);
    const bySku = rule => {
      const m = {};
      liveAds.forEach(x => {
        const st = stockOf(x);
        if (!rule(x, st)) return;
        const k = x.brand + '|' + x.sku;
        const r = m[k] || (m[k] = { brand: x.brand, sku: x.sku, a: x.a, stock: st, o: 0, s: 0, sp: 0, camps: new Set(), ks: new Set() });
        r.o += x.o || 0;
        r.s += x.s || 0;
        r.sp += x.sp || 0;
        r.camps.add(cname(x.brand, x.cid));
        r.ks.add(x.brand + '|' + x.cid);
      });
      return Object.values(m);
    };
    const NAME_O = 'No advertised product is out of stock', NAME_L = 'No advertised product runs out within ' + LOW_COVER + ' days';
    if (noAg || !HS.stock) {
      notRun('oos', NAME_O, noAg || (stockWait ? 'wait' : noStock));
      notRun('low', NAME_L, noAg || (stockWait ? 'wait' : noStock));
    } else {
      const oos = bySku(x => isOut(x) && x.o > 0).sort((p, q) => q.s - p.s);
      if (!oos.length) out.push({ id: 'oos', name: NAME_O, st: 'pass' });
      else {
        const top = oos[0], sales = oos.reduce((t, r) => t + r.s, 0);
        out.push({ id: 'oos', name: NAME_O, st: 'found', sev: 'high', cat: 'Restock',
          title: `${cnt(oos.length)} advertised ${plural(oos.length, 'SKU is', 'SKUs are')} out of FBA stock`,
          act: `Restocking ${esc(top.sku)} may be worth putting first — its ads sold ${dollars(top.s)} in 30 days and its FBA stock is 0${stockOld(top.brand)}.`,
          why: 'While a product is out of stock, Amazon usually stops showing its ads, and the sales they were bringing pause with them.' + fcSaid(oos),
          money: { v: sales, l: 'their ad sales, 30 days', kind: 'risk' }, full: oos,
          kv: [['Their ad sales', dollars(sales)], ['Their ad orders', cnt(oos.reduce((t, r) => t + r.o, 0))], stockKv],
          ev: { head: ['SKU', 'ASIN', 'Campaign', 'FBA stock', 'Ad spend', 'Ad orders', 'Ad sales'], num: [3, 4, 5, 6],
            n: oos.length, rows: oos.slice(0, EV_CAP).map(r => ({ c: [esc(r.sku), asinCell(r.a), esc([...r.camps].join(', ')), '0', dollars(r.sp), cnt(r.o), dollars(r.s)],
              t: 'adh-k0', k: [...r.ks].join(','), d: r })),
            tot: ['Total', '', '', '0', dollars(sum(oos, r => r.sp)), cnt(sum(oos, r => r.o)), dollars(sales)] },
          how: 'An ad that is running (ad, ad group and campaign all enabled) and sold in the 30 days, on a SKU whose FBA stock is 0, with none in FC transfer.' + stockHow,
          src: ['ADS', 'STOCK'] });
      }
      // (at 0 in FBA with units in FC transfer: not out of stock, above. It can still run low, on the days the transfer covers)
      const low = bySku((x, st) => {
        const d = daysOf(x, st);
        return adsStockUnits(st, fcOf(x.brand, x.sku)) > 0 && x.o > 0 && d != null && d < LOW_COVER;
      }).map(r => Object.assign(r, { exact: daysOf(r, r.stock), days: Math.max(1, Math.floor(daysOf(r, r.stock))) })).sort((p, q) => p.exact - q.exact);
      if (!low.length) out.push({ id: 'low', name: NAME_L, st: 'pass' });
      else {
        const top = low[0];
        out.push({ id: 'low', name: NAME_L, st: 'found', sev: 'med', cat: 'Restock',
          title: `${cnt(low.length)} advertised ${plural(low.length, 'SKU', 'SKUs')} could run out within ${LOW_COVER} days`,
          act: `${esc(top.sku)} has about ${top.days} ${plural(top.days, 'day')} of stock left — sending more soon, and easing its bids until it lands, could keep it selling${stockOld(top.brand)}.`,
          why: 'Ads speed up the sales of a SKU that is about to run out. Slowing them a little keeps it on sale until the next shipment arrives.',
          money: { v: null, l: 'fewest days left', text: top.days + ' ' + plural(top.days, 'day'), kind: 'plain' }, full: low,
          kv: [['Fewest days left', String(top.days)], ['Their ad sales', dollars(low.reduce((t, r) => t + r.s, 0))], stockKv],
          ev: { head: ['SKU', 'ASIN', 'Campaign', 'FBA stock', 'Units a day', 'Days left', 'Ad orders', 'Ad sales'], num: [3, 4, 5, 6, 7],
            n: low.length, rows: low.slice(0, EV_CAP).map(r => {
              const pd = r.a ? (beOf(r.a) || {}).perDay : null;
              const fc = fcOf(r.brand, r.sku);
              return { c: [esc(r.sku), asinCell(r.a), esc([...r.camps].join(', ')), fc > 0 ? `<span title="${cnt(fc)} more in FC transfer, counted in the days left">${cnt(r.stock)}</span>` : cnt(r.stock), pd ? pd.toFixed(1) : '—', String(r.days), cnt(r.o), dollars(r.s)],
                t: tint({ st: r.stock, days: r.exact, fc }), k: [...r.ks].join(','), d: r };
            }),
            tot: ['Total', '', '', cnt(sum(low, r => r.stock)), '', '', cnt(sum(low, r => r.o)), dollars(sum(low, r => r.s))] },
          how: `FBA stock, with the units in FC transfer, ÷ units a day over the product's last four finished weeks (about the last month's pace), under ${LOW_COVER} days, on a running ad that sold in the 30 days.${stockHow}`,
          src: ['ADS', 'STOCK', 'DERIVED'] });
      }
    }

    /* 8, 9, 10 · MONEY GOING WHERE IT CANNOT COME BACK (the TrainAdz comparison, 18 Nov 2026): running ads that still spend on
     * a product out of FBA stock, or on a listing Amazon has taken out of search; and products whose ad spend is above all their
     * sales (TACoS over 100%) — a loss whatever the unit cost, so it needs no costs. */
    // The running ads (ad enabled) that spent in the 30 days, per SKU matching rule, with their campaigns and spend per campaign.
    // ads: each running product ad behind the figure (its campaign, ad group, names and 30-day spend), the same rows added up
    // here — what "Pause these" lists and pauses (stakePaint, pzModel), so its figures are the suggestion's own.
    const agName = (b, ag) => (ag ? ((c.ag[b] || {}).names || {})[ag] || '' : '');
    const spendBySku = rule => {
      const m = {};
      liveAds.forEach(x => {
        if (!(x.sp > 0) || !rule(x)) return;
        const k = x.brand + '|' + x.sku;
        const r = m[k] || (m[k] = { brand: x.brand, sku: x.sku, a: x.a, o: 0, s: 0, sp: 0, camps: new Set(), per: {}, ads: [] });
        r.o += x.o || 0;
        r.s += x.s || 0;
        r.sp += x.sp || 0;
        r.camps.add(cname(x.brand, x.cid));
        const ck = x.brand + '|' + x.cid;
        r.per[ck] = (r.per[ck] || 0) + x.sp;
        r.ads.push({ cid: x.cid ? String(x.cid) : '', ag: x.ag ? String(x.ag) : '', cn: x.cid ? cname(x.brand, x.cid) : '', agn: agName(x.brand, x.ag), sp: x.sp });
      });
      return Object.values(m).sort((p, q) => q.sp - p.sp);
    };
    const perOf = list => perMap([].concat(...list.map(r => Object.entries(r.per))));
    // The weekly store: the last finished week any product has an ad figure for, and the four finished weeks ending on it.
    const wRows = (typeof WEEKLY !== 'undefined' && WEEKLY.rows) || {};
    const weeklyOk = Object.keys(wRows).length > 0;
    let wLast = '';
    if (weeklyOk) {
      Object.values(wRows).forEach(r => Object.keys((r && r.weeks) || {}).forEach(k => { if (k > wLast && r.weeks[k].spend != null) wLast = k; }));
      if (wLast && !wWeekDone(wLast)) wLast = sdShift(wLast, -7);
    }
    const W4 = wLast ? [sdShift(wLast, -21), sdShift(wLast, -14), sdShift(wLast, -7), wLast] : [];
    const wkTxt = k => dayTxt(k) + '–' + dayTxt(sdShift(k, 6));
    const w4Txt = W4.length ? dayTxt(W4[0]) + '–' + dayTxt(sdShift(wLast, 6)) : '';
    HS.w4 = W4.length ? { end: sdShift(wLast, 6), txt: w4Txt } : null;   // for "Data as of"
    // An ASIN's ad spend in the last finished week (null when the weekly store does not have it).
    const lastWkSp = a => {
      const c = wLast && a && wRows[a] && wRows[a].weeks ? wRows[a].weeks[wLast] : null;
      return c && c.spend != null ? c.spend : (wLast && a && wRows[a] ? 0 : null);
    };
    const stillTxt = wk => (wk > 0 ? `, ${dollars(wk)} of the product's last week (${wkTxt(wLast)})` : '');

    /* 8 · pause: ads still spending on a product that is out of FBA stock */
    const NAME_OS = 'No running ad spends on a product that is out of FBA stock';
    if (noAg || !HS.stock) notRun('oosSpend', NAME_OS, noAg || (stockWait ? 'wait' : noStock));
    else {
      // Where the weekly store has the product, it must still have spent in the last finished week — otherwise it has stopped.
      const list = spendBySku(isOut).map(r => Object.assign(r, { wk: lastWkSp(r.a), fcNo: fcGap.includes(r.brand) })).filter(r => r.wk == null || r.wk > 0);
      if (!list.length) { ADS_OOS_FIG = { v: 0, n: 0, brands: brands.slice() }; out.push({ id: 'oosSpend', name: NAME_OS, st: 'pass' }); }
      else {
        const top = list[0], sp = sum(list, r => r.sp), wk = sum(list, r => r.wk);
        ADS_OOS_FIG = { v: sp, n: list.length, brands: brands.slice() };
        out.push({ id: 'oosSpend', name: NAME_OS, st: 'found', sev: 'high', cat: 'Pause', skus: list, wkTxt: wLast ? wkTxt(wLast) : '',
          title: `Ads are still spending on ${cnt(list.length)} out-of-stock ${plural(list.length, 'SKU')}`,
          act: `Pausing the ads of ${esc(top.sku)} until it is back in stock may be worth it — they spent ${dollars(top.sp)} in 30 days${stillTxt(top.wk)}, and its FBA stock is 0${stockOld(top.brand)}.`,
          why: 'A click on a product that cannot be bought cannot turn into an order. Amazon usually stops these ads by itself, but not always — a family with other sizes in stock, or a stock figure that lags, keeps them running.' + fcSaid(list),
          money: { v: sp, l: 'their ad spend, 30 days', kind: 'waste' },
          per: perOf(list), full: list,
          kv: [['SKUs', cnt(list.length)], ['Their ad spend, 30 days', dollars(sp)]].concat(wLast ? [[`Last week (${wkTxt(wLast)})`, dollars(wk)]] : []).concat([stockKv]),
          ev: { head: ['SKU', 'ASIN', 'Campaign', 'FBA stock', 'Ad spend', 'Last week', 'Ad orders', 'Ad sales'], num: [3, 4, 5, 6, 7],
            n: list.length, rows: list.slice(0, EV_CAP).map(r => ({ c: [esc(r.sku), asinCell(r.a), esc([...r.camps].join(', ')), '0', dollars(r.sp),
              r.wk == null ? '—' : dollars(r.wk), cnt(r.o), dollars(r.s)], t: 'adh-k0', k: Object.keys(r.per).join(','), d: r })),
            tot: ['Total', '', '', '0', dollars(sp), wLast ? dollars(wk) : '—', cnt(sum(list, r => r.o)), dollars(sum(list, r => r.s))] },
          how: 'Ads that are running (ad enabled) and spent in the 30 days, on a SKU whose FBA stock is 0, with none in FC transfer'
            + (wLast ? ` — and, where the weekly figures have the product, that still spent in the last finished week (${wkTxt(wLast)}; "Last week" is the whole product's (ASIN's) ad spend that week)` : '') + '.' + stockHow,
          src: ['ADS', 'STOCK'].concat(wLast ? ['WEEKLY'] : []) });
      }
    }

    /* 9 · fix the listing: ads still spending on a listing Amazon has taken out of search */
    const NAME_SU = 'No running ad spends on a listing Amazon has taken out of search';
    const supOf = x => {
      const v = HS.amz && x.sku ? HS.amz.get(x.brand + '|' + x.sku) : null;
      const s = v && v.st ? String(v.st).toUpperCase() : '';
      return s && s.includes('BUYABLE') && !s.includes('DISCOVERABLE') ? s : '';
    };
    const amzWait = HS.src.amz === 'loading' || HS.src.amz === 'idle';
    if (noAg) notRun('sup', NAME_SU, noAg);
    else if (!HS.amz) notRun('sup', NAME_SU, amzWait ? 'wait' : HS.src.amz === 'none' ? 'needs Amazon\'s listing status (Image Manager or Listing Errors right)' : 'Amazon\'s listing status (the Image Manager snapshot) could not be read');
    else {
      const list = spendBySku(x => !!supOf(x)).map(r => Object.assign(r, { wk: lastWkSp(r.a), amzSt: supOf(r) }));
      const saw = brands.filter(b => HS.amzAt[b]).map(b => (brands.length > 1 ? (BRAND_NAME[b] || b) + ' ' : '') + dayTxt(new Date(HS.amzAt[b]))).join(', ');
      if (!list.length) out.push({ id: 'sup', name: NAME_SU, st: 'pass' });
      else {
        const top = list[0], sp = sum(list, r => r.sp);
        out.push({ id: 'sup', name: NAME_SU, st: 'found', sev: 'high', cat: 'Fix listing',
          title: `Ads are spending on ${cnt(list.length)} ${plural(list.length, 'listing')} Amazon has taken out of search`,
          act: `Fixing ${esc(top.sku)}'s listing first may be worth it — Amazon shows it as buyable but not in search, yet its ads spent ${dollars(top.sp)} in 30 days${stillTxt(top.wk)}.`,
          why: 'A listing out of search sells only through a direct link; its ads tend to stop serving or to convert poorly until the listing is back. Listing Errors shows what Amazon wants fixed.',
          money: { v: sp, l: 'their ad spend, 30 days', kind: 'waste' },
          per: perOf(list), full: list,
          kv: [['Listings', cnt(list.length)], ['Their ad spend, 30 days', dollars(sp)], ['Status read', saw ? esc(saw) : 'not known']],
          ev: { head: ['SKU', 'ASIN', 'Campaign', 'Amazon status', 'Ad spend', 'Last week', 'Ad orders', 'Ad sales'], num: [4, 5, 6, 7],
            n: list.length, rows: list.slice(0, EV_CAP).map(r => ({ c: [esc(r.sku), asinCell(r.a), esc([...r.camps].join(', ')), esc(r.amzSt), dollars(r.sp),
              r.wk == null ? '—' : dollars(r.wk), cnt(r.o), dollars(r.s)], k: Object.keys(r.per).join(','), d: r })),
            tot: ['Total', '', '', '', dollars(sp), wLast ? dollars(sum(list, r => r.wk)) : '—', cnt(sum(list, r => r.o)), dollars(sum(list, r => r.s))] },
          how: `Ads that are running (ad enabled) and spent in the 30 days, on a SKU whose Amazon status is buyable but not discoverable — the rule Listing Health's "Suppressed from search" uses — as the Image Manager last read it${saw ? ` (${saw})` : ''}.`,
          src: ['ADS', 'AMZ'].concat(wLast ? ['WEEKLY'] : []), link: { tab: 'Lerr', t: 'Open Listing Errors' } });
      }
    }

    /* 10 · ad spend above sales: products whose ads cost more than everything they sold (TACoS over 100%), four finished weeks */
    const NAME_T = 'No advertised product spends more on ads than it sells';
    if (!weeklyOk || !W4.length) {
      notRun('tacos', NAME_T, !(can('weekly') || can('profit') || can('audit')) ? 'needs the weekly sales (PPC & Organic, Profit or Audit right)'
        : weeklyOk ? 'the weekly figures have no ad spend yet' : 'the weekly sales could not be read');
    } else {
      // the campaigns each ASIN is advertised in over the 30 days, with its spend in each — for the names, the jump and the stake
      // (and each ASIN's SKUs among the ads, for the SKU column)
      const campsOf = {}, skusOf = {};
      agRows.forEach(x => {
        if (x.a && x.sku) (skusOf[x.a] || (skusOf[x.a] = new Set())).add(x.sku);
        if (!x.a || !(x.sp > 0)) return;
        const m = campsOf[x.brand + '|' + x.a] || (campsOf[x.brand + '|' + x.a] = {});
        m[x.brand + '|' + x.cid] = (m[x.brand + '|' + x.cid] || 0) + x.sp;
      });
      const rowOf = {};
      rows.forEach(r => { rowOf[r.brand + '|' + r.cid] = r; });
      const inView = new Set(brands);
      let inv = 0;
      const list = [];
      Object.entries(wRows).forEach(([a, wr]) => {
        if (!wr || !wr.weeks || (wr.brand ? !inView.has(wr.brand) : brands.length < 2)) return;
        let sp = 0, rev = 0;
        W4.forEach(k => {
          const c = wr.weeks[k];
          if (!c) return;
          sp += c.spend || 0;
          rev += c.rev || 0;
        });
        if (!(sp >= TACOS_MIN_SPEND) || !(sp > rev)) return;
        const b = wr.brand || '', per = campsOf[b + '|' + a] || {}, ks = Object.keys(per);
        if (ks.length && ks.every(k => rowOf[k] && rowOf[k].invest)) {
          inv++;
          return;
        }
        list.push({ a, brand: b, sp, rev, tacos: rev > 0 ? sp / rev * 100 : null, ks, per, ex: sp - rev, skus: [...(skusOf[a] || [])] });
      });
      list.sort((p, q) => q.ex - p.ex);
      if (!list.length) out.push({ id: 'tacos', name: NAME_T, st: 'pass' });
      else {
        const top = list[0], sp = sum(list, r => r.sp), rev = sum(list, r => r.rev), ex = sum(list, r => r.ex);
        // the money above sales, shared over each product's campaigns by its 30-day spend in them
        const pairs = [];
        list.forEach(r => {
          const tot = r.ks.reduce((t, k) => t + r.per[k], 0);
          if (tot > 0) r.ks.forEach(k => pairs.push([k, r.ex * r.per[k] / tot]));
          else pairs.push(['a|' + r.brand + '|' + r.a, r.ex]);
        });
        const camps = r => [...new Set(r.ks.map(k => cname(k.split('|')[0], k.split('|').slice(1).join('|'))))].join(', ') || '—';
        out.push({ id: 'tacos', name: NAME_T, st: 'found', sev: 'high', cat: 'Lower bids',
          title: `${cnt(list.length)} ${plural(list.length, 'product spends', 'products spend')} more on ads than ${list.length === 1 ? 'it sells' : 'they sell'}`,
          act: `${esc(top.a)} might be worth looking at first — ${dollars(top.sp)} of ad spend on ${dollars(top.rev)} of sales (${top.tacos == null ? 'no sales' : pct(top.tacos) + ' TACoS'}) over ${w4Txt}. Lowering its bids, or pausing its weakest targets, stops the loss.`,
          why: 'When the ads cost more than everything a product sold — organic sales included — it loses money whatever its unit cost, so this needs no costs to be sure.'
            + (inv ? ` ${cnt(inv)} more ${plural(inv, 'product is', 'products are')} advertised only in launch, ranking or seasonal campaigns and ${inv === 1 ? 'is' : 'are'} left out, as ${inv === 1 ? 'it may be' : 'they may be'} meant to cost more for a while.` : ''),
          money: { v: ex, l: 'ad spend beyond their sales, 4 weeks', kind: 'waste' },
          per: perMap(pairs), full: list,
          kv: [['Products', cnt(list.length)], ['Their ad spend', dollars(sp)], ['Their sales', dollars(rev)], ['Their TACoS', rev > 0 ? pct(sp / rev * 100) : '—']],
          ev: { head: ['ASIN', 'SKU', 'Campaigns', 'Ad spend', 'Sales', 'TACoS', 'Above sales'], num: [3, 4, 5, 6], n: list.length,
            rows: list.slice(0, EV_CAP).map(r => ({ c: [asinCell(r.a), esc(r.skus.join(', ') || '—'), esc(camps(r)), dollars(r.sp), dollars(r.rev), r.tacos == null ? 'no sales' : pct(r.tacos), dollars(r.ex)],
              k: r.ks.join(',') || undefined, d: r })),
            tot: ['Total', '', '', dollars(sp), dollars(rev), rev > 0 ? pct(sp / rev * 100) : '—', dollars(ex)] },
          how: `Each product's (ASIN's) ad spend and all its sales — ads and organic — over the four finished weeks ${w4Txt}, from the weekly store; listed when the spend is at least ${dollars(TACOS_MIN_SPEND)} and above the sales. "Above sales" is the spend beyond them. Launch, ranking and seasonal campaigns (by their names) are left out.`,
          src: ['WEEKLY', 'ADS', 'DERIVED'] });
      }
    }

    /* 6 · raise bids: running campaigns under the range, whose selling products have stock to spare */
    const NAME_R = `No campaign ${W.one ? `under ${W.low} ACoS` : 'well under its target ACoS'} has stock to spare`;
    if (noAg || !tgtIn) notRun('raise', NAME_R, noAg || 'wait');
    else if (!HS.stock) notRun('raise', NAME_R, stockWait ? 'wait' : noStock);
    else {
      // (r.be: its products' unit costs are known. Then their own target counts too, where it is lower than the brand's)
      const grow = judged.filter(r => atgIs(r.acos, bandOf(r.brand)) === 'low' && (!(r.be > 0) || atgRoom(r.acos, r.brand, r.tgt))).map(r => {
        const s = campStock[r.brand + '|' + r.cid] || [];
        const known = s.filter(x => x.st != null), days = known.filter(x => x.up != null).map(x => x.up);   // FBA alone: upOf
        return Object.assign({ known: known.length, out: known.some(x => x.st <= 0), minDays: days.length ? Math.min(...days) : null }, r);
      }).filter(r => r.known > 0 && !r.out && (r.minDays == null || r.minDays >= RAISE_COVER)).sort((p, q) => q.s - p.s);
      if (!grow.length) out.push({ id: 'raise', name: NAME_R, st: 'pass' });
      else {
        const top = grow[0], sales = grow.reduce((t, r) => t + r.s, 0), sp = grow.reduce((t, r) => t + r.sp, 0);
        out.push({ id: 'raise', name: NAME_R, st: 'found', sev: 'low', cat: 'Raise bids',
          title: `${cnt(grow.length)} ${plural(grow.length, 'campaign has', 'campaigns have')} room to grow`,
          act: `${quote(top.name || top.cid)} might be worth a small bid increase — its ACoS is ${pct(top.acos)} on ${dollars(top.s)} of ad sales, ${top.minDays != null ? `with about ${cnt(Math.round(top.minDays))} days of FBA stock` : 'with stock in hand'}.`,
          why: `Under ${W.low}${W.one ? ' ACoS' : ''} there is room to bid a little higher and still stay ${W.set ? `under ${W.one ? `your ${W.top} target` : 'it'}` : `inside the ${W.range} range`} — usually more impressions, and more sales. Raising gently (say 10%) and looking again after a week keeps it safe. Only campaigns whose selling products have at least ${RAISE_COVER} days of FBA stock are listed.`,
          money: { v: sales, l: 'their ad sales, 30 days', kind: 'gain' }, full: grow,
          kv: [['Campaigns', cnt(grow.length)], ['Their ad sales', dollars(sales)], ['Their ACoS', pct(sp / sales * 100)]],
          ev: { head: ['Campaign', 'ACoS', 'Spend', 'Ad sales', 'Orders'].concat(stockHead), num: [1, 2, 3, 4, 5, 6], n: grow.length,
            rows: grow.slice(0, EV_CAP).map(r => campRow(r, [pct(r.acos), dollars(r.sp), dollars(r.s), cnt(Math.round(r.o))])),
            tot: ['Total', pct(sp / sales * 100), dollars(sp), dollars(sales), cnt(Math.round(sum(grow, r => r.o))), '', ''],
            jump: grow.map(r => r.brand + '|' + r.cid), text: `${grow.length === 1 ? 'It is the blue row' : 'They are the blue rows'} in Campaign performance, below.` },
          how: `Running campaigns with ${MIN_ORDERS} or more orders in the 30 days and an ACoS under ${W.low}, where every SKU that sold through them is in FBA stock with at least ${RAISE_COVER} days of it at its pace over the last four finished weeks (or the pace is not known). Units in FC transfer are not counted for a raise.${tgtSaid}${stockHow}`,
          src: ['ADS', 'STOCK', 'DERIVED'] });
      }
    }

    /* 7 · turn back on: paused ads that were selling inside the range, with stock to sell */
    const NAME_A = `No paused ad was selling at or under ${topA(1)}`;
    if (noAg || !tgtIn) notRun('resume', NAME_A, noAg || 'wait');
    else if (!HS.stock) notRun('resume', NAME_A, stockWait ? 'wait' : noStock);
    else {
      const list = agRows.filter(x => {
        if (!x.st || x.st === 'E' || x.st === 'A' || x.st === '?' || !(x.o >= 3) || !(x.s > 0) || !x.a) return false;
        const st = stockOf(x), d = upOf(x, st);
        return atgIs(x.sp / x.s * 100, bandOf(x.brand)) !== 'high' && st > 0 && (d == null || d >= LOW_COVER);
      }).sort((p, q) => q.s - p.s);
      if (!list.length) out.push({ id: 'resume', name: NAME_A, st: 'pass' });
      else {
        const top = list[0], sales = list.reduce((t, x) => t + x.s, 0);
        const where = x => ((CP_STATE[x.st] || {}).t || 'Paused');
        out.push({ id: 'resume', name: NAME_A, st: 'found', sev: 'low', cat: 'Turn back on',
          title: `${cnt(list.length)} paused ${plural(list.length, 'ad was', 'ads were')} selling at or under ${topA(list.length)}`,
          act: `Turning ${esc(top.sku || top.a)} in ${esc(cname(top.brand, top.cid))} back on could be worth a look — ${top.o} orders at ${pct(top.sp / top.s * 100)} ACoS, and ${stockOf(top).toLocaleString('en-US')} in stock.`,
          why: `${list.length === 1 ? 'It was' : 'They were'} bringing orders inside your ACoS range, and there is stock to sell.`,
          money: { v: sales, l: 'their ad sales, 30 days', kind: 'gain' }, full: list,
          kv: [['Paused ads', cnt(list.length)], ['Their ad sales', dollars(sales)], ['Their orders', cnt(list.reduce((t, x) => t + x.o, 0))]],
          ev: { head: ['SKU', 'ASIN', 'Campaign', 'Status', 'Orders', 'Ad sales', 'ACoS'].concat(stockHead), num: [4, 5, 6, 7, 8],
            n: list.length, rows: list.slice(0, EV_CAP).map(x => {
              const s = { sku: x.sku, st: stockOf(x), fc: fcOf(x.brand, x.sku), days: daysOf(x, stockOf(x)), n: 1 };
              return { c: [esc(x.sku || '—'), asinCell(x.a), esc(cname(x.brand, x.cid)), esc(where(x)), cnt(x.o), dollars(x.s), pct(x.sp / x.s * 100)].concat(stockCells(s)), t: tint(s), k: x.brand + '|' + x.cid, d: x };
            }),
            tot: ['Total', '', '', '', cnt(sum(list, x => x.o)), dollars(sales), pct(sum(list, x => x.sp) / sales * 100), '', ''] },
          how: `Paused (not archived) ads with 3 or more orders in the 30 days at an ACoS of ${W.top} or less, FBA stock in hand and at least ${LOW_COVER} days of it (units in FC transfer are not counted).${tgtSaid}${stockHow}`,
          src: ['ADS', 'STOCK'], link: { tab: 'St', v: 'cp', t: 'Open Search Term Analysis · Campaign × product' } });
      }
    }

    /* data notes: what the suggestions above cannot see */
    // --- a brand missing (or partly missing) from the 30-day figures ---
    const short = cover.filter(x => x.agP < COVER_MIN || (x.stP != null && x.stP < COVER_MIN));
    if (short.length) {
      const lowP = x => Math.min(x.agP, x.stP == null ? Infinity : x.stP);
      short.sort((p, q) => lowP(p) - lowP(q));
      const w = short[0], agS = w.agP < COVER_MIN, stS = w.stP != null && w.stP < COVER_MIN;
      const parts = [agS ? 'campaign' : '', stS ? 'search-term' : ''].filter(Boolean).join(' and ');
      const gone = [w.agP < 1 ? 'campaign' : '', w.stP != null && w.stP < 1 ? 'search-term' : ''].filter(Boolean).join(' or ');
      const missing = short.reduce((t, x) => t + Math.max(0, x.tr - Math.min(x.ag, x.st == null ? x.ag : x.st)), 0);
      const others = cover.filter(x => !short.includes(x)).map(x => x.name);
      const cell = (v, p) => `<span${p < COVER_MIN ? ' class="ui-neg"' : ''}>${dollars(v)} · ${pct0(p)}</span>`;
      out.push({ id: 'data', st: 'note',
        text: (gone ? `${w.name} isn't in last night's 30-day ${gone} figures` : `The 30-day ${parts} figures hold only ${pct0(lowP(w))} of ${w.name}'s ad spend`)
          + (short.length > 1 ? `, and ${namesOf(short.slice(1))}'s are short too` : '')
          + ` — about ${dollars(missing)} of ad spend from ${dayTxt(w.from)} to ${dayTxt(w.to)} is missing, so the suggestions here `
          + (gone ? (others.length ? `cover ${others.join(' and ')} only` : `cannot see ${namesOf(short)}`) : `may miss some of ${namesOf(short)}'s campaigns`)
          + '. It needs the nightly run to bring it in.',
        ev: { head: ['Brand', 'Overview', 'Campaign figures', 'Search-term figures'], num: [1, 2, 3],
          rows: cover.map(x => [esc(x.name), dollars(x.tr), cell(x.ag, x.agP), x.st == null ? '…' : cell(x.st, x.stP)]) } });
    }
    // --- figures that are old ---
    const day = t => (/^\d{4}-\d{2}-\d{2}/.test(String(t)) ? String(t).slice(0, 10) : null);
    const built = [day(c.at), day(HS.at)].filter(Boolean).sort()[0];
    if (built) {
      const age = Math.round((new Date(sdToday() + 'T00:00:00Z') - new Date(built + 'T00:00:00Z')) / 864e5);
      if (age > STALE_DAYS) out.push({ id: 'fresh', st: 'note', text: `The 30-day ad figures were last built on ${dayTxt(built)} (${age} days ago), so these suggestions may be a little behind.` });
    }
    /* EXCEL (3 Dec 2026, the page kit): each suggestion's sheet for the Overview's download, made only when the file is
     * downloaded — its rows exactly as its table lists them, every figure a number, a product row starting with ASIN, parent
     * ASIN, SKU and title, a campaign row with the campaign's state and what it advertises, and the action proposed for the
     * row. [sheet name, columns, proposed action] per suggestion. */
    const advOf = {};
    agRows.forEach(x => {
      const k = x.brand + '|' + x.cid, m = advOf[k] || (advOf[k] = { a: new Set(), s: new Set() });
      if (x.a) m.a.add(String(x.a).toUpperCase());
      if (x.sku) m.s.add(x.sku);
    });
    const xlAdv = (b, cid, w) => [...((advOf[b + '|' + cid] || {})[w] || [])].join(', ') || null;
    const xlBrand = ['Brand', 'text', r => BRAND_NAME[r.d.brand] || r.d.brand || null];
    const xlCamp = figs => [['Campaign', 'text', r => r.d.name || cname(r.d.brand, r.d.cid)], ['State', 'text', r => adshCpState(r.d)], xlBrand,
      ['Campaign ID', 'text', r => adshId(r.d.cid)]].concat(figs, [
      ['FBA stock (tightest SKU)', 'int', r => { const s = tight(r.d); return s ? s.st : null; }],
      ['In FC transfer (tightest SKU)', 'int', r => { const s = tight(r.d); return s && s.fc != null ? s.fc : null; }], ['Days left (FBA + FC transfer)', 'int', r => adshDays(tight(r.d))],
      ['Tightest SKU', 'text', r => (tight(r.d) || {}).sku || null],
      ['Advertised ASINs', 'text', r => xlAdv(r.d.brand, r.d.cid, 'a')], ['Advertised SKUs', 'text', r => xlAdv(r.d.brand, r.d.cid, 's')]]);
    const xlProd = (get, figs) => pkProdCols(r => get(r.d)).concat([xlBrand], figs);
    const xlOne = d => ({ asin: d.a, sku: d.sku, brand: d.brand });
    const xlCamps = ['Campaigns', 'text', r => [...r.d.camps].join(', ') || null];
    const xlSales = [['Ad orders', 'int', r => r.d.o], ['Ad sales', 'money', r => r.d.s]];
    const XL = {
      lower: ['Lower bids', () => xlCamp([['ACoS', 'pct', r => r.d.acos], ['Spend', 'money', r => r.d.sp], ['Ad sales', 'money', r => r.d.s],
        ['Orders', 'int', r => Math.round(r.d.o)], ['Clicks', 'int', r => r.d.cl], [`Above ${W.one ? W.top : 'target'}`, 'money', r => r.d.over]]),
        r => `Lower bids 10–15%, then look again after a week (ACoS ${pct(r.d.acos)}, above ${TGT(r.d.brand)} of ${atgOf(r.d.brand).set ? bandOf(r.d.brand).high + '%' : atgTxt(bandOf(r.d.brand))})`],
      pause: ['Pause campaigns', () => xlCamp([['Clicks', 'int', r => r.d.cl], ['Spend', 'money', r => r.d.sp], ['Orders', 'int', r => r.d.o || 0], ['Ad sales', 'money', r => r.d.s || 0]]),
        r => `Pause the campaign, or check its targets first (no order after ${cnt(r.d.cl)} clicks)`],
      raise: ['Raise bids', () => xlCamp([['ACoS', 'pct', r => r.d.acos], ['Spend', 'money', r => r.d.sp], ['Ad sales', 'money', r => r.d.s],
        ['Orders', 'int', r => Math.round(r.d.o)], ['Clicks', 'int', r => r.d.cl]]),
        r => `Raise bids about 10%, then look again after a week (ACoS ${pct(r.d.acos)}, under ${bandOf(r.d.brand).low}%)`],
      burn: ['No-sale search terms', () => [['Search term', 'text', r => r.d.t], xlBrand, ['Campaign', 'text', r => cname(r.d.brand, r.d.cid)], ['Campaign ID', 'text', r => adshId(r.d.cid)],
        ['Clicks', 'int', r => r.d.c], ['Spend', 'money', r => r.d.sp], ['Orders', 'int', r => r.d.o || 0], ['Advertised ASINs (the campaign\'s)', 'text', r => xlAdv(r.d.brand, r.d.cid, 'a')]],
        r => `Add "${r.d.t}" as a negative in ${cname(r.d.brand, r.d.cid)}`],
      oos: ['Restock - out of stock', () => xlProd(xlOne, [xlCamps, ['FBA stock', 'int', () => 0], ['Ad spend', 'money', r => r.d.sp]].concat(xlSales)),
        r => `Restock ${r.d.sku}: its FBA stock is 0`],
      low: ['Restock - running low', () => xlProd(xlOne, [xlCamps, ['FBA stock', 'int', r => r.d.stock], ['In FC transfer', 'int', r => fcOf(r.d.brand, r.d.sku)],
        ['Units a day', 'num', r => { const p = r.d.a ? beOf(r.d.a) : null; return p && p.perDay ? Math.round(p.perDay * 10) / 10 : null; }], ['Days left (FBA + FC transfer)', 'int', r => r.d.days]].concat(xlSales)),
        r => `Send more stock soon, and ease its bids until it lands (about ${r.d.days} ${plural(r.d.days, 'day')} left)`],
      oosSpend: ['Out of stock, still spending', () => xlProd(xlOne, [xlCamps, ['FBA stock', 'int', () => 0], ['Ad spend', 'money', r => r.d.sp],
        ['Last full week', 'money', r => r.d.wk]].concat(xlSales)),
        r => `Pause the ads of ${r.d.sku} until it is back in stock`],
      sup: ['Out of search, still spending', () => xlProd(xlOne, [xlCamps, ['Amazon status', 'text', r => r.d.amzSt], ['Ad spend', 'money', r => r.d.sp],
        ['Last full week', 'money', r => r.d.wk]].concat(xlSales)),
        () => 'Fix the listing: Amazon shows it buyable but not in search (Listing Errors says what to fix)'],
      tacos: ['Ad spend above sales', () => xlProd(d => ({ asin: d.a, sku: d.skus, brand: d.brand }), [
        ['Campaigns', 'text', r => [...new Set(r.d.ks.map(k => cname(k.split('|')[0], k.split('|').slice(1).join('|'))))].join(', ') || null],
        ['Ad spend', 'money', r => r.d.sp], ['Sales', 'money', r => r.d.rev], ['TACoS', 'pct', r => r.d.tacos], ['Above sales', 'money', r => r.d.ex]]),
        () => 'Lower its bids, or pause its weakest targets: its ads cost more than all its sales'],
      resume: ['Turn back on', () => xlProd(xlOne, [['Campaign', 'text', r => cname(r.d.brand, r.d.cid)], ['Campaign ID', 'text', r => adshId(r.d.cid)],
        ['Status', 'text', r => (CP_STATE[r.d.st] || {}).t || 'Paused'], ['Orders', 'int', r => r.d.o], ['Ad sales', 'money', r => r.d.s], ['Ad spend', 'money', r => r.d.sp],
        ['ACoS', 'pct', r => (r.d.s > 0 ? r.d.sp / r.d.s * 100 : null)], ['Clicks', 'int', r => r.d.c], ['FBA stock', 'int', r => stockOf(r.d)],
        ['In FC transfer', 'int', r => fcOf(r.d.brand, r.d.sku)], ['Days left (FBA + FC transfer)', 'int', r => adshDays({ st: stockOf(r.d), fc: fcOf(r.d.brand, r.d.sku), days: daysOf(r.d, stockOf(r.d)) })]]),
        r => `Turn the ad back on in ${cname(r.d.brand, r.d.cid)}`],
    };
    out.forEach(f => {
      const x = f.st === 'found' && f.ev && f.ev.rows ? XL[f.id] : null;
      if (x) f.xl = () => ({ name: x[0], cols: x[1]().concat([['Proposed action', 'text', x[2]]]) });
    });
    return out;
  }

  /* ---------- drawing ---------- */
  // The money cell of a finding.
  function moneyCell(m) {
    if (m.v == null) return `<b>${esc(m.text || '—')}</b><small>${esc(m.l)}</small>`;
    const cls = m.kind === 'loss' ? ' class="ui-neg"' : m.kind === 'gain' ? ' class="adh-pos"' : '';
    const v = m.kind === 'loss' ? dollars(-Math.abs(m.v)) : dollars(m.v);
    return `<b${cls}>${v}</b><small>${esc(m.l)}</small>`;
  }
  const pill = sev => `<span class="adh-pill adh-${sev}">${sev === 'crit' || sev === 'high' ? TRI : ''}${SEV[sev].t}</span>`;
  const tags = list => list.map(k => `<span class="adh-src adh-src-${k.toLowerCase()}" title="${esc(SRC[k])}">${k}</span>`).join('');
  // The link to the screen where the finding is acted on; only for a tab this account can open. A real link since UI 4 (17 Dec
  // 2026): its address carries the brand and the view (#st?brand=SP&view=burn), so Ctrl / middle click opens it in a new tab.
  const linkOf = l => {
    if (!(l && can(l.tab.toLowerCase()) && $('tab' + l.tab) && !$('tab' + l.tab).classList.contains('hide'))) return '';
    const key = l.tab[0].toLowerCase() + l.tab.slice(1), b = $('tBrand') ? $('tBrand').value : '';
    const href = typeof pkHref !== 'function' ? '#' + key : key === 'st' ? pkHref('st', { brand: b && b !== 'ALL' ? b : '', view: l.v || '' }) : pkHref(key);
    return `<a class="adh-link" href="${esc(href)}" data-tab="${esc(l.tab)}" data-v="${esc(l.v || '')}">${esc(l.t)} →</a>`;
  };

  // The key to the stock tints, under a table that uses them.
  const TINT_KEY = `<div class="adh-tkey"><span><i class="adh-k0"></i>Out of stock</span><span><i class="adh-k7"></i>Under ${TINT.soon} days</span>`
    + `<span><i class="adh-k15"></i>Under ${TINT.low} days</span><span class="adh-tkn">days of stock (FBA, with the units in FC transfer) at each product's pace over its last four finished weeks</span></div>`;
  // An evidence table: the first EV_ROWS rows, then "Show 25 more" adds ADS_ROWS at a press (22 Dec 2026, Speed: only the rows
  // showing are on the page; every row up to EV_CAP was). key keeps how many are showing over a redraw (HS.exp) and finds the
  // table again (HS.tabs): the suggestion's id, or the data note's place. A total row, over every row; the tint key when a row
  // is tinted. A row with campaign keys (k) opens them in Campaign performance.
  function tableHtml(ev, link, id, key) {
    HS.tabs[key || id] = { ev, link, id };
    return tableBox(key || id) + (ev.rows.some(r => r.t) ? TINT_KEY : '');
  }
  function tableBox(key) {
    const { ev, link, id } = HS.tabs[key];
    const num = new Set(ev.num || []);
    const rows = ev.rows.map(r => (Array.isArray(r) ? { c: r } : r));
    const show = Math.min(rows.length, Math.max(EV_ROWS, HS.exp.get(key) || 0)), open = show > EV_ROWS;
    const cell = (v, j) => `<td${num.has(j) ? ' class="num"' : ''}>${v}</td>`;
    const th = ev.head.map((h, j) => `<th${num.has(j) ? ' class="num"' : ''}>${esc(h)}</th>`).join('');
    // Details (3 Dec 2026, the page kit): a row Sellora knows the campaign or product of opens the details drawer.
    const det = !!id && rows.some(r => r.d);
    const tr = rows.slice(0, show).map((r, i) => {
      const cls = [r.t, i >= EV_ROWS ? 'adh-x' : '', r.k ? 'adh-row' : ''].filter(Boolean).join(' ');
      return `<tr${cls ? ` class="${cls}"` : ''}${r.k ? ` data-k="${esc(r.k)}" tabindex="0" title="Show in Campaign performance, with its products and stock"` : ''}>`
        + r.c.map(cell).join('') + (det ? `<td>${r.d ? `<button type="button" class="sta-linkbtn pk-dlink adh-dr" data-adhdr="${esc(id)}|${i}">Details</button>` : ''}</td>` : '') + '</tr>';
    }).join('');
    const foot = ev.tot && rows.length > 1 ? `<tfoot><tr>${ev.tot.map(cell).join('')}${det ? '<td></td>' : ''}</tr></tfoot>` : '';
    const left = rows.length - show, beyond = (ev.n || rows.length) - rows.length;
    const more = left > 0 || open ? `<button type="button" class="adh-evmore" data-f="${esc(key)}" aria-expanded="${open}"${left > 0 ? '' : ' data-fewer="1"'}>`
      + `${left > 0 ? `Show ${cnt(Math.min(ADS_ROWS, left))} more${left > ADS_ROWS ? ` of ${cnt(left)}` : ''}` : 'Show fewer'}</button>` : '';
    const rest = beyond > 0 ? `<div class="adh-evnote">The first ${cnt(rows.length)} are listed; ${cnt(beyond)} more${link ? ' are in the screen linked below' : ' are left out'}.</div>` : '';
    return `<div class="adh-ev${open ? ' is-open' : ''}"><table class="adh-t"><thead><tr>${th}${det ? '<th><span class="sr-only">Details</span></th>' : ''}</tr></thead><tbody>${tr}</tbody>${foot}</table>${more}${rest}</div>`;
  }

  // One suggestion: the row that opens, and what it opens to.
  function findingHtml(f, open, i) {
    const ev = (f.ev && f.ev.rows ? tableHtml(f.ev, f.link, f.id) : '')
      + (f.ev && f.ev.jump ? `<div class="adh-jump"><span>${esc(f.ev.text)} Click a row to open one, with its products and stock.</span>`
        + `<button type="button" class="ghost adh-go" data-keys="${esc(f.ev.jump.join(','))}" data-t="${esc(f.cat)}">Show ${f.ev.jump.length === 1 ? 'it' : `these ${cnt(f.ev.jump.length)}`} in Campaign performance ↓</button></div>` : '');
    const kv = (f.kv || []).map(([l, v]) => `<div><span>${esc(l)}</span><b>${v}</b></div>`).join('');
    return `<details class="adh-f adh-${f.sev}" data-f="${f.id}" style="--i:${i}"${open ? ' open' : ''}><summary>${pill(f.sev)}`
      + `<span class="adh-ft"><b>${esc(f.title)}</b><small>${esc(f.cat)}</small></span>`
      + `<span class="adh-fm">${moneyCell(f.money)}</span>${CHEV}</summary>`
      + `<div class="adh-fb"><p class="adh-do"><b>Suggestion:</b> ${f.act}</p><p class="adh-why">${esc(f.why)}</p>`
      + `${kv ? `<div class="adh-kv">${kv}</div>` : ''}${ev}`
      + `<div class="adh-how"><p><b>How it was checked:</b> ${esc(f.how)}</p><div class="adh-srcs"><span>Sources</span>${tags(f.src)}</div>${linkOf(f.link)}${f.ev && f.ev.rows && f.ev.rows.some(r => r.d) ? `<button type="button" class="ghost adh-drall" data-adhdr="${esc(f.id)}|*">Details and actions</button>` : ''}</div></div></details>`;
  }

  // A data note: what the suggestions cannot see, with its figures folded away under it.
  function noteHtml(x, i) {
    return `<div class="adh-note"><span class="adh-nic">${TRI}</span><div><p>${esc(x.text)}</p>`
      + (x.ev && x.ev.rows ? `<details><summary>Show the figures</summary>${tableHtml(x.ev, null, '', 'note' + i)}</details>` : '') + '</div></div>';
  }

  // The bar's top line: the icon, the name, what was checked, the severity counts and the chevron.
  function barHead(sub, chips) {
    const sevTip = Object.keys(SEV).map(k => `${SEV[k].t}: ${SEV[k].tip}`).join('\n');
    return `<span class="adh-ico">${BULB}</span><span class="adh-tt"><b>Recommendation</b><small>${sub}</small></span>`
      + `<span class="adh-chips" title="${esc(sevTip)}">${chips}</span><span class="adh-chevw">${CHEV}</span>`;
  }

  // The three figures and the top suggestion, at the top of the open bar.
  function topHtml(found, n, c, notes) {
    const t28 = c.t28, B = t28 && atgReady() ? atgBand(c.brands, b => ADSX.trendSum([b], t28.from, t28.to).adSales) : null;
    const acos = t28 && t28.adSales > 0 ? t28.spend / t28.adSales * 100 : null;
    // What Money burned is a share of: the search-term spend of the brands in view — the same cache the burn comes from.
    const stSp = HS.src.terms === 'ready' ? c.brands.reduce((t, b) => t + stSpendOf(b), 0) : 0;
    const burnF = found.find(f => f.id === 'burn');
    const burnSt = HS.src.terms === 'ready' ? (burnF ? burnF.money.v : 0) : null;
    // Window and scope after Money burned's label (Stage 4): the nightly search terms' 30 calendar days, the brand(s) in view.
    const tpb = c.brands.map(b => (HS.terms || {})[b] || {}).find(p => p.to);
    const burnScope = adsKit(() => pkScope(tpb && tpb.from ? pkWinTxt('', tpb.from, tpb.to) : 'last 30 days', pkBrandsTxt(c.brands)));
    const sevTip = Object.keys(SEV).map(k => `${SEV[k].t}: ${SEV[k].tip}`).join('\n');
    const bar = (w, cls) => `<div class="adh-bar${cls ? ' ' + cls : ''}"><i style="width:${Math.max(0, Math.min(100, w)).toFixed(1)}%"></i></div>`;
    // --- Suggestions: how many, by priority ---
    const sevs = Object.keys(SEV).filter(k => n[k]).map(k => `<span><i class="adh-dot adh-${k}"></i>${n[k]} ${SEV[k].t.toLowerCase()}</span>`).join('');
    const tile1 = `<div class="adh-stat adh-s-find" data-go="list" role="button" tabindex="0" title="Go to the suggestions"><div class="adh-sl"><span class="adh-ic">${BULB}</span>Suggestions<span class="adx-i" title="${esc(sevTip)}">i</span></div>`
      + `<b>${cnt(found.length)}</b><div class="adh-bar adh-sevbar">${Object.keys(SEV).filter(k => n[k]).map(k => `<i class="adh-${k}" style="flex:${n[k]}"></i>`).join('')}</div>`
      + `<div class="adh-sevs">${sevs || '<span>nothing to suggest</span>'}</div></div>`;
    // --- ACoS, last 28 days, against the range (the green band) ---
    const acls = { high: 'adh-crit', in: 'adh-ok', low: 'adh-blue' }[B ? atgIs(acos, B) : ''] || '';
    const scale = Math.max((B ? B.high : ATG.HIGH) * 1.6, (acos || 0) * 1.15);
    const at = v => Math.max(0, Math.min(100, v / scale * 100));
    const tile2 = `<div class="adh-stat adh-s-acos ${acls}" data-go="chart" role="button" tabindex="0" title="Go to the ACoS &amp; TACoS chart"><div class="adh-sl"><span class="adh-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.3"/><circle cx="17" cy="17" r="2.3"/></svg></span>ACoS`
      + `<span class="adx-i" title="Ad spend ÷ ad sales over the last 28 days with ad figures, against the good range${B ? ', ' + atgTxt(B) : ''} (the green band).">i</span></div>`
      + (acos == null ? '<b class="ui-dim">—</b><div class="adh-sn">no ad figures yet</div>'
        : `<b>${pct(acos)}</b><div class="adh-gauge adh-gr"><i style="width:${at(acos).toFixed(1)}%"></i>${B ? `<span style="left:${at(B.low).toFixed(1)}%;width:${(at(B.high) - at(B.low)).toFixed(1)}%"></span>` : ''}<b style="left:${at(acos).toFixed(1)}%"></b></div>`
          + `<div class="adh-sn">last 28 days${B ? ` · good range ${atgTxt(B)}` : ''}</div>`) + '</div>';
    // --- Money burned: search terms that spent and never sold ---
    const tile3 = `<div class="adh-stat adh-s-burn" data-go="burn" role="button" tabindex="0" title="Open the search terms behind it"><div class="adh-sl"><span class="adh-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.3 1.2-3.6 2.3-4.6.3 1.6 1.2 2.6 2.2 2.6 0-3 .5-5.3.5-8Z"/></svg></span>Money burned${burnScope}`
      + `<span class="adx-i" title="Spend on search terms that had enough clicks to sell and never did, last 30 days — and its share of all the search-term spend.">i</span></div>`
      + (burnSt == null ? `<b class="ui-dim">—</b><div class="adh-sn">${HS.src.terms === 'failed' ? 'search terms could not be read' : 'search terms still loading…'}</div>`
        : !(stSp > 0) ? '<b class="ui-dim">—</b><div class="adh-sn">no search-term figures for these brands</div>'
        : `<b>${dollars(burnSt)}</b>${bar(burnSt / stSp * 100, 'adh-bar-1')}<div class="adh-sn">${(burnSt / stSp * 100).toFixed(1)}% of the search-term spend · no order</div>`) + '</div>';
    // --- the top suggestion ---
    const f = found[0];
    const urgent = f
      ? `<div class="adh-urgent adh-${f.sev}"><div class="adh-ul">${pill(f.sev)}<span>Top Recommendation · ${esc(f.cat)}</span></div>`
        + `<div class="adh-ua">${f.act}</div><div class="adh-uw">${esc(f.title)}. ${esc(f.why)}</div>`
        + `<div class="adh-uf"><button type="button" class="ghost adh-open" data-f="${f.id}">See the details</button>`
        + `<span>Shown first: ${SEV[f.sev].t.toLowerCase()} priority${f.money.v != null ? `, ${dollars(Math.abs(f.money.v))} involved` : ''}.</span></div></div>`
      : notes.length
        ? '<div class="adh-urgent adh-high"><div class="adh-ul"><span class="adh-pill adh-high">Nothing to suggest yet</span></div><div class="adh-ua">Nothing to suggest from the figures there are — the data note above says what is missing.</div></div>'
        : '<div class="adh-urgent adh-ok"><div class="adh-ul"><span class="adh-pill adh-ok">All clear</span></div><div class="adh-ua">Nothing to suggest for the last 30 days.</div></div>';
    return `<div class="adh-top"><div class="adh-stats">${tile1}${tile2}${tile3}</div>${urgent}</div>`;
  }

  /* MONEY AT STAKE AND DATA AS OF (the TrainAdz comparison, 18 Nov 2026: "put the money at stake on top of every page"; "stamp
   * data as of on every page"). One strip over the page (tStake): the money the waste suggestions name, counted once per
   * campaign — the largest of them in each, so a campaign above the range that also burns on search terms is not added twice —
   * up to every suggestion added up; a chip per suggestion opens it in the bar; and the day each source reaches. */
  const STAKE_NAME = { lower: 'Above the ACoS range', pause: 'Campaigns with no sales', burn: 'No-sale search terms',
    oosSpend: 'Out of stock, still spending', sup: 'Out of search, still spending', tacos: 'Ad spend above sales' };
  function stakeOf(found) {
    const waste = found.filter(f => f.money && f.money.kind === 'waste' && f.money.v > 0);
    const best = {};
    waste.forEach(f => Object.entries(f.per || {}).forEach(([k, v]) => { if (!(best[k] >= v)) best[k] = v; }));
    return { lo: Object.values(best).reduce((t, v) => t + v, 0), hi: waste.reduce((t, f) => t + f.money.v, 0), waste };
  }
  // The days each source reaches, oldest flagged: sales and ad figures (the daily store), the 30-day caches, the weekly store,
  // FBA stock and Amazon's listing status.
  function asOfHtml(c) {
    const today = sdToday();
    const age = d => (d ? Math.round((new Date(today + 'T00:00:00Z') - new Date(String(d).slice(0, 10) + 'T00:00:00Z')) / 864e5) : null);
    const ymd = d => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || '').slice(0, 10));
    const item = (label, d, txt, tip, old) => {
      const a = age(ymd(d)), late = a != null && a > (old || STALE_DAYS + 1);
      return `<span class="adt-asof-i${late ? ' adt-late' : ''}" title="${esc(tip + (a != null ? ` — ${a} ${plural(a, 'day')} ago` : ''))}"><em>${esc(label)}</em> ${esc(txt || (d ? dayTxt(ymd(d)) : '—'))}</span>`;
    };
    // Where the sales and ad figures end is the "Data as of" bar's, over the page (ads/ads-numbers.js, 30 Nov 2026): the same
    // look and the same definition on every Ads page. Here only the other sources these suggestions read.
    const parts = [];
    const tp = c.brands.map(b => (HS.terms || {})[b] || {}).find(p => p.to);
    const built = [String(c.at || '').slice(0, 10), String(HS.at || '').slice(0, 10)].filter(Boolean).sort()[0];
    if (built) parts.push(item('30-day campaign & search-term figures', built, (tp && tp.from ? `${dayTxt(tp.from)} – ${dayTxt(tp.to)}, ` : '') + 'built ' + dayTxt(built),
      'The nightly 30-day caches Campaign performance, Recommendation and Search Term Analysis read'));
    if (HS.w4) parts.push(item('Weekly figures', HS.w4.end, HS.w4.txt, 'The four finished weeks "Ad spend above sales" reads (the PPC & Organic weekly store)', 9));
    const st = c.brands.map(b => HS.stockAt && HS.stockAt[b]).filter(d => d instanceof Date && !isNaN(d.getTime())).sort((p, q) => p - q)[0];
    if (st) parts.push(item('FBA stock saved', st, '', 'When Listing Health last saved the FBA stock'));
    const am = c.brands.map(b => HS.amzAt && HS.amzAt[b]).filter(Boolean).sort((p, q) => p - q)[0];
    if (am) parts.push(item('Listing status', new Date(am), '', 'When the Image Manager last read Amazon\'s listing status (out of search or not)', 7));
    return parts.length ? `<div class="adt-asof"><b>Also read</b>${parts.join('')}</div>` : '';
  }
  /* MONEY AT STAKE (on screen: Potential Budget Recovery, since 23 Dec 2026) IS SEARCH TERM ANALYSIS'S (30 Nov audit: $24,883 here over 30 Oct – 28 Nov, $1,712 there over 23 Oct – 21
   * Nov, both called money at stake). The big figure is now that page's own — staNumbers: Burning money and Competing paths,
   * each term counted once, over its settled window (days 8–37, every sale in) — with its dates and its name, exactly as it
   * reads there. What the Recommendation's suggestions name (their own checks over the nightly 30 days) is a different figure:
   * it stays, under its own name and dates, with a chip per suggestion. HS.sta: that page's data, loaded once (staLoad) after
   * the three caches are handed over (share), so nothing is downloaded twice. */
  function staWarm(c) {
    if (HS.sta.st !== 'idle' || typeof staLoad !== 'function' || !(ST.loaded || (c && c.st === 'ready' && HS.st === 'ready'))) return;
    HS.sta.st = 'loading';
    staLoad().then(() => { HS.sta.st = ST.loaded && ST.extra ? 'ready' : 'failed'; HS.sta.err = ST.loadErr || ST.extraErr || ''; },
      e => { HS.sta.st = 'failed'; HS.sta.err = String((e && e.message) || e); })
      .then(() => { HS.ver++; paint(); });
  }
  // That page's figures for the brand(s) in view: { st, n (staNumbers), err }.
  function staFig() {
    if (HS.sta.st !== 'ready') return HS.sta;
    try { return { st: 'ready', n: staNumbers($('tBrand').value || 'ALL') }; } catch (e) { return { st: 'failed', err: String((e && e.message) || e) }; }
  }
  function stakePaint(c, found, wait) {
    const el = $('tStake');
    if (!el) return;
    if (!c) {
      el.classList.add('hide');
      return;
    }
    el.classList.remove('hide');
    const s = stakeOf(found || []);
    const waiting = (wait || []).some(x => STAKE_NAME[x.id]);
    const brandTxt = esc(BRAND_NAME[$('tBrand').value] || 'Both brands');
    // --- the big figure: Search Term Analysis's Money at stake, its window and its name ---
    const F = staFig(), N = F.n;
    const winTxt = N && N.from ? `${dayTxt(N.from)} – ${dayTxt(N.to)}` : '';
    // Window and scope after the label (Stage 4): "… · final figures 14 Oct–12 Nov · both brands".
    const skScope = N ? adsKit(() => pkScope(N.settled && N.from ? adsWinTxt('settled', N.from, N.to) : 'last 30 days', pkBrandsTxt($('tBrand').value || 'ALL'))) : '';
    const tip = 'Search Term Analysis\'s Potential Budget Recovery, exactly as that page shows it: what Burning Money and Competing Paths would save, each search term counted once (the larger of the two), '
      + 'over its 30 days with final figures: days 8 to 37 ago, so every sale is in. Overlap against a lead path still to confirm (no unit cost or target to prove it profitable) is shown apart. '
      + 'Spend by Opportunity beside it is the Recommendation\'s own: its checks over the nightly 30 days, a different window and a different measure.';
    // One big figure and two small chips, "+ $X to confirm" and "+ $Y not judged" (adsStakeChips, the same on
    // Search Term Analysis); the figures exactly as before.
    const big = N ? `<b class="adt-sk-v">${adsKit(() => pkShort(N.stake)) || dollars(N.stake)}</b>${adsStakeChips(N.prov, N.small)}`
      : F.st === 'failed' ? `<b class="adt-sk-v">—</b><small>Search Term Analysis's figures could not be read${F.err ? ': ' + esc(F.err) : ''}</small>`
      : '<b class="adt-sk-v"><span class="adh-skel adh-skel-w"></span></b>';
    const sub = N ? `Search Term Analysis · ${esc(N.win)} · ${esc(winTxt)} · ${brandTxt} · Burning Money ${dollars(N.burn)} on ${cnt(N.burnN)} term row${N.burnN === 1 ? '' : 's'}`
      : `Search Term Analysis · ${F.st === 'failed' ? 'not available' : 'loading its figures…'} · ${brandTxt}`;
    // --- the Recommendation's own figure, under its own name and window ---
    const tp = c.brands.map(b => (HS.terms || {})[b] || {}).find(p => p.to);
    const recWin = tp && tp.from ? `${dayTxt(tp.from)} – ${dayTxt(tp.to)}` : 'last 30 days';
    const rec = found == null ? '<span class="adh-skel adh-skel-w"></span>'
      : s.hi > 0 ? `<b>${dollars(s.lo)}</b>${s.hi - s.lo >= 1 ? ` <small>to ${dollars(s.hi)}</small>` : ''}` : '<b>$0</b> <small>nothing found</small>';
    const chips = s.waste.sort((p, q) => q.money.v - p.money.v).map(f => `<button type="button" class="adt-sk-chip adh-${f.sev}" data-f="${esc(f.id)}" title="${esc(f.title)}">`
      + `<span>${esc(STAKE_NAME[f.id] || f.cat)}</span><b>${dollars(f.money.v)}</b>`
      + (f.id === 'oosSpend' ? adsKit(() => pkWhyI('ov-oos', adsOosWhyHtml, 'Why this differs from Inventory Guard\'s spend at risk')) : '') + '</button>'
      // UI review (21 Dec 2026): a way to the list itself. Only a link: Inventory Guard opened on its "Out of stock & advertised"
      // box (its own address filter, #invguard?box=oos), for the brand in view. Nothing is paused or changed by the link.
      + (f.id === 'oosSpend' ? `<a class="adt-sk-see" href="#invguard?box=oos${['SP', 'CPC'].includes($('tBrand').value) ? '&amp;brand=' + $('tBrand').value : ''}" title="Opens Inventory Guard on Out of stock &amp; advertised. Nothing is paused or changed here.">See these campaigns</a>` : '')
      // "Pause these" (21 Dec 2026), admins only: the list of those product ads and, once switched on, a way to pause them (pzOpen).
      + (f.id === 'oosSpend' && pzCan() ? '<button type="button" class="adt-sk-pause" title="Lists the out-of-stock product ads behind this figure, by campaign, to pause them (admins only). Never a whole campaign.">Pause these</button>' : '')).join('')
      + (waiting ? '<span class="adt-sk-wait">still adding up…</span>' : '');
    el.innerHTML = `<div class="adt-sk-row"><div class="adt-sk-main" role="button" tabindex="0" data-go="list">`
      + `<span class="adt-sk-l">Potential Budget Recovery${skScope}<span class="adt-sk-per" title="Search Term Analysis's 30 days: days 8 to 37 ago, so every sale is in">30 days, final figures</span><span class="adx-i" title="${esc(tip)}">i</span></span>`
      + `<span class="adt-sk-vw">${big}</span><span class="adt-sk-sub" title="${esc(sub.replace(/<[^>]+>/g, ''))}">${N ? 'From Search Term Analysis' : sub}</span></div>`
      + `<div class="adt-sk-chips"><span class="adt-sk-rec" title="By the suggestions below · ${esc(recWin)}. The ad spend the Recommendation's suggestions below name as waste, by kind, each campaign counted once (to every suggestion added up), over the nightly 30-day figures — not Search Term Analysis's measure or window."><span class="adt-sk-recl">Spend by Opportunity<span class="adt-sk-recd"> · last 30 days:</span></span> ${rec}</span><span class="adt-sk-cl" style="display:contents">${chips}</span></div>`
      // the new look (23 Dec 2026) keeps the card to one line: the reasons with the most money, how many more there are, and Review, which opens the rest
      + `<button type="button" class="adt-sk-more" data-skopen="1" hidden></button><button type="button" class="adt-sk-review" data-skopen="1" aria-expanded="${!!HS.skOpen}" hidden>${HS.skOpen ? 'Close' : 'Review'}</button></div>${asOfHtml(c)}`;
    el.classList.toggle('is-open', !!HS.skOpen);
    if (!el.dataset.wired) {
      el.dataset.wired = '1';
      const go = id => {
        const bar = $('tHealth'), dd = bar && bar.querySelector('details.adh-dd');
        if (!dd) return;
        dd.open = true;
        HS.open = true;
        const f = id ? bar.querySelector(`details.adh-f[data-f="${id}"]`) : null;
        if (f) f.open = true;
        (f || dd).scrollIntoView({ behavior: 'smooth', block: f ? 'center' : 'start' });
      };
      el.addEventListener('click', e => {
        if (e.target.closest('.adx-i')) return;
        if (e.target.closest('[data-skopen]')) {
          HS.skOpen = !HS.skOpen;
          el.classList.toggle('is-open', HS.skOpen);
          const rv = el.querySelector('.adt-sk-review');
          rv.setAttribute('aria-expanded', String(HS.skOpen));
          rv.textContent = HS.skOpen ? 'Close' : 'Review';
          return;
        }
        const pz = e.target.closest('.adt-sk-pause');
        if (pz) {
          pzOpen(pz);
          return;
        }
        const b = e.target.closest('.adt-sk-chip');
        if (b) go(b.dataset.f);
        else if (e.target.closest('.adt-sk-main')) go('');
      });
      el.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('adt-sk-main')) {
          e.preventDefault();
          go('');
        }
      });
    }
  }

  /* ---------- PAUSE THESE (21 Dec 2026, admins only) ----------
   * Beside "Out of stock, still spending": a button that lists the running product ads behind that figure, grouped by campaign
   * (its name and brand), each out-of-stock SKU under it with its ASIN, ad group, 30-day ad spend and last full week — the
   * suggestion's own rows and figures (spendBySku's ads), never worked out again — with totals. Pause pauses exactly THOSE
   * PRODUCT ADS in those ad groups (Inventory Guard's 'oos' card does the same, act pause-ad), never a campaign: its other
   * products may be in stock. A confirm names every product ad first (Cancel · "Pause N ads"). The write goes only through the
   * page kit's shared path: pkStateItem(…, 'pause-ad', { reason: 'stock', card: 'oos' }) → pkApplyItems (the Apply switches, the
   * dry-run switch, a review item per ad with its trail in PPC History, an undo kept). Pause is open only when this account is
   * an admin, Apply is switched on (staApplyOn) AND config/adsApply says the backend's ads:'apply' route is live (route: true);
   * until then it stays on screen, disabled, saying what it waits for, with Inventory Guard's list as the way to act today.
   * Ids missing from the ad-group cache are looked up in Amazon's record (adEntities, as Inventory Guard reads it); a product ad
   * with no ad group on record is listed, marked, and left out of the call. Non-admins see none of it. */
  const PZ = { f: null, m: null, locks: null, conf: null, busy: false, msg: '', bad: false, from: null, keys: false };
  const pzCan = () => typeof ME !== 'undefined' && !!ME && ME.admin === true;
  const pzUp = s => String(s || '').toUpperCase();
  // Inventory Guard on "Out of stock & advertised", for the brand in view (the strip's own link).
  const pzSeeHref = () => { const b = ($('tBrand') || {}).value; return '#invguard?box=oos' + (['SP', 'CPC'].includes(b) ? '&brand=' + b : ''); };
  const pzFinding = () => (HS.list || []).find(x => x.id === 'oosSpend' && x.st === 'found') || null;
  // One product ad's campaign and ad group: the ad-group cache's ids, else Amazon's record (adEntities, Inventory Guard's read):
  // the campaign of a known ad group; the ad group a campaign has alone there, or the one of its ad groups the ad-group cache
  // says advertises this ASIN. '' when not known (never guessed between two).
  function pzIds(b, x, asin) {
    const E = typeof pkEnt === 'function' ? pkEnt(b) : null, agE = (E && E.ag) || {};
    let cid = x.cid || '', ag = x.ag || '';
    if (!cid && ag && agE[ag]) cid = String(agE[ag][0] || '');
    if (!ag && cid) {
      const mine = Object.keys(agE).filter(g => String(agE[g][0]) === cid);
      const pack = typeof pkAgPack === 'function' ? pkAgPack(b) : null, groups = (pack && pack.groups) || {};
      const sells = mine.filter(g => ((groups[g] || {}).a || []).some(a => pzUp(a) === pzUp(asin)));
      ag = mine.length === 1 ? mine[0] : sells.length === 1 ? sells[0] : '';
    }
    return { cid, ag, cp: cid && E && E.cp ? E.cp[cid] || null : null, g: ag ? agE[ag] || null : null };
  }
  // The panel's rows: the suggestion's product ads grouped by campaign, largest spend first; go = the ones that can be paused.
  function pzModel(f) {
    const skus = f.skus || [], camps = new Map();
    skus.forEach(r => (r.ads || []).forEach(x => {
      const id = pzIds(r.brand, x, r.a), ok = !!(id.cid && id.ag && r.sku);
      const ad = { brand: r.brand, cid: id.cid, ag: id.ag, sku: r.sku, asin: pzUp(r.a), sp: x.sp || 0, wk: r.wk, ok,
        cn: (x.cn && x.cn !== x.cid ? x.cn : '') || (id.cp && id.cp[0]) || x.cn || id.cid || '',
        agn: x.agn || (id.g && id.g[1]) || id.ag || '',
        no: ok ? '' : `Can't pause from here: no ${id.ag ? 'campaign' : 'ad group'} on record` };
      const k = r.brand + '|' + (id.cid || ad.cn);
      const c = camps.get(k) || camps.set(k, { k, brand: r.brand, cid: id.cid, cn: ad.cn, ads: [], sp: 0 }).get(k);
      c.ads.push(ad);
      c.sp += ad.sp;
    }));
    const list = [...camps.values()].sort((p, q) => q.sp - p.sp);
    list.forEach(c => c.ads.sort((p, q) => q.sp - p.sp));
    const ads = [].concat(...list.map(c => c.ads));
    return { camps: list, ads, go: ads.filter(a => a.ok), nSku: skus.length, sp: skus.reduce((t, r) => t + (r.sp || 0), 0),
      wk: skus.some(r => r.wk != null) ? skus.reduce((t, r) => t + (r.wk || 0), 0) : null, wkTxt: f.wkTxt || '' };
  }
  // What Pause waits for: Search Term Analysis's Apply steps, its route step read strictly (config/adsApply route: true, set
  // once the backend's ads:'apply' is live — Apply switched on alone does not count here), and an admin account. [] = open.
  async function pzLocks() {
    try { if (typeof staApplyCfg === 'function') await staApplyCfg(); } catch (e) { /* stays locked */ }
    const route = typeof ADS_CFG !== 'undefined' && ADS_CFG.route === true;
    let left = [];
    try { left = staApplySteps().map(s => (/Apply route/.test(s.s) ? Object.assign({}, s, { ok: route }) : s)).filter(s => !s.ok); } catch (e) {
      left = [{ s: 'the Apply path', t: 'The Apply path', who: 'Sellora' }];
    }
    if (!pzCan()) left.unshift({ s: 'an admin account', t: 'An admin account', who: 'an admin' });
    let on = false;
    try { on = staApplyOn(); } catch (e) { on = false; }
    if (!on && !left.length) left.push({ s: 'the Apply switch', t: 'Apply switched on', who: 'your Sellora admin' });
    return left;
  }
  // The two dialogs, made once inside the Overview's pane (so they go with it), in the Ads pages' dialog look.
  function pzEl(id, cls) {
    let el = $(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = `modal sta-modal ${cls} hide`;
    el.setAttribute('role', id === 'tPauseConf' ? 'alertdialog' : 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', id + 'T');
    ($('paneTrends') || document.body).appendChild(el);
    el.addEventListener('click', pzClick);
    if (!PZ.keys) {
      PZ.keys = true;
      document.addEventListener('keydown', pzKeys);
    }
    return el;
  }
  // the lock Search Term Analysis's locked Apply buttons carry (.sta-mf button svg.sta-lock)
  const PZ_LOCK = '<svg class="sta-lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const PZ_WK_TIP = 'The whole product\'s (ASIN\'s) ad spend last week (Sunday to Saturday), all its campaigns, as the suggestion shows it';
  function pzTable(M) {
    const asin = a => (a && typeof pkAsinLink === 'function' ? pkAsinLink(a) : esc(a || '—'));
    const head = `<thead><tr><th>SKU</th><th>ASIN</th><th>Ad group</th><th class="num">Ad spend, 30 days</th>`
      + `<th class="num" title="${esc(PZ_WK_TIP)}">Last week${M.wkTxt ? `<small>${esc(M.wkTxt)}</small>` : ''}</th></tr></thead>`;
    const body = M.camps.map(c => {
      const n = new Set(c.ads.map(a => a.sku)).size;
      return `<tr class="adp-camp" data-k="${esc(c.k)}"><td colspan="3"><b>${esc(c.cn || '—')}</b><small>${esc(BRAND_NAME[c.brand] || c.brand)} · ${cnt(n)} out-of-stock ${plural(n, 'SKU')}</small></td>`
        + `<td class="num" data-sp="${c.sp}"><b>${dollars(c.sp)}</b></td><td></td></tr>`
        + c.ads.map(a => `<tr class="adp-ad ${a.ok ? 'adh-k0' : 'adp-no'}" data-k="${esc(c.k)}" data-sku="${esc(a.sku)}" data-ok="${a.ok ? 1 : 0}">`
          + `<td>${esc(a.sku)}</td><td>${asin(a.asin)}</td><td>${a.agn ? esc(a.agn) : '—'}${a.ok ? '' : `<small class="adp-nolab">${esc(a.no)}</small>`}</td>`
          + `<td class="num" data-sp="${a.sp}">${dollars(a.sp)}</td><td class="num" title="${esc(PZ_WK_TIP)}">${a.wk == null ? '—' : dollars(a.wk)}</td></tr>`).join('');
    }).join('');
    const foot = `<tfoot><tr><td colspan="3">Total · ${cnt(M.nSku)} ${plural(M.nSku, 'SKU')} · ${cnt(M.ads.length)} product ${plural(M.ads.length, 'ad')} in ${cnt(M.camps.length)} ${plural(M.camps.length, 'campaign')}</td>`
      + `<td class="num" data-sp="${M.sp}">${dollars(M.sp)}</td><td class="num" title="Each product counted once">${M.wk == null ? '—' : dollars(M.wk)}</td></tr></tfoot>`;
    return `<table class="adh-t adp-t">${head}<tbody>${body}</tbody>${foot}</table>`;
  }
  function pzPaint() {
    const el = pzEl('tPause', 'sta-wide adp-dlg');
    const brandTxt = esc(BRAND_NAME[($('tBrand') || {}).value] || 'Both brands');
    el.innerHTML = '<div class="modalbox">'
      + '<div class="sta-mh"><div><b id="tPauseT">Pause these: ads still spending on out-of-stock products</b>'
      + `<small>Out of stock, still spending · ${brandTxt} · last 30 days · FBA stock 0 · the suggestion's own rows and figures</small></div>`
      + '<button type="button" class="sta-x" data-pz="close" title="Close" aria-label="Close">✕</button></div>'
      + '<div class="sta-mb"><p class="adp-lead">Pause stops only these products\' ads, in these ad groups, never a whole campaign: each campaign\'s other products may be in stock, and keep running.</p>'
      + `<div class="adp-tw" id="tPauseTbl">${pzTable(PZ.m)}</div></div>`
      + '<div class="sta-mf adp-mf"><div class="adp-state" id="tPauseWhy" role="status" aria-live="polite"></div>'
      + '<div class="btns"><button type="button" class="ghost" data-pz="close">Close</button><button type="button" class="adp-go" id="tPauseGo" data-pz="pause" aria-describedby="tPauseWhy" disabled>Pause</button></div></div></div>';
    pzFoot();
  }
  // The line by Pause and the button itself: what it waits for (and the way to act today), or what it will do.
  function pzFoot() {
    const why = $('tPauseWhy'), go = $('tPauseGo');
    if (!why || !go || !PZ.m) return;
    const M = PZ.m, L = PZ.locks, n = M.go.length, no = M.ads.length - n;
    const dry = typeof ADS_CFG === 'undefined' || ADS_CFG.dryRun !== false;
    const see = `<a class="adp-see" href="${esc(pzSeeHref())}" data-pz="see">See these campaigns</a>`;
    let html, tip;
    if (!L) html = tip = 'Checking whether pausing from Sellora is switched on…';
    else if (L.length) {
      const wait = 'Waiting for: ' + L.map(s => s.t + ' — ' + s.who).join('; ') + '.';
      html = `<b>Pausing from Sellora is not switched on yet.</b> <span class="adp-wait">${esc(wait)}</span>`
        + `<span class="adp-today">To act today: ${see} in Inventory Guard, or pause them in Amazon's Campaign Manager.</span>`;
      tip = 'Pausing from Sellora is not switched on yet. ' + wait;
    } else if (!n) {
      html = `None of these can be paused from here: no ad group on record. ${see} in Inventory Guard.`;
      tip = 'No product ad here has an ad group on record';
    } else {
      html = `Pause asks Amazon to pause these ${cnt(n)} product ${plural(n, 'ad')}, never a campaign. You confirm first; each one keeps an undo in the review list.`
        + (dry ? ' <b>Dry run is on:</b> Amazon is only asked, nothing changes.' : '')
        + (no ? ` ${cnt(no)} ${plural(no, 'is', 'are')} listed but left out: no ad group on record.` : '');
      tip = `Asks you to confirm, then pauses these ${n} product ${plural(n, 'ad')} at Amazon (never a campaign)`;
    }
    why.innerHTML = (PZ.msg ? `<span class="adp-res${PZ.bad ? ' adp-bad' : ''}">${esc(PZ.msg)}</span> ` : '') + html;
    go.disabled = PZ.busy || !L || !!L.length || !n;
    go.title = tip;
    go.innerHTML = (L && L.length ? PZ_LOCK : '') + `Pause ${cnt(n)} ${plural(n, 'ad')}`;
  }
  function pzOpen(from) {
    if (!pzCan()) return;
    const f = pzFinding();
    if (!f || !(f.skus || []).length) return;
    Object.assign(PZ, { f, m: pzModel(f), locks: null, conf: null, busy: false, msg: '', bad: false, from: from || null });
    pzPaint();
    const el = $('tPause');
    el.classList.remove('hide');
    setTimeout(() => { try { el.querySelector('.sta-x').focus(); } catch (e) { /* no focus in a test */ } }, 0);
    pzLocks().then(L => { PZ.locks = L; pzFoot(); });
    // Amazon's record (names, ids the ad-group cache lacks) comes with Search Term Analysis's data: once it is here the list is
    // drawn again from it, unless the confirm is open (it pauses exactly what it shows).
    if (typeof staLoad === 'function' && !(ST.loaded && ST.extra)) {
      staLoad().catch(() => { /* the list as it is */ }).then(() => {
        if (PZ.f !== f || PZ.conf || PZ.busy || el.classList.contains('hide')) return;
        PZ.m = pzModel(f);
        const t = $('tPauseTbl');
        if (t) t.innerHTML = pzTable(PZ.m);
        pzFoot();
      });
    }
  }
  function pzClose() {
    pzConfClose(true);
    const el = $('tPause');
    if (el) el.classList.add('hide');
    PZ.f = null;
    const back = PZ.from && PZ.from.isConnected ? PZ.from : document.querySelector('#tStake .adt-sk-pause');
    try { if (back) back.focus(); } catch (e) { /* redrawn */ }
  }
  // The confirm: exactly what will be paused, one line per product ad (SKU · campaign · ad group), and the count.
  function pzConfOpen() {
    const M = PZ.m;
    if (!M || PZ.busy || !PZ.locks || PZ.locks.length || !M.go.length) return;
    const go = M.go.slice(), n = go.length, left = M.ads.filter(a => !a.ok);
    const dry = typeof ADS_CFG === 'undefined' || ADS_CFG.dryRun !== false;
    PZ.conf = go;
    const el = pzEl('tPauseConf', 'adp-conf');
    el.innerHTML = `<div class="modalbox"><div class="sta-mh"><div><b id="tPauseConfT">Pause ${cnt(n)} product ${plural(n, 'ad')} at Amazon?</b><small>Exactly these, and nothing else:</small></div>`
      + '<button type="button" class="sta-x" data-pzc="cancel" title="Cancel" aria-label="Cancel">✕</button></div>'
      + `<div class="sta-mb"><ol class="adp-clist">${go.map(a => `<li data-sku="${esc(a.sku)}" data-ag="${esc(a.ag)}"><b>${esc(a.sku)}</b> · ${esc(a.cn)} · ${esc(a.agn)}</li>`).join('')}</ol>`
      + `<p class="adp-cn"><b>${cnt(n)} product ${plural(n, 'ad')}</b> will be paused. The campaigns stay on, and their other products keep running.</p>`
      + (left.length ? `<p>Left out (no ad group on record): ${left.map(a => esc(a.sku + ' · ' + a.cn)).join('; ')}.</p>` : '')
      + (dry ? '<p><b>Dry run is on:</b> Amazon is only asked; nothing changes yet.</p>' : '')
      + '<p>Each one becomes a review item (reason: stock) with an undo; PPC History records it.</p></div>'
      + '<div class="sta-mf"><small id="tPauseConfNote" role="status" aria-live="polite"></small><div class="btns">'
      + `<button type="button" class="ghost" data-pzc="cancel">Cancel</button><button type="button" class="adp-go" data-pzc="go">Pause ${cnt(n)} ${plural(n, 'ad')}</button></div></div></div>`;
    el.classList.remove('hide');
    setTimeout(() => { try { el.querySelector('.btns [data-pzc="cancel"]').focus(); } catch (e) { /* no focus in a test */ } }, 0);
  }
  function pzConfClose(quiet) {
    const el = $('tPauseConf');
    PZ.conf = null;
    if (!el || el.classList.contains('hide')) return;
    el.classList.add('hide');
    const b = $('tPauseGo');
    if (!quiet) { try { if (b && !b.disabled) b.focus(); } catch (e) { /* not on screen */ } }
  }
  const pzWhy = a => `Advertising Overview · Out of stock, still spending: FBA stock 0, yet this product ad spent ${dollars(a.sp)} in 30 days`
    + (a.wk > 0 ? ` (the product ${dollars(a.wk)} last week)` : '') + '.';
  // Confirmed: the switches are read again, then ONLY the page kit's shared Apply path (one review item per product ad).
  async function pzGo() {
    const go = PZ.conf;
    if (!go || !go.length || PZ.busy) return;
    PZ.busy = true;
    const note = $('tPauseConfNote');
    $('tPauseConf').querySelectorAll('button').forEach(b => { b.disabled = true; });
    if (note) note.textContent = 'Checking the switches…';
    const L = await pzLocks();
    let res;
    if (L.length) res = { msg: 'Nothing sent: pausing from Sellora is not switched on yet.', results: [] };
    else {
      if (note) note.textContent = 'Asking Amazon…';
      // the review list is read first, so each item is saved there with its trail (PPC History)
      try { if (typeof ST_RL !== 'undefined' && !ST_RL.where && typeof staRlLoad === 'function') await staRlLoad(); } catch (e) { /* kept on this device */ }
      const items = go.map(a => pkStateItem(a.brand, { cid: a.cid, ag: a.ag, cn: a.cn, agn: a.agn, sku: a.sku, asin: a.asin }, 'pause-ad',
        { reason: 'stock', card: 'oos', why: pzWhy(a) }));
      try { res = await pkApplyItems(items, false); } catch (e) { res = { msg: 'Could not pause: ' + ((e && e.message) || e), results: [] }; }
    }
    PZ.busy = false;
    PZ.locks = L;
    PZ.msg = (res && res.msg) || 'Done.';
    PZ.bad = !((res && res.results) || []).some(r => r.ok);
    pzConfClose();
    pzFoot();
    try { if (typeof pkMsg === 'function') pkMsg(PZ.msg, PZ.bad); } catch (e) { /* the line in the panel says it */ }
  }
  function pzClick(e) {
    const dlg = e.currentTarget;
    if (e.target === dlg) {   // the shade around the box
      if (!PZ.busy) { if (dlg.id === 'tPauseConf') pzConfClose(); else pzClose(); }
      return;
    }
    const t = e.target.closest('[data-pz], [data-pzc]');
    if (!t || !dlg.contains(t) || t.disabled) return;
    const k = t.dataset.pz || t.dataset.pzc;
    if (k === 'see') {   // the link goes on to Inventory Guard; the panel closes so it is not there on the way back
      if (!PZ.busy) pzClose();
      return;
    }
    if (PZ.busy) return;
    if (k === 'close') pzClose();
    else if (k === 'pause') pzConfOpen();
    else if (k === 'cancel') pzConfClose();
    else if (k === 'go') pzGo();
  }
  // Esc closes the dialog on top (the confirm first); Tab and Shift+Tab stay inside it.
  function pzKeys(e) {
    const top = ['tPauseConf', 'tPause'].map(id => $(id)).find(d => d && !d.classList.contains('hide') && d.getClientRects().length > 0);
    if (!top) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!PZ.busy) { if (top.id === 'tPauseConf') pzConfClose(); else pzClose(); }
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...top.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(x => x.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], at = document.activeElement;
    if (e.shiftKey && (at === first || !top.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !top.contains(at))) { e.preventDefault(); first.focus(); }
  }

  // The whole bar, from whatever is loaded. Drawn again only when something it reads has changed.
  function render() {
    const el = $('tHealth');
    const c = ADSX.state();
    const t28 = c.t28 ? Math.round(c.t28.sales) + '/' + Math.round(c.t28.spend) : '';
    const sig = [c.brands.join(','), c.st, c.ver, c.key, atgKey(), HS.ver, HS.all, t28].join('|');
    if (sig === HS.sig && el.innerHTML) return;
    HS.sig = sig;
    share(c);
    staWarm(c);
    const brandTxt = esc(BRAND_NAME[$('tBrand').value] || 'Both brands');
    const wrap = (sum, body, cls) => `<details class="adh-dd${cls ? ' ' + cls : ''}"${HS.open ? ' open' : ''}><summary class="adh-sum">${sum}</summary><div class="adh-body">${body}</div></details>`;
    // --- loading, failed, or nothing to check ---
    if (c.st === 'failed') {
      stakePaint(null);
      el.innerHTML = wrap(barHead(`Last 30 days · ${brandTxt}`, ''), '<div class="ui-error">The checks need the campaign figures, which did not load — see Campaign performance below.</div>');
      return;
    }
    if (c.st !== 'ready') {
      stakePaint(c, null, []);
      el.innerHTML = wrap(barHead(`Last 30 days · Sponsored Products · ${brandTxt} · running the checks…`, '<span class="adh-skel"></span><span class="adh-skel"></span>')
        + '<span class="adh-urg adh-wait"><span class="adh-skel adh-skel-w"></span></span>', '<div class="ui-loading">Running the checks…</div>');
      return;
    }
    // (with ad spend in the daily figures the checks still run: a brand missing from the caches is a finding of its own)
    if (!c.rows.length && HS.src.terms !== 'loading' && !(HS.terms && c.brands.some(b => ((HS.terms[b] || {}).rows || []).length))
      && !(c.t28 && c.t28.spend > 0)) {
      stakePaint(null);
      el.innerHTML = wrap(barHead(`Last 30 days · ${brandTxt}`, ''), '<div class="ui-empty">No 30-day ad figures yet. The nightly run keeps them, so the checks run the morning after.</div>');
      return;
    }
    // --- the checks, ranked (kept for the last few brand choices, so switching back is instant) ---
    const mkey = sig.replace(/\|(true|false)\|/, '|');
    let list = HS.memo.get(mkey);
    if (!list) {
      list = checks(c);
      if (HS.memo.size > 5) HS.memo.delete(HS.memo.keys().next().value);
      HS.memo.set(mkey, list);
    }
    HS.list = list;   // the suggestions on screen, for the details drawer
    const found = list.filter(x => x.st === 'found')
      .sort((p, q) => SEV[p.sev].r - SEV[q.sev].r || Math.abs(q.money.v || 0) - Math.abs(p.money.v || 0));
    const passed = list.filter(x => x.st === 'pass'), na = list.filter(x => x.st === 'na'), wait = list.filter(x => x.st === 'wait');
    const notes = list.filter(x => x.st === 'note');
    const n = { crit: 0, high: 0, med: 0, low: 0 };
    found.forEach(f => { n[f.sev]++; });
    const sub = `Last 30 days · Sponsored Products · ${brandTxt} · ${cnt(found.length)} ${plural(found.length, 'suggestion')} from ${list.length - notes.length} checks`
      + (passed.length ? `, ${passed.length} passed` : '') + (na.length ? `, ${na.length} not run` : '') + (wait.length ? ` · ${wait.length} still loading…` : '');
    const chips = (found.length ? Object.keys(SEV).filter(k => n[k]).map(k => `<span class="adh-chip adh-${k}"><i class="adh-dot"></i>${n[k]} ${SEV[k].t}</span>`).join('')
      : (wait.length || notes.length ? '' : '<span class="adh-chip adh-ok"><i class="adh-dot"></i>All clear</span>'))
      + (notes.length ? `<span class="adh-chip adh-high" title="${esc(notes.map(x => x.text).join('\n'))}"><i class="adh-dot"></i>Data note</span>` : '')
      + (wait.length ? '<span class="adh-skel adh-skel-s"></span>' : '');
    // --- the top suggestion, in one line, on the bar itself (or the data note, when there is nothing to suggest) ---
    const top = found[0];
    const urgent = top ? `<span class="adh-urg adh-${top.sev}"><span class="adh-urgl">Top Recommendation</span><span class="adh-urga">${top.act}</span></span>`
      : wait.length ? '<span class="adh-urg adh-wait"><span class="adh-skel adh-skel-w"></span></span>'
      : notes.length ? `<span class="adh-urg adh-high"><span class="adh-urgl">Data note</span><span class="adh-urga">${esc(notes[0].text)}</span></span>`
      : '<span class="adh-urg adh-ok"><span class="adh-urgl">All clear</span><span class="adh-urga">Nothing to suggest for the last 30 days.</span></span>';
    // --- inside: the data notes, the three figures and the top suggestion, the list, then what passed, could not run, or is loading ---
    const openNow = new Set([...HS.back, ...[...el.querySelectorAll('details.adh-f[open]')].map(d => d.dataset.f)]);
    HS.back = [];
    const shown = HS.all ? found : found.slice(0, SHOW);
    const more = found.length > SHOW ? `<button type="button" class="ghost adh-more">${HS.all ? 'Show fewer' : `Show all ${found.length}`}</button>` : '';
    const rest = (passed.length ? `<div><b class="adh-okt">✓ Passed</b> ${passed.map(x => esc(x.name)).join(' · ')}</div>` : '')
      + (wait.length ? `<div><b>◌ Still loading</b> ${wait.map(x => esc(x.name)).join(' · ')}</div>` : '')
      + (na.length ? `<div><b>○ Not run</b> ${na.map(x => `${esc(x.name)} <span>(${esc(x.why)})</span>`).join(' · ')}</div>` : '');
    const body = (notes.length ? `<div class="adh-notes">${notes.map(noteHtml).join('')}</div>` : '') + topHtml(found, n, c, notes)
      + (found.length ? `<div class="adh-list">${shown.map((f, i) => findingHtml(f, openNow.has(f.id), i)).join('')}</div>` : '')
      + `<div class="adh-foot"><div class="adh-rest">${rest}</div><div class="adh-srcs adh-key"><span>Sources</span>${tags(Object.keys(SRC))}</div>${more}</div>`;
    el.innerHTML = wrap(barHead(sub, chips) + urgent, body);
    stakePaint(c, found, wait);
  }

  // Draw, and hide the bar quietly if that fails.
  function paint() {
    adsKit(() => tdyNews());   // the Today page reads the same checks (ads/today.js)
    if (adsLeft('trends')) return;
    try { render(); } catch (e) {
      console.warn('[ads-health]', e);
      try { $('tHealth').classList.add('hide'); } catch (x) { /* the bar itself is missing */ }
      try { $('tStake').classList.add('hide'); } catch (x) { /* the strip is missing */ }
    }
    adsKit(() => ovcFirstAgain());   // the Overview's "Do first" card (ads/ads-cards.js) reads the checks just drawn
  }

  // One set of listeners for the whole bar: open / close, the jump to Campaign performance, the screen links, Show all.
  /* DETAILS (3 Dec 2026, the page kit): a suggestion's row (or the whole suggestion) opens the details drawer — why, the
     change it suggests (a campaign to pause), every campaign × ad group it runs in with the states, the bid and budget and
     the ten figures, the right action from the state per row (an out-of-stock product's ads paused, a paused ad of a selling
     product enabled), the numbers, the product and the history. A row's own click still opens Campaign performance. */
  const PROD = { oos: 'out', oosSpend: 'out', low: '', sup: '', tacos: '', resume: '' };
  const cnameOf = (b, cid) => { try { const c = ADSX.state(); return ((c.ag[b] || {}).names || {})[cid] || (((HS.terms || {})[b] || {}).names || {})[cid] || cid; } catch (e) { return cid; } };
  function drOpen(fid, idx) {
    const f = (HS.list || []).find(x => x.id === fid && x.st === 'found');
    if (!f || !f.ev || !f.ev.rows) return null;
    const all = idx === '*', rows = (all ? f.ev.rows : [f.ev.rows[Number(idx)]]).filter(r => r && r.d);
    if (!rows.length) return null;
    const ds = rows.map(r => r.d), d0 = ds[0];
    const brandOf = d => d.brand || String((d.ks && [...d.ks][0]) || Object.keys(d.per || {})[0] || '').split('|')[0] || 'SP';
    const b = brandOf(d0), win = fid === 'tacos' ? 'Last 4 finished weeks' : 'Last 30 days';
    const cidsOf = d => (d.cid ? [String(d.cid)] : [...(d.ks || []), ...Object.keys(d.per || {})].map(k => String(k).split('|').slice(1).join('|')));
    const cids = [...new Set(ds.flatMap(cidsOf))].filter(Boolean);
    const isProd = Object.prototype.hasOwnProperty.call(PROD, fid);
    // the search term of "burning money": Search Term Analysis's own details, with its negative, when its figures are read
    if (fid === 'burn' && !all && typeof staModel === 'function' && typeof ST !== 'undefined' && ST.loaded) {
      try {
        const M = staModel(), x = M.rows.find(y => y.brand === b && String(y.cid) === String(d0.cid) && String(y.term).toLowerCase() === String(d0.t).toLowerCase());
        if (x) return staDrOpen(x.key);
      } catch (e) { /* the generic drawer below */ }
    }
    const asins = isProd ? [...new Set(ds.map(d => String(d.a || '').toUpperCase()).filter(Boolean))] : [];
    const E = pkEnt(b) || {};
    const own = fid === 'pause' ? ds.map(d => {
      const rec = (E.cp || {})[d.cid], cn = d.name || cnameOf(b, d.cid);
      return { act: 'pause-cp', item: pkStateItem(b, { cid: d.cid, cn }, 'pause-cp', { reason: 'overview', why: f.title }), what: 'Pause campaign', where: cn,
        now: 'Campaign ' + (rec ? pkState(rec[1]) || 'not read' : 'not read'), after: 'Campaign paused', on: true };
    }) : [];
    const sumOf = k => ds.reduce((t, d) => t + (Number(d[k]) || 0), 0);
    const m = pkFigs({ i: null, c: ds.some(d => d.cl != null || d.c != null) ? ds.reduce((t, d) => t + (Number(d.cl != null ? d.cl : d.c) || 0), 0) : null, sp: sumOf('sp'), s: fid === 'tacos' ? null : sumOf('s'), o: fid === 'tacos' ? null : sumOf('o') });
    const p7 = asins.length === 1 ? pkProduct7(asins[0]) : null;
    const extra = [];
    if (isProd && d0.stock != null && !all) {
      // (at 0 in FBA with units in FC transfer it is not out: the days are the ones the transfer covers)
      const fc = d0.sku ? fcOf(d0.brand, d0.sku) : null;
      extra.push(['FBA stock', pkUnits(d0.stock)]);
      if (fc > 0) extra.push(['In FC transfer', pkUnits(fc)]);
      extra.push(['Days left', d0.stock <= 0 && !(fc > 0) ? 'Out now' : d0.exact != null ? pkDays(d0.exact) : pkNa('Pace not known')]);
    }
    if (fid === 'tacos') extra.push(['Total sales', pkMoney(sumOf('rev'))], ['TACoS', sumOf('rev') > 0 ? pkPct(sumOf('sp') / sumOf('rev') * 100) : 'no sales']);
    if (fid === 'sup' && !all) extra.push(['At Amazon', esc(d0.amzSt || '')]);
    // NUMBERS (3 Dec 2026): a product's window is Amazon's advertised-product report — Where it runs' rows added up, so the two
    // agree, impressions included; its dates said. The suggestion's own sums (its running ads) are said under it when they
    // differ. TACoS reads the weekly store (other days): its own block beside the report's, never added together.
    const wspec = isProd ? { asins, stock: PROD[fid] } : null, wrows = wspec ? pkWhereRows(Object.assign({ brand: b }, wspec)) : null;
    const rep = wrows ? pkWhereSum(wrows) : null;
    let winB = { label: `${win} · ${all ? 'these rows' : 'this row'}${isProd ? ' · Amazon\'s advertised-product report' : ''}`, m }, note = '';
    if (isProd && fid === 'tacos') {
      const W = pkWinBlocks(pkAgPack(b) ? wrows : null, pkAgSpan(b), { src: 'the weekly store (TACoS)', from: HS.w4 ? sdShift(HS.w4.end, -27) : '', to: HS.w4 ? HS.w4.end : '', m, na: { i: 'The weekly store holds no impressions', s: 'TACoS reads total sales', o: 'Not in the weekly store' } });
      winB = W.win; note = W.note;
    } else if (rep) {
      const W = pkWinBlocks(wrows, pkAgSpan(b), null);
      winB = W.win;
      const own = [['spend', sumOf('sp'), rep.sp, 'money'], ['ad sales', sumOf('s'), rep.s, 'money'], ['orders', sumOf('o'), rep.o, 'int']];
      if (own.some(([, a, z]) => Math.abs((a || 0) - (z || 0)) > 0.005)) note = `The suggestion itself counts only ${all ? 'the running ads of its rows' : `the running ads of ${esc(d0.sku || d0.a || 'this row')}`}: ${own.map(([l, a, , t]) => `${l} ${t === 'money' ? pkMoney(a) : pkInt(a)}`).join(' · ')}.`;
    }
    const today = typeof sdToday === 'function' ? sdToday() : '';
    const numbers = pkNumbersHtml(winB,
      isProd && asins.length === 1 ? { label: `Last 7 days · ${today ? pkRange(sdShift(today, -7), sdShift(today, -1)) : ''} · the product, all its campaigns · PPC & Organic's daily figures (units: ads + organic)`, m: p7 ? pkFigs({ sp: p7.sp, s: p7.s, u: p7.u }) : null, why: 'PPC & Organic\'s daily figures are not loaded on this screen', na: { i: 'The daily figures hold no impressions', c: 'Not summed here', o: 'Not summed here' } }
        : { label: 'Last 7 days', m: null, why: 'Per ad group in Where it runs' },
      extra.length ? Object.assign(extra, { label: win }) : null, note);
    const title = typeof staTitle === 'function' ? staTitle : () => '';
    const product = isProd ? asins.slice(0, 8).map(a => pkProduct(a, (ds.find(d => String(d.a || '').toUpperCase() === a) || {}).sku || '', title(a), '', { small: asins.length > 1 })).join('') : '';
    const keys = new Set(asins.concat(ds.map(d => d.sku).filter(Boolean)));
    const history = pkHistoryHtml(x => x.brand === b && ((x.stock && (keys.has(String(x.stock.asin || '').toUpperCase()) || keys.has(x.stock.sku))) || (!isProd && cids.includes(String(x.cid)))),
      'No change by Sellora here yet.');
    const why = `<p><b>${esc(f.title)}</b></p><p>${f.act}</p><p class="pk-dim">${esc(f.why)}</p>`
      + (f.link && f.link.tab === 'St' ? '<p><a class="sta-linkbtn" href="#st" data-pkgo="st">Open Search Term Analysis → its keyword bids and negatives</a></p>' : '');
    // a product: its full listing title (Listing Health's), the SKU only when no title is known (3 Dec 2026: the SKU stood as the title)
    const name = all ? f.title : isProd ? ((asins.length === 1 && title(asins[0])) || d0.sku || d0.a) : fid === 'burn' ? `"${d0.t}"` : (d0.name || cnameOf(b, d0.cid));
    return pkRecOpen({ key: `adh:${fid}|${idx}`, brand: b, reason: 'overview', title: name, sub: `${esc(BRAND_NAME[b] || b)} · ${esc(f.cat)} · ${win}${isProd && !all && d0.sku ? ' · SKU ' + esc(d0.sku) : ''}`,
      head: isProd && asins.length === 1 ? pkProduct(asins[0], d0.sku || '', title(asins[0]), '', { small: true }) : '', why, own,
      rows: wrows || undefined, where: isProd ? wspec : { cids }, win: `${win} · Amazon's advertised-product report`, d7: 'Last 7 days, per ad group',
      numbers, product, history, advertised: isProd ? null : cids, winShort: '30 d', whyText: f.title, done: () => { HS.sig = ''; paint(); }, reopen: () => drOpen(fid, idx) });
  }
  function wire() {
    const el = $('tHealth');
    if (el.dataset.wired) return;
    el.dataset.wired = '1';
    // Opening and closing the bar is remembered for this visit (not saved anywhere).
    el.addEventListener('toggle', e => {
      const d = e.target;
      if (!d.classList || !d.classList.contains('adh-dd')) return;
      HS.open = d.open;
      if (d.open) HS.seen = true;
    }, true);
    // A tile, a table row, "Show N more": things that are not plain buttons.
    const goTile = tile => {
      const go = tile.dataset.go;
      if (go === 'chart') {
        const c = $('tChartPct') || $('tCharts');
        if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const d = go === 'burn' ? el.querySelector('details.adh-f[data-f="burn"]') : el.querySelector('.adh-list');
      if (!d) return;
      if (d.tagName === 'DETAILS') d.open = true;
      d.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    const goRow = tr => {
      const d = tr.closest('details.adh-f'), b = d && d.querySelector('.adh-ft small');
      try { ADSX.focus(String(tr.dataset.k).split(','), b ? b.textContent : 'Recommendation'); } catch (x) { /* Campaign performance is not there */ }
    };
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const tr = e.target.closest('tr[data-k]'), tile = e.target.closest('.adh-stat[data-go]');
      if (tr && e.target === tr) {
        e.preventDefault();
        goRow(tr);
      } else if (tile && e.target === tile) {
        e.preventDefault();
        goTile(tile);
      }
    });
    el.addEventListener('click', e => {
      const dr = e.target.closest('[data-adhdr]');
      if (dr && el.contains(dr)) {
        const [fid, i] = String(dr.dataset.adhdr).split('|');
        drOpen(fid, i);
        // the product names in it: read now, the first time (staTitlesLoad), then the same drawer again with them
        const key = PK.dr && PK.dr.key;
        if (!staTitlesIn()) staTitlesLoad().then(() => { if (pkDrawerIsOpen(key)) drOpen(fid, i); });
        return;
      }
      // an ASIN's link opens Amazon in a new tab, and nothing else
      if (e.target.closest('a[href]')) return;
      const tr = e.target.closest('tr[data-k]');
      if (tr && el.contains(tr)) {
        goRow(tr);
        return;
      }
      const tile = e.target.closest('.adh-stat[data-go]');
      if (tile && !e.target.closest('.adx-i')) {
        goTile(tile);
        return;
      }
      const t = e.target.closest('button, a.adh-link');
      if (!t || !el.contains(t)) return;
      if (t.classList.contains('adh-evmore')) {
        const key = t.dataset.f, box = t.closest('.adh-ev'), up = box.parentElement, at = [...up.children].indexOf(box), y = box.scrollTop;
        if (!HS.tabs[key]) return;
        if (t.dataset.fewer) HS.exp.delete(key);
        else HS.exp.set(key, Math.max(EV_ROWS, HS.exp.get(key) || 0) + ADS_ROWS);
        box.outerHTML = tableBox(key);
        const now = up.children[at], b = now.querySelector('.adh-evmore');
        if (b) b.focus({ preventScroll: true });
        if (t.dataset.fewer) now.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        else now.scrollTop = y;
        return;
      }
      if (t.classList.contains('adh-open')) {
        const d = el.querySelector(`details.adh-f[data-f="${t.dataset.f}"]`);
        if (d) {
          d.open = true;
          d.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else if (t.classList.contains('adh-go')) {
        try { ADSX.focus(String(t.dataset.keys || '').split(','), t.dataset.t || 'Recommendation'); } catch (x) { /* Campaign performance is not there */ }
      } else if (t.classList.contains('adh-link')) {
        if (typeof navPlainClick === 'function' && !navPlainClick(e)) return;   // Ctrl / Cmd click: the browser opens its address in a new tab
        if (e.preventDefault) e.preventDefault();
        const tab = $('tab' + t.dataset.tab);
        if (!tab) return;
        tab.click();
        const v = t.dataset.v;
        if (v) {
          const seg = document.querySelector(`#stViewSeg [data-v="${v}"]`);
          if (seg) seg.click();
        }
      } else if (t.classList.contains('adh-more')) {
        HS.all = !HS.all;
        HS.sig = '';
        paint();
      }
    });
  }

  /* ---------- the one entry point ---------- */
  // Called by ADSX.draw on every redraw of the Ad Console, and when the campaign figures arrive.
  function draw() {
    const el = $('tHealth');
    // The figures are Search Terms' to show: an account without that tab does not get them here either.
    if (!can('st')) {
      el.classList.add('hide');
      if ($('tStake')) $('tStake').classList.add('hide');
      return;
    }
    el.classList.remove('hide');
    wire();
    warmUp();
    paint();
  }

  // Start loading now, if nothing has yet (ADSX calls this the moment the Ad Console is asked for, or hovered in the menu).
  function warmUp() {
    if (HS.st !== 'idle' || !can('st')) return;
    HS.st = 'loading';
    load().catch(e => {
      console.warn('[ads-health]', e);
      HS.st = 'ready';
      HS.ver++;
      paint();
    });
  }

  /* EXCEL (3 Dec 2026, the page kit): what the Overview's download reads from the bar — one sheet per suggestion, in the order
   * the bar lists them (its rows exactly as its table, the action proposed per row), the money they name, the 30 days they
   * cover and the day each source they read reaches. Reads only. */
  function xlBook() {
    const found = (HS.list || []).filter(x => x.st === 'found')
      .sort((p, q) => SEV[p.sev].r - SEV[q.sev].r || Math.abs(q.money.v || 0) - Math.abs(p.money.v || 0));
    const sheets = found.filter(f => f.xl).map(f => { const x = f.xl(); return Object.assign(pkSheet(x.name, x.cols, f.ev.rows), { fid: f.id }); });
    let c = null;
    try { c = ADSX.state(); } catch (e) { c = null; }
    const brands = c ? c.brands : [];
    const tp = brands.map(b => (HS.terms || {})[b] || {}).find(p => p.to);
    const built = c ? [String(c.at || '').slice(0, 10), String(HS.at || '').slice(0, 10)].filter(Boolean).sort()[0] : '';
    const ymd = d => (d instanceof Date && !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '');
    const st = brands.map(b => HS.stockAt && HS.stockAt[b]).filter(d => d instanceof Date && !isNaN(d.getTime())).sort((p, q) => p - q)[0];
    const am = brands.map(b => HS.amzAt && HS.amzAt[b]).filter(Boolean).sort((p, q) => p - q)[0];
    const F = staFig();
    return { found, sheets, checks: (HS.list || []).filter(x => x.st !== 'note').length, passed: (HS.list || []).filter(x => x.st === 'pass').length,
      stake: stakeOf(found), sta: F && F.n ? F.n : null, win: tp && tp.from ? { from: tp.from, to: tp.to } : null,
      sources: [['30-day campaign & search-term figures', built ? `built ${built}${tp && tp.from ? ` · ${tp.from} to ${tp.to}` : ''}` : ''],
        ['FBA stock (Listing Health)', ymd(st)], ['Amazon listing status (Image Manager)', am ? ymd(new Date(am)) : ''],
        ['Weekly figures (Ad spend above sales)', HS.w4 ? `${HS.w4.txt}, to ${HS.w4.end}` : '']] };
  }

  // The page is left (ads/ads-leave.js): the suggestions that are open are open again on coming back; each list short again.
  function leave() {
    HS.back = [...HS.back, ...[...$('tHealth').querySelectorAll('details.adh-f[open]')].map(d => d.dataset.f)];
    HS.exp.clear();
  }

  /* THE TODAY PAGE (ads/today.js, 23 Dec 2026) reads the very same checks for the brands it shows: { st: 'ready' | 'loading' |
   * 'failed', c (ADSX.state for those brands), list (checks' answer), win (the 30 days the caches cover) }. in(): loads what the
   * checks need, once (the campaign figures are the caller's: ADSX.campsIn). */
  function read(brands) {
    const c = ADSX.state(brands), st = c.st === 'failed' ? 'failed' : c.st === 'ready' && HS.st !== 'idle' ? 'ready' : 'loading';
    const tp = brands.map(b => (HS.terms || {})[b] || {}).find(p => p.to);
    return { st, err: c.err || '', c, list: st === 'ready' ? checks(c) : [], win: tp && tp.from ? { from: tp.from, to: tp.to } : null, at: HS.at || c.at || '' };
  }
  async function checksIn() {
    warmUp();
    for (let i = 0; HS.st === 'loading' && i < 240; i++) await new Promise(r => setTimeout(r, 250));
  }

  // Is anything the page shows still being read? (ads-loading.js adsBusy; the listing statuses come after, on purpose)
  const busy = () => HS.st === 'loading' || HS.sta.st === 'loading';

  return { draw, leave, busy, warmUp, read, checksIn, stakeOf, stockInfo, tint, drOpen, list: () => HS.list || [], stockReady: () => (HS.src.stock === 'ready' && HS.stock ? 1 : 0), xl: xlBook };
})();

/* EXCEL (3 Dec 2026, the page kit): the Overview's "Download Excel" (#tXl, data-pkxl="trends"), the page as it is on screen.
 * Sheets: Side by side (all 16 measures now, before and the change; the page shows nine of them: ads/side-by-side.js); the periods of
 * the page (one row per period, every measure a number; an ad figure is empty for a period without ad figures on every day);
 * Campaign performance (every campaign of the filter
 * on screen, biggest spend first — the screen lists 8, then 25 more at a time — with its state, verdict, stock and advertised ASINs);
 * each campaign's products (ASIN first); one sheet per Recommendation suggestion, with the action it proposes per row.
 * Summary: the brand, the window with its dates, the day each source reaches, the filters, every measure's Total / Avg
 * (the KPI card's figures), the campaigns' totals and the money at stake. Reads only: no figure on the page changes. */
// A campaign's state: Amazon's (the campaign record) where read, else from its ads' letters (any ad live → Enabled).
function adshCpState(d) {
  const E = typeof pkEnt === 'function' ? pkEnt(d.brand) : null, rec = E && E.cp ? E.cp[d.cid] : null;
  const s = rec && typeof pkState === 'function' ? pkState(rec[1]) : '';
  if (s) return s[0].toUpperCase() + s.slice(1);
  const all = d.st && d.st.size ? [...d.st] : [];
  return !all.length || all.every(x => x === '?') ? null : d.st.has('E') ? 'Enabled' : all.every(x => x === 'A') ? 'Archived' : 'Paused';
}
// An id as text (null when there is none).
function adshId(v) {
  return v == null || v === '' ? null : String(v);
}
// Whole days of stock left, as the tables show them (0 when out; null when not known).
function adshDays(s) {
  return !s || s.st == null ? null : s.st <= 0 && !(s.fc > 0) ? 0 : s.days == null ? null : Math.max(1, Math.floor(s.days));
}
function adshXlSpec() {
  if (typeof TREND === 'undefined' || !TREND.d || !Object.keys(TREND.d).length || T_WAIT) return null;
  const S = tSeries(), keys = S.keys;
  if (!keys.length) return null;
  const bv = $('tBrand').value;
  // --- the periods, and the Total / Avg column exactly as renderTrends works it out ---
  const total = new Array(T_LEN).fill(0), adTot = new Array(T_LEN).fill(0);
  keys.forEach(k => { for (let i = 0; i < T_LEN; i++) total[i] += S.agg[k][i]; });
  const covered = keys.filter(k => S.adKnown[k]);
  covered.forEach(k => { for (let i = 0; i < T_LEN; i++) adTot[i] += S.agg[k][i]; });
  const adAny = covered.length > 0;
  const start = k => (/^\d{4}-\d{2}-\d{2}$/.test(k) ? k : /^\d{4}-\d{2}$/.test(k) ? k + '-01'
    : (([y, q]) => `${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`)(k.split('-Q').map(Number)));
  const per = keys.map(k => {
    const f = start(k), t = tKeyEnd(k);
    return { k, v: S.agg[k], ad: !!S.adKnown[k], from: S.from && S.from > f ? S.from : f, to: S.to && S.to < t ? S.to : t };
  });
  const typ = row => (row.money || row.money2 ? 'money' : row.pct ? 'pct' : row.dec ? 'num' : 'int');
  const sheets = [tSideSheet({ keys, covered, total, adTot }, tSalesEnd(tInView())), pkSheet('Periods', [['Period', 'text', x => tPeriodLabel(x.k)], ['From', 'date', x => x.from], ['To', 'date', x => x.to],
    ['Ad figures on every day', 'text', x => (x.ad ? 'yes' : 'no')]].concat(T_ROWS.map(row => [row.t, typ(row), x => (row.ad && !x.ad ? null : row.get(x.v))])), per)];
  const totals = T_ROWS.map(row => [`${row.t} · Total / Avg`, row.ad ? (adAny ? row.get(adTot) : null) : row.get(total), typ(row)]);
  // --- Campaign performance and its products ---
  let X = null;
  try { X = ADSX.xlCamp(); } catch (e) { X = null; }
  const camps = X && X.st === 'ready' ? X.rows : [];
  const stOf = (b, sku, a) => { try { return sku ? ADSH.stockInfo(b, sku, a) : null; } catch (e) { return null; } };
  const brandOf = b => BRAND_NAME[b] || b;
  const uniq = list => [...new Set(list.filter(Boolean))].join(', ') || null;
  if (X && X.st === 'ready') {
    sheets.push(pkSheet('Campaign performance', [['Campaign', 'text', r => r.name || r.cid], ['State', 'text', adshCpState], ['Brand', 'text', r => brandOf(r.brand)],
      ['Campaign ID', 'text', r => adshId(r.cid)], ['Verdict', 'text', r => X.verdict(r).t], ['ACoS', 'pct', r => r.acos], ['Spend', 'money', r => r.sp],
      ['Ad sales', 'money', r => r.s], ['Orders', 'int', r => Math.round(r.o)], ['Clicks', 'int', r => r.cl], ['CPC', 'money', r => (r.cl > 0 ? r.sp / r.cl : null)],
      ['CVR', 'pct', r => (r.cl > 0 ? r.o / r.cl * 100 : null)], ['Target ACoS', 'pct', r => (atgOf(r.brand).set ? atgOf(r.brand).high : null)],   // the one Verdict goes by
      ['Target ACoS from unit costs', 'pct', r => (r.be != null && r.be > 0 ? r.tgt : null)],
      ['Break-even ACoS', 'pct', r => (r.be != null && r.be > 0 ? r.be : null)], ['Left after ads', 'money', r => r.profit],
      ['Launch, ranking or seasonal', 'text', r => (r.invest ? 'yes' : null)], ['Products', 'int', r => r.prods.length], ['Products with a unit cost', 'int', r => r.nCost],
      ['FBA stock (tightest SKU)', 'int', r => { const s = X.stock(r); return s ? s.st : null; }],
      ['In FC transfer (tightest SKU)', 'int', r => { const s = X.stock(r); return s && s.fc != null ? s.fc : null; }], ['Days left (FBA + FC transfer)', 'int', r => adshDays(X.stock(r))],
      ['Tightest SKU', 'text', r => (X.stock(r) || {}).sku || null], ['Advertised ASINs', 'text', r => uniq(r.prods.map(p => String(p.a || '').toUpperCase()))],
      ['Advertised SKUs', 'text', r => uniq(r.prods.map(p => p.sku))]], camps));
    const adTxt = st => (st.has('E') ? 'Running' : st.size && [...st].every(x => x === 'A') ? 'Archived' : st.size && ![...st].every(x => x === '?') ? 'Paused' : null);
    const prods = [].concat(...camps.map(r => r.prods.map(p => ({ r, p, s: p.sku ? stOf(r.brand, p.sku, p.a) : null }))));
    sheets.push(pkSheet('Campaign products', pkProdCols(x => ({ asin: x.p.a, sku: x.p.sku, brand: x.r.brand })).concat([
      ['Brand', 'text', x => brandOf(x.r.brand)], ['Campaign', 'text', x => x.r.name || x.r.cid], ['Campaign ID', 'text', x => adshId(x.r.cid)], ['Ad', 'text', x => adTxt(x.p.st)],
      ['Spend', 'money', x => x.p.sp], ['Ad sales', 'money', x => x.p.s], ['Orders', 'int', x => Math.round(x.p.o)], ['Clicks', 'int', x => x.p.cl],
      ['ACoS', 'pct', x => (x.p.s > 0 ? x.p.sp / x.p.s * 100 : null)], ['FBA stock', 'int', x => (x.s ? x.s.st : null)], ['In FC transfer', 'int', x => (x.s && x.s.fc != null ? x.s.fc : null)],
      ['Days left (FBA + FC transfer)', 'int', x => adshDays(x.s)]]), prods));
    const sp = camps.reduce((t, r) => t + r.sp, 0), s = camps.reduce((t, r) => t + r.s, 0);
    totals.push(['Campaign performance · campaigns', camps.length, 'int'], ['Campaign performance · spend, 30 days', sp, 'money'],
      ['Campaign performance · ad sales, 30 days', s, 'money'], ['Campaign performance · orders, 30 days', Math.round(camps.reduce((t, r) => t + r.o, 0)), 'int'],
      ['Campaign performance · ACoS, 30 days', s > 0 ? sp / s * 100 : null, 'pct']);
  }
  // --- Recommendation: one sheet per suggestion ---
  let R = null;
  try { R = ADSH.xl(); } catch (e) { R = null; }
  if (R) {
    R.sheets.forEach(sh => sheets.push(sh));
    totals.push(['Recommendation · suggestions', R.found.length, 'int'], ['Recommendation · checks passed', R.passed, 'int']);
    R.found.forEach(f => { if (f.money && f.money.v != null) totals.push([`Recommendation · ${f.title} · ${f.money.l}`, f.money.v, 'money']); });
    if (R.found.length) totals.push(['Money named by the suggestions (each campaign once)', R.stake.lo, 'money'], ['Money named by the suggestions (every suggestion added up)', R.stake.hi, 'money']);
    if (R.sta) totals.push([`Potential Budget Recovery · Search Term Analysis (${R.sta.win}${R.sta.from ? `, ${R.sta.from} to ${R.sta.to}` : ''})`, R.sta.stake, 'money']);
  }
  const from = per[0].from, to = per[per.length - 1].to;
  const adNote = !TREND.adFrom ? 'no ad figures pulled yet' : covered.length === keys.length ? `ad figures ${TREND.adFrom} to ${TREND.adTo}`
    : covered.length ? `ad figures over ${covered.length} of ${keys.length} ${T_GRAN}s (to ${TREND.adTo}): the ad totals cover those` : `no ad figures in this stretch (they cover ${TREND.adFrom} to ${TREND.adTo})`;
  return {
    page: 'Ads Overview', brand: bv === 'ALL' ? 'All' : brandOf(bv), from, to,
    winNote: `${tSpanName(keys.length)}, by ${T_GRAN} · ${adNote} · Campaign performance and Recommendation: the nightly 30 days${R && R.win ? ` (${R.win.from} to ${R.win.to})` : ''}`,
    sources: [['Sales (daily store)', TREND.at || ''], ['Ad figures (daily store)', TREND.adFrom ? `${TREND.adFrom} to ${TREND.adTo}` : ''],
      ['Campaign figures (30 days)', X ? X.at : '']].concat(R ? R.sources : []),
    filters: [['Brand', BRAND_NAME[bv] || 'Both brands'], ['Period', T_GRAN], ['Stretch', tSpanName(keys.length)], ['Compared with', tCmpSaid(tCmpList().find(x => x[0] === tCmp())[1])],
      ['Campaign performance', X && X.only ? `only the ${camps.length} campaigns from ${X.only}` : '']],
    totals,
    note: (X && X.st === 'ready' && X.shown < camps.length ? `Campaign performance lists ${X.shown} of these ${camps.length} campaigns so far ("Show more" lists more); the file has every one. ` : '')
      + (X && X.st !== 'ready' ? `Campaign performance is not in the file: its figures are ${X.st === 'failed' ? 'not available' : 'still loading'}. ` : '')
      + 'Side by side: each change is worked out from the two figures beside it, over the same number of days. Periods: an ad figure is empty for a period without ad figures on every day.',
    sheets,
  };
}
if (typeof pkExportReg === 'function') pkExportReg('trends', adshXlSpec, () => (staTitlesIn() ? null : staTitlesLoad()));
