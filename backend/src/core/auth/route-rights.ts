/* ROUTES THAT NEED A RIGHT OF THEIR OWN, beyond being signed in (24 Dec 2026).
 *
 * Changing ads at Amazon from Sellora needs the "Apply at Amazon" right (adsApply in the person's access record; an admin has
 * it). The page hides its buttons without it, but anyone holding the backend's key can call the backend without the page, so
 * the door (core/router/door.ts) asks here before it looks for the route. That order matters: the check already holds today,
 * while the two routes are not built (501), and whoever builds them cannot forget it.
 *
 * WHEN IN DOUBT, NO: no signed-in person, no record, no database or a failed read is a refusal. A dry run needs the right
 * too. REQUIRE_SIGNIN does not matter here, and neither does AUTH_ALWAYS_ALLOW (it lets an email save without a record; it
 * says nothing about Amazon). */
import type { Right, RightsStore } from '../db/rights.ts';
import type { Writer } from './writer-of.ts';

export const ROUTE_RIGHTS: ReadonlyMap<string, Right> = new Map([
  ['POST ads:apply', 'adsApply'],
  ['POST ads:undo', 'adsApply'],
]);

/** Why this person may not use this route, or null when they may (or when the route needs no right of its own). */
export async function rightRefusal(route: string, who: Writer | null, rights: RightsStore | null): Promise<string | null> {
  const right = ROUTE_RIGHTS.get(route);
  if (!right) return null;
  if (!who?.email) return 'Sign in again — the backend could not confirm who you are (' + (who?.why ?? 'no token sent') + ').';
  try {
    if (!rights) throw new Error('SUPABASE_URL, SUPABASE_SERVICE_KEY not set');
    if (await rights.has(who.email, right)) return null;
  } catch (e) {
    return 'Your "Apply at Amazon" permission could not be checked, so nothing was sent to Amazon ('
      + String(e instanceof Error ? e.message : e).slice(0, 80) + '). Try again in a moment.';
  }
  return who.email + ' does not have the "Apply at Amazon" permission, so nothing was sent to Amazon. An admin can give it on the Access page.';
}
