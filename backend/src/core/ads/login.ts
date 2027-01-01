/* AMAZON ADS API — the port of AdsApi.gs's login and call (adsHost_, adsClientId_, adsToken_, adsCall_, adsProfileId_), per
 * brand. The settings are AdsApi.gs's Script Properties under the same names: <brand>_ADS_CLIENT_ID / _SECRET /
 * _REFRESH_TOKEN, and optional <brand>_ADS_REGION, _ADS_PROFILE_ID, _ADS_COUNTRY.
 *
 *   adsToken_      kept 3000 s in the script cache. "Missing Script Properties: SP_ADS_CLIENT_ID / …" ·
 *                  "Ads LWA token failed (<code>): <answer>"
 *   adsCall_       status ≥ 300 throws "Ads API <code> on <path> :: <answer>"; JSON in, JSON out
 *   adsProfileId_  <brand>_ADS_PROFILE_ID, else the ONE seller profile of <brand>_ADS_COUNTRY (US) in /v2/profiles, kept
 *                  6 hours; none or more than one → the same errors as AdsApi.gs
 * Every call passes the AMAZON_WRITES guard first (core/amazon/writes.ts), and every call sent by adsCall_ is noted in
 * sellora.amazon_calls (core/amazon/calls.ts): that never holds a call back and never changes its answer. */
import type { Config } from '../config/env.ts';
import { ScriptCache } from '../gas/script-cache.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';
import { guardAmazonWrite, type WriteGuardLog } from '../amazon/writes.ts';
import { AmazonCalls } from '../amazon/calls.ts';
import { LWA_URL, type Brand } from '../amazon/types.ts';
import { NotPortedError } from '../lib/errors.ts';

export interface AdsSession {
  accessToken: string;
  clientId: string;
  profileId: string;
}

export interface AdsLogin {
  session(brand: Brand): Promise<AdsSession>;
}

export const ADS_HOSTS = {
  na: 'https://advertising-api.amazon.com',
  eu: 'https://advertising-api-eu.amazon.com',
  fe: 'https://advertising-api-fe.amazon.com',
} as const;
export const ADS_TOKEN_URL = LWA_URL;
export const ADS_API_HOST = ADS_HOSTS.na;

type AdsConfig = Pick<Config, 'AMAZON_WRITES' | 'SP_REGION' | 'CPC_REGION' | 'SP_ADS_CLIENT_ID' | 'SP_ADS_CLIENT_SECRET' |
  'SP_ADS_REFRESH_TOKEN' | 'CPC_ADS_CLIENT_ID' | 'CPC_ADS_CLIENT_SECRET' | 'CPC_ADS_REFRESH_TOKEN' | 'SP_ADS_REGION' |
  'CPC_ADS_REGION' | 'SP_ADS_PROFILE_ID' | 'CPC_ADS_PROFILE_ID' | 'SP_ADS_COUNTRY' | 'CPC_ADS_COUNTRY'>;

export interface AdsApiDeps { config: AdsConfig; fetch?: FetchLike; cache?: ScriptCache; log?: WriteGuardLog; calls?: AmazonCalls }

const val = (cfg: AdsConfig, key: string) => String((cfg as Record<string, string | undefined>)[key] ?? '').trim();

interface Profile { profileId?: number | string; countryCode?: string; accountInfo?: { type?: string; name?: string } }

export class AdsApi implements AdsLogin {
  private readonly cfg: AdsConfig;
  private readonly doFetch: FetchLike;
  private readonly cache: ScriptCache;
  private readonly log: WriteGuardLog | undefined;
  private readonly calls: AmazonCalls;
  constructor(deps: AdsApiDeps) {
    this.cfg = deps.config;
    this.doFetch = deps.fetch ?? fetch;
    this.cache = deps.cache ?? new ScriptCache();
    this.log = deps.log;
    this.calls = deps.calls ?? new AmazonCalls({ store: null });
  }

  adsHost_(brand: Brand): string {
    const r = (val(this.cfg, brand + '_ADS_REGION') || val(this.cfg, brand + '_REGION') || 'na').toLowerCase() as keyof typeof ADS_HOSTS;
    return ADS_HOSTS[r] ?? ADS_HOSTS.na;
  }

  adsClientId_(brand: Brand): string { return val(this.cfg, brand + '_ADS_CLIENT_ID'); }

