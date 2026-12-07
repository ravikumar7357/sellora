-- 0002 — THE TABLES OF docs/port-map.md section 3d, and the Storage bucket listing-images.
--
-- Sellora's own Supabase project, schema "sellora" (0001 made the schema, job_runs and the grants). Run it AFTER 0001, in
-- the Supabase SQL editor (or `psql -f`). Safe to run twice: everything is "if not exists" / "on conflict do nothing", and
-- it changes nothing that exists. None of these names is one of Sellora-Backend's (brands, sales_hourly, sales_daily,
-- shop_breakdown, ads_daily, events, job_state, fetch_runs, page_data).
--
-- Only the backend reads and writes these (service_role, which bypasses row-level security). The pages never see them:
-- RLS is on, anon and authenticated have no rights.

create schema if not exists sellora;

-- 1. cache_doc — the three cache spreadsheets (main / ads / lm), one row per cache name. `data` is json, not jsonb: json
--    keeps the text exactly as written (key order included), as the sheet did; jsonb would sort the keys.
create table if not exists sellora.cache_doc (
  name        text        primary key,
  store       text        not null check (store in ('main', 'ads', 'lm')),
  data        json        not null,
  written_at  timestamptz not null default now(),
  job         text,
  size_bytes  integer
);
comment on table sellora.cache_doc is 'Every ?cache= name (Nightly.gs cacheWrite_, AdsEntities.gs adsPut_, ListingMatch.gs lmPut_). store = which spreadsheet it was.';
create index if not exists cache_doc_store_idx on sellora.cache_doc (store, name);

-- 2. job_scratch — the scratch tabs (_daily … _sessions, lmScr_*, lmApScr_*, the v2 scratch spreadsheet).
create table if not exists sellora.job_scratch (
  job         text        not null,
  name        text        not null,
  seq         integer     not null,
  rows        jsonb       not null,
  written_at  timestamptz not null default now(),
  primary key (job, name, seq)
);

-- 3. job_cursor — Script Properties used as stored values (job = the property name, state = its text), and leases
--    (job = 'lease:<name>', lease_until = when it frees itself).
create table if not exists sellora.job_cursor (
  job          text        primary key,
  state        jsonb,
  lease_until  timestamptz,
  updated_at   timestamptz not null default now()
);

-- 4. listing_changes — every change sent to Amazon (LIMG_LOG, LFIX_LOG, the feed log spreadsheet).
create table if not exists sellora.listing_changes (
  id             bigint generated always as identity primary key,
  kind           text        not null check (kind in ('image', 'attr', 'create', 'feed')),
  brand          text,
  sku            text,
  asin           text,
  sent_at        timestamptz not null default now(),
  who_email      text,
  request        jsonb,
  preview_only   boolean     not null default false,
  amazon_status  text,
  submission_id  text,
  feed_id        text,
  issues         jsonb
);
create index if not exists listing_changes_sku_idx on sellora.listing_changes (brand, sku, sent_at desc);
create index if not exists listing_changes_kind_idx on sellora.listing_changes (kind, sent_at desc);

-- 5. ai_calls — one row per Claude call ("AI log" tab); month spend and daily counts are sums over it.
create table if not exists sellora.ai_calls (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  route         text,
  model         text,
  brand         text,
  user_email    text,
  in_tokens     integer,
  out_tokens    integer,
  cache_tokens  integer,
  usd           numeric(12, 6),
  ok            boolean,
  note          text
);
create index if not exists ai_calls_at_idx on sellora.ai_calls (at desc);

-- 6. ai_saved — kept AI answers and the learned style (SAI_KEEP, lmAiStyle, lmAiStyleWork).
create table if not exists sellora.ai_saved (
  key   text        primary key,
  kind  text        not null check (kind in ('sales_insight', 'style', 'style_work')),
  data  jsonb       not null,
  at    timestamptz not null default now()
);

-- 7. live_snapshot — the live spreadsheet's snapshot and months report (Apps Script keeps writing the published sheet
--    until the page changes: port-map.md section 8).
create table if not exists sellora.live_snapshot (
  id      text        primary key check (id in ('snapshot', 'months')),
  data    jsonb       not null,
  as_of   timestamptz
);

-- 8. orders — the Orders Data rows, copied read-only from the ERP's data by one nightly job.
create table if not exists sellora.orders (
  order_id      text        not null,
  brand         text        not null check (brand in ('SP', 'CPC')),
  purchased_at  timestamptz,
  day_pt        date,
  sku           text        not null,
  asin          text,
  units         integer,
  revenue       numeric(14, 2),
  status        text,
  channel       text,
  mcf           boolean,
  primary key (brand, order_id, sku)
);
create index if not exists orders_day_idx on sellora.orders (brand, day_pt);
create index if not exists orders_asin_idx on sellora.orders (brand, asin, day_pt);

-- 9. catalog — the main workbooks' Catalog rows, copied read-only from the ERP's data with the orders.
create table if not exists sellora.catalog (
  brand         text        not null check (brand in ('SP', 'CPC')),
  sku           text        not null,
  asin          text,
  fnsku         text,
  parent_asin   text,
  title         text,
  brand_name    text,
  image_url     text,
  color         text,
  size          text,
  sub_category  text,
  listing_type  text,
  parent_title  text,
  updated_at    timestamptz,
  primary key (brand, sku)
);
create index if not exists catalog_asin_idx on sellora.catalog (brand, asin);

-- Rights: the backend only (0001's default privileges cover new tables too; granted again here so the order of running
-- does not matter).
grant usage on schema sellora to service_role;
do $$
declare t text;
begin
  foreach t in array array['cache_doc', 'job_scratch', 'job_cursor', 'listing_changes', 'ai_calls', 'ai_saved',
                           'live_snapshot', 'orders', 'catalog'] loop
    execute format('alter table sellora.%I enable row level security', t);
    execute format('revoke all on sellora.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on sellora.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema sellora to service_role;

-- 10. The Storage bucket for uploaded listing pictures (DriveApp → Storage). Public READ, so Amazon can fetch a picture by
--     its link, as the Drive folder was shared "anyone with the link". Only the backend writes (service_role).
insert into storage.buckets (id, name, public)
values ('listing-images', 'listing-images', true)
on conflict (id) do nothing;
