/* FAST ANSWERS — for every request:
 *
 *   compression   a JSON answer of 1 KB or more is sent brotli (quality 4: quick) or gzip, whichever the browser accepts
 *                 (Accept-Encoding; brotli first). An answer with an ETag keeps its compressed bytes in memory (64 MB at
 *                 most), so the same cache answer is compressed once, not once per page.
 *   ETag + 304    a cache read (?cache=, ?cacheState, any route marked `etag`) carries a weak ETag — a hash of the exact
 *                 answer text — and `Cache-Control: private, no-cache`. The browser keeps the answer and asks again with
 *                 If-None-Match; when nothing changed the answer is 304 Not Modified, with no body. The page does nothing
 *                 for this: the browser's own cache does it.
 *   answer memo   a cache read keeps its answer text in memory with the document's stamp (when written + size): the next
 *                 read costs one small "when was it written?" query instead of moving the whole document from the
 *                 database (128 MB at most; a document over 16 MB is not kept).
 *   timing line   one log line per request: method, path with the NAMES of its query values only (never a key or a
 *                 token), route, status, ms, bytes, encoding. Fastify's own two lines per request are switched off. */
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, gzip, constants as Z } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { safeUrl } from '../lib/logger.ts';

const br = promisify(brotliCompress), gz = promisify(gzip);

export const MIN_COMPRESS_BYTES = 1024;

/** Brotli, else gzip, else nothing — from Accept-Encoding (q=0 means "not this one"). */
export function chooseEncoding(accept: string | string[] | undefined): 'br' | 'gzip' | null {
  const ok = new Set<string>();
  for (const part of String(accept ?? '').split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) ok.add(name.trim());
  }
  if (ok.has('br')) return 'br';
  if (ok.has('gzip') || ok.has('*')) return 'gzip';
  return null;
}

/** A small "keep the newest, up to N bytes" memory. */
export class ByteLru<V> {
  private readonly map = new Map<string, { v: V; bytes: number }>();
  private total = 0;
  private readonly max: number;
  private readonly maxOne: number;
  constructor(maxBytes: number, maxOneBytes = maxBytes) { this.max = maxBytes; this.maxOne = maxOneBytes; }
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    this.map.delete(k); this.map.set(k, e);
    return e.v;
  }
  set(k: string, v: V, bytes: number): void {
    this.delete(k);
    if (bytes > this.maxOne) return;
    this.map.set(k, { v, bytes });
    this.total += bytes;
    while (this.total > this.max && this.map.size) this.delete(this.map.keys().next().value!);
  }
  delete(k: string): void {
    const e = this.map.get(k);
    if (e) { this.total -= e.bytes; this.map.delete(k); }
  }
  get bytes(): number { return this.total; }
}

/* ---- ETag ---- */

const PREPARED = Symbol('prepared answer');
/** An answer already turned into JSON text, with its ETag. The door sends it as it is (core/router/door.ts). */
export interface Prepared { [PREPARED]: true; text: string; etag: string }

export const weakEtag = (text: string) => 'W/"' + createHash('sha1').update(text).digest('base64url') + '"';
export const prepared = (text: string): Prepared => ({ [PREPARED]: true, text, etag: weakEtag(text) });
export const isPrepared = (x: unknown): x is Prepared => typeof x === 'object' && x !== null && (x as Prepared)[PREPARED] === true;

/** If-None-Match against our ETag (weak comparison, a list, or *). */
export function etagMatches(ifNoneMatch: string | string[] | undefined, etag: string): boolean {
  const h = String(ifNoneMatch ?? '').trim();
  if (!h) return false;
  if (h === '*') return true;
  const bare = (t: string) => t.trim().replace(/^W\//, '');
  return h.split(',').some(t => bare(t) === bare(etag));
}

/** Send an answer with its ETag: 304 when the browser has it already. */
export function sendWithEtag(req: FastifyRequest, reply: FastifyReply, p: Prepared) {
  reply.header('etag', p.etag).header('cache-control', 'private, no-cache');
  if (etagMatches(req.headers['if-none-match'], p.etag)) return reply.code(304).send();
  return reply.code(200).type('application/json; charset=utf-8').send(p.text);
}

/* ---- the answer memo for cache reads ---- */

const memos = new WeakMap<object, ByteLru<{ stamp: string; p: Prepared }>>();
/** The memo of one cache store (one per running backend). */
export function answerMemo(store: object): ByteLru<{ stamp: string; p: Prepared }> {
  let m = memos.get(store);
  if (!m) memos.set(store, m = new ByteLru(128 * 1024 * 1024, 16 * 1024 * 1024));
  return m;
}

/* ---- compression + timing, on every request ---- */

export function fastAnswers(app: FastifyInstance): void {
  const packed = new ByteLru<Buffer>(64 * 1024 * 1024, 16 * 1024 * 1024);

  app.addHook('onSend', async (req, reply, payload) => {
    if (reply.statusCode === 304 || reply.statusCode === 204 || reply.getHeader('content-encoding')) return payload;
    if (typeof payload !== 'string' && !Buffer.isBuffer(payload)) return payload;
    if (!/json/i.test(String(reply.getHeader('content-type') ?? ''))) return payload;
    const size = Buffer.byteLength(payload);
    if (size < MIN_COMPRESS_BYTES) return payload;
    const enc = chooseEncoding(req.headers['accept-encoding']);
    const vary = String(reply.getHeader('vary') ?? '');
    if (!/accept-encoding/i.test(vary)) reply.header('vary', vary ? vary + ', Accept-Encoding' : 'Accept-Encoding');
    if (!enc) return payload;
    const etag = reply.getHeader('etag');
    const memoKey = etag ? enc + ' ' + String(etag) : '';
    let out = memoKey ? packed.get(memoKey) : undefined;
    if (!out) {
      out = enc === 'br'
        ? await br(payload, { params: { [Z.BROTLI_PARAM_QUALITY]: 4, [Z.BROTLI_PARAM_SIZE_HINT]: size } })
        : await gz(payload, { level: 5 });
      if (memoKey) packed.set(memoKey, out, out.length);
    }
    reply.header('content-encoding', enc);
    reply.removeHeader('content-length');
    return out;
  });

  app.addHook('onResponse', async (req, reply) => {
    req.log.info({
      method: req.method,
      url: safeUrl(req.url),
      route: reply.getHeader('x-sellora-route'),
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime * 10) / 10,
      bytes: Number(reply.getHeader('content-length') ?? 0) || undefined,
      enc: reply.getHeader('content-encoding'),
    }, 'request');
  });
}
