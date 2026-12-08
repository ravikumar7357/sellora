/* THE LISTING WRITES — the five POSTs that can change Amazon (batch 10, 8 Dec 2026), translated line for line:
 *
 *   POST { limg:'patch', brand, sku, productType, set: { SLOT: url | '' }, apply, by }       limgPatch_   (ListingImages.gs)
 *   POST { lfix:'patch', brand, sku, productType, patches: [{ op, path, value }], apply, by } lfixPatch_   (ListingFix.gs)
 *   POST { lcreate:'put', brand, sku, productType, attributes: { name: [values] }, apply, by } lcreatePut_ (ListingCreate.gs)
 *   POST { lfeed:'send', brand, productType, rows: [...], apply, from }  signed-in only       lfeedSend_   (ListingFeed.gs)
 *   POST { limg:'upload', name, mime, b64 }                                                  limgUpload_  (ListingImages.gs)
 *
 * SAFETY — every call that changes Amazon passes the one switch, AMAZON_WRITES (core/amazon/writes.ts):
 *   - the listing PATCH / PUT WITHOUT mode=VALIDATION_PREVIEW, createFeedDocument and createFeed are refused inside the SP-API
 *     client (guardAmazonWrite) unless AMAZON_WRITES = 1: nothing is sent (not even the login), a warning is logged, and the
 *     route answers { ok: false, error: 'Amazon writes are off on this server (AMAZON_WRITES is not 1): SP-API PATCH
 *     /listings/… was not sent.' } (the door's answer for a handler that throws, as Code.gs's catch);
 *   - the feed upload (a PUT to the address createFeedDocument hands out — not SP-API) calls guardAmazonUpload first
 *     (lfeedUpload_ below).
 *   Amazon's CHECK — the same PATCH / PUT with mode=VALIDATION_PREVIEW — changes nothing and is sent whatever the switch says
 *   (named in SP_KNOWN_READS). The old order is kept exactly: Amazon's check first; the real send only when `apply` is true
 *   AND the check passed; ≤ 20 feed rows one by one through the Listings Items API, more as ONE JSON_LISTINGS_FEED.
 * limg:upload saves the picture in OUR storage (Supabase Storage, bucket STORAGE_BUCKET; Apps Script: a public Drive folder).
 *   Nothing reaches Amazon there: Amazon fetches the picture itself, later, when a limg:patch names its address.
 * THE LOGS: the LIMG_LOG / LFIX_LOG rows and the feed log's sheet rows go to sellora.listing_changes, each row exactly as Apps
 *   Script wrote it (core/db/listing-changes.ts); their readers (limg:history, lfix:history, lfeed:log) are batch 7a.
 * Odd old behaviour kept: README.md, "Batch 10". */
import type { Writer } from '../../core/auth/writer-of.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { ChangeKind } from '../../core/db/listing-changes.ts';
import { guardAmazonUpload } from '../../core/amazon/writes.ts';
import { urlFetch, type HttpResponse } from '../../core/gas/url-fetch.ts';
import { newBlob } from '../../core/gas/utilities.ts';
import { LIMG_ATTR, limgErr_, limgSp_, sellerOrError, setBrand_, type J, type ListingDeps } from './plumbing.ts';
import { lfixIssue_, lfixSchemaDoc_ } from './fix.ts';
import { lfeedLogRow_ } from './feed.ts';

/** `new Date().toISOString()`, on the backend's clock. */
const iso = (d: ListingDeps) => new Date(d.now()).toISOString();

/* ============================================================================================
 * ListingImages.gs 5. CHANGE A LISTING — POST limg=patch, the log
 */

/**
 * POST {limg:'patch', brand, sku, productType, set:{SLOT:url|''}, apply:true|false}
 * `set` holds ONLY the slots that change; '' removes a slot. Preview first, always.
 */
