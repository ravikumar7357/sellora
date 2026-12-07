-- 0005 — AI_CALLS: two more columns, so the AI log keeps everything the Apps Script "AI log" tab keeps
-- (backend/src/core/db/ai-calls.ts, used by ✨ ai:ask in batch 7c). Part of batch 7c (Vansh).
--
-- Run it AFTER 0001–0004, in the Supabase SQL editor (or `psql -f`). Safe to run twice: "if not exists"; it only adds
-- two empty columns and changes no row that exists.
--
--   who                 who asked, as the sheet's "who" column: 'page (SP SKU-1)', 'learn style', …
--   cache_write_tokens  tokens written to Claude's prompt cache (cache_creation_input_tokens), priced at 1.25× input.
--                       The existing cache_tokens column keeps the tokens READ from the cache.
--
-- Rights do not change: RLS stays on, only service_role (the backend) reads and writes; anon and authenticated have none
-- (0002 set them for the whole table, and new columns follow the table's rights).

alter table sellora.ai_calls add column if not exists who text;
alter table sellora.ai_calls add column if not exists cache_write_tokens integer;

comment on column sellora.ai_calls.who is 'Who asked, as the "AI log" tab: page (<brand> <sku>), learn style, …';
comment on column sellora.ai_calls.cache_write_tokens is 'Tokens written to the prompt cache (cache_creation_input_tokens); cache_tokens = tokens read from it.';
