# Settings

The Settings page lets an admin edit the global low-stock threshold. It loads the saved value from `GET /settings/low-stock-threshold` and saves a non-negative decimal string (up to three fractional digits) with `PATCH /settings/low-stock-threshold`. The default is 10 when no value has been saved.

The existing password change form remains available on the same page. Labels and feedback are localized in Khmer and English.

## Exchange rate (2026-12-11)
`components/settings/ExchangeRateCard.vue`, first on the page: the USD→KHR rate sales use now ("1 $ = 4,073 ៛"), a pill saying where it came from
(National Bank of Cambodia, or Set by hand) and since when. **Update now from NBC** calls `exchangeRateService.syncNbc()` and shows the result
("Rate updated to …" or "Already the latest NBC rate"); a 502 says the NBC rate couldn't be reached and the current rate stays. The backend also
updates it by itself every working day (see `backend/docs/features/exchange-rates.md`). The POS payment dialog reads the same rate.
Under it, **Set rate** (2026-12-12) lets the admin type the rate by hand (e.g. 4071 when NBC's website is ahead of the feed): `khrRate` in
`utils/validators.ts` allows 1,000–10,000 ៛ with up to 4 decimals, `exchangeRateService.set(rate)` saves it as source `MANUAL` ("Set by hand"),
and it stays until NBC publishes a different figure.
Tests: `components/settings/__tests__/ExchangeRateCard.spec.ts`.

