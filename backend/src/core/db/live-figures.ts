/* THE LIVE FIGURES — sellora.page_data(p_day, p_days) (17 Dec 2026). R-one's backend (ridhi-apps, R-one/backend/src/mis;
 * until 9 Dec a Firebase function, Sellora-Backend) fills sales_hourly and sales_daily every 5 minutes, ads_daily and shop_breakdown
 * every 30; page_data() hands Live vs Last Year one answer built from them. Until now the page called it straight from the browser with the project's publishable key, so anyone
 * with that key could read the whole sales and ad-spend history. New Sellora now asks THIS backend (behind its API key,
 * after sign-in), and the backend calls page_data with the service role. Read only: nothing is written.
 *
 *   pageData(day, days)   page_data's answer as it is ({ ok, day, daily, hours, ads, … }); day = yyyy-MM-dd (Pacific) or
 *                         null for today; days = how many days back (1–800).
 * A failure throws. */
import type { Db } from './supabase.ts';

export interface LiveFiguresStore {
  pageData(day: string | null, days: number): Promise<unknown>;
}

/** Memory: a fixed answer (tests and a PC with no database). */
export class MemoryLiveFiguresStore implements LiveFiguresStore {
  answer: unknown;
  readonly asked: [string | null, number][] = [];
  constructor(answer: unknown = null) { this.answer = answer; }
  async pageData(day: string | null, days: number) { this.asked.push([day, days]); return this.answer; }
}

export class SupabaseLiveFiguresStore implements LiveFiguresStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async pageData(day: string | null, days: number) {
    const { data, error } = await this.db.rpc('page_data', { p_day: day, p_days: days });
    if (error) throw new Error('page_data: ' + error.message);
    return data;
  }
}
