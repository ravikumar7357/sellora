/* WHO HAS RIGHTS — for the Supabase sign-in (AUTH_PROVIDER=supabase, core/auth/who-is.ts). Today the Firebase sign-in
 * reads Firestore perms/<email>; after the freeze the same list lives in sellora.perms (migration 0004): one row per email
 * (lower case) — a row means "may save", as a Firestore perms document did. `data` keeps the copied Firestore document. */
import type { Db } from './supabase.ts';

export interface PermsStore {
  /** true when the email (any case) has a row. A failure throws. */
  hasRights(email: string): Promise<boolean>;
}

export class MemoryPermsStore implements PermsStore {
  readonly emails: Set<string>;
  constructor(emails: string[] = []) { this.emails = new Set(emails.map(e => e.trim().toLowerCase())); }
  async hasRights(email: string) { return this.emails.has(String(email).trim().toLowerCase()); }
}

export class SupabasePermsStore implements PermsStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async hasRights(email: string) {
    const { data, error } = await this.db.from('perms').select('email').eq('email', String(email).trim().toLowerCase()).maybeSingle();
    if (error) throw new Error('perms read: ' + error.message);
    return data !== null;
  }
}