export async function limgPatch_(d: ListingDeps, p: J): Promise<J> {
  const brand = setBrand_(p.brand);
  const sku = String(p.sku || '').trim(), pt = String(p.productType || '').trim();
  if (!sku || !pt) return { ok: false, error: 'SKU and product type are both needed.' };
  const set = p.set || {}, mk = d.sp.marketplaceId_(brand);
  const patches: J[] = [];
  const bad: string[] = [];
  Object.keys(set).forEach(slot => {
    const attr = LIMG_ATTR[slot];
    if (!attr) { bad.push(slot + ' is not a slot'); return; }
    const url = String(set[slot] || '').trim();
    if (!url) {
      patches.push({ op: 'delete', path: '/attributes/' + attr, value: [{ marketplace_id: mk }] });
    } else if (!/^https:\/\//i.test(url)) {
      bad.push(slot + ': the image must be an https:// address Amazon can fetch');
    } else {
      patches.push({ op: 'replace', path: '/attributes/' + attr, value: [{ marketplace_id: mk, media_location: url }] });
    }
  });
  if (bad.length) return { ok: false, error: bad.join('; ') };
  if (!patches.length) return { ok: false, error: 'Nothing changed.' };
  if (set.MAIN === '') return { ok: false, error: 'The MAIN image cannot be removed — replace it instead.' };

  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const path = '/listings/2021-08-01/items/' + so.seller + '/' + encodeURIComponent(sku) +
    '?marketplaceIds=' + mk + '&includedData=issues';
  const body = { productType: pt, patches: patches };
  if (p.apply) d.changes();                                           // no change log here → refused before anything is sent (README)

  const pre = await limgSp_(d, brand, path + '&mode=VALIDATION_PREVIEW', 'patch', body);
  if (pre.code >= 300) return limgErr_(pre, 'Checking the change with Amazon');
  const issues = (pre.body.issues || []).map((i: J) => ({ severity: i.severity, code: i.code, message: i.message, attrs: i.attributeNames || [] }));
  const errors = issues.filter((i: J) => i.severity === 'ERROR');
  if (errors.length || !p.apply) {
    return { ok: !errors.length, previewOnly: true, status: pre.body.status, issues: issues, patches: patches,
      error: errors.length ? 'Amazon would reject this: ' + errors.map((i: J) => i.message).join(' | ') : '' };
  }

  const real = await limgSp_(d, brand, path, 'patch', body);          // THE REAL CHANGE: refused unless AMAZON_WRITES = 1
  if (real.code >= 300) return limgErr_(real, 'Sending the change');
  const out: J = {
    ok: real.body.status === 'ACCEPTED', status: real.body.status, submissionId: real.body.submissionId,
    issues: (real.body.issues || []).map((i: J) => ({ severity: i.severity, code: i.code, message: i.message, attrs: i.attributeNames || [] })),
    patches: patches,
  };
  if (!out.ok) out.error = 'Amazon did not accept it (status ' + real.body.status + ').';
  await limgLog_(d, brand, { at: iso(d), by: String(p.by || ''), brand: brand, sku: sku,
    set: set, status: out.status, submissionId: out.submissionId || '' });
  return out;
}

/** limgLog_: one LIMG_LOG row (the Property list's cut — 200 rows, 8,500 characters — is made by its reader, logs.ts).
 *  A failure throws, as setProperty's would: the change was sent, the answer is the error (README). */
async function limgLog_(d: ListingDeps, brand: Brand, row: J): Promise<void> {
  await d.changes().append({ log: 'LIMG_LOG', kind: 'image', row, brand, sku: row.sku, who: row.by, status: row.status, submissionId: row.submissionId });
}

/* ============================================================================================
 * ListingImages.gs 6. UPLOADS — Supabase Storage here (Apps Script: a public Drive folder Amazon can fetch from)
 */

/** POST {limg:'upload', name, mime, b64}  ->  {ok, url, id, bytes} */
export async function limgUpload_(d: ListingDeps, p: J): Promise<J> {
  const mime = String(p.mime || '').toLowerCase();
  if (!/^image\/(jpeg|png|tiff|gif)$/.test(mime)) return { ok: false, error: 'Amazon takes JPEG, PNG, TIFF or GIF.' };
  /* Utilities.base64Decode, straight into bytes (a 10 MB picture as Apps Script's signed byte list would be 10 million numbers). */
  const bytes = Buffer.from(String(p.b64 || ''), 'base64');
  if (!bytes.length) return { ok: false, error: 'The file was empty.' };
  if (bytes.length > 10 * 1024 * 1024) return { ok: false, error: 'Amazon refuses images over 10 MB.' };
  let name = String(p.name || 'image').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
  const ext = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/tiff': '.tif', 'image/gif': '.gif' } as Record<string, string>)[mime];
  if (!/\.\w{3,4}$/.test(name)) name += ext;
  /* limgFolder_().createFile(…) + setSharing(ANYONE_WITH_LINK): the bucket is public, so the address works for Amazon as
   * Drive's did. id = the file's place in the bucket; url = its public address (README: not Drive's). */
  const file = await d.files().createFile(newBlob(bytes, mime, name));
  return { ok: true, id: file.id, url: file.url, bytes: bytes.length };
}

