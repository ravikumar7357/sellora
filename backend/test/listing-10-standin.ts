/* Batch 10's stand-ins (Vansh's own file — rule 16): the listing WRITES with no real Amazon. Not a test file itself.
 *
 *   amazonOf(world)     the stand-in Amazon for the five routes: listings (read, Amazon's check, the real send), the product
 *                       type schema, and the feed calls (createFeedDocument, createFeed). The upload address and the schema
 *                       file are answered by the two fetches below. A call it does not know fails the test.
 *   newSide(world, …)   the new backend through the real door (text/plain POST, a stand-in sign-in check, memory stores, our
 *                       picture storage in memory). AMAZON_WRITES is '0' unless the test asks for '1'.
 *   oldSide(world)      THE OLD CODE ITSELF — ListingImages.gs, ListingFix.gs, ListingCreate.gs, ListingFeed.gs and SpApi.gs's
 *                       prop_ / marketplaceId_ / spHost_, Code.gs's setBrand_ — run in a sandbox with stand-ins for Apps
 *                       Script's services, against the SAME stand-in Amazon, on its own clock. Every request it sends, every
 *                       log row it writes (LIMG_LOG, LFIX_LOG, the feed sheet) and every Drive file are recorded. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { mock } from 'node:test';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryListingChanges } from '../src/core/db/listing-changes.ts';
import { MemoryFileStore } from '../src/core/gas/drive.ts';
import { SP_HOSTS } from '../src/core/amazon/types.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import { CREDS, MP, SELLERS, errorsBody, standIn, type Answer, type Req } from './listing-standin.ts';
import { gsTryAgain } from './try-again-standin.ts';

export { MP, SELLERS, same, errorsBody, ROLE } from './listing-standin.ts';
export type { Req } from './listing-standin.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

const HERE = dirname(fileURLToPath(import.meta.url));
export const GS = (f: string) => readFileSync(join(HERE, '..', 'apps-script', f), 'utf8');
export const NOW = Date.parse('2026-12-08T10:00:00Z');
export const PAT: Writer = { email: 'pat@ridhi.test' };
/** The address createFeedDocument hands out (its query is Amazon's signature: never logged or shown). */
export const UPLOAD_URL = 'https://tortuga-test.s3.amazonaws.com/feed-doc-1?X-Amz-Signature=SECRET-SIGNATURE';
export const SCHEMA_URL = 'https://schemas.example/';
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export type Brand = 'SP' | 'CPC';
export interface Reply { status?: string; issues?: J[]; code?: number; body?: J }
/** What the stand-in Amazon knows and how it answers. */
export interface World {
  /** SKUs Amazon already has, per brand. */
  have?: Partial<Record<Brand, string[]>>;
  /** Amazon's check of one SKU (default: VALID, no issues). */
  check?: Record<string, Reply>;
  /** The real send of one SKU (default: ACCEPTED). */
  send?: Record<string, Reply>;
  /** GET of one SKU answering an error (not 404). */
  readFails?: Record<string, number>;
  /** Product type → its schema document. */
  schema?: Record<string, J>;
  schemaCode?: number;
  feedDocCode?: number;
  uploadCode?: number;
  feedCode?: number;
  /** Each check of a row moves the clock on by this much (the 4.5-minute limit). */
  checkMs?: number;
}

/** One upload to the feed address. */
export interface Upload { method: string; url: string; contentType: string; body: string }

/** The stand-in Amazon (a fresh one per side: its submission numbers start again). */
export function amazonOf(w: World, advance: (ms: number) => void) {
  let n = 0;
  const answer = (sku: string, rep: Reply | undefined, kind: string): Answer => {
    if (rep?.code) return { status: rep.code, json: rep.body ?? errorsBody('InvalidInput', kind + ' failed for ' + sku) };
    return { json: { sku, status: rep?.status ?? (kind === 'check' ? 'VALID' : 'ACCEPTED'), submissionId: kind + '-' + (++n), issues: rep?.issues ?? [] } };
  };
  return (r: Req): Answer | undefined => {
    const brand = r.brand as Brand;
    const li = r.path.match(/^\/listings\/2021-08-01\/items\/([^/?]+)\/([^/?]+)\?(.*)$/);
    if (li) {
      assert.equal(li[1], brand === 'CPC' ? SELLERS.CPC_SELLER_ID : SELLERS.SP_SELLER_ID, 'each brand sends its own seller id');
      const sku = decodeURIComponent(li[2]!), q = new URLSearchParams(li[3]);
      assert.equal(q.get('marketplaceIds'), MP);
      if (r.method === 'GET') {
        if (w.readFails?.[sku]) return { status: w.readFails[sku], json: errorsBody('InternalFailure', 'try later') };
        return (w.have?.[brand] ?? []).includes(sku) ? { json: { sku, summaries: [{ asin: 'B0HAVE0001', status: ['BUYABLE'] }] } }
          : { status: 404, json: errorsBody('NOT_FOUND', 'SKU ' + sku + ' not found') };
      }
      if (r.method !== 'PATCH' && r.method !== 'PUT') return undefined;
      if (q.get('mode') === 'VALIDATION_PREVIEW') { if (w.checkMs) advance(w.checkMs); return answer(sku, w.check?.[sku], 'check'); }
      return answer(sku, w.send?.[sku], 'sent');
    }
    const pt = r.path.match(/^\/definitions\/2020-09-01\/productTypes\/([^/?]+)\?marketplaceIds=([^&]+)&requirements=LISTING&locale=en_US$/);
    if (pt && r.method === 'GET') {
      if (w.schemaCode) return { status: w.schemaCode, json: errorsBody('NotFound', 'no such product type') };
      return { json: { schema: { link: { resource: SCHEMA_URL + pt[1] + '.json' } }, requirements: 'LISTING' } };
    }
    if (r.method === 'POST' && r.path === '/feeds/2021-06-30/documents') {
      if (w.feedDocCode) return { status: w.feedDocCode, json: errorsBody('Unauthorized', 'no feeds role') };
      return { json: { feedDocumentId: 'amzn1.tortuga.4.na.doc-' + brand, url: UPLOAD_URL } };
    }
    if (r.method === 'POST' && r.path === '/feeds/2021-06-30/feeds') {
      if (w.feedCode) return { status: w.feedCode, json: errorsBody('InvalidInput', 'bad feed') };
      return { status: 202, json: { feedId: brand === 'CPC' ? '5550002' : '5550001' } };
    }
    return undefined;
  };
}

