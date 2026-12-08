# Stock

## Screens

- `/stock` shows sample balances for Warehouse A, Warehouse B, and Shop C. It supports product/SKU search, category filtering, low-stock states, and stock-in and stock-out dialogs.
- Stock in accepts purchase or adjustment entries with one or more product lines. Purchase lines include unit cost.
- Stock out requires a product, quantity, and reason, and blocks requests above the sample balance.

## Data

The stock page uses the `demo*` methods in `src/services/stockService.ts`. Its sample data lives in browser memory and resets on refresh. The existing `levels()` and `allLevels()` API methods remain in place for transfer workflows.

## UI and locale

Views reuse `BaseTable`, `BasePagination`, `BaseSearchInput`, `BaseSelect`, `BaseInput`, `BaseModal`, `BaseButton`, `formatMoney`, `formatDate`, and the quantity utilities. User-facing labels are in both `src/locales/en.json` and `src/locales/km.json`.
