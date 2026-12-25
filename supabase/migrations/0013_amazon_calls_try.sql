-- 0013 — AMAZON CALLS: WHICH TRY (Vansh, 25 Dec 2026): one more column in sellora.amazon_calls (0022), for the SP-API calls, which
-- are recorded from now on too (backend/src/core/amazon/client.ts).
--
--   try_no   1 = the first time the call was sent, 2 = asked again after Amazon said "slow down", 3 …
--            Empty for the Amazon Ads calls (they are not counted this way).
--
-- Run it AFTER 0022 (its number is lower only because each person has their own numbers), in the Supabase SQL editor. If 0022
-- is not run yet it stops with "relation sellora.amazon_calls does not exist" and changes nothing. Safe to run twice: the
-- column is added only if it is not there. No row changes. Rights stay as 0022 set them. Until it is run the SP-API calls are
-- recorded without the try number, and everything else works as before.

alter table sellora.amazon_calls add column if not exists try_no integer;
comment on column sellora.amazon_calls.try_no is 'SP-API: 1 = the first try, 2 = asked again after "slow down" (429) … Empty for the Ads API.';

notify pgrst, 'reload schema';

-- WHAT TO LOOK AT (read-only, by hand): the last 7 days, the SP-API calls that had to be asked again:
-- select brand, asked_by, operation, count(*) as asked_again, max(try_no) as most_tries
--   from sellora.amazon_calls where api = 'SP-API' and try_no > 1 and at > now() - interval '7 days' group by 1, 2, 3 order by asked_again desc;
--
-- To take it back out (the backend goes on without it): alter table sellora.amazon_calls drop column if exists try_no;
