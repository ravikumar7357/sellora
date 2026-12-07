/* ListingOptimiser.gs — the Listing Optimiser's review, translated line for line (batch 7c). Same calls, same texts, same
 * field order, same odd behaviour.
 *
 *   GET  ?listing=review&brand=&asin=&target=          listingReview_: the catalog is read now (getCatalogItem, a READ)
 *   POST { listing:'review', brand, asin, target, facts } listingReview_ judged on the facts Sellora sends (no Amazon call)
 *
 * listing:audit (listingAudit_) and listing:keywords (listingKeywords_) are NOT routes: nothing calls them — retire.
 * Their functions are kept here as helpers, because listingReview_ and ai:ask (aiSearchWords_) use them.
 * Not ported: the SQP section (reports.ts has sqpRow_ / sqpAllCollect_) and the editor-only checks (listingAuditTest,
 * listingKeywordsCoverage, listingKeywordsTest, titleRulesTest, bulletRulesTest, titleSuggestTest) — they only log.
 *
 *   Code.gs setBrand_(p.brand) set the brand marketplaceId_() and spRetry_ used; here the brand is passed in.
 *   cacheRead_('srchTerm' / 'adGroup')  → plumbing.ts cacheRead_ (sellora.cache_doc, the 'main' store). */
import type { Brand } from '../../core/amazon/types.ts';
import { cacheRead_, type J, type ListingDeps } from './plumbing.ts';

const msgOf = (e: unknown) => String((e as Error)?.message || e);

/* ===================== Listing optimiser: what the listing IS today ===================== */

export async function listingAudit_(d: ListingDeps, brand: Brand, asin: unknown): Promise<J> {
  const a = String(asin || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(a)) return { ok: false, error: 'That is not an ASIN: "' + asin + '"' };

  let r: J;
  try {
    r = await d.sp.spRetry_<J>(brand, '/catalog/2022-04-01/items/' + a + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
      '&includedData=summaries,attributes,images,salesRanks', 'get');
  } catch (e) {
    return { ok: false, error: msgOf(e).slice(0, 300) };
  }

  const s: J = (r.summaries && r.summaries[0]) || {};
  const at: J = r.attributes || {};
  const out: J = {
    ok: true, asin: a,
    title: String(s.itemName || ''),
    brand: s.brandName || s.brand || '',
    category: (s.browseClassification && s.browseClassification.displayName) || '',
    // WHAT AMAZON ACTUALLY SENT.
    attrKeys: Object.keys(at).sort(),
  };

  // Marketplace-scoped attributes arrive as arrays of {value, marketplace_id}. Flattened here.
  function vals(key: string): string[] | null {
    let v: J = at[key];
    if (!v) return null;
    if (!Array.isArray(v)) v = [v];
    return (v as J[]).map(x => ((x && typeof x === 'object') ? String(x.value == null ? '' : x.value) : String(x)))
      .filter(t => t !== '');
  }

  const bp = vals('bullet_point');
  out.bullets = bp || [];
  out.bulletsKnown = !!bp;          // false = Amazon sent no bullet_point at all, NOT "no bullets"

  const pd = vals('product_description');
  out.description = pd ? pd.join('\n') : '';
  out.descriptionKnown = !!pd;

  const first = (k: string) => { const v = vals(k); return v && v.length ? v[0] : ''; };
  out.itemType = first('item_type_keyword');
  out.size = first('size');
  out.color = first('color');
  out.material = first('material');
  out.listPrice = first('list_price');

  // Backend keywords are never on this API. Said out loud rather than left to look empty.
  out.searchTerms = null;
  out.searchTermsWhy = LO_ST_WHY;

  /* IMAGES, BY SLOT. */
  const imgs: J[] = (r.images && r.images[0] && r.images[0].images) || [];
  const slots: J = {};
  imgs.forEach(im => {
    if (!im || !im.variant || !im.link) return;
    const w = Number(im.width) || 0, h = Number(im.height) || 0;
    const cur = slots[im.variant];
    // One variant comes back at several sizes; keep the largest.
    if (!cur || w > cur.w) slots[im.variant] = { w: w, h: h, link: im.link };
  });
  out.images = listingImages_(slots);

  const sr: J = (r.salesRanks && r.salesRanks[0]) || {};
  const ranks: J[] = (sr.classificationRanks || []).concat(sr.displayGroupRanks || []);
  out.rank = ranks.length ? { title: ranks[0].title || '', value: Number(ranks[0].rank) || 0 } : null;

  return out;
}

