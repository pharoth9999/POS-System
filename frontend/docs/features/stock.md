# Stock

## Screens

- `/stock` reads active locations, products, balances, stock status and update times from the backend. The table lists only the products the selected location holds (`stockService.allProducts()` sends `stocked=true`: they have a stock row there, even at 0, inactive ones included), the same products its card counts. It supports product/SKU search, category filtering, and low-stock states at each location.
- Each location card shows the location's own name (`locations.name`, e.g. ឃ្លាំងពូជា), a blue number with every unit on hand there (e.g. 6,240), and "Products: 248": the products carried there (they have a stock row, even at 0). A product never stocked at a location isn't counted. The numbers come from one request, `stockService.summary()` (`GET /stock/summary`, counted in SQL), on load and after each stock in or out. The big number adds up different units of measure (pieces, boxes), so it's a rough size.
- Stock-in and stock-out controls are available only at WH_A (ឃ្លាំងពូជា); the other locations are view-only. Stock in opens as a drawer from the right (`BaseModal placement="right"`, like Add user) with Cancel / Save stuck to its bottom; each product line puts the product on its own row, then quantity and unit cost. Its product list is every active product (`allProducts(locationId, { isActive: true })`), not only those the location already holds, so a product's first stock can be added. Stock in posts purchase or adjustment entries with one or more product lines. Purchases use an active supplier and unit cost; adjustments require a reason. A purchase has a tickbox, ticked by default, "Update each product's cost to this price" (sent as `updateCost`): the backend then sets the product's Cost to the line's unit cost and records it in the price history, and a toast says how many costs changed. Each line's product dropdown starts with "+ Create product": it opens the Add product drawer (`ProductEditorModal`, the same one as the Products page, stacked over Stock in; categories and units load on first use), and the saved product is added to the list and chosen on that line with its cost. A line whose cost is at or above the product's sell price shows an amber warning (`moneyAtLeast()` in `utils/money.ts`) but can still be saved.
- The page follows the products page (since 2026-12-28): one white card; a top row with the count text ("ឃ្លាំងពូជា • 2 products") on the left and History / Stock in on the right, with a line under it; the location cards; a toolbar with the search on the left and the category, supplier and stock-status filters on the right; then the table in its own rounded `slate-300` box. Columns: photo + name with the SKU under it, category,  unit, **supplier** (name over code, from the backend's `lastSupplier`: who it was last bought from at this location; "—" when it only came in by adjustment; shown only at WH_A, the one location that buys from suppliers, together with the supplier filter, which is cleared on leaving WH_A), cost, sell price, stock (with "available" when some is held), last update, a `StockStatusBadge` and a ⋮ menu with Stock out (WH_A only). Clicking a photo opens it full screen (`BaseImageViewer`). Filtering and paging run on the page, over the products the location holds; the supplier filter lists the suppliers that appear in the table (inactive ones too).
- **History** (a button with the clock-arrow `history` icon, next to Stock in, at every location) opens `/stock/history` (`StockHistoryView`, route `stockHistory`, `meta.nav: 'stock'` so the Stock sidebar item stays active). It lists one row per stock in (a purchase or an adjustment), newest first: date and time, a Purchase / Adjustment pill, supplier name or the adjustment reason, "4 products" with the first names ("Baby Fan, Gas stove, Blender +1 more"), total cost, and who recorded it ("System" when nobody). The date or the product count opens a centred window (`stockService.inHistoryEntry(id)`, `GET /stock/in-history/:id`) with every product line: product, +quantity with the unit, unit cost and line total, and the stock in's total cost at the bottom. Search (a stock in matches when any of its products does), type and supplier filters and paging all run on the backend (`stockService.inHistory()`, `GET /stock/in-history`), back on page 1 when a filter changes. Each row also has an eye (same window) and a trash: after a confirmation it calls `DELETE /stock/in-history/:id`, which takes the quantities back out of stock; a 409 (some already used) is explained in the window. "← Back to stock" returns to `/stock`.
- **POS → Stock** (`/pos/stock`, route `posStock`, sidebar item after Sell) is the same `StockView`, view only: `readonly` is true when the route name is `posStock`. It opens on Shop C, any location's card can be picked, and it hides Stock in, Stock out (the ⋮ column), History, the Cost and Supplier columns and the supplier filter. It never calls `supplierService` (GET /suppliers is ADMIN only); everything it reads (`/locations`, `/stock`, `/stock/products`, `/stock/summary`) is open to the cashier. Admins opening the POS get the same view-only page; they change stock in the back office.
- Stock out posts a product, quantity, reason and optional note. The backend rejects requests above the available balance, including stock held for transfers.

## Data

The page uses `locationService`, `stockService`, and `supplierService` to read live data. Stock changes use `POST /stock/in` and `POST /stock/out`; the stock-in purchase form lists active suppliers as "code · name" (`supplierService.active()`); suppliers are managed on Catalog → Suppliers (see `suppliers.md`).
Threshold changes and later stock changes refresh the alert state; recovery above the threshold clears it.

## UI and locale

Views reuse `BaseTable`, `BasePagination`, `BaseSearchInput`, `BaseSelect`, `BaseInput`, `BaseModal`, `BaseButton`, `formatMoney`, `formatDate`, and the quantity utilities. User-facing labels are in both `src/locales/en.json` and `src/locales/km.json`.

## 2026-12-29: location buttons instead of cards
The three location cards (and their photos) are now compact buttons: name + units on hand, the selected one filled blue.
History and Stock in sit on the right of the same row. The "location • N products" line and each card's product count were removed.
Same on the cashier Stock page (buttons only).

## 2026-12-29: low-stock banner
Under the location buttons, an amber banner counts the products at the selected location that are Low or Out (the backend's
`stockStatus`, so the global threshold in Settings). It ignores the table filters and is hidden when the count is zero.

## 2026-12-29: stock out is an icon
The row's ⋮ menu (Stock A) held only Stock out, so it is now one icon button (outlined cube with a minus badge at its top right, tooltip "Stock out").
Clicking it lists only those products (and clears the other filters); clicking again shows all. It turns off when you pick a
status or another location.

## 2026-12-29: stock out starts empty
Quantity is empty with a placeholder and Reason shows "Select a reason…" (now required). Save stays off until both are filled.
When the reason is Other, Note is required (red *, Save stays off; the backend answers 400 without it).

## 2026-12-29: stock in line order
Each purchase line reads Product, Unit cost (with a placeholder), Quantity.
