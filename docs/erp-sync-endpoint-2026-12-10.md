# ERP_SYNC — the endpoint Sellora reads FabriCrush Inventory with

Written 10 Dec 2026, in answer to Sellora's request of the same week. **For the Sellora team.** It replaces Sellora's
direct Firebase reads of the Inventory app's documents. Nothing here is live yet: this is the agreed shape, so both
sides can build. The test token is issued by hand (see "The token").

Everything below was read from `Pricing-API/InvSync.gs` (the script that writes these documents) and from the R-one
backend in `Backend/`. Where we checked the live systems, the date of the check is given.

## The short answer

**Your `?ids=` shape is right. We are taking it, with three changes and one extra call.**

1. `json` stays a **string**. That is literally how the Inventory app stores each document, so we hand it over
   untouched and you `JSON.parse` it. No re-shaping, no risk of us changing a number on the way.
2. One call carries **at most 50 ids and at most 8 MB** of `json`. A chunk can be ~700 KB, so 50 full chunks would be
   35 MB — more than is sensible in one answer. Anything we leave out for size comes back to you **by name**, in
   `notDone`, and you ask again for just those. The id list is the cursor; there are no page tokens.
3. The token goes in the `Authorization: Bearer` header, as you asked — **not** in the query string. It is a token of
   your own. It is not our shared API key and it opens nothing else on this server.

The extra call is **`/erp-sync/list`**: every document that exists in one set, with its update time and size, and no
payload. That is the cheapest possible "what changed" — see "Changed since".

## Where it lives

| | Address |
|---|---|
| TEST (built from `dev`, no timed jobs) | `https://erp.ridhiblockprint.info/test-backend/erp-sync/…` |
| LIVE (built from `main`) | `https://erp.ridhiblockprint.info/erp-sync/…` |

Both are the R-one backend on our own server (Node + TypeScript on a DigitalOcean Droplet in Bangalore). Server to
server only: there is no browser CORS for these two paths, so call them from your backend, never from a page.

Send `Accept-Encoding: gzip`. We gzip any answer over 2 KB, and these answers compress very well.

## What you may ask for

These are all the documents the Inventory app writes that are open to you. `<B>` is `SP` (Ridhi) or `CPC`.
`<i>` counts from 0.

| Id | What it holds |
|---|---|
| `idx/ord_<B>` | the orders summary: `{ months: { "2026-12": 1234, … }, cols, at }` — **no `n`**; the month list is the point |
| `idx/ord_<B>_<yyyy-MM>` | that month's index: `{ n, count, at, cols, brand, month }` — `n` = how many chunks |
| `ord/<B>_<yyyy-MM>_<i>` | one chunk of order lines |
| `idx/cat_<B>` | `{ n, count, at, cols, brand, fnErr }` |
| `cat/<B>_<i>` | one chunk of catalogue rows |
| `catedit/<B>` | the hand edits from the app: `{ "<sku>": { field: value } }` — **not a chunked set** |
| `idx/inv_<B>` | `{ n, count, at, cols, brand, months, fbaSkus, pages, awdErr, ordersAt, checkedInTrimmed }` |
| `inv/<B>_<i>` | one chunk of stock rows |
| `idx/ship_<B>`, `ship/<B>_<i>` | inbound shipments. You did not ask for these; say the word and they are yours |

Nothing else is readable. `meta/*`, `work/*`, `users/*` and `config/*` are refused by name — `config` holds API keys.

**Three things that will bite you if we do not say them.**

- **`cols` is the column list, and it moves.** A stock row's monthly "Rec." columns change as the months roll
  (`Nov '26 Rec.`, `Dec '26 Rec.`, …), so the position of everything after them moves too. Read `cols` from the index
  and look columns up by name. Never by fixed position. The order columns are fixed:
  `Order ID, Purchase Date/Time, Date, SKU, ASIN, Units, Revenue, Order Status, Sales Channel, MCF`.
- **`catedit/<B>` must be laid on top of `cat/<B>_<i>`.** The catalogue chunks do **not** contain the hand-typed
  values from the app; the app writes those to `catedit` and the Inventory screens merge them when they read. A field
  in `catedit` wins. If you read `cat` alone, your colours, sizes, parent ASINs and images will be out of date.
- **Read the index first, then the chunks it names.** The writer saves the chunks and then the index, so an index is
  only written once its chunks are in. If a chunk the index named comes back in `missing`, a rebuild has just cut that
  set shorter: re-read the index and start that set again. Do not treat it as an error.

**How often it is worth asking.** The Inventory app rebuilds on its own clock (Asia/Kolkata): orders every 6 hours,
shipments + stock at 00, 03, 06, 09, 12, 15, 18, 21, the catalogue at 06:00. Polling faster than that buys you
nothing. One cycle an hour is already generous.

## The request

```
GET /erp-sync/docs?ids=idx/ord_SP,idx/ord_SP_2026-12,ord/SP_2026-12_0
Authorization: Bearer <ERP_SYNC_TOKEN>
Accept-Encoding: gzip
```