/* ============================================================================================
 * ListingFix.gs — changing a listing
 */
const LFIX_PATH = /^\/attributes\/[a-z0-9_]+$/;

export async function lfixPatch_(d: ListingDeps, p: J): Promise<J> {
  const brand = setBrand_(p.brand);
  const sku = String(p.sku || '').trim(), pt = String(p.productType || '').trim();
  let patches = p.patches || [];
  if (!sku || !pt) return { ok: false, error: 'SKU and product type are both needed.' };
  if (!patches.length) return { ok: false, error: 'Nothing changed.' };
  if (patches.length > 30) return { ok: false, error: 'At most 30 changes at once.' };
  /* Only attribute values, and never the images (the Image Manager owns those, with its own checks). */
  const bad = patches.filter((x: J) => {
    return !x || ['add', 'replace', 'delete'].indexOf(x.op) < 0 || !LFIX_PATH.test(String(x.path || ''))
      || /image_locator/.test(String(x.path)) || (x.op !== 'delete' && !Array.isArray(x.value));
  });
  if (bad.length) return { ok: false, error: 'Not an attribute change this screen may send: ' + JSON.stringify(bad[0]).slice(0, 200) };
  const mk = d.sp.marketplaceId_(brand);
  patches = patches.map((x: J) => {
    const v = (x.value || []).map((e: J) => { const o: J = {}; Object.keys(e || {}).forEach(k => { o[k] = e[k]; }); if (!o.marketplace_id) o.marketplace_id = mk; return o; });
    return x.op === 'delete' ? { op: 'delete', path: x.path, value: v.length ? v : [{ marketplace_id: mk }] } : { op: x.op, path: x.path, value: v };
  });
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const path = '/listings/2021-08-01/items/' + so.seller + '/' + encodeURIComponent(sku) + '?marketplaceIds=' + mk + '&includedData=issues';
  const body = { productType: pt, patches: patches };
  if (p.apply) d.changes();                                           // no change log here → refused before anything is sent (README)

  const pre = await limgSp_(d, brand, path + '&mode=VALIDATION_PREVIEW', 'patch', body);
  if (pre.code >= 300) return limgErr_(pre, 'Checking the change with Amazon');
  const issues = (pre.body.issues || []).map(lfixIssue_);
  const errors = issues.filter((i: J) => i.severity === 'ERROR');
  /* INVALID with only warnings is still Amazon saying no — never reported as fine. */
  const invalid = pre.body.status === 'INVALID';
  if (errors.length || invalid || !p.apply) {
    return { ok: !errors.length && !invalid, previewOnly: true, status: pre.body.status, issues: issues, patches: patches,
      error: errors.length || invalid ? 'Amazon would reject this: ' + (errors.length ? errors : issues).map((i: J) => i.message).join(' | ') : '' };
  }
  const real = await limgSp_(d, brand, path, 'patch', body);          // THE REAL CHANGE: refused unless AMAZON_WRITES = 1
  if (real.code >= 300) return limgErr_(real, 'Sending the change');
  const out: J = { ok: real.body.status === 'ACCEPTED', status: real.body.status, submissionId: real.body.submissionId,
    issues: (real.body.issues || []).map(lfixIssue_), patches: patches };
  if (!out.ok) out.error = 'Amazon did not accept it (status ' + real.body.status + ').';
  await lfixLog_(d, brand, { at: iso(d), by: String(p.by || ''), brand: brand, sku: sku,
    paths: patches.map((x: J) => x.op + ' ' + x.path), status: out.status, submissionId: out.submissionId || '' });
  return out;
}

/** lfixLog_: one LFIX_LOG row (also written by lcreate:put and lfeed:send). `kind` only labels the table row. A failure
 *  throws, as setProperty's would (README). */
async function lfixLog_(d: ListingDeps, brand: Brand, row: J, kind: ChangeKind = 'attr'): Promise<void> {
  await d.changes().append({ log: 'LFIX_LOG', kind, row, brand, sku: row.sku, who: row.by, status: row.status, submissionId: row.submissionId });
}

/* ============================================================================================
 * ListingCreate.gs — a NEW SKU on Amazon, Amazon's check first
 */
const LCREATE_ATTR = /^[a-z0-9_]{1,80}$/;
const LCREATE_NEVER = /image_locator|^merchant_suggested_asin$/;

