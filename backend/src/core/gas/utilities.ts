/* Apps Script's Utilities, in Node — the SAME strings and bytes, so ported code needs no change in meaning.
 *
 *   formatDate(date, tz, pattern)   Java SimpleDateFormat patterns, English names, as Apps Script formats them. The code uses:
 *                                   yyyy-MM-dd · yyyy-MM-dd HH:mm · yyyy-MM-dd HH:mm:ss · yyyy-MM · yyyyMM · H · m · mm ·
 *                                   Z (-0800) · EEE (Mon) · d MMM yyyy · d MMM HH:mm · MMMM yyyy. Others listed below work too.
 *   sleep(ms)                       Utilities.sleep — here it must be awaited.
 *   computeDigest(alg, value)       an array of SIGNED bytes (-128…127), exactly like Apps Script.
 *   base64Encode / base64EncodeWebSafe / base64Decode   on strings (UTF-8) or byte arrays; web-safe keeps the "=" padding.
 *   ungzip(bytes)                   the gunzipped bytes; throws "Could not decompress gzip." on plain bytes, as Apps Script
 *                                   does (the code catches that to mean "already plain").
 *   newBlob(bytes, type, name)      a small Blob: getBytes, getDataAsString, getContentType, setContentType, getName. */
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

/* -------------------------------- formatDate -------------------------------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface Parts { y: number; M: number; d: number; H: number; m: number; s: number; S: number; dow: number; offMin: number }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsIn(tz: string, at: Date): Parts {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(at)) if (x.type !== 'literal') p[x.type] = x.value;
  const y = Number(p.year), M = Number(p.month), d = Number(p.day), H = Number(p.hour) % 24, m = Number(p.minute), s = Number(p.second);
  const wallMs = Date.UTC(y, M - 1, d, H, m, s);
  const offMin = Math.round((wallMs - Math.floor(at.getTime() / 1000) * 1000) / 60000);
  return { y, M, d, H, m, s, S: ((at.getTime() % 1000) + 1000) % 1000, dow: new Date(Date.UTC(y, M - 1, d)).getUTCDay(), offMin };
}

const pad = (n: number, w: number) => String(Math.abs(n)).padStart(w, '0');

function offset(min: number, kind: 'Z' | 'X' | 'XX' | 'XXX'): string {
  if (kind !== 'Z' && min === 0) return 'Z';
  const sign = min < 0 ? '-' : '+', a = Math.abs(min), hh = pad(Math.floor(a / 60), 2), mm = pad(a % 60, 2);
  if (kind === 'X') return sign + hh;
  if (kind === 'XXX') return sign + hh + ':' + mm;
  return sign + hh + mm;
}

function token(ch: string, n: number, p: Parts): string {
  switch (ch) {
    case 'y': return n === 2 ? pad(p.y % 100, 2) : pad(p.y, n);
    case 'M': return n >= 4 ? MONTHS[p.M - 1]! : n === 3 ? MONTHS[p.M - 1]!.slice(0, 3) : pad(p.M, n);
    case 'd': return pad(p.d, n);
    case 'H': return pad(p.H, n);
    case 'k': return pad(p.H === 0 ? 24 : p.H, n);
    case 'K': return pad(p.H % 12, n);
    case 'h': return pad(p.H % 12 === 0 ? 12 : p.H % 12, n);
    case 'm': return pad(p.m, n);
    case 's': return pad(p.s, n);
    case 'S': return pad(p.S, Math.max(n, 3)).slice(0, Math.max(n, 3));
    case 'E': return n >= 4 ? DAYS[p.dow]! : DAYS[p.dow]!.slice(0, 3);
    case 'u': return String(p.dow === 0 ? 7 : p.dow);
    case 'a': return p.H < 12 ? 'AM' : 'PM';
    case 'Z': return offset(p.offMin, 'Z');
    case 'X': return offset(p.offMin, n === 1 ? 'X' : n === 2 ? 'XX' : 'XXX');
    default: throw new Error(`Utilities.formatDate: the pattern letter "${ch}" is not supported here`);
  }
}

/** Utilities.formatDate(date, timeZone, pattern). */
export function formatDate(date: Date, timeZone: string, pattern: string): string {
  const p = partsIn(timeZone, date);
  let out = '';
  for (let i = 0; i < pattern.length;) {
    const ch = pattern[i]!;
    if (ch === "'") {                                   // 'quoted text'; '' is one apostrophe
      const j = pattern.indexOf("'", i + 1);
      if (j === i + 1) { out += "'"; i += 2; continue; }
      out += pattern.slice(i + 1, j < 0 ? pattern.length : j);
      i = j < 0 ? pattern.length : j + 1;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let n = 1;
      while (pattern[i + n] === ch) n++;
      out += token(ch, n, p);
      i += n;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/* -------------------------------- sleep -------------------------------- */

/** Utilities.sleep(ms) — await it. */
export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms)));

