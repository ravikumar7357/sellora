/* READING A FIRESTORE COLLECTION (read only), through Firestore's REST API with a signed-in person's Firebase ID token —
 * the same rights that person has on the page (firestore.rules decide). Used once, by the one-time copy (reimbData,
 * reimbCases). Only GET requests; the token is sent only to firestore.googleapis.com and never logged or returned.
 *
 *   listDocuments(opts, collection)   every document: [{ id, data }] (page by page, 100 a page)
 *   fromFirestore(value)              Firestore's typed value ({ stringValue: … }, { mapValue: { fields } } …) → plain JSON
 * A refusal or an error throws "Firestore <collection>: <status> <short reason>". */
import type { FetchLike } from '../gas/url-fetch.ts';

export interface FirestoreRead {
  projectId: string;
  idToken: string;
  fetch?: FetchLike | typeof fetch;
  pageSize?: number;
}

type Typed = Record<string, unknown>;

export function fromFirestore(v: unknown): unknown {
  const t = (v ?? {}) as Typed;
  if ('nullValue' in t) return null;
  if ('stringValue' in t) return String(t.stringValue);
  if ('booleanValue' in t) return !!t.booleanValue;
  if ('integerValue' in t) return Number(t.integerValue);
  if ('doubleValue' in t) return Number(t.doubleValue);
  if ('timestampValue' in t) return String(t.timestampValue);
  if ('referenceValue' in t) return String(t.referenceValue);
  if ('bytesValue' in t) return String(t.bytesValue);
  if ('geoPointValue' in t) return t.geoPointValue;
  if ('arrayValue' in t) return (((t.arrayValue as Typed)?.values ?? []) as unknown[]).map(fromFirestore);
  if ('mapValue' in t) return fieldsOf(((t.mapValue as Typed)?.fields ?? {}) as Typed);
  return null;
}

function fieldsOf(fields: Typed): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromFirestore(v);
  return out;
}

export async function listDocuments(o: FirestoreRead, collection: string): Promise<{ id: string; data: Record<string, unknown> }[]> {
  const doFetch = (o.fetch ?? fetch) as typeof fetch;
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(o.projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}`;
  const out: { id: string; data: Record<string, unknown> }[] = [];
  let pageToken = '';
  for (let page = 0; page < 10_000; page++) {
    const u = new URL(base);
    u.searchParams.set('pageSize', String(o.pageSize ?? 100));
    if (pageToken) u.searchParams.set('pageToken', pageToken);
    const r = await doFetch(u.toString(), { method: 'GET', headers: { Authorization: 'Bearer ' + o.idToken } });
    const text = await r.text();
    if (r.status !== 200) {
      let why = '';
      try { why = String((JSON.parse(text) as { error?: { status?: string; message?: string } }).error?.status ?? ''); } catch { why = ''; }
      throw new Error(`Firestore ${collection}: ${r.status}${why ? ' ' + why : ''}`);
    }
    const b = JSON.parse(text || '{}') as { documents?: { name: string; fields?: Typed }[]; nextPageToken?: string };
    for (const d of b.documents ?? []) out.push({ id: decodeURIComponent(d.name.split('/').pop() ?? ''), data: fieldsOf(d.fields ?? {}) });
    if (!b.nextPageToken) return out;
    pageToken = b.nextPageToken;
  }
  throw new Error(`Firestore ${collection}: too many pages`);
}
