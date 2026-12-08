/* The stand-in Amazon and the test server for the inventory tests (batch 4, Vishesh). Not a test file itself.
 * Its own file (CLAUDE.md rule 16): the listing tests' stand-in (listing-standin.ts) is Vansh's.
 * The stand-in tells the brands apart by their login (tok-SP / tok-CPC). No network: anything it does not know fails the
 * test. The catalog is an in-memory CatalogStore (or null = no database, or one that throws). */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import type { CatalogTable } from '../src/core/db/catalog.ts';

export const MP = 'ATVPDKIKX0DER';
const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
};

export interface InvReq { method: string; path: string; brand: string; body: unknown }
export type InvAnswer = { status?: number; json?: unknown; text?: string; bytes?: Buffer };
export type InvHandler = (r: InvReq) => InvAnswer | undefined;

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });

export async function invServer(handler: InvHandler, opts: { files?: Record<string, InvAnswer>; env?: Record<string, string>;
  catalog?: CatalogTable | null } = {}) {
  const calls: InvReq[] = [];
  const fetched: string[] = [];
  const doFetch = async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    if (url === LWA_URL) {
      const brand = /client_id=id-CPC/.test(body) ? 'CPC' : 'SP';
      return new Response(JSON.stringify({ access_token: 'tok-' + brand }), { status: 200 });
    }
    let a: InvAnswer | undefined;
    if (url.startsWith(SP_HOSTS.na)) {
      const tok = (init.headers as Record<string, string>)['x-amz-access-token'] ?? '';
      const r: InvReq = { method: String(init.method), path: url.slice(SP_HOSTS.na.length), brand: tok.replace('tok-', ''), body: body ? JSON.parse(body) : undefined };
      calls.push(r);
      a = handler(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.method + ' ' + r.path);
    } else {
      fetched.push(url);
      a = (opts.files ?? {})[url];
      if (!a) throw new Error('no network in tests: ' + url);
    }
    const payload = a.bytes ?? (a.text !== undefined ? a.text : JSON.stringify(a.json ?? {}));
    return new Response(payload as BodyInit, { status: a.status ?? 200 });
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', ...CREDS, ...(opts.env ?? {}) });
  const logs: { o: object; msg: string }[] = [];
  const logger = { info: (o: object, msg: string) => { logs.push({ o, msg }); }, warn: (o: object, msg: string) => { logs.push({ o, msg }); }, error: () => undefined };
  const services = createServices(config, {
    fetch: doFetch, logger: logger as never,
    overrides: { sleep: async () => undefined, ...(opts.catalog !== undefined ? { catalog: opts.catalog } : {}) },
  });
  const app = await buildServer(config, { writerOf: nobody, services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    return r.json();
  };
  return { app, get, calls, fetched, logs };
}

/** Same JSON text: names, order, types. */
export const same = (actual: unknown, expected: unknown) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
export const errorsBody = (code: string, message: string) => ({ errors: [{ code, message }] });
/** The text core/amazon/client.ts sp_ throws on an Amazon error (SpApi.gs's text). */
export const spErr = (code: number, path: string, json: unknown) => `SP-API ${code} on ${path} :: ${JSON.stringify(json)}`;
