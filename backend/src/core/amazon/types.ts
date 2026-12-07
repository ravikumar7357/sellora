/* Shapes for talking to Amazon's Selling Partner API (SP-API). Typed now so modules can be written against them;
 * in Step 1 nothing sends a real request (see client.ts). */

/** Code.gs setBrand_: "CPC" → CPC_* credentials, anything else → SP_* (Ridhi). */
export type Brand = 'SP' | 'CPC';
export const brandOf = (b: unknown): Brand => (String(b ?? '').toUpperCase() === 'CPC' ? 'CPC' : 'SP');

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface SpApiRequest {
  brand: Brand;
  /** The operation name from Amazon's docs (the rate-limit table is keyed by it), e.g. "getCatalogItem". */
  operation: string;
  method: HttpMethod;
  /** Path with query, e.g. "/catalog/2022-04-01/items/B0…?marketplaceIds=ATVPDKIKX0DER". */
  path: string;
  body?: unknown;
}

export interface SpApiResponse<T = unknown> {
  status: number;
  headers: Record<string, string>;
  body: T;
}

/** What actually sends a request. The gateway adds rate limits and retries around it. */
export interface SpApiTransport {
  send(req: SpApiRequest): Promise<SpApiResponse>;
}

export const SP_HOSTS = {
  na: 'https://sellingpartnerapi-na.amazon.com',
  eu: 'https://sellingpartnerapi-eu.amazon.com',
  fe: 'https://sellingpartnerapi-fe.amazon.com',
} as const;

export const LWA_URL = 'https://api.amazon.com/auth/o2/token';