export async function lcreatePut_(d: ListingDeps, p: J): Promise<J> {
  const brand = setBrand_(p.brand);
  const sku = String(p.sku || '').trim(), pt = String(p.productType || '').trim().toUpperCase();
  const attrs = p.attributes && typeof p.attributes === 'object' ? p.attributes : null;
  if (!sku || !/^[A-Za-z0-9._\-/ ]{1,40}$/.test(sku)) return { ok: false, error: 'Give a new SKU (letters, numbers, . _ - /, at most 40).' };
  if (!pt || !/^[A-Z0-9_]{2,60}$/.test(pt)) return { ok: false, error: 'Give the product type.' };
  if (!attrs || !Object.keys(attrs).length) return { ok: false, error: 'No attributes to create the listing with.' };
  const names = Object.keys(attrs);
  if (names.length > 150) return { ok: false, error: 'At most 150 attributes.' };
  const bad = names.filter(k => !LCREATE_ATTR.test(k) || !Array.isArray(attrs[k]));
  if (bad.length) return { ok: false, error: 'Not an attribute this screen may send: ' + bad[0] };
  const never = names.filter(k => LCREATE_NEVER.test(k));
  if (never.length) return { ok: false, error: 'Pictures are not sent from Create Listing (the Image Manager adds them after): ' + never.join(', ') };
  const mk = d.sp.marketplaceId_(brand);
  const body: J = { productType: pt, requirements: 'LISTING', attributes: {} };
  names.forEach(k => {
    body.attributes[k] = attrs[k].map((e: J) => { const o: J = {}; Object.keys(e || {}).forEach(f => { o[f] = e[f]; }); if (!o.marketplace_id) o.marketplace_id = mk; return o; });
  });
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const base = '/listings/2021-08-01/items/' + so.seller + '/' + encodeURIComponent(sku) + '?marketplaceIds=' + mk;
  if (p.apply) d.changes();                                           // no change log here → refused before anything is sent (README)
  // 1 a NEW SKU only: an existing listing is never overwritten from here
  const have = await limgSp_(d, brand, base + '&includedData=summaries', 'get');
  if (have.code === 200 && have.body && have.body.sku) return { ok: false, exists: true, error: 'This SKU already exists on Amazon — choose a new SKU (Create Listing never changes an existing listing).' };
  if (have.code >= 300 && have.code !== 404) return limgErr_(have, 'Checking the SKU is new');
  // 2 Amazon's check (nothing is created)
  const path = base + '&includedData=issues';
  const pre = await limgSp_(d, brand, path + '&mode=VALIDATION_PREVIEW', 'put', body);
  if (pre.code >= 300) return limgErr_(pre, 'Checking the new listing with Amazon');
  const issues = (pre.body.issues || []).map(lfixIssue_);
  const errors = issues.filter((i: J) => i.severity === 'ERROR');
  const invalid = pre.body.status === 'INVALID';
  if (errors.length || invalid || !p.apply) {
    return { ok: !errors.length && !invalid, previewOnly: true, status: pre.body.status, issues: issues,
      error: errors.length || invalid ? 'Amazon would reject this: ' + (errors.length ? errors : issues).map((i: J) => i.message).join(' | ') : '' };
  }
  // 3 created for real
  const real = await limgSp_(d, brand, path, 'put', body);            // THE REAL CHANGE: refused unless AMAZON_WRITES = 1
  if (real.code >= 300) return limgErr_(real, 'Creating the listing');
  const out: J = { ok: real.body.status === 'ACCEPTED', status: real.body.status, submissionId: real.body.submissionId, issues: (real.body.issues || []).map(lfixIssue_), created: true };
  if (!out.ok) out.error = 'Amazon did not accept it (status ' + real.body.status + ').';
  await lfixLog_(d, brand, { at: iso(d), by: String(p.by || ''), brand: brand, sku: sku, paths: ['create ' + pt + ' (' + names.length + ' attributes)'],
    status: out.status, submissionId: out.submissionId || '' }, 'create');
  return out;
}

/* ============================================================================================
 * ListingFeed.gs — Create Listing "Send to Amazon": the flat-file rows sent as JSON
 */
