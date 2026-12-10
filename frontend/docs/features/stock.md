# Stock

## Screens

- `/stock` reads active locations, products, balances, stock status and update times from the backend. It supports product/SKU search, category filtering, and low-stock states at each location.
- Stock-in and stock-out controls are available only at Uncle Chea (WH_A); the other locations are view-only. Stock in posts purchase or adjustment entries with one or more product lines. Purchases use an active supplier and unit cost; adjustments require a reason.
- Stock out posts a product, quantity, reason and optional note. The backend rejects requests above the available balance, including stock held for transfers.

## Data

The page uses `locationService`, `stockService`, and `supplierService` to read live data. Stock changes use `POST /stock/in` and `POST /stock/out`; supplier lookup exists only to support the stock-in purchase form, with no supplier management screen.
Threshold changes and later stock changes refresh the alert state; recovery above the threshold clears it.

## UI and locale

Views reuse `BaseTable`, `BasePagination`, `BaseSearchInput`, `BaseSelect`, `BaseInput`, `BaseModal`, `BaseButton`, `formatMoney`, `formatDate`, and the quantity utilities. User-facing labels are in both `src/locales/en.json` and `src/locales/km.json`.