/* -------------------------------- bytes -------------------------------- */

export const DigestAlgorithm = { MD2: 'md2', MD5: 'md5', SHA_1: 'sha1', SHA_256: 'sha256', SHA_384: 'sha384', SHA_512: 'sha512' } as const;
export type DigestAlgorithm = (typeof DigestAlgorithm)[keyof typeof DigestAlgorithm];

/** Apps Script byte arrays are Java bytes: signed, -128…127. */
export const toSigned = (buf: Uint8Array): number[] => Array.from(buf, b => (b > 127 ? b - 256 : b));
const toBuffer = (v: string | number[] | Uint8Array): Buffer =>
  typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(Array.from(v, b => b & 0xff));

/** Utilities.computeDigest(algorithm, value[, charset]) — strings are read as UTF-8 (the only charset the code uses). */
export function computeDigest(alg: DigestAlgorithm, value: string | number[] | Uint8Array): number[] {
  return toSigned(createHash(alg).update(toBuffer(value)).digest());
}

export const base64Encode = (v: string | number[] | Uint8Array) => toBuffer(v).toString('base64');
/** URL-safe alphabet (- and _), padding kept — as Apps Script's base64EncodeWebSafe. */
export const base64EncodeWebSafe = (v: string | number[] | Uint8Array) => base64Encode(v).replace(/\+/g, '-').replace(/\//g, '_');
/** Utilities.base64Decode / base64DecodeWebSafe: signed bytes. */
export const base64Decode = (s: string): number[] => toSigned(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'));

/* -------------------------------- blobs -------------------------------- */

export class Blob {
  private bytes: Buffer;
  private type: string;
  private name: string;
  constructor(bytes: Buffer | Uint8Array | number[] | string, contentType = 'application/octet-stream', name = '') {
    this.bytes = Buffer.isBuffer(bytes) ? bytes : toBuffer(bytes);
    this.type = contentType;
    this.name = name;
  }
  getBytes(): Buffer { return this.bytes; }
  getDataAsString(charset = 'utf-8'): string { return this.bytes.toString(/^utf-?8$/i.test(charset) ? 'utf8' : 'latin1'); }
  getContentType(): string { return this.type; }
  setContentType(t: string): this { this.type = t; return this; }
  getName(): string { return this.name; }
  setName(n: string): this { this.name = n; return this; }
}

/** Utilities.newBlob(data, contentType, name). */
export const newBlob = (data: Buffer | Uint8Array | number[] | string, contentType?: string, name?: string) => new Blob(data, contentType, name);

/** Utilities.ungzip(blob) — throws on bytes that are not gzip, as Apps Script does. */
export function ungzip(blob: Blob | Buffer | Uint8Array): Blob {
  const raw = blob instanceof Blob ? blob.getBytes() : Buffer.from(blob);
  try {
    return new Blob(gunzipSync(raw), 'application/octet-stream');
  } catch {
    throw new Error('Could not decompress gzip.');
  }
}