export const LFEED_MAX = 150;                       // rows in one send (a check takes ~1 s a row: an Apps Script run has 6 minutes)
export const LFEED_TIME_MS = 270000;                // stop checking at 4.5 minutes (6 is the limit): resume from there
export const LFEED_ITEMS_MAX = 20;                  // up to this many: one by one; more: one JSON_LISTINGS_FEED
const LFEED_ATTR = /^[a-z0-9_]{1,80}$/;
const LFEED_SKU = /^[A-Za-z0-9._\-/ ]{1,40}$/;
const LFEED_IMG = /image_locator/;
const LFEED_AMZ_IMG = /^https:\/\/m\.media-amazon\.com\/images\//;
const LFEED_KEEP: Record<string, number> = { marketplace_id: 1, language_tag: 1, audience: 1 };

/* ---- 1. the values, converted with the schema ---- */
/** attrs { name: [entry…] } → { attributes, problems: [text] } with every leaf as Amazon's schema takes it. */
export function lfeedConvert_(props: J, attrs: J, mk: string): { attributes: J; problems: string[] } {
  const out: J = {}, problems: string[] = [];
  Object.keys(attrs || {}).forEach(name => {
    const def = props[name];
    if (!def) { problems.push(name + ': not an attribute of this product type'); return; }
    const item = def.items || {};
    out[name] = (attrs[name] || []).map((e: J, i: number) => {
      const v = lfeedValue_(item, e, name + (attrs[name].length > 1 ? ' #' + (i + 1) : ''), problems);
      if (v && typeof v === 'object' && !Array.isArray(v) && item.properties && item.properties.marketplace_id && !v.marketplace_id) v.marketplace_id = mk;
      return v;
    });
  });
  return { attributes: out, problems: problems };
}
function lfeedValue_(def: J, v: J, at: string, problems: string[]): J {
  if (v == null || v === '') return v;
  if (Array.isArray(v)) return v.map(x => lfeedValue_(def.items || def, x, at, problems));
  if (typeof v === 'object') {
    const props = def.properties || (def.items && def.items.properties) || {}, o: J = {};
    Object.keys(v).forEach(k => {
      if (LFEED_KEEP[k] && !(props[k] && (props[k].enum || props[k].type === 'boolean'))) { o[k] = v[k]; return; }
      if (!props[k]) { problems.push(at + '.' + k + ': not a field Amazon has here'); return; }
      o[k] = lfeedValue_(props[k], v[k], at + '.' + k, problems);
    });
    return o;
  }
  return lfeedLeaf_(def, v, at, problems);
}
function lfeedLeaf_(def: J, v: J, at: string, problems: string[]): J {
  let enums: J[] = [], names: J[] = [], free = false;
  [def].concat(def.anyOf || [], def.oneOf || []).forEach((dd: J) => {
    if (!dd) return;
    if (dd.enum) { enums = enums.concat(dd.enum); names = names.concat(dd.enumNames || dd.enum); }
    else if (dd !== def && (dd.type === 'string' || dd.type === 'number' || dd.type === 'integer')) free = true;
  });
  const type = def.type || ((def.anyOf || []).filter((dd: J) => dd.type)[0] || {}).type;
  const s = String(v).trim();
  if (enums.length) {
    const low = s.toLowerCase();
    for (let j = 0; j < enums.length; j++) if (String(enums[j]).toLowerCase() === low || String(names[j] || '').toLowerCase() === low) return enums[j];
    // the template's path-style words "Home & Kitchen > … > Tablecloths (tablecloths)": the value in brackets, when it is one Amazon allows
    const code = (s.match(/\(([^()]+)\)\s*$/) || [])[1];
    if (code) for (let q = 0; q < enums.length; q++) if (String(enums[q]).toLowerCase() === code.trim().toLowerCase()) return enums[q];
    if (free) return lfeedNum_(type, s, at, problems);
    problems.push(at + ': "' + s + '" is not a value Amazon allows' + (names.length <= 12 ? ' (' + names.join(', ') + ')' : ''));
    return s;
  }
  if (type === 'boolean') {
    if (typeof v === 'boolean') return v;
    if (/^(yes|true|y|1)$/i.test(s)) return true;
    if (/^(no|false|n|0)$/i.test(s)) return false;
    problems.push(at + ': "' + s + '" is not Yes or No');
    return s;
  }
  return lfeedNum_(type, s, at, problems);
}
function lfeedNum_(type: J, s: string, at: string, problems: string[]): J {
  if (type !== 'number' && type !== 'integer') return s;
  const n = Number(String(s).replace(/,/g, ''));
  if (s === '' || !isFinite(n)) { problems.push(at + ': "' + s + '" is not a number'); return s; }
  return type === 'integer' ? Math.round(n) : n;
}