/** The schema file (Amazon's link) and the feed upload, outside SP-API. */
function outside(w: World, uploads: Upload[], method: string, url: string, contentType: string, body: string): { code: number; text: string } | null {
  if (url === UPLOAD_URL) { uploads.push({ method, url, contentType, body }); return { code: w.uploadCode ?? 200, text: '' }; }
  if (url.startsWith(SCHEMA_URL)) {
    const pt = url.slice(SCHEMA_URL.length).replace(/\.json$/, '');
    return w.schema?.[pt] ? { code: 200, text: JSON.stringify(w.schema[pt]) } : { code: 404, text: 'gone' };
  }
  return null;
}

/* ================================ the new backend ================================ */

/** The sign-in check: token 'good' → Pat; another token → not accepted; none → no token sent. */
const writerOf = async (t: unknown): Promise<Writer> => (t === 'good' ? PAT : t ? { why: 'token not accepted (400)' } : { why: 'no token sent' });

export async function newSide(w: World, o: { env?: Record<string, string>; noDb?: boolean; noFiles?: boolean } = {}) {
  const uploads: Upload[] = [];
  const sleeps: number[] = [];
  const amazon = standIn(amazonOf(w, ms => mock.timers.tick(ms)));
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const h = (init.headers ?? {}) as Record<string, string>;
    const o2 = outside(w, uploads, String(init.method ?? 'GET'), url, h['Content-Type'] ?? h['content-type'] ?? '', typeof init.body === 'string' ? init.body : '');
    if (o2) return new Response(o2.text, { status: o2.code });
    return amazon.fetch(url, init);
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', WRITE_KEY: 'write-key', ...CREDS, ...SELLERS, ...(o.env ?? {}) });
  const props = new MemoryPropertyStore(), changes = new MemoryListingChanges(), files = new MemoryFileStore();
  const logs: { level: string; o: object; msg: string }[] = [];
  const logger = {
    info: (x: object, msg: string) => { logs.push({ level: 'info', o: x, msg }); },
    warn: (x: object, msg: string) => { logs.push({ level: 'warn', o: x, msg }); },
    error: () => undefined,
  };
  const services = createServices(config, {
    fetch: fetch as never, logger: logger as never,
    overrides: { props, listingChanges: o.noDb ? null : changes, files: o.noFiles ? null : files, sleep: async (ms: number) => { sleeps.push(ms); } },
  });
  const app = await buildServer(config, { writerOf, services });
  /** A POST as the page sends it (text/plain); the key and a good sign-in token unless the body says otherwise. */
  const post = async (body: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url: '/exec', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'write-key', idToken: 'good', ...body }) });
    assert.equal(r.statusCode, 200, JSON.stringify(body).slice(0, 200) + ' → ' + r.payload.slice(0, 300));
    return r.json();
  };
  /** The rows of one log, as the old code's list / sheet holds them (LIMG_LOG / LFIX_LOG newest first, the sheet oldest first). */
  const logRows = (log: 'LIMG_LOG' | 'LFIX_LOG' | 'LFEED_SENT') => {
    const rows = changes.entries.filter(e => e.log === log).map(e => e.row);
    return log === 'LFEED_SENT' ? rows : rows.reverse();
  };
  return { app, post, calls: amazon.calls, uploads, sleeps, props, changes, files, logs, logRows, services };
}

/* ================================ the old code, run as it is ================================ */

