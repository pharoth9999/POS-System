# POS payment
**Date:** 2026-12-11 · **Author:** POS team (with Claude)

## What it does
The cashier selects Pay, picks the payment method (Cash or KHQR), chooses the currency (Dollar or Riel), and enters the amount received. The API still accepts Bank, which was removed from the POS on 2026-12-11.
The window has a light box with the total to pay (dollars, riel and the rate), tiles for the method and the currency
(`BaseChoiceTabs`), the amount with quick-amount buttons, and two ways to finish: **Save & print receipt** (prints at once)
and **Save without printing**. After printing, the "Sale complete" window stays open for another copy or paper size;
without printing it isn't shown.
Cash over the total shows the change in both currencies. When less than the total is received, the rest (total − received) can go on the
member's debt by itself, with a line saying how much (no checkbox); that needs a chosen member, otherwise both save buttons stay off.
The amount must be typed: 0 puts the whole sale on the member's debt.


## Sell screen on a phone or tablet
Below `xl` the products and the cart are two steps. Once something is added, a bar under the products shows the item count and total; it opens the cart (member, lines, totals, Pay), with "Back to products" above it. Paying or clearing the cart returns to the products.

## Cart quantities
A cart line can never go above what Shop C has available. Clicking a product card adds one unit. The card is disabled once the cart holds all available units.
A typed quantity above the limit is lowered with "Only {count} in stock." Text that isn't a quantity keeps the old
value. When the page loads (the cart outlives the page in Pinia), any line now above the stock is lowered with one message.
The rule is `capQuantity()` in `utils/quantity.ts`; the backend still rejects a sale over the stock (409) as the last guard.
Cards for products in the cart have a blue border and shadow. The **×** on the card removes that product from the cart.

## How it works
- `components/pos/PaymentModal.vue` is the dialog; `PosView.vue` opens it and checks out with the tender it emits (`submit(payments, print)`).
- The numbers come from `utils/paymentMath.ts` `tenderSummary()`: the total in the chosen currency (USD, or whole riel at the current rate),
  change, `remainingUsd` (what goes on debt), whether the amount is valid (USD: at most 2 decimals; KHR: whole riel), and the tender to send.
- One tender per sale: `{ method, currency, amount }`, or none when nothing was paid. The backend (`POST /sales`) recomputes everything and
  puts any shortfall on the member's debt (`creditAmount`); a walk-in buyer can't owe (400).
- KHQR starts at the exact total and can't go over it (no change for a transfer).
"Exact" inside the amount box fills the total.
- Quick amounts (`tenderQuickAmounts()`, cash only): 0 (all on the member's debt), then up to three round amounts above the total.
- Enter in the amount box is Save & print.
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
Columns: receipt (header "Receipt", no # since 2026-12-28), date, customer ("General" for a walk-in), cashier (since 2026-12-28: `cashierName`, the full name of the user who rang it up, from `GET /sales` and `GET /sales/:id`), total, paid, credit and a Paid / Credit / Voided pill
(same rule as the member page: voided first, then credit if `creditAmount > 0`). Clicking the receipt number (the row's arrow button was removed 2026-12-28) opens
the receipt in `components/dashboard/SaleDetailsModal.vue` (shared with the dashboard).
- Data: `saleService.list(query)` → `GET /sales` (`SalesQuery`: `page`, `limit`, `from`, `to`, `search`; `date` = one day still works).
  `from` / `to` are Cambodia calendar days, both included.
- Period filter (2026-12-28): the Dashboard's calendar `BaseSelect` (All dates + `DASHBOARD_PERIODS`: Today, Yesterday, Last week, Last month, Custom date range),
  ranges from `dashboardRange()` in `utils/dashboard.ts`. Custom dates shows From / To inputs; a start after the end shows
  `reports.invalidRange` and loads nothing. Default: Today (since 2026-12-31); an empty day says "No sales today yet."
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

## 2026-12-28: totals above Sales history
Four cards: Total sales, Paid, Credit, Transactions. They cover every sale matching the period and receipt search (all pages),
without voided sales, from `GET /sales/summary` (same filters as the list). Paid and Credit are the amounts at the time of
sale: later debt payments don't change them.

## 2026-12-28: product code on the receipt window
Each line in the receipt window shows the product code after the name ("name • code") (`productCode` from `GET /sales/:id`; the product's current code, not a snapshot). The printed receipt is unchanged.

## 2026-12-28: new sale details window
Title "Sale details": a light blue box (receipt, date, cashier, status), one card per line (name • code, price × quantity,
line total), the total, then the payments (change in green, money owed in amber) with **Close** and **Reprint**.
Reprint prints the same receipt as checkout on the paper size chosen in Settings; it is disabled for a voided sale.
A member's reprint shows the name without the level. No tax or subtotal rows: the shop has neither tax nor discounts.

## 2026-12-28: Sales history actions
Each row ends with an eye icon (opens Sale details) and a print icon (prints the receipt straight away; off for a voided sale). The mapping to a printable receipt is `utils/saleReceipt.ts`, shared with the window's Reprint.