/* ---- 2 + 3. check, then send ---- */
function lfeedPath_(seller: string, sku: string, mk: string): string {
  return '/listings/2021-08-01/items/' + seller + '/' + encodeURIComponent(sku) + '?marketplaceIds=' + mk + '&includedData=issues';
}

/** The feed upload: `UrlFetchApp.fetch(url, { method: 'put', contentType: 'application/json; charset=UTF-8', payload,
 *  muteHttpExceptions: true })` — refused (and logged) unless AMAZON_WRITES = 1, before anything is sent. */
export async function lfeedUpload_(d: ListingDeps, url: string, payload: string): Promise<HttpResponse> {
  guardAmazonUpload(d.config.AMAZON_WRITES === '1', url, { warn: (o, msg) => (d.log.warn ?? d.log.info).call(d.log, o, msg) });
  return urlFetch(url, { method: 'put', contentType: 'application/json; charset=UTF-8', payload: payload, muteHttpExceptions: true }, d.fetch);
}

interface FeedItem { sku: string; op: string; replace: boolean; body: J; problems: string[]; issues: J[]; status: string; error: string }

export async function lfeedSend_(d: ListingDeps, p: J, who: Writer | null): Promise<J> {
  if (!who || !who.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + ((who && who.why) || 'no signed-in person') + ').' };
  p.by = who.email;                                          // the confirmed person, not what the browser said
  const brand = setBrand_(p.brand);
  const pt = String(p.productType || '').trim().toUpperCase();
  let rows: J[] = Array.isArray(p.rows) ? p.rows : [];
  if (!/^[A-Z0-9_]{2,60}$/.test(pt)) return { ok: false, error: 'Give the product type.' };
  if (!rows.length) return { ok: false, error: 'No rows to send.' };
  if (rows.length > LFEED_MAX) return { ok: false, error: 'At most ' + LFEED_MAX + ' rows at once.' };
  const seen: Record<string, number> = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {}, sku = String(r.sku || '').trim();
    if (!LFEED_SKU.test(sku)) return { ok: false, error: 'Row ' + (i + 1) + ': not a SKU this screen may send.' };
    if (seen[sku]) return { ok: false, error: 'SKU ' + sku + ' is in the rows twice.' };
    seen[sku] = 1;
    if (r.op !== 'patch' && r.op !== 'put') return { ok: false, error: sku + ': the action must be patch or put.' };
    const names = Object.keys(r.attributes || {});
    if (!names.length) return { ok: false, error: sku + ': nothing to send.' };
    const bad = names.filter(k => !LFEED_ATTR.test(k) || !Array.isArray(r.attributes[k]));
    if (bad.length) return { ok: false, error: sku + ': not an attribute this screen may send: ' + bad[0] };
    const img = names.filter(k => {
      if (!LFEED_IMG.test(k)) return false;
      const urls = (JSON.stringify(r.attributes[k]).match(/"media_location":"[^"]*"/g) || []).map(m => m.replace(/^"media_location":"|"$/g, ''));
      return !urls.length || urls.some(u => !LFEED_AMZ_IMG.test(u));
    });
    if (img.length) return { ok: false, error: sku + ': pictures are only sent back as Amazon has them (' + img[0] + ').' };
  }
  if (p.apply) d.changes();                                           // no change log here → refused before anything is sent (README)
  let doc: { schema: J; required: J };
  try { doc = await lfixSchemaDoc_(d, brand, pt); } catch (e) { return { ok: false, error: String((e as Error)?.message || e) }; }
  const props = (doc.schema && doc.schema.properties) || {};
  const mk = d.sp.marketplaceId_(brand);
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const seller = so.seller;

  // the parents first (a child names a parent that must exist), the rest in their order
  rows = rows.map((r, k) => ({ r: r, k: k })).sort((a, b) => (a.r.requirements === 'LISTING_PRODUCT_ONLY' ? 0 : 1) - (b.r.requirements === 'LISTING_PRODUCT_ONLY' ? 0 : 1) || a.k - b.k).map(x => x.r);
  const items: FeedItem[] = rows.map(r => {
    const c = lfeedConvert_(props, r.attributes, mk), sku = String(r.sku).trim();
    const body = r.op === 'patch'
      ? { productType: pt, patches: Object.keys(c.attributes).map(k => ({ op: 'replace', path: '/attributes/' + k, value: c.attributes[k] })) }
      : { productType: pt, requirements: r.requirements === 'LISTING_PRODUCT_ONLY' ? 'LISTING_PRODUCT_ONLY' : 'LISTING', attributes: c.attributes };
    return { sku: sku, op: r.op, replace: !!r.replace, body: body, problems: c.problems, issues: [], status: '', error: '' };
  });
  // a new listing must be new: a "put" over a SKU Amazon has only when the person chose Full Update for that row
  for (const it of items) {
    if (it.problems.length || it.op !== 'put' || it.replace) continue;
    const have = await limgSp_(d, brand, '/listings/2021-08-01/items/' + seller + '/' + encodeURIComponent(it.sku) + '?marketplaceIds=' + mk + '&includedData=summaries', 'get');
    if (have.code === 200 && have.body && have.body.sku) it.problems.push('already on Amazon — choose Partial update (or Full update on purpose) for this row');
    else if (have.code >= 300 && have.code !== 404) it.error = limgErr_(have, 'Checking ' + it.sku + ' is new').error;
  }
  // Amazon's check, every row the schema accepted (nothing changes) — from row p.from on (a check resumed), within the time limit
  const t0 = d.now();
  let from = Math.max(0, Math.min(items.length, Number(p.from) || 0)), stopAt = -1;
  if (p.apply) from = 0;
  for (let k = 0; k < items.length; k++) {
    const it = items[k]!;
    if (k < from || stopAt >= 0) continue;
    if (d.now() - t0 > LFEED_TIME_MS) { stopAt = k; continue; }
    if (it.problems.length || it.error) continue;
    const r = await limgSp_(d, brand, lfeedPath_(seller, it.sku, mk) + '&mode=VALIDATION_PREVIEW', it.op, it.body);
    if (r.code >= 300) { it.error = limgErr_(r, 'Checking ' + it.sku + ' with Amazon').error; continue; }
    it.status = r.body.status || '';
    it.issues = (r.body.issues || []).map(lfixIssue_);
    await d.sleep(220);                // the Listings Items API: 5 a second
  }
  if (stopAt >= 0) {
    if (p.apply) return { ok: false, timeUp: true, way: items.length > LFEED_ITEMS_MAX ? 'feed' : 'items', productType: pt, error: 'Amazon took too long to check every row — nothing was sent. Send fewer rows at once.' };
    return { ok: true, previewOnly: true, resume: stopAt, way: items.length > LFEED_ITEMS_MAX ? 'feed' : 'items', productType: pt,
      rows: items.slice(from, stopAt).map(it => ({ sku: it.sku, op: it.op, ok: !(it.problems.length || it.error || it.status === 'INVALID' || it.issues.some(x => x.severity === 'ERROR')), status: it.status, problems: it.problems, issues: it.issues, error: it.error, json: it.body })) };
  }
  const isBad = (it: FeedItem) => it.problems.length || it.error || it.status === 'INVALID' || it.issues.some(x => x.severity === 'ERROR');
  const bad = items.filter(isBad);
  const way = items.length > LFEED_ITEMS_MAX ? 'feed' : 'items';
  const report = (extra?: (it: FeedItem, k: number) => J) =>
    items.map((it, k) => Object.assign({ sku: it.sku, op: it.op, ok: !isBad(it), status: it.status, problems: it.problems, issues: it.issues, error: it.error, json: it.body }, extra ? extra(it, k) : {}));
  if (bad.length || !p.apply) {
    if (p.apply) await lfeedLog_(d, brand, p, pt, way, items, 'NOT SENT — ' + bad.length + ' row(s) would not be accepted', '');
    return { ok: !bad.length, previewOnly: true, way: way, productType: pt, rows: from ? report().slice(from) : report(),
      error: bad.length ? bad.length + ' of ' + items.length + ' row' + (items.length === 1 ? '' : 's') + ' would not be accepted — nothing was sent.' : '' };
  }
  // sent
  if (way === 'items') {
    const sent: J[] = [];
    for (const it of items) {
      const r = await limgSp_(d, brand, lfeedPath_(seller, it.sku, mk), it.op, it.body);   // THE REAL CHANGE: refused unless AMAZON_WRITES = 1
      await d.sleep(220);
      if (r.code >= 300) { sent.push({ ok: false, error: limgErr_(r, 'Sending ' + it.sku).error }); continue; }
      sent.push({ ok: r.body.status === 'ACCEPTED', sentStatus: r.body.status, submissionId: r.body.submissionId || '', sentIssues: (r.body.issues || []).map(lfixIssue_) });
    }
    for (let k = 0; k < items.length; k++) {
      const it = items[k]!;
      await lfixLog_(d, brand, { at: iso(d), by: String(p.by || ''), brand: brand, sku: it.sku,
        paths: [(it.op === 'patch' ? 'flat file patch ' : 'flat file put ') + Object.keys(it.body.attributes || {}).concat((it.body.patches || []).map((x: J) => x.path.replace('/attributes/', ''))).length + ' attributes'],
        status: sent[k].sentStatus || 'ERROR', submissionId: sent[k].submissionId || '' }, 'feed');
    }
    const okAll = sent.every(x => x.ok);
    await lfeedLog_(d, brand, p, pt, way, items, okAll ? 'ACCEPTED (all ' + items.length + ')' : sent.filter(x => x.ok).length + ' of ' + items.length + ' accepted', '', sent);
    return { ok: okAll, sent: true, way: way, productType: pt, rows: report((_it, k) => ({ sent: sent[k] })),
      error: okAll ? '' : sent.filter(x => !x.ok).length + ' row(s) not accepted — see each row.' };
  }
  const feed = { header: { sellerId: seller, version: '2.0', issueLocale: 'en_US' }, messages: items.map((it, k) => {
    const m: J = { messageId: k + 1, sku: it.sku, operationType: it.op === 'patch' ? 'PATCH' : 'UPDATE', productType: pt };
    if (it.op === 'patch') m.patches = it.body.patches; else { m.requirements = it.body.requirements; m.attributes = it.body.attributes; }
    return m;
  }) };
  // THE THREE CALLS OF A FEED, each refused unless AMAZON_WRITES = 1: createFeedDocument, the upload, createFeed
  const dd = await limgSp_(d, brand, '/feeds/2021-06-30/documents', 'post', { contentType: 'application/json; charset=UTF-8' });
  if (dd.code >= 300) return limgErr_(dd, 'Creating the feed document');
  const up = await lfeedUpload_(d, dd.body.url, JSON.stringify(feed));
  if (up.getResponseCode() >= 300) return { ok: false, error: 'Uploading the feed to Amazon failed (' + up.getResponseCode() + ') — nothing was sent.' };
  const f = await limgSp_(d, brand, '/feeds/2021-06-30/feeds', 'post', { feedType: 'JSON_LISTINGS_FEED', marketplaceIds: [mk], inputFeedDocumentId: dd.body.feedDocumentId });
  if (f.code >= 300) return limgErr_(f, 'Submitting the feed');
  await lfixLog_(d, brand, { at: iso(d), by: String(p.by || ''), brand: brand, sku: items[0]!.sku,
    paths: ['JSON_LISTINGS_FEED ' + f.body.feedId + ' (' + items.length + ' rows: ' + items.map(it => it.sku).slice(0, 30).join(', ') + ')'], status: 'SUBMITTED', submissionId: f.body.feedId }, 'feed');
  await lfeedLog_(d, brand, p, pt, way, items, 'FEED SUBMITTED — Amazon is processing it', f.body.feedId);
  return { ok: true, sent: true, way: way, productType: pt, feedId: f.body.feedId, rows: report((_it, k) => ({ messageId: k + 1 })) };
}

/** lfeedLog_: one row of the "Sent" sheet (LFEED_LOG_COLS), through lfeedLogRow_ (a failure is logged, never undoes the send). */
async function lfeedLog_(d: ListingDeps, brand: Brand, p: J, pt: string, way: string, items: FeedItem[], result: string, feedId: string, sent?: J[]): Promise<void> {
  const partial = items.filter(it => it.op === 'patch').length;
  await lfeedLogRow_(d, brand, [iso(d), String(p.by || ''), brand, pt, way, items.length, partial, items.length - partial, result, feedId || '',
    items.map(it => it.sku).join(', ').slice(0, 5000),
    JSON.stringify(items.map((it, k) => { const x = sent && sent[k]; return { sku: it.sku, op: it.op, ok: x ? !!x.ok : null, status: x ? (x.sentStatus || 'ERROR') : '', id: x ? x.submissionId || '' : '', msg: x && !x.ok ? String(x.error || ((x.sentIssues || [])[0] || {}).message || '').slice(0, 200) : '' }; })).slice(0, 45000)]);
}
