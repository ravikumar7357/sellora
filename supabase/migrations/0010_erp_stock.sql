-- 0010 — THE ERP'S STOCK, COPIED (Vansh, 10 Dec 2026): what the hourly ERP copy (backend/src/core/jobs/erp-copy.ts) writes
-- for the live page's MSI part to read (SalesLive.gs liveAmzInv_ read it live from the Inventory app; Sellora reads its own
-- copy, never the ERP's endpoint from the 15-minute job).
--
-- Run it AFTER 0001–0009, in the Supabase SQL editor. Safe to run twice: every step is "if not exists" or repeats
-- safely; it changes no row that exists.
--
-- sellora.erp_stock — ONE ROW PER BRAND: the FabriCrush Inventory app's stock set as InvSync.gs reads it back
-- (invReadSet_('inv', b, 'inv_' + b) → { idx, rows }):
--   idx    idx/inv_<B> as the ERP wrote it: { n, count, at, cols, brand, months, fbaSkus, … }
--   rows   every chunk's rows (inv/<B>_0 … _n-1) in order, one array per SKU, in the order of idx.cols
-- THE COLUMNS MOVE (the monthly "Rec." columns roll), so a reader looks a column up BY NAME in idx.cols, never by
-- position — which is why the rows are kept as the ERP wrote them and not split into table columns.
-- One row per brand = one write per brand: a reader never sees half a copy, and no database function is needed.
-- json (not jsonb): kept as written, and cheaper to save a few MB every few hours.
-- NOT one of the live MIS names (brands, sales_hourly, sales_daily, shop_breakdown, ads_daily, events, job_state,
-- fetch_runs, page_data).
--
-- RIGHTS, as 0002: row-level security ON, no access for anon / authenticated, only service_role (the backend).

create table if not exists sellora.erp_stock (
  brand      text        primary key check (brand in ('SP', 'CPC')),
  idx        json        not null,                    -- the index document, with cols
  rows       json        not null,                    -- every stock row, in the ERP's order
  row_count  integer     not null,                    -- how many rows (so the size is known without reading them)
  bytes      integer     not null,                    -- the size of idx + rows as text; over 5 MB the copy says so
  erp_at     timestamptz,                             -- the ERP's own time for this set (idx.at)
  copied_at  timestamptz not null default now()
);
comment on table sellora.erp_stock is 'The ERP''s stock set per brand ({ idx, rows } as InvSync.gs invReadSet_), copied every hour through ERP_SYNC. Columns are looked up BY NAME in idx.cols.';

alter table sellora.erp_stock enable row level security;
revoke all on sellora.erp_stock from anon, authenticated;
grant select, insert, update on sellora.erp_stock to service_role;
