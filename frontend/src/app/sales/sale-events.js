/* ================= SALES · SALE EVENTS: the big Amazon sale days, one small list (21 Dec 2026, Vansh) =================
 * Read by Parent Listing Review → Week by week (sales/plr-wbw.js): each event inside the weeks shown gets an extra narrow column right
 * after its week ("PBDD 6–7 Oct"), with the event days' own figures. Add next year's dates here and nothing else changes.
 *   short: the column's name · name: the full name (hover) · from / to: the first and last day (yyyy-MM-dd, Pacific time, both included)
 * Dates as Amazon announced them; 2026's Prime Day is the one Parent Listing Review's 6-week average already leaves out (PL_EXCLUDE).
 * CHECK each new year's dates against Seller Central before relying on them. */
const SALE_EVENTS = [
  { short: 'Prime Day', name: 'Prime Day 2025', from: '2025-07-08', to: '2025-07-11' },
  { short: 'PBDD', name: 'Prime Big Deal Days 2025', from: '2025-10-07', to: '2025-10-08' },
  { short: 'BFCM', name: 'Black Friday – Cyber Monday 2025', from: '2025-11-28', to: '2025-12-01' },
  { short: 'Prime Day', name: 'Prime Day 2026', from: '2026-06-23', to: '2026-06-26' },
  { short: 'PBDD', name: 'Prime Big Deal Days 2026', from: '2026-10-06', to: '2026-10-07' },
  { short: 'BFCM', name: 'Black Friday – Cyber Monday 2026', from: '2026-11-27', to: '2026-12-01' },
];