| Parameter | |
|---|---|
| `ids` | required. Comma-separated, 1 to 50. Each must match `^(idx\|ord\|cat\|catedit\|inv\|ship)/[A-Za-z0-9_.\-]{1,120}$` |
| `since` | optional. Milliseconds since 1970, or an ISO time. See "Changed since" |

```
GET /erp-sync/list?set=ord&brand=SP
Authorization: Bearer <ERP_SYNC_TOKEN>
```

| Parameter | |
|---|---|
| `set` | required. `ord`, `cat`, `inv` or `ship` |
| `brand` | required. `SP` or `CPC` |

One bad id and **nothing is read**: you get `ok: false` and a sentence naming the id. We would rather refuse the whole
call than quietly answer two thirds of it.

## The answer

Always JSON. `ok: true` or `ok: false` with `error`, the same shape as every other R-one route.

```json
{
  "ok": true,
  "at": "2026-12-10T08:16:56.510Z",
  "docs": [
    { "coll": "idx", "id": "ord_SP",       "json": "{\"months\":{\"2026-12\":1234}}", "at": 1796283176510, "updateTime": "2026-12-10T05:32:11.004Z", "bytes": 412 },
    { "coll": "ord", "id": "SP_2026-12_0", "json": "[[\"112-…\",\"2026-12-01T…\"]]",   "at": 1796283176510, "updateTime": "2026-12-10T05:32:10.880Z", "bytes": 690112 }
  ],
  "missing": ["ord/SP_2026-12_9"],
  "unchanged": [{ "coll": "cat", "id": "SP_0", "updateTime": "2026-12-09T00:31:02.117Z" }],
  "notDone": ["inv/SP_3"],
  "more": true
}
```

| Field | |
|---|---|
| `at` (top level) | when we answered |
| `docs[].json` | the document's `json` field, character for character as the Inventory app wrote it. A JSON **array** of rows for `ord`, `cat`, `inv`, `ship`; a JSON **object** for `idx` and `catedit` |
| `docs[].at` | the app's own save stamp, milliseconds since 1970. Written on every save |
| `docs[].updateTime` | the store's update time for that version, ISO 8601 UTC. Same event as `at`; use whichever suits you |
| `docs[].bytes` | the length of `json`, so you can plan the next call |
| `missing` | asked for, does not exist. A chunk past `n`, or a month with no orders. **Not an error** |
| `unchanged` | left out because of `since`. The update time is still given |
| `notDone` | exists, but left out because the answer was full. Ask again for exactly these |
| `more` | `true` when `notDone` is not empty |

Every id you send comes back in exactly one of `docs`, `missing`, `unchanged` or `notDone`. If it does not, treat the
answer as broken and tell us.

`/erp-sync/list` answers:

```json
{ "ok": true, "set": "ord", "brand": "SP",
  "index": { "id": "ord_SP", "updateTime": "2026-12-10T05:32:11.004Z" },
  "docs": [ { "id": "SP_2026-12_0", "bytes": 690112, "updateTime": "2026-12-10T05:32:10.880Z" } ] }
```

For `ord` the list is built from the months in `idx/ord_<B>` and each month's own index; for `cat`, `inv` and `ship`
from `n` in `idx/<set>_<B>`. It is a few kilobytes and it never carries a payload.

## Errors, and never a half answer

| Status | When |
|---|---|
| `200` + `ok: true` | normal, including when `missing` or `notDone` is filled |
| `200` + `ok: false` | a bad request: no `ids`, too many, a bad id, an unknown `set` |
| `401` | no token, or the wrong one |
| `429` + `Retry-After: 60` | over the speed limit |
| `200` + `ok: false` | we could not read the store. The message is plain; the full text stays in our log under a reference |

A document is either **whole** in `docs` or **named** in `missing` / `notDone`. We never cut a document, and we never
dress a partial read up as a complete one: if the store fails on any one of the ids you asked for, the whole call
answers `ok: false` and you retry. Our front door waits 60 seconds; we aim to answer inside 10, and we give the store
15 seconds with one retry on a 5xx or a "slow down".

## Paging and size

There are no page tokens. Your own index-driven loop already knows the ids, and that list is the cursor.

- **50 ids** a call.
- **8 MB** of `json` a call. We add documents in the order you asked for them and stop when the next one would cross
  the cap; the rest come back in `notDone`. A single document is always sent whole, even if it alone is over the cap.
- **A chunk is cut at 700,000 characters** by the writer (`INV.docBytes`), and the writer refuses outright to save a
  document over 1,040,000 characters. So no document you can ask for is bigger than that, and ~700 KB is the figure to
  plan with — your estimate was right.
- Rule of thumb: **ten chunks a call**. That is well inside both caps and compresses to a megabyte or two on the wire.

## Changed since

Two ways. Use the first; the second is a convenience.

**1. The manifest (recommended).** Call `/erp-sync/list` for a set, compare each `updateTime` with what you hold, then
ask `/erp-sync/docs` for only the ids that moved. This is exactly your "skip months whose index did not change", but
you no longer have to guess from the index alone: you see every chunk's own update time and size. One small call per
set per cycle.

