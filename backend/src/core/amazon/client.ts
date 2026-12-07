/* THE SP-API CLIENT — A STUB IN STEP 1. NO REAL CALL TO AMAZON IS MADE FROM THIS BACKEND YET.
 *
 * Today Pricing-API's SpApi.gs holds the Amazon login (LWA: refresh token → access token, per brand) and sends every
 * request. When the first Amazon route is ported (Step 2), HttpSpApiTransport below is written to do the same, reading
 * SP_* / CPC_* from the settings; until then StubSpApiTransport refuses every request with "not ported yet", so a module
 * that calls Amazon too early fails loudly in tests instead of spending the live quota. */
import { NotPortedError } from '../lib/errors.ts';
import { SpApiGateway } from './gateway.ts';
import type { Brand, SpApiRequest, SpApiResponse, SpApiTransport } from './types.ts';

/** Amazon login (LWA). Step 2 swaps the stub for one that posts the refresh token to LWA_URL and keeps the token ~55 min. */
export interface LwaTokens {
  accessToken(brand: Brand): Promise<string>;
}

export class StubLwaTokens implements LwaTokens {
  async accessToken(brand: Brand): Promise<string> {
    throw new NotPortedError(`Amazon login for ${brand} is not ported yet (Pricing-API SpApi.gs getToken_ still does it)`);
  }
}

export class StubSpApiTransport implements SpApiTransport {
  async send(req: SpApiRequest): Promise<SpApiResponse> {
    throw new NotPortedError(`SP-API ${req.operation} is not ported yet — no request was sent to Amazon`);
  }
}

/** The gateway every module uses. In Step 1 it sits on the stub. */
export function createSpApiGateway(transport: SpApiTransport = new StubSpApiTransport()): SpApiGateway {
  return new SpApiGateway({ transport });
}
