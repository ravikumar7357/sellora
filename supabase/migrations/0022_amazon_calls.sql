-- 0022 — AMAZON CALLS (Vishesh, 24 Dec 2026): one row for every call the backend sends to Amazon, kept 30 days: when, which
-- API, which brand's account, which operation, what Amazon answered, how long it took, and which job or page asked. With it
-- we can see what uses up Amazon's limits.
-- (backend/src/core/amazon/calls.ts writes the rows, a few seconds after the calls, through backend/src/core/db/amazon-calls.ts.
-- The Amazon Ads calls are recorded from the first day; SP-API calls can go into the same table: the columns fit both.)
--
-- Run it AFTER 0001, in the Supabase SQL editor. Safe to run twice: every step is "if not exists" or repeats safely; it
-- changes no row and no table that exists. Until it is run nothing is recorded, and everything else works as before.
--
--   api          'Ads API' or 'SP-API'
--   brand        whose Amazon account: 'SP' (Ridhi) or 'CPC'. Amazon counts its limits per account
--   operation    Amazon's name for the call (createAsyncReport, listSponsoredProductsKeywords, getInventorySummaries …), as
--                listed in backend/src/core/amazon/writes.ts; a call not listed there: its method and path with every id
--                written as {id}
--   report_type  when a report is asked for: which one (spSearchTerm, GET_SALES_AND_TRAFFIC_REPORT …)
--   status       Amazon's answer (200, 400 …). 429 = "slow down", the only answer that means it, on both APIs. 425 (Ads) =
--                the same report was asked for already; 5xx = trouble at Amazon; empty = no answer came
--   ms           how long the answer took, in milliseconds
--   rate_limit   the calls a second Amazon says this account may make for this operation, when its answer says so
--                (SP-API's x-amzn-RateLimit-Limit)
--   asked_by     'job:<name>' (a timer or a run by hand, as in job_runs) or 'route:<name>' (a page)
-- NEVER in a row: a key, a token, a web address, what was sent or what came back, a person's name or email.
--
-- KEPT 30 DAYS: the backend deletes older rows itself, about once a day (no timer and no setting needed).
--
-- RIGHTS, as 0002: row-level security ON, no access for anon / authenticated, only service_role (the backend).

create table if not exists sellora.amazon_calls (
  id           uuid        primary key default gen_random_uuid(),
  at           timestamptz not null default now(),
  api          text        not null check (api in ('Ads API', 'SP-API')),
  brand        text        not null check (brand in ('SP', 'CPC')),
  operation    text        not null,
  report_type  text,
  status       integer,
  ms           integer,
  rate_limit   numeric,
  asked_by     text
);
comment on table sellora.amazon_calls is 'One row per call the backend sent to Amazon (Ads API and SP-API), kept 30 days. status 429 = Amazon asked us to slow down; empty = no answer. No keys, no addresses, nothing of what was sent or answered.';
create index if not exists amazon_calls_at_idx on sellora.amazon_calls (at);

alter table sellora.amazon_calls enable row level security;
revoke all on sellora.amazon_calls from anon, authenticated;
grant select, insert, delete on sellora.amazon_calls to service_role;

notify pgrst, 'reload schema';

-- WHAT TO LOOK AT (read-only; run one at a time, by hand):
--   the newest calls:
-- select * from sellora.amazon_calls order by at desc limit 50;
--   the last 7 days: who makes the most calls, and who is told to slow down:
-- select api, brand, asked_by, operation, count(*) as calls, count(*) filter (where status = 429) as slow_down
--   from sellora.amazon_calls where at > now() - interval '7 days' group by 1, 2, 3, 4 order by slow_down desc, calls desc;
--   the hours Amazon said "slow down" most (India time):
-- select date_trunc('hour', at at time zone 'Asia/Kolkata') as hour, api, brand, count(*) as slow_down
--   from sellora.amazon_calls where status = 429 group by 1, 2, 3 order by slow_down desc limit 20;
--
-- To take it back out (the backend goes on without it): drop table sellora.amazon_calls;