**2. `since` on `/erp-sync/docs`.** Send `since=<ms or ISO>` and any document you asked for whose `updateTime` is not
newer than that goes to `unchanged` with its update time, and its body is left out. This saves the wire, not our read
of the store, so it is the lazy option rather than the cheap one — but it is one call instead of two.

We are not offering `ETag` / `If-None-Match`. One call fetches many documents, and a single etag for a mixed bag is
more confusing than useful. Say so if you would rather have per-document etags and we will look again.

## Speed limits

| Limit | Value | Setting |
|---|---|---|
| Your token | 60 requests a minute | `ERP_SYNC_PER_MIN` |
| At a time | 2 requests | `ERP_SYNC_AT_ONCE` |
| Our whole front door, per address | 1,200 requests a minute | `RATE_PER_MIN_IP` |

Over the limit is a `429` with `Retry-After: 60`. A full cycle should be a handful of calls, so 60 a minute leaves
plenty of room; tell us if your sync needs more and we will raise it rather than have you back off.

## A first full load

Per brand, in this order:

1. `/erp-sync/docs?ids=idx/cat_SP,catedit/SP,idx/inv_SP,idx/ord_SP`
2. the catalogue: `cat/SP_0` … `cat/SP_<n-1>`, ten ids a call
3. the stock: `inv/SP_0` … `inv/SP_<n-1>`
4. for each month in `idx/ord_SP.months`, newest first: `idx/ord_SP_<yyyy-MM>`, then its `ord/SP_<yyyy-MM>_<i>`

After that, one `/erp-sync/list` per set per cycle, and fetch only what moved.

## The token

```
ERP_SYNC_TOKEN = <<TEST TOKEN — ISSUED BY HAND, SENT SEPARATELY>>
```

- **It is not in this file and it will never be.** Umesh / Ravi make it and send it to you out of band. Nobody else
  mints it, and no agent or script generates one.
- **Separate tokens for TEST and LIVE.** The TEST one is for `…/test-backend/…` only.
- It is revocable on our side in one setting, with no deploy.
- It opens these two read paths and nothing else. It is **not** our shared API key.

**You will not be given a database login.** That is a standing rule here, not a judgement about Sellora: outsiders get
endpoints. It is the same line we held for the Creator Setu product feed, which got an endpoint over a restricted view
and no credentials. Your Firebase access to the Inventory project should be dropped once this endpoint is live.

## Why an endpoint and not our database (and what we found)

Checked on 10 Dec 2026, against the live ERP database:

- These documents live **only** in the Inventory app's own Firebase project, `fabricrush-inventory`. That app was
  deliberately left Firebase-only on 24 Nov.
- Our Supabase copy of Firestore (`core.fs_docs`) holds 693 documents for the ERP project `price-research-48ff3`,
  current to that morning, and **none at all** for `fabricrush-inventory`. The double-write that fills it is not wired
  into the Inventory writer.
- The read rules agree: `core.fs_can` has no rule for `idx`, `ord`, `cat`, `catedit` or `inv`, so a read through
  `core.fs_get` returns nothing **even for the owner's own login**.

So there is nothing to point you at in Supabase today, and we are not going to build a copy of this data just to serve
it. `ERP_SYNC` reads the Inventory project's store directly, server to server, with a service account of its own that
can only read. Nothing is written anywhere by this endpoint.

**This is a contract, not a window.** When the Inventory data does move off Firebase — it will, everything else has —
the request and the answer above do not change. Only our side of the endpoint changes, and you will not have to be
told.

## Cost

About **₹5 a month** at one cycle an hour: a cycle reads on the order of 60–80 documents, which is roughly 60,000
store reads a month. No new always-on service (it is a path on a server we already run), no extra Supabase load, and
the traffic sits inside the Droplet's included transfer. Anything beyond that is the owner's call and is not being
spent without a yes.

## What we need from you

1. **Which brands** — `SP` only, or `CPC` as well?
2. **How often** you will run a cycle, so we set the speed limit once instead of twice.
3. **The addresses you will call from**, if you would like us to answer only those.
4. Do you want `ship/<B>_<i>` too?
5. Where to send the TEST token.

## What is left on our side

Not built yet. In order:

1. A read-only service account in the `fabricrush-inventory` project, and its key in the server's secrets
   (`ERP_SYNC_SA_KEY`). By hand, by Umesh / Ravi — no token or key is generated by anyone else.
2. `Backend/src/erp-sync/` — the two paths, mounted in `Backend/src/lib/http-server.ts` beside the ERP door, with
   their own token check and their own speed limit from `Backend/src/lib/guard.ts`. The id guard, the caps, the
   `since` filter and the manifest builder are pure functions with their own tests, so the tests need no credentials.
3. `ERP_SYNC_TOKEN`, `ERP_SYNC_PER_MIN`, `ERP_SYNC_AT_ONCE` in `.env.example` and in both server environments.
4. Deploy to TEST from `dev` first, token to Sellora, then LIVE with approval.

No front-door change is needed: nginx already sends every path to the backend, and `/test-backend/…` to the test one.
