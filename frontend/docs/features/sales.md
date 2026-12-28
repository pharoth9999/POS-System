# POS payment
**Date:** 2026-12-11 · **Author:** POS team (with Claude)

## What it does
The cashier selects Pay, picks the payment method (Cash or KHQR), chooses the currency (Dollar or Riel), and enters the amount received. The API still accepts Bank, which was removed from the POS on 2026-12-11.
The payment method and currency use rectangular icon tiles. A stronger border and soft gray background indicate the active choice. The white checkout dialog groups both currencies under the total and change, with the rate beside **Complete sale** at the bottom.
Cash over the total shows the change in both currencies. When less than the total is received, the rest (total − received) can go on the
member's debt by itself, with a line saying how much (no checkbox); that needs a chosen member, otherwise Complete sale stays off.
The amount must be typed: 0 puts the whole sale on the member's debt.


## Cart quantities
A cart line can never go above what Shop C has available. Clicking a product card adds one unit. The card is disabled once the cart holds all available units.
A typed quantity above the limit is lowered with "Only {count} in stock." Text that isn't a quantity keeps the old
value. When the page loads (the cart outlives the page in Pinia), any line now above the stock is lowered with one message.
The rule is `capQuantity()` in `utils/quantity.ts`; the backend still rejects a sale over the stock (409) as the last guard.
Cards for products in the cart have a blue border and shadow. The **×** on the card removes that product from the cart.

## How it works
- `components/pos/PaymentModal.vue` is the dialog; `PosView.vue` opens it and checks out with the tender it emits (`submit(payments)`).
- The numbers come from `utils/paymentMath.ts` `tenderSummary()`: the total in the chosen currency (USD, or whole riel at the current rate),
  change, `remainingUsd` (what goes on debt), whether the amount is valid (USD: at most 2 decimals; KHR: whole riel), and the tender to send.
- One tender per sale: `{ method, currency, amount }`, or none when nothing was paid. The backend (`POST /sales`) recomputes everything and
  puts any shortfall on the member's debt (`creditAmount`); a walk-in buyer can't owe (400).
- KHQR starts at the exact total and can't go over it (no change for a transfer). "Exact" fills the total for cash too.
- Changing the currency clears the amount. An empty amount blocks the sale, so an untouched dialog never puts a sale on debt by accident.

## Limits
- One method and currency per sale (no split cash + KHQR). The backend accepts several tenders if that's needed later.
- The riel total is rounded to whole riel. The backend's `khr_rounding_step` setting isn't sent to the screen; it defaults to 1 riel, which
  matches. If a bigger step is set, the screen's riel total could be a little off and the backend may report a tiny shortfall.

## How to test
`npm test`: `components/pos/__tests__/PaymentModal.spec.ts` (cash change, KHQR in riel at the exact total, no over-payment by KHQR/bank,
debt needs a member, total − received on debt, all on debt) and `utils/__tests__/paymentMath.spec.ts`. By hand: sell to a member, pay $100
of $163 in cash (the dialog says $63 goes on debt), complete it, and check the member's debt went up by $63.

## Sales history (cashier and admin)
**Date:** 2026-12-27

Cashier sidebar → **Sales history** (`/pos/sales`, `views/SalesHistoryView.vue`): every sale, newest first, 20 per page.
Since 2026-12-28 the admin sidebar has it too, under Dashboard (`/sales`, route `salesHistory`, same view, `history` icon).
Columns: receipt #, date, customer ("General" for a walk-in), total, paid, credit and a Paid / Credit / Voided pill
(same rule as the member page: voided first, then credit if `creditAmount > 0`). Clicking the receipt # or the arrow opens
the receipt in `components/dashboard/SaleDetailsModal.vue` (shared with the dashboard).
- Data: `saleService.list(query)` → `GET /sales` (`SalesQuery`: `page`, `limit`, `from`, `to`, `search`; `date` = one day still works).
  `from` / `to` are Cambodia calendar days, both included.
- Period filter (2026-12-28): the Dashboard's calendar `BaseSelect` (All dates + `DASHBOARD_PERIODS`: Today, Yesterday, Last week, Last month, Custom date range),
  ranges from `dashboardRange()` in `utils/dashboard.ts`. Custom dates shows From / To inputs; a start after the end shows
  `reports.invalidRange` and loads nothing. Default: All dates.
- The search box matches a receipt number **exactly** (the backend does an equality check), not a partial one.
- Not filtered by cashier or shop: the backend list has no location filter, so it shows all sales.
- Read only: voiding stays admin-only on the API and isn't on this page.

Tests: `views/__tests__/SalesHistoryView.spec.ts`.


## 2026-12-28: Sales history custom dates use a wheel picker
- With **Custom date range**, From and To are no longer the browser's date boxes. Each shows the date as "28 Dec 2026";
  a click opens a window in the middle of the screen with three iPhone-style wheels (day, month, year).
- Scroll a wheel, click a row or use the arrow keys; the row in the light blue band is the choice. **Done** saves it, **Cancel** or ✕ keeps the old date.
- The day wheel follows the month (28–31 days). Dates after today become today.
- The day and month wheels have no end: after 31 comes 1, after Dec comes Jan, like the iPhone. The year wheel stops at its first and last year.
- Component: `components/base/WheelDatePicker.vue` (+ `WheelColumn.vue`).
