/* HOW FAR SELLORA'S OWN ORDERS REACH (2 Jan 2027, Vishesh). sellora.orders is filled by the orders pull (core/erp/orders-amazon.ts), which keeps its
 * clock in the stored value ORDERS_AMAZON_STATE. A job that adds the orders up (modules/ads/timers/nightly-sales.ts) asks here whether a day is
 * whole yet: a report holds the orders up to the moment it was asked for, not up to when it arrived. No Amazon call, nothing is written. */
import type { Brand } from '../amazon/types.ts';
import { getJson, type PropertyStore } from '../gas/properties.ts';

export const ORDERS_AMAZON_STATE = 'ORDERS_AMAZON_STATE';

/** Until when a brand's orders are here (ms), by its last finished pull; 0 = not known (the orders come from elsewhere, or none came yet). */
export async function ordersUpTo(props: PropertyStore): Promise<Record<Brand, number>> {
  const s = await getJson<Partial<Record<Brand, { lastOrd?: number; lastAsk?: number }>>>(props, ORDERS_AMAZON_STATE, {});
  const of = (b: Brand) => Number(s[b]?.lastAsk ?? s[b]?.lastOrd) || 0;
  return { SP: of('SP'), CPC: of('CPC') };
}