  async adsToken_(brand: Brand): Promise<string> {
    const key = 'ads_token_' + brand, cached = this.cache.get(key);
    if (cached) return cached;
    const id = val(this.cfg, brand + '_ADS_CLIENT_ID'), secret = val(this.cfg, brand + '_ADS_CLIENT_SECRET'), refresh = val(this.cfg, brand + '_ADS_REFRESH_TOKEN');
    if (!id || !secret || !refresh)
      throw new Error('Missing Script Properties: ' + brand + '_ADS_CLIENT_ID / ' + brand + '_ADS_CLIENT_SECRET / ' + brand + '_ADS_REFRESH_TOKEN');
    const resp = await urlFetch(LWA_URL, {
      method: 'post', muteHttpExceptions: true,
      payload: { grant_type: 'refresh_token', refresh_token: refresh, client_id: id, client_secret: secret },
    }, this.doFetch);
    let body: { access_token?: string } = {};
    try { body = JSON.parse(resp.getContentText() || '{}'); } catch { /* stays {} */ }
    if (resp.getResponseCode() !== 200 || !body.access_token)
      throw new Error('Ads LWA token failed (' + resp.getResponseCode() + '): ' + resp.getContentText());
    this.cache.put(key, body.access_token, 3000);
    return body.access_token;
  }

  /** AdsApi.gs adsCall_(path, method, payload, profileId, accept), for one brand. type: what is sent, where Amazon names it otherwise than what it answers (none: accept says both). */
  async adsCall_<T = unknown>(brand: Brand, path: string, method = 'get', payload?: unknown, profileId?: string | number, accept?: string, type?: string): Promise<T> {
    guardAmazonWrite('Ads API', this.cfg.AMAZON_WRITES === '1', method, path, this.log);
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + await this.adsToken_(brand),
      'Amazon-Advertising-API-ClientId': this.adsClientId_(brand),
    };
    if (profileId) headers['Amazon-Advertising-API-Scope'] = String(profileId);
    if (accept) headers.Accept = accept;
    const resp = await this.calls.watch({ api: 'Ads API', brand, method, path, payload }, () => urlFetch(this.adsHost_(brand) + path, {
      method, muteHttpExceptions: true, headers,
      ...(payload ? { contentType: type || accept || 'application/json', payload: JSON.stringify(payload) } : {}),
    }, this.doFetch));
    const text = resp.getContentText();
    if (resp.getResponseCode() >= 300) throw new Error('Ads API ' + resp.getResponseCode() + ' on ' + path + ' :: ' + text);
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** AdsApi.gs adsProfileId_. The messages keep AdsApi.gs's exact characters (its "â€”" is how the live file spells "—"). */
  async adsProfileId_(brand: Brand): Promise<string> {
    const forced = val(this.cfg, brand + '_ADS_PROFILE_ID');
    if (forced) return forced;
    const key = 'ads_profile_' + brand, hit = this.cache.get(key);
    if (hit) return hit;
    const want = (val(this.cfg, brand + '_ADS_COUNTRY') || 'US').toUpperCase();
    const list = (await this.adsCall_<Profile[]>(brand, '/v2/profiles')) || [];
    const sellers = list.filter(p => String(p.countryCode || '').toUpperCase() === want && String((p.accountInfo || {}).type || '').toLowerCase() === 'seller');
    if (!sellers.length)
      throw new Error(brand + ': no ' + want + ' seller profile is visible to these credentials'
        + (list.length ? ' (it can see ' + list.length + ' other profile(s) â€” run adsTest).' : '.'));
    if (sellers.length > 1)
      throw new Error(brand + ': ' + sellers.length + ' ' + want + ' seller profiles are visible ('
        + sellers.map(p => p.profileId + ' ' + ((p.accountInfo || {}).name || '?')).join(', ')
        + '). Set ' + brand + '_ADS_PROFILE_ID so the right account is used.');
    this.cache.put(key, String(sellers[0]!.profileId), 21600);
    return String(sellers[0]!.profileId);
  }

  async session(brand: Brand): Promise<AdsSession> {
    return { accessToken: await this.adsToken_(brand), clientId: this.adsClientId_(brand), profileId: await this.adsProfileId_(brand) };
  }
}

/** For tests that must prove nothing reaches Amazon Ads. */
export class StubAdsLogin implements AdsLogin {
  async session(brand: Brand): Promise<AdsSession> {
    throw new NotPortedError(`Amazon Ads login for ${brand} is a stub here — nothing was sent`);
  }
}
