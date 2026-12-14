# Exchange rate (USD → KHR) from the National Bank of Cambodia
**Date:** 2026-12-11 · **Author:** POS team (with Claude)

## What it does
Sales convert between dollars and riel with the National Bank of Cambodia's (NBC) official USD→KHR rate, used **exactly** (no rounding).
The rate updates itself: at start-up and at 08:30 and 17:30 Phnom Penh time. An admin can also fetch it at once (Settings → Update now).

## How it works
- `NbcRateService` (`modules/settings/nbc-rate.service.ts`) fetches `NBC_RATE_URL`, by default Frankfurter's free NBC provider
  (`https://api.frankfurter.dev/v2/rates?base=USD&quotes=KHR&providers=nbc`, no key). NBC itself has no public API; Frankfurter republishes its daily table.
- `parseNbcRate()` takes the newest `USD → KHR` row and checks it is a number between 1,000 and 10,000; anything else is a 502 and nothing is saved.
- `sync()` appends an `exchange_rates` row **only when NBC publishes a new figure** (it differs from the current rate and from the last NBC row): `source = NBC`, `rate = source_rate =` the published rate, `effective_from = now`,
  `created_by` = the admin who pressed Update now, or for the schedule `UsersService.systemActorId()` (the oldest active admin). One sync at a time.
- A failed fetch (NBC down, timeout after 10 s, odd answer) logs a warning and keeps the last rate. NBC publishes on working days only, so the
  Friday rate stays over the weekend.
- `GET /api/exchange-rates/current` (admin, cashier) now returns `{ rate, source, sourceRate, effectiveFrom }`.
  `POST /api/exchange-rates/sync-nbc` (admin) returns `{ status: saved | unchanged, nbcDate, current }`, 502 when NBC can't be read.
- `POST /api/exchange-rates` (admin; Settings → **Set rate**) saves a rate typed by hand, source `MANUAL`. It stays until NBC publishes a figure it
  hasn't published before: a sync that still sees the old NBC figure (Frankfurter often runs a day behind NBC's website) is `unchanged` and keeps it.
- Each sale keeps the rate it used (`exchange_rate_id`, `rate`), so old receipts don't change.

## Settings
- `NBC_RATE_SYNC` (default `true`): `false` turns the automatic update off (offline shops, tests). Update now still works.
- `NBC_RATE_URL`: another source with the same JSON shape. Off automatically under `NODE_ENV=test`; e2e sets `NBC_RATE_SYNC=false`.

## Limits
- Depends on Frankfurter staying up and keeping its v2 format. If it changes, the rate just stops updating (warnings in the log) and the admin can set it by hand.
- `rate` keeps at most 4 decimals (the column's scale); NBC's dollar rate is a whole number of riel.

## How to test
`npm test` (`nbc-rate.service.spec.ts`: parsing, newest day, bad answers) and `npm run test:e2e` (`test/exchange-rates.e2e-spec.ts`, fetch stubbed:
admin only, saved once then unchanged, the cashier reads the same rate, 502 keeps the rate, a hand-set rate survives a sync with the old NBC figure
and is replaced by a new one). By hand: start the backend and check the log line
`USD→KHR set to NBC …`, or Settings → Update now.