/** The old .gs code with Apps Script's services stood in. `run(fn, p, who)` calls one of its functions. */
export function oldSide(w: World) {
  let clock = NOW;
  const calls: Req[] = [], uploads: Upload[] = [], sleeps: number[] = [], feedRows: unknown[][] = [];
  const drive: { name: string; mime: string; bytes: Buffer; shared: boolean }[] = [];
  const props: Record<string, string> = { SP_SELLER_ID: SELLERS.SP_SELLER_ID, CPC_SELLER_ID: SELLERS.CPC_SELLER_ID };
  const handler = amazonOf(w, ms => { clock += ms; });
  const folder = {
    getId: () => 'FOLDER-1', setSharing: () => undefined,
    createFile: (blob: { name: string; mime: string; bytes: Buffer }) => {
      const f = { ...blob, shared: false };
      drive.push(f);
      return { getId: () => 'DRIVE-FILE-' + drive.length, setSharing: () => { f.shared = true; } };
    },
  };
  const ctx: Record<string, unknown> = {
    __now: () => clock,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: unknown) => { props[k] = String(v); } }) },
    UrlFetchApp: { fetch: (url: string, opt: { method?: string; headers?: Record<string, string>; payload?: string; contentType?: string } = {}) => {
      const method = String(opt.method || 'get').toUpperCase();
      const o2 = outside(w, uploads, method, url, opt.contentType ?? '', opt.payload ?? '');
      if (o2) return { getResponseCode: () => o2.code, getContentText: () => o2.text };
      assert.ok(url.startsWith(SP_HOSTS.na), 'no network in tests: ' + url);
      const tok = (opt.headers ?? {})['x-amz-access-token'] ?? '';
      const r: Req = { method, path: url.slice(SP_HOSTS.na.length), brand: tok.replace('tok-', ''), body: opt.payload ? JSON.parse(opt.payload) : undefined };
      calls.push(r);
      const a = handler(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.method + ' ' + r.path);
      const text = a.text ?? JSON.stringify(a.json ?? {});
      return { getResponseCode: () => a.status ?? 200, getContentText: () => text };
    } },
    Utilities: {
      sleep: (ms: number) => { sleeps.push(ms); },
      base64Decode: (s: string) => Array.from(Buffer.from(s, 'base64'), b => (b > 127 ? b - 256 : b)),
      newBlob: (bytes: number[], mime: string, name: string) => ({ bytes: Buffer.from(bytes.map(b => b & 0xff)), mime, name }),
    },
    DriveApp: { getFolderById: () => folder, createFolder: () => folder, Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' } },
    console: { log: () => undefined },
    Logger: { log: () => undefined },
  };
  vm.createContext(ctx);
  vm.runInContext(`(function () {
    var D = Date;
    function FD() {
      if (!(this instanceof FD)) return new D(__now()).toString();
      if (!arguments.length) return new D(__now());
      return new (Function.prototype.bind.apply(D, [null].concat(Array.prototype.slice.call(arguments))))();
    }
    FD.now = function () { return __now(); }; FD.UTC = D.UTC; FD.parse = D.parse; FD.prototype = D.prototype;
    Date = FD;
  })();`, ctx);
  // Code.gs's brand switch, word for word
  const code = GS('Code.gs');
  const setBrand = code.match(/function setBrand_\(b\) \{[\s\S]*?\n\}/)![0];
  vm.runInContext(code.match(/var ACTIVE_PREFIX = 'SP';/)![0] + '\n' + setBrand, ctx, { filename: 'Code.gs (setBrand_)' });
  for (const f of ['SpApi.gs', 'ListingImages.gs', 'ListingFix.gs', 'ListingCreate.gs', 'ListingFeed.gs']) vm.runInContext(GS(f), ctx, { filename: f });
  gsTryAgain(ctx);
  // the login (SpApi.gs getToken_ asks LWA and caches): the stand-in Amazon tells the brands apart by it, as on the new side
  vm.runInContext(`getToken_ = function () { return 'tok-' + ACTIVE_PREFIX; };`, ctx);
  // the feed log sheet (lfeedLogSheet_ + appendRow): the rows, in order
  ctx.__feedRow = (row: unknown[]) => { feedRows.push(copy(row)); };
  vm.runInContext(`lfeedLogRow_ = function (row) { __feedRow(row); };`, ctx);
  return {
    calls, uploads, sleeps, feedRows, drive, props,
    /** One old function, answered as Code.gs doPost answers: its result, or its catch `{ ok: false, error }` cut to 400. */
    run: (name: string, p: unknown, who?: Writer | null): J => {
      try { return copy((ctx[name] as (...a: unknown[]) => unknown)(copy(p), who === undefined ? undefined : copy(who))); } catch (err) {
        return { ok: false, error: String((err as Error)?.message || err).slice(0, 400) };
      }
    },
    /** LIMG_LOG / LFIX_LOG as the Script Property holds it (newest first). */
    logRows: (log: 'LIMG_LOG' | 'LFIX_LOG'): J[] => JSON.parse(props[log] || '[]'),
  };
}

/** The old function for a body, as Code.gs doPost picks it. */
export function oldFnOf(body: Record<string, unknown>): string {
  if (body.limg === 'patch') return 'limgPatch_';
  if (body.lfix === 'patch') return 'lfixPatch_';
  if (body.lcreate === 'put') return 'lcreatePut_';
  if (body.lfeed === 'send') return 'lfeedSend_';
  if (body.limg === 'upload') return 'limgUpload_';
  throw new Error('not a batch 10 route');
}
