/* Apps Script's UrlFetchApp.fetch, in Node (built-in fetch). Same options, same answers, same errors:
 *
 *   options       method (default get) · payload · contentType · headers · muteHttpExceptions · followRedirects (default true)
 *   payload       a string is sent as it is; a plain object is sent as a form (a=1&b=2), as Apps Script does; bytes as bytes.
 *                 With a payload and no contentType, the type is application/x-www-form-urlencoded (Apps Script's default).
 *   answer        getResponseCode() · getContentText() · getHeaders() · getAllHeaders() · getBlob()
 *   errors        muteHttpExceptions false and a status ≥ 400 → throws, with Apps Script's message:
 *                 "Request failed for https://host returned code 404. Truncated server response: … (use muteHttpExceptions
 *                 option to examine full response)". A network failure throws "Address unavailable: <url>".
 * There is no retry inside UrlFetchApp: the code retries itself (SpApi.gs spRetry_, ListingImages.gs limgSp_). Those loops
 * are ported with the Amazon client (core/amazon/client.ts); retryOn429 below is the shared piece. */
import { Blob } from './utilities.ts';

export interface FetchParams {
  method?: string;
  payload?: string | Record<string, unknown> | Uint8Array | Buffer;
  contentType?: string;
  headers?: Record<string, string>;
  muteHttpExceptions?: boolean;
  followRedirects?: boolean;
  /** Node only: stop waiting after this long (Apps Script's own limit is about 60 s per fetch). */
  timeoutMs?: number;
}

export class HttpResponse {
  private readonly code: number;
  private readonly body: Buffer;
  private readonly headers: Record<string, string>;
  constructor(code: number, body: Buffer, headers: Record<string, string>) {
    this.code = code;
    this.body = body;
    this.headers = headers;
  }
  getResponseCode(): number { return this.code; }
  getContentText(charset = 'utf-8'): string { return this.body.toString(/^utf-?8$/i.test(charset) ? 'utf8' : 'latin1'); }
  getHeaders(): Record<string, string> { return { ...this.headers }; }
  getAllHeaders(): Record<string, string> { return { ...this.headers }; }
  getBlob(): Blob { return new Blob(this.body, this.headers['Content-Type'] ?? this.headers['content-type'] ?? 'application/octet-stream'); }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Apps Script keeps the first part of the server's answer in its error message. */
export const TRUNCATE_AT = 100;

function encodeForm(o: Record<string, unknown>): string {
  return Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v == null ? '' : String(v))).join('&');
}

const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;

/** UrlFetchApp.fetch(url, params). */
export async function urlFetch(url: string, params: FetchParams = {}, doFetch: FetchLike = fetch): Promise<HttpResponse> {
  const method = (params.method ?? 'get').toUpperCase();
  const headers: Record<string, string> = { ...(params.headers ?? {}) };
  let body: string | Uint8Array | undefined;
  if (params.payload !== undefined && method !== 'GET') {
    if (typeof params.payload === 'string') body = params.payload;
    else if (isBytes(params.payload)) body = params.payload;
    else body = encodeForm(params.payload);
    headers['content-type'] = params.contentType ?? 'application/x-www-form-urlencoded';
  } else if (params.contentType) {
    headers['content-type'] = params.contentType;
  }
  let res: Response;
  try {
    res = await doFetch(url, {
      method, headers, body: body as BodyInit | undefined,
      redirect: params.followRedirects === false ? 'manual' : 'follow',
      signal: params.timeoutMs ? AbortSignal.timeout(params.timeoutMs) : null,
    });
  } catch {
    throw new Error('Address unavailable: ' + url);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const h: Record<string, string> = {};
  res.headers.forEach((v, k) => { h[k.replace(/(^|-)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())] = v; });
  const out = new HttpResponse(res.status, buf, h);
  if (res.status >= 400 && !params.muteHttpExceptions) {
    let origin = url;
    try { origin = new URL(url).origin; } catch { /* keep the url as it is */ }
    throw new Error(`Request failed for ${origin} returned code ${res.status}. Truncated server response: `
      + out.getContentText().slice(0, TRUNCATE_AT) + ' (use muteHttpExceptions option to examine full response)');
  }
  return out;
}

/** The retry the code wraps around its own calls: on 429, wait 1.5 s, 3 s, 4.5 s… (1500 × try) and ask again, at most
 *  `retries` more times; the last answer is returned whatever it is (ListingImages.gs limgSp_: retries = 3). */
export async function retryOn429<T extends { getResponseCode(): number }>(
  call: () => Promise<T>, retries = 3, wait: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
): Promise<T> {
  for (let a = 0; ; a++) {
    const r = await call();
    if (r.getResponseCode() !== 429 || a >= retries) return r;
    await wait(1500 * (a + 1));
  }
}
