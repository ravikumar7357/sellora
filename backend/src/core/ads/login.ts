/* AMAZON ADS API LOGIN — A STUB IN STEP 1. No call to Amazon Ads is made from this backend yet.
 *
 * Today Pricing-API's AdsApi.gs logs in per brand (SP_ADS_* / CPC_ADS_*: client id, secret, refresh token → access token)
 * and finds each brand's advertising profile. When the first Ads route is ported, AdsLogin gets a real implementation
 * with the same settings; until then every call answers "not ported yet". */
import { NotPortedError } from '../lib/errors.ts';
import type { Brand } from '../amazon/types.ts';

export interface AdsSession {
  accessToken: string;
  clientId: string;
  profileId: string;
}

export interface AdsLogin {
  session(brand: Brand): Promise<AdsSession>;
}

export class StubAdsLogin implements AdsLogin {
  async session(brand: Brand): Promise<AdsSession> {
    throw new NotPortedError(`Amazon Ads login for ${brand} is not ported yet (Pricing-API AdsApi.gs still does it)`);
  }
}

export const ADS_TOKEN_URL = 'https://api.amazon.com/auth/o2/token';
export const ADS_API_HOST = 'https://advertising-api.amazon.com';
