-- 0006 — ORDERS + CATALOG COPY (batch 2, Vansh): what the hourly copy from the ERP needs
-- (backend/src/core/jobs/erp-copy.ts, the stores in backend/src/core/db/orders.ts and catalog.ts).
--
-- Run it AFTER 0001–0005, in the Supabase SQL editor (or `psql -f`). Safe to run twice: every step checks first
-- ("if not exists", "create or replace", a guarded primary-key change).
--
-- WHY:
--   1. orders.seq — the row's place in the ERP's book: yyyymm × 1,000,000 + its position in that month (0, 1, 2 …).
--      The readers (WeeklyPpc, SalesLive, V2Orders) count an ORDER each time the Order ID changes from one row to the
--      next, so the rows must come back in exactly the ERP's order; and sales30:chunk's row numbers mean what they mean
--      today. Sorting by day / order id / sku would not give that order.
--   2. The primary key becomes (brand, seq). The ERP removes a repeated Order ID + SKU only INSIDE a month, so the old key
--      (brand, order_id, sku) could refuse a real row. The table is still empty (nothing has filled it yet); any row
--      without a seq could not be placed, so it is removed — the next copy brings it back.
--   3. catalog.pos — the row's place in the ERP's Catalog (the readers read it top to bottom).
--   4. Three functions, so the copy replaces a whole month (or a whole catalog) in ONE transaction: a reader never sees
--      half a month. orders_months answers how many rows each month has (the book's row numbers come from it).
--
-- RIGHTS: RLS stays on for both tables. The functions run with the caller's rights (security invoker) and only
-- service_role (the backend) may call them; anon and authenticated may not.

-- 1 + 2. orders: seq, and the new primary key -------------------------------------------------------------------------
alter table sellora.orders add column if not exists seq bigint;

delete from sellora.orders where seq is null;
alter table sellora.orders alter column seq set not null;

do $$
begin
  if exists (select 1 from pg_constraint
             where conrelid = 'sellora.orders'::regclass and contype = 'p'
               and pg_get_constraintdef(oid) <> 'PRIMARY KEY (brand, seq)') then
    execute (select format('alter table sellora.orders drop constraint %I', conname)
             from pg_constraint where conrelid = 'sellora.orders'::regclass and contype = 'p');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'sellora.orders'::regclass and contype = 'p') then
    alter table sellora.orders add constraint orders_pkey primary key (brand, seq);
  end if;
end $$;

-- the old key, kept as a plain (not unique) index: "find this order line"
create index if not exists orders_line_idx on sellora.orders (brand, order_id, sku);

comment on column sellora.orders.seq is
  'Place in the ERP''s orders book: yyyymm * 1000000 + position in that month (0-based). Rows are read in seq order.';

-- 3. catalog: pos --------------------------------------------------------------------------------------------------------
alter table sellora.catalog add column if not exists pos integer;
comment on column sellora.catalog.pos is 'Place in the ERP''s Catalog (0-based). Rows are read in pos order.';

-- 4. the functions -------------------------------------------------------------------------------------------------------

-- How many rows each month of a brand has: [{ ym: 'yyyy-MM', n }], oldest first.
create or replace function sellora.orders_months(p_brand text)
returns table (ym text, n bigint)
language sql stable security invoker set search_path = sellora, pg_temp
as $$
  select to_char(to_date((seq / 1000000)::text, 'YYYYMM'), 'YYYY-MM') as ym, count(*) as n
  from sellora.orders
  where brand = p_brand
  group by seq / 1000000
  order by seq / 1000000;
$$;

-- Replace one month of one brand with the rows given, in their order (one transaction).
-- p_rows is a JSON array of arrays, one per row, in this column order:
--   [0] order_id  [1] purchased_at (ISO time or null)  [2] day_pt ('yyyy-MM-dd' or null)  [3] sku  [4] asin
--   [5] units  [6] revenue  [7] status  [8] channel  [9] mcf (true / false / null)
-- An empty array empties the month. Answers how many rows were written.
create or replace function sellora.orders_replace_month(p_brand text, p_ym text, p_rows jsonb)
returns integer
language plpgsql security invoker set search_path = sellora, pg_temp
as $$
declare
  lo bigint;
  written integer;
begin
  if p_brand is null or p_brand not in ('SP', 'CPC') then raise exception 'orders_replace_month: brand must be SP or CPC'; end if;
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'orders_replace_month: month must be yyyy-MM'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'orders_replace_month: rows must be a JSON array'; end if;
  if jsonb_array_length(p_rows) >= 1000000 then raise exception 'orders_replace_month: too many rows for one month'; end if;
  lo := replace(p_ym, '-', '')::bigint * 1000000;

  delete from sellora.orders where brand = p_brand and seq >= lo and seq < lo + 1000000;

  insert into sellora.orders (brand, seq, order_id, purchased_at, day_pt, sku, asin, units, revenue, status, channel, mcf)
  select p_brand, lo + (r.i - 1),
         coalesce(r.v->>0, ''), (r.v->>1)::timestamptz, (r.v->>2)::date, coalesce(r.v->>3, ''), r.v->>4,
         (r.v->>5)::integer, (r.v->>6)::numeric, r.v->>7, r.v->>8, (r.v->>9)::boolean
  from jsonb_array_elements(p_rows) with ordinality as r(v, i);
  get diagnostics written = row_count;
  return written;
end;
$$;

-- Replace the whole catalog of one brand with the rows given, in their order (one transaction).
-- p_rows is a JSON array of arrays, one per row, the ERP's 13 Catalog columns in order:
--   [0] sku [1] asin [2] fnsku [3] parent_asin [4] title [5] brand_name [6] image_url [7] color [8] size
--   [9] sub_category [10] updated_at (ISO time or null) [11] listing_type [12] parent_title
-- Answers how many rows were written.
create or replace function sellora.catalog_replace(p_brand text, p_rows jsonb)
returns integer
language plpgsql security invoker set search_path = sellora, pg_temp
as $$
declare
  written integer;
begin
  if p_brand is null or p_brand not in ('SP', 'CPC') then raise exception 'catalog_replace: brand must be SP or CPC'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'catalog_replace: rows must be a JSON array'; end if;

  delete from sellora.catalog where brand = p_brand;

  insert into sellora.catalog (brand, pos, sku, asin, fnsku, parent_asin, title, brand_name, image_url, color, size,
                               sub_category, updated_at, listing_type, parent_title)
  select p_brand, (r.i - 1)::integer, r.v->>0, r.v->>1, r.v->>2, r.v->>3, r.v->>4, r.v->>5, r.v->>6, r.v->>7, r.v->>8,
         r.v->>9, (r.v->>10)::timestamptz, r.v->>11, r.v->>12
  from jsonb_array_elements(p_rows) with ordinality as r(v, i);
  get diagnostics written = row_count;
  return written;
end;
$$;

revoke all on function sellora.orders_months(text) from public, anon, authenticated;
revoke all on function sellora.orders_replace_month(text, text, jsonb) from public, anon, authenticated;
revoke all on function sellora.catalog_replace(text, jsonb) from public, anon, authenticated;
grant execute on function sellora.orders_months(text) to service_role;
grant execute on function sellora.orders_replace_month(text, text, jsonb) to service_role;
grant execute on function sellora.catalog_replace(text, jsonb) to service_role;
