-- 0014 — AMAZON CALLS: THE WAIT (Vansh, 25 Dec 2026): one more column in sellora.amazon_calls (0022), for the SP-API calls
-- (backend/src/core/amazon/gateway.ts; the setting AMAZON_LIMITER = off | measure | on, not set = measure).
--
--   wait_ms   measure: how long the call WOULD have waited for its turn (nothing waited). A job that sends its calls one after
--             the other would be slowed down by its own waits, so for a job the sum of these is too high.
--             on: how long it really waited before it was sent ("ms" is only Amazon's own time, without this wait).
--             0 = no wait. 60000 or more = the longest wait was over and it was (or would have been) sent anyway.
--             Empty = the limiter was off, or an Amazon Ads call (they do not pass it).
--
-- Run it AFTER 0022 and 0013 (their order does not matter to the backend), in the Supabase SQL editor. If 0022 is not run yet
-- it stops with "relation sellora.amazon_calls does not exist" and changes nothing. Safe to run twice: the column is added
-- only if it is not there. No row changes. Rights stay as 0022 set them. Until it is run the calls are recorded without the
-- wait, and everything else works as before.

alter table sellora.amazon_calls add column if not exists wait_ms integer;
comment on column sellora.amazon_calls.wait_ms is 'SP-API: ms the limiter made the call wait (AMAZON_LIMITER=on) or would have (measure). 60000 or more = sent anyway. Empty = off, or the Ads API.';

notify pgrst, 'reload schema';

-- WHAT TO LOOK AT (read-only, by hand): the last 7 days, who would wait and for what:
-- select brand, asked_by, operation, count(*) as calls, count(*) filter (where wait_ms > 0) as would_wait,
--   round(avg(wait_ms) filter (where wait_ms > 0)) as average_ms, max(wait_ms) as longest_ms,
--   count(*) filter (where wait_ms >= 60000) as sent_anyway, count(*) filter (where status = 429) as slow_down
--   from sellora.amazon_calls where api = 'SP-API' and at > now() - interval '7 days' group by 1, 2, 3 order by would_wait desc, calls desc;
--
-- To take it back out (the backend goes on without it): alter table sellora.amazon_calls drop column if exists wait_ms;
