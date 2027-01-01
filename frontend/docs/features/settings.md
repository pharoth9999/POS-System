# Settings

The Settings page lets an admin edit the global low-stock threshold. It loads the saved value from `GET /settings/low-stock-threshold` and saves a non-negative decimal string (up to three fractional digits) with `PATCH /settings/low-stock-threshold`. The default is 10 when no value has been saved.

The existing password change form remains available on the same page. Labels and feedback are localized in Khmer and English.

## Exchange rate

In the back office **Settings**, enter the number of riel per US dollar and select **Set rate**. The cashier screen has no Settings page (removed 2027-01-01); cashiers change the rate with the pencil on the rate in the top bar. The shared `ExchangeRateCard` uses `khrRate` to validate the input and `exchangeRateService.set()` to save it. The Sell page fetches the saved rate when opened.

Tests: `components/settings/__tests__/ExchangeRateCard.spec.ts`.

The cashier cart shows the rate between **Subtotal** and **Total**, and shows the approximate riel equivalent under the dollar total. Its pencil button opens the same manual form. Saving updates both the cart preview and checkout without leaving the sale or clearing the cart.