export const LO_ST_WHY = 'Backend search terms are not on the Catalog API and are not public anywhere. '
  + 'They need the Listings Items API (/listings/2021-08-01, generic_keyword), which requires the '
  + 'Product Listing role and this brand’s merchant token.';

/** The image summary the findings read, from { slot: { w, h, link } }. */
function listingImages_(slots: J): J {
  const small: string[] = [];
  Object.keys(slots).forEach(k => {
    // Below 1000px on the long side Amazon does not offer zoom.
    const v = slots[k];
    if (Math.max(v.w, v.h) < 1000) small.push(k + ' (' + v.w + 'x' + v.h + ')');
  });
  return {
    slots: slots,
    n: Object.keys(slots).length,
    hasMain: !!slots.MAIN,
    noZoom: small,
    emptySlots: ['MAIN', 'PT01', 'PT02', 'PT03', 'PT04', 'PT05', 'PT06'].filter(k => !slots[k]),
  };
}

/** The same audit from the facts Sellora already holds for this ASIN (the ListingMatch cache, posted by the page). */
export function listingAuditFrom_(asin: string, f: J): J {
  const str = (v: unknown, n: number) => String(v == null ? '' : v).slice(0, n);
  const slots: J = {};
  Object.keys(f.images || {}).forEach(k => {
    const v: J = f.images[k] || {};
    const link = str(v.link, 400);
    if (/^(MAIN|PT0[1-8]|SWCH)$/.test(k) && /^https:\/\//.test(link)) slots[k] = { w: Number(v.w) || 0, h: Number(v.h) || 0, link: link };
  });
  const rank = f.rank && Number(f.rank.value) > 0 ? { title: str(f.rank.title, 80), value: Number(f.rank.value) } : null;
  return {
    ok: true, asin: asin, src: 'cache', readAt: Number(f.readAt) || 0,
    title: str(f.title, 300), brand: str(f.brand, 80), category: str(f.category, 120), attrKeys: [],
    bullets: (Array.isArray(f.bullets) ? f.bullets : []).slice(0, 10).map((b: unknown) => str(b, 600)).filter(Boolean), bulletsKnown: !!f.bulletsKnown,
    description: str(f.description, 2000), descriptionKnown: !!f.descriptionKnown,
    itemType: str(f.itemType, 80), size: str(f.size, 120), color: str(f.color, 120), material: str(f.material, 120), listPrice: '',
    searchTerms: null, searchTermsWhy: LO_ST_WHY,
    images: listingImages_(slots), rank: rank,
  };
}

/* ===================== Listing optimiser: what the listing DOES NOT SAY ===================== */

const LKW_STOP = ('a,an,and,are,as,at,be,by,for,from,has,in,is,it,its,of,on,or,that,the,to,with,'
  + 'you,your,my,our,this,these,those,i,we,they,them,he,she,his,her,not,no,do,does,did,'
  + 'have,had,but,if,so,than,then,too,very,can,will,just,also,into,out,up,down,over,under').split(',');

/** The words a piece of listing text actually contains. */
function lkwWords_(text: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  String(text || '').toLowerCase()
    // a hyphen inside a word is kept whole AND split
    .replace(/[^a-z0-9\-\s]/g, ' ')
    .split(/\s+/).forEach(w => {
      if (!w) return;
      out[w] = 1;
      if (w.indexOf('-') >= 0) w.split('-').forEach(p => { if (p) out[p] = 1; });
    });
  return out;
}

/* AN ASIN IS NOT A KEYWORD. */
const LKW_ASIN_RE = /^b0[a-z0-9]{8}$/i;

/* A plural and its singular count as the same word — conservative, only the trailing s. */
function lkwHas_(have: Record<string, number>, w: string): boolean {
  if (have[w] || have[w + 's']) return true;
  if (w.length > 3 && w.charAt(w.length - 1) === 's' && have[w.slice(0, -1)]) return true;
  return false;
}

/* THE SAME SIZE, WRITTEN ANOTHER WAY — and deliberately NOT called covered. */
function lkwSizeAlt_(have: Record<string, number>, w: string): boolean {
  const m = w.match(/^([0-9]+(?:\.[0-9]+)?)[x×]([0-9]+(?:\.[0-9]+)?)$/);
  return !!(m && have[m[1]!] && have[m[2]!]);
}

/** Content words of a search term — stopwords and single characters carry no index weight. */
function lkwTermWords_(term: unknown): string[] {
  const out: string[] = [], seen: Record<string, number> = {};
  String(term || '').toLowerCase().replace(/[^a-z0-9\-\s]/g, ' ').split(/\s+/).forEach(w => {
    if (!w || w.length < 2) return;
    if (LKW_STOP.indexOf(w) >= 0) return;
    if (LKW_ASIN_RE.test(w)) return;
    if (seen[w]) return;
    seen[w] = 1; out.push(w);
  });
  return out;
}

/** `brand` is used only when `given` is not an audit (the catalog is then read for that brand, as setBrand_ had set it). */
export async function listingKeywords_(d: ListingDeps, asin: string, given: J, brand: Brand = 'SP'): Promise<J> {
  const a = String(asin || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(a)) return { ok: false, error: 'That is not an ASIN: "' + asin + '"' };

  // `given`: the audit the review already has from Sellora's cache facts (listingAuditFrom_) — no second catalog read
  const audit: J = given && given.ok ? given : await listingAudit_(d, brand, a);
  if (!audit.ok) return audit;

  const stC: J = await cacheRead_(d, 'srchTerm'), agC: J = await cacheRead_(d, 'adGroup');
  if (!stC || !agC) {
    return { ok: false, error: 'The ads search-term cache has not been built yet. It is collected by '
      + 'the nightly run — check nightlyStatus() for srchTerm and adGroup.' };
  }

  /* Which ad groups advertise this ASIN (every brand the cache holds). */
  const mine: J = {};
  let shared = 0;
  Object.keys(agC.d || {}).forEach(br => {
    const groups: J = (agC.d[br] && agC.d[br].groups) || {};
    Object.keys(groups).forEach(ag => {
      const list: J[] = groups[ag].a || [];
      if (list.indexOf(a) < 0) return;
      mine[ag] = { name: groups[ag].n || '', campaign: groups[ag].cn || '',
        asins: list.length, clean: list.length === 1 };
      if (list.length > 1) shared++;
    });
  });
  if (!Object.keys(mine).length) {
    return { ok: true, asin: a, terms: [], missing: [], words: [],
      why: 'No advertising ad group carries this ASIN, so there are no search terms to read for it. '
        + 'A product with no Sponsored Products history has no keyword evidence here — the listing '
        + 'can still be judged on its title, bullets and images.' };
  }

  // Every term reported against those groups, added up.
  const byTerm: J = {};
  Object.keys(stC.d || {}).forEach(br => {
    ((stC.d[br] && stC.d[br].rows) || []).forEach((r: J) => {
      if (!mine[r.ag]) return;
      const t = String(r.t || '').toLowerCase().trim();
      if (!t) return;
      if (LKW_ASIN_RE.test(t)) return;              // an ASIN is not a keyword
      const b = byTerm[t] || (byTerm[t] = { t: t, i: 0, c: 0, o: 0, s: 0, sp: 0, clean: false });
      if (mine[r.ag].clean) b.clean = true;
      b.i += Number(r.i) || 0; b.c += Number(r.c) || 0;
      b.o += Number(r.o) || 0; b.s += Number(r.s) || 0; b.sp += Number(r.sp) || 0;
    });
  });

  /* WHAT "the listing never says" WAS CHECKED AGAINST. */
  const checked = { title: (audit.title || '').length, bullets: (audit.bullets || []).length,
    description: (audit.description || '').length };
  const have = lkwWords_([audit.title, (audit.bullets || []).join(' '), audit.description].join(' '));

  /* CLEAN AND CONTAMINATED EVIDENCE ARE COUNTED SEPARATELY, NEVER BLENDED. */
  const terms: J[] = [], missWord: J = {}, missClean: J = {}, altAlt: J = {};
  Object.keys(byTerm).forEach(t => {
    const b = byTerm[t];
    const words = lkwTermWords_(t);
    const raw = words.filter(w => !lkwHas_(have, w));
    const altForms = raw.filter(w => lkwSizeAlt_(have, w));
    const absent = raw.filter(w => !lkwSizeAlt_(have, w));
    altForms.forEach(w => {
      const m = altAlt[w] || (altAlt[w] = { w: w, orders: 0, clicks: 0, impr: 0, terms: 0, eg: [] });
      m.orders += b.o; m.clicks += b.c; m.impr += b.i; m.terms++;
      if (m.eg.length < 3) m.eg.push(t);
    });
    b.words = words.length;
    b.absent = absent;
    b.covered = absent.length === 0;
    terms.push(b);
    absent.forEach(w => {
      [missWord, b.clean ? missClean : null].forEach(bag => {
        if (!bag) return;
        const m = bag[w] || (bag[w] = { w: w, orders: 0, clicks: 0, impr: 0, terms: 0, eg: [] });
        m.orders += b.o; m.clicks += b.c; m.impr += b.i; m.terms++;
        if (m.eg.length < 4) m.eg.push(t);
      });
    });
  });

  const byOrders = (x: J, y: J) => (y.o - x.o) || (y.c - x.c) || (y.i - x.i);
  terms.sort(byOrders);
  const missing = terms.filter(b => !b.covered).slice(0, 120);
  const rank = (bag: J) => Object.keys(bag).map(w => bag[w])
    .sort((x: J, y: J) => (y.orders - x.orders) || (y.clicks - x.clicks) || (y.impr - x.impr))
    .slice(0, 60);
  const words = rank(missClean), wordsShared = rank(missWord), altSizes = rank(altAlt);
  const nClean = terms.filter(b => b.clean).length;

  return {
    ok: true, asin: a, checked: checked,
    title: audit.title, bullets: audit.bullets, description: audit.description,
    groups: Object.keys(mine).length, sharedGroups: shared,
    nTerms: terms.length, nClean: nClean,
    terms: terms.slice(0, 120),
    missing: missing,
    words: words,
    wordsShared: wordsShared,
    altSizes: altSizes,
    trust: nClean ? 'clean' : (terms.length ? 'shared' : 'none'),
    note: !terms.length ? ''
      : nClean
        ? (shared ? shared + ' of the ' + Object.keys(mine).length + ' ad group(s) also carry other ASINs; '
            + 'their terms are held back and only the ' + nClean + ' term(s) from single-product groups '
            + 'are used above.' : '')
        : 'EVERY ad group carrying this ASIN also carries others, so NOTHING here can be attributed to '
          + 'this product with confidence. Amazon reports search terms against the ad group, not the '
          + 'ASIN. The words below are the whole ad group, and may belong to a sibling — to get '
          + 'per-ASIN terms, either split the ad groups so one group advertises one product, or use '
          + 'the Search Query Performance report, which is reported per ASIN.',
  };
}

/* ===================== Listing optimiser: judging a title ===================== */

/* 75 CHARACTERS (enforced by Amazon since 27 July 2026); 125 more in ITEM HIGHLIGHTS. */
const TT_HARD = 75, TT_HILITE = 125, TT_LONG = 60;

const TT_BANNED = [
  'best seller', 'bestseller', 'best-seller', 'free shipping', 'sale', 'discount', 'cheap',
  'top rated', 'guarantee', 'guaranteed', '100% quality', 'new arrival', 'limited time',
  'hot item', 'must have', 'amazing', 'perfect gift for everyone',
];

function ttWords_(s: unknown): string[] { return String(s || '').trim().split(/\s+/).filter(Boolean); }

/* COMPARING A SIZE TO A TITLE IS A PUNCTUATION PROBLEM, not a text one. */
function ttNorm_(s: unknown): string {
  return String(s || '').toLowerCase()
    .replace(/[‘’“”′″]/g, '"')
    .replace(/''/g, '"').replace(/[`´]/g, '"')
    .replace(/\s*x\s*/g, 'x')
    .replace(/[^a-z0-9".]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** What is wrong with a title, as a list of findings — each one checkable, none of them taste. */
function titleFindings_(title: unknown, audit: J): J[] {
  const t = String(title || '');
  const low = t.toLowerCase();
  const out: J[] = [];

  if (!t) return [{ k: 'empty', bad: true, msg: 'There is no title.' }];

  if (t.length > TT_HARD) {
    out.push({ k: 'length', bad: true,
      msg: t.length + ' characters, against Amazon’s ' + TT_HARD + '-character cap (enforced since '
        + '27 July 2026, every category except Media). This is not a recommendation — Amazon rewrites '
        + 'titles over the cap itself, and its rewrite is what shoppers will see unless you get there '
        + 'first. The detail you cut belongs in ITEM HIGHLIGHTS, which holds another '
        + TT_HILITE + ' characters.' });
  } else if (t.length > TT_LONG) {
    out.push({ k: 'length', bad: false,
      msg: t.length + ' characters — inside the ' + TT_HARD + '-character cap, with little room left.' });
  }

  // BRAND FIRST.
  const brand = String((audit && audit.brand) || '').trim();
  if (brand) {
    if (low.indexOf(brand.toLowerCase()) !== 0) {
      out.push({ k: 'brand', bad: true,
        msg: low.indexOf(brand.toLowerCase()) < 0
          ? 'The brand "' + brand + '" is not in the title at all.'
          : 'The title does not START with the brand "' + brand + '".' });
    }
  }

  /* THE PRODUCT TYPE, and where it sits. */
  let ptype = String((audit && audit.itemType) || '').replace(/[-_]+/g, ' ').trim();
  /* SOMETIMES item_type_keyword IS THE BROWSE NODE, NOT THE PRODUCT. */
  const cat = String((audit && audit.category) || '').trim();
  const shelfy = /\s(accessories|products|supplies|sets|items|goods)$/i.test(ptype);
  if (ptype && (ttNorm_(ptype) === ttNorm_(cat) || shelfy)) {
    out.push({ k: 'type', bad: false, skipped: true,
      msg: 'Amazon’s item type for this listing is "' + ptype + '", which is its shelf, not what the '
        + 'product is called — so the title is not judged against it. Name the product in your own '
        + 'words instead, in the first few words.' });
    ptype = '';
  }
  if (ptype) {
    const at = low.indexOf(ptype.toLowerCase());
    if (at < 0) {
      out.push({ k: 'type', bad: true,
        msg: 'Amazon files this as "' + ptype + '" and the title never says it.' });
    } else if (at > t.length / 2) {
      out.push({ k: 'type', bad: false,
        msg: '"' + ptype + '" only appears ' + at + ' characters in — the product type belongs near the front.' });
    }
  }

  /* One phrase, one finding. The longest match wins. */
  const hits = TT_BANNED.filter(w => low.indexOf(w) >= 0)
    .sort((a, b) => b.length - a.length);
  const said: string[] = [];
  hits.forEach(w => {
    if (said.some(o => o.indexOf(w) >= 0)) return;
    said.push(w);
    out.push({ k: 'banned', bad: true, msg: 'Contains "' + w + '", which Amazon’s title guidance disallows.' });
  });

  // ALL-CAPS words.
  const caps = ttWords_(t).filter(w => w.length > 3 && w === w.toUpperCase() && /[A-Z]{4}/.test(w));
  if (caps.length) {
    out.push({ k: 'caps', bad: false, msg: caps.length + ' word(s) in capitals (' + caps.slice(0, 4).join(', ')
      + '). Amazon asks for title case.' });
  }

  // A word repeated in a title buys nothing.
  const seen: Record<string, number> = {}, dupes: string[] = [];
  ttWords_(low.replace(/[^a-z0-9\s]/g, ' ')).forEach(w => {
    if (w.length < 4) return;
    if (seen[w] && dupes.indexOf(w) < 0) dupes.push(w);
    seen[w] = 1;
  });
  if (dupes.length) {
    out.push({ k: 'dupe', bad: false,
      msg: 'Repeats ' + dupes.slice(0, 5).map(w => '"' + w + '"').join(', ')
        + '. Amazon indexes a word once — a repeat costs characters and returns nothing.' });
  }

  /* Attributes Amazon already holds that the title does not mention. */
  ['size', 'color', 'material'].forEach(k => {
    const v = String((audit && audit[k]) || '').trim();
    if (!v) return;
    if (ttNorm_(t).indexOf(ttNorm_(v)) < 0) {
      out.push({ k: 'attr', bad: false, field: k, value: v,
        msg: 'Amazon holds ' + k + ' = "' + v + '" for this listing and the title does not say it.' });
    }
  });

  return out;
}

/* ===================== Listing optimiser: judging bullets and the description ===================== */
const BL_WANT = 5;              // Amazon shows five in almost every category
const BL_LONG = 250;            // past this the tail is cut on a phone
const BL_HARD = 500;            // most categories reject beyond this
const DS_LONG = 2000;

const BL_BANNED = [
  'free shipping', 'money back', 'money-back', 'satisfaction guaranteed', 'guarantee',
  'best seller', 'bestseller', 'sale', 'discount', 'cheapest', 'lowest price',
  'www.', 'http', '.com', 'email us', 'contact us', 'call us',
];

function bulletFindings_(bullets: J, audit: J): J[] {
  const out: J[] = [];
  const list: string[] = (bullets || []).map((b: unknown) => String(b || '')).filter((b: string) => b.trim());

  if (!list.length) {
    return [{ k: 'none', bad: true, msg: 'This listing has no bullet points at all. They are the most '
      + 'read part of a page after the images.' }];
  }
  if (list.length < BL_WANT) {
    out.push({ k: 'count', bad: true,
      msg: 'Only ' + list.length + ' bullet(s). Amazon shows ' + BL_WANT + ' — the empty slots are free space.' });
  }

  const allWords: Record<string, number> = {}, repeated: Record<string, number> = {};
  list.forEach((b, i) => {
    const n = i + 1, low = b.toLowerCase();

    if (b.length > BL_HARD) {
      out.push({ k: 'len', bad: true, bullet: n,
        msg: 'Bullet ' + n + ' is ' + b.length + ' characters. Most categories cut off past ' + BL_HARD + '.' });
    } else if (b.length > BL_LONG) {
      out.push({ k: 'len', bad: false, bullet: n,
        msg: 'Bullet ' + n + ' is ' + b.length + ' characters — a phone shows roughly the first ' + BL_LONG + '.' });
    }

    // A WHOLE bullet shouted.
    const letters = b.replace(/[^a-zA-Z]/g, '');
    if (letters.length > 40 && letters === letters.toUpperCase()) {
      out.push({ k: 'caps', bad: true, bullet: n, msg: 'Bullet ' + n + ' is entirely in capitals.' });
    }

    BL_BANNED.forEach(w => {
      if (low.indexOf(w) >= 0) {
        out.push({ k: 'banned', bad: true, bullet: n,
          msg: 'Bullet ' + n + ' contains "' + w + '", which Amazon does not allow in bullets.' });
      }
    });

    // Words shared across bullets.
    const seenHere: Record<string, number> = {};
    low.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).forEach(w => {
      if (w.length < 5 || seenHere[w]) return;
      seenHere[w] = 1;
      allWords[w] = (allWords[w] || 0) + 1;
      if (allWords[w]! >= 4) repeated[w] = allWords[w]!;
    });
  });

  const rep = Object.keys(repeated);
  if (rep.length) {
    out.push({ k: 'overlap', bad: false,
      msg: rep.slice(0, 6).map(w => '"' + w + '" (' + repeated[w] + ')').join(', ')
        + ' appear in four or more bullets. Amazon indexes a word once — those repeats are space that '
        + 'could carry something the listing does not say yet.' });
  }

  /* Attributes Amazon holds that no bullet mentions. */
  ['size', 'color', 'material'].forEach(k => {
    const v = String((audit && audit[k]) || '').trim();
    if (!v) return;
    /* A SIZE IS NOT A STRING, IT IS ITS NUMBERS. (The escape below is the old one, kept: /\\./ looks for a backslash, so
     * the "." of 3.75 is never escaped and matches any character — see the README.) */
    let said: boolean;
    if (k === 'size') {
      const nums = v.match(/[0-9]+(?:\.[0-9]+)?/g) || [];
      if (!nums.length) return;
      const text = list.join(' ');
      said = nums.every(nm => new RegExp('(^|[^0-9.])' + nm.replace(/\\./g, '\\\\.') + '([^0-9]|$)').test(text));
    } else {
      said = ttNorm_(list.join(' ')).indexOf(ttNorm_(v)) >= 0;
    }
    if (said) return;
    out.push({ k: 'attr', bad: false, field: k, value: v,
      msg: 'No bullet mentions the ' + k + ' ("' + v + '"), which Amazon already holds for this listing.' });
  });

  return out;
}

function descFindings_(desc: unknown, bullets: J, _audit: J): J[] {
  const d = String(desc || '');
  const out: J[] = [];
  if (!d.trim()) {
    return [{ k: 'none', bad: true, msg: 'There is no description. It is indexed, and on a page with '
      + 'no A+ content it is the only place left to answer a question the bullets did not.' }];
  }
  if (d.length > DS_LONG) {
    out.push({ k: 'len', bad: false, msg: d.length + ' characters. Most categories stop indexing past '
      + 'about ' + DS_LONG + '.' });
  }
  if (/<[a-z][^>]*>/i.test(d)) {
    out.push({ k: 'html', bad: false, msg: 'Contains HTML tags. Some categories strip them and show '
      + 'the raw markup instead — worth checking how this renders on the live page.' });
  }
  const low = d.toLowerCase();
  BL_BANNED.forEach(w => {
    if (low.indexOf(w) >= 0) {
      out.push({ k: 'banned', bad: true, msg: 'The description contains "' + w + '", which Amazon does not allow.' });
    }
  });

  /* A description that only repeats the bullets is a wasted field. */
  const b = (bullets || []).join(' ').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
  const bset: Record<string, number> = {}; b.forEach((w: string) => { if (w.length > 4) bset[w] = 1; });
  const dw = low.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 4);
  const uniq: Record<string, number> = {}; dw.forEach(w => { if (!bset[w]) uniq[w] = 1; });
  const newWords = Object.keys(uniq).length;
  if (dw.length && newWords / dw.length < 0.15) {
    out.push({ k: 'echo', bad: false,
      msg: 'Only ' + Math.round(newWords / dw.length * 100) + '% of the description’s words are not '
        + 'already in the bullets. It is repeating them rather than adding anything.' });
  }
  return out;
}

/* ===================== Listing optimiser: the SUGGESTED title (REARRANGES and TRIMS; it does not compose) ===================== */

const TS_FILLER = ['with', 'and', 'for', 'the', 'a', 'an', 'of', 'in', 'on', 'to', 'your', 'our',
  'perfect', 'great', 'lovely', 'beautiful', 'stylish', 'elegant', 'premium', 'quality'];

/** A suggested title, plus the reason for every change. */
function titleSuggest_(audit: J, add: J, target: unknown): J {
  const cap = Math.max(30, Math.min(Number(target) || TT_HARD, 200));
  const cur = String((audit && audit.title) || '').trim();
  if (!cur) return { ok: false, error: 'No current title to work from.' };

  const brand = String(audit.brand || '').trim();
  const why: string[] = [];

  /* The title is read as COMMA-SEPARATED PHRASES. */
  let parts = cur.split(/\s*,\s*/).map(p => p.trim()).filter(Boolean);

  // The brand leads. If it is buried inside the first phrase, it is lifted out rather than repeated.
  const lead = brand;
  if (brand) {
    if (parts.length && parts[0]!.toLowerCase().indexOf(brand.toLowerCase()) === 0) {
      parts[0] = parts[0]!.slice(brand.length).replace(/^[\s,\-–—]+/, '');
      if (!parts[0]) parts.shift();
    } else if (cur.toLowerCase().indexOf(brand.toLowerCase()) < 0) {
      why.push('Brand "' + brand + '" put at the front — Amazon asks for it there and it was missing.');
    } else {
      why.push('Brand "' + brand + '" moved to the front.');
    }
  }

  /* De-duplicate WORDS across the whole title. The FIRST occurrence stays. */
  const seen: Record<string, number> = {}, dropped: string[] = [];
  parts = parts.map(p => {
    const kept = p.split(/\s+/).filter(w => {
      const k = w.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!k || k.length < 4) return true;                 // short words are grammar, not keywords
      if (seen[k]) { dropped.push(w); return false; }
      seen[k] = 1;
      return true;
    }).join(' ').trim();
    return kept;
  }).filter(Boolean);
  if (dropped.length) {
    why.push('Removed repeated word(s): ' + dropped.slice(0, 6).join(', ')
      + '. Amazon indexes a word once, so the repeat cost characters and returned nothing.');
  }

  /* Attributes Amazon already holds and the title does not say (colour and size only). */
  const extra: string[] = [];
  ['color', 'size'].forEach(k => {
    const v = String(audit[k] || '').trim();
    if (!v) return;
    const joined = ttNorm_(parts.join(' '));
    if (k === 'size') {
      const nums = v.match(/[0-9]+(?:\.[0-9]+)?/g) || [];
      if (nums.length && nums.every(n => parts.join(' ').indexOf(n) >= 0)) return;
    } else if (joined.indexOf(ttNorm_(v)) >= 0) return;
    extra.push(v);
    why.push('Added the ' + k + ' "' + v + '" — Amazon already holds it for this listing and the title did not say it.');
  });

  /* Search words the listing never uses. ONLY from clean evidence (the caller decides). */
  const kw: string[] = [];
  (add || []).slice(0, 6).forEach((w: J) => {
    const word = String(w.w || w).trim();
    if (!word || seen[word.toLowerCase()]) return;
    kw.push(word);
    seen[word.toLowerCase()] = 1;
  });
  if (kw.length) {
    why.push('Added search word(s) shoppers used and the listing never said: ' + kw.join(', ') + '.');
  }

  const out = [lead].concat(parts.slice(0, 1)).filter(Boolean).join(' ');
  const tail = parts.slice(1).concat(extra.length ? [extra.join(', ')] : []).concat(kw.length ? [kw.join(' ')] : []);

  // TRIM TO FIT, and say what went. Filler goes first, then whole phrases from the END.
  const cut: string[] = [];
  const build = () => [out].concat(tail).filter(Boolean).join(', ');
  while (build().length > cap && tail.length) {
    const last = tail[tail.length - 1]!;
    const words = last.split(/\s+/);
    const lean = words.filter(w => TS_FILLER.indexOf(w.toLowerCase()) < 0);
    if (lean.length < words.length) { tail[tail.length - 1] = lean.join(' '); continue; }
    cut.push(tail.pop()!);
  }
  if (cut.length) {
    why.push('Trimmed towards ' + cap + ' characters by dropping from the END, where a title does least '
      + 'work: "' + cut.join('", "') + '". Every one of those is a phrase Amazon can no longer index '
      + 'this listing on — keep them only if the length is worth it.');
  }
  if (build().length > cap) {
    why.push('Could not reach ' + cap + ' characters without cutting into the brand and the product '
      + 'itself, so it stopped at ' + build().length + '.');
  }

  const next = build();
  /* WHAT WAS CUT IS HANDED BACK, not discarded (ITEM HIGHLIGHTS). */
  return { ok: true, current: cur, suggested: next,
    curLen: cur.length, newLen: next.length, why: why,
    cap: cap, cut: cut,
    highlights: cut.length ? cut.join(', ').slice(0, TT_HILITE) : '' };
}

/* ===================== Listing optimiser: everything about one listing, in one call ===================== */

export async function listingReview_(d: ListingDeps, brand: Brand, asin: unknown, target: unknown, facts?: unknown): Promise<J> {
  const a = String(asin || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(a)) return { ok: false, error: 'That is not an ASIN: "' + asin + '"' };

  // `facts` (POST, from Sellora's ListingMatch cache): judged as they are; without them, the catalog is read now as before
  const audit: J = facts && typeof facts === 'object' ? listingAuditFrom_(a, facts) : await listingAudit_(d, brand, a);
  if (!audit.ok) return audit;

  /* Keyword evidence is OPTIONAL and never fatal. (A live audit is not handed on: listingKeywords_ reads the catalog a
   * second time, as Apps Script does.) */
  let kw: J = null;
  try { kw = await listingKeywords_(d, a, audit.src === 'cache' ? audit : null, brand); } catch (e) { kw = { ok: false, error: msgOf(e) }; }
  const clean = (kw && kw.ok && kw.trust === 'clean') ? (kw.words || []) : [];

  return {
    ok: true, asin: a,
    audit: audit,
    findings: {
      title: titleFindings_(audit.title, audit),
      bullets: bulletFindings_(audit.bullets, audit),
      description: descFindings_(audit.description, audit.bullets, audit),
      images: imageFindings_(audit),
    },
    // Only CLEAN evidence reaches the suggestion.
    suggestion: titleSuggest_(audit, clean, target),
    keywords: kw && kw.ok ? {
      trust: kw.trust, groups: kw.groups, nTerms: kw.nTerms, nClean: kw.nClean,
      note: kw.note, checked: kw.checked, words: kw.words || [], wordsShared: kw.wordsShared || [],
      altSizes: kw.altSizes || [],
      missing: (kw.missing || []).slice(0, 40),
    } : { trust: 'none', note: (kw && kw.error) || 'No keyword evidence.', words: [], wordsShared: [], missing: [] },
  };
}

/* Images, judged by SLOT rather than by count. */
function imageFindings_(audit: J): J[] {
  const out: J[] = [], im: J = (audit && audit.images) || { slots: {}, emptySlots: [], noZoom: [] };
  if (!im.hasMain) {
    out.push({ k: 'main', bad: true, msg: 'There is no MAIN image. Nothing else on the page matters until there is.' });
  }
  const n = im.n || 0;
  if (n < 4) {
    out.push({ k: 'count', bad: true,
      msg: 'Only ' + n + ' image slot(s) filled. Amazon shows up to seven, and the ones past the first '
        + 'are where a shopper decides.' });
  } else if ((im.emptySlots || []).length) {
    out.push({ k: 'count', bad: false,
      msg: n + ' slot(s) filled; ' + im.emptySlots.join(', ') + ' empty. Free space on the page.' });
  }
  if ((im.noZoom || []).length) {
    out.push({ k: 'zoom', bad: true,
      msg: (im.noZoom || []).join(', ') + ' are under 1000px on the long side, so Amazon offers no '
        + 'zoom on them. Zoom is one of the few image things with a measured effect on conversion.' });
  }
  return out;
}
