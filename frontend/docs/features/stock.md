# Stock

## Screens

- `/stock` reads active locations, products, balances, stock status and update times from the backend. The table lists only the products the selected location holds (`stockService.allProducts()` sends `stocked=true`: they have a stock row there, even at 0, inactive ones included), the same products its card counts. It supports product/SKU search, category filtering, and low-stock states at each location.
- Each location card shows the location's own name (`locations.name`, e.g. ឃ្លាំងពូជា), a blue number with every unit on hand there (e.g. 6,240), and "Products: 248": the products carried there (they have a stock row, even at 0). A product never stocked at a location isn't counted. The numbers come from one request, `stockService.summary()` (`GET /stock/summary`, counted in SQL), on load and after each stock in or out. The big number adds up different units of measure (pieces, boxes), so it's a rough size.
- Stock-in and stock-out controls are available only at WH_A (ឃ្លាំងពូជា); the other locations are view-only. Stock in opens as a drawer from the right (`BaseModal placement="right"`, like Add user) with Cancel / Save stuck to its bottom; each product line puts the product on its own row, then quantity and unit cost. Its product list is every active product (`allProducts(locationId, { isActive: true })`), not only those the location already holds, so a product's first stock can be added. Stock in posts purchase or adjustment entries with one or more product lines. Purchases use an active supplier and unit cost; adjustments require a reason.
- The table follows the products page: count text ("ឃ្លាំងពូជា • 2 products"), search, category and stock-status filters, then photo + name + category, SKU, unit, cost, sell price, stock (with "available" when some is held), last update, a `StockStatusBadge` and a ⋮ menu with Stock out (WH_A only). Clicking a photo opens it full screen (`BaseImageViewer`). Filtering and paging run on the page, over the products the location holds.
- Stock out posts a product, quantity, reason and optional note. The backend rejects requests above the available balance, including stock held for transfers.

## Data

The page uses `locationService`, `stockService`, and `supplierService` to read live data. Stock changes use `POST /stock/in` and `POST /stock/out`; supplier lookup exists only to support the stock-in purchase form, with no supplier management screen.
Threshold changes and later stock changes refresh the alert state; recovery above the threshold clears it.

## UI and locale

Views reuse `BaseTable`, `BasePagination`, `BaseSearchInput`, `BaseSelect`, `BaseInput`, `BaseModal`, `BaseButton`, `formatMoney`, `formatDate`, and the quantity utilities. User-facing labels are in both `src/locales/en.json` and `src/locales/km.json`.
