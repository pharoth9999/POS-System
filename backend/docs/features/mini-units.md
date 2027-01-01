# Mini units (sell by the case or by the can)

A product can have a second, smaller unit with its own price: a case of 24 cans at $9.60, one can at $0.50.
It is optional. A product without one works as before. There are two levels at most.

## Rules
- Stock is **one number per product and location, in the smallest unit**. 3 cases + 21 cans is stored as 93. Nobody has to record "open a case".
- Costs (`buy_price`, `unit_cost`, `unit_cost_usd`) are always per **main** unit. A can's cost is worked out when needed and never rounded to cents first.
- The mini price is typed by the admin, not calculated. 24 cans rung up as cans are charged at the can price.
- Every saved quantity keeps the `mini_per_unit` it was written with. Set = it counts mini units, null = main units. Old rows stay correct after a product gets a mini unit.
- On a sale line, `mini_per_unit` set = sold by the mini unit. A product may appear once per unit in a sale, and stock is checked on both lines together.
- The low-stock threshold counts main units: 10 still means 10 cases.

## Turning it on for a product in use
- The stock at every location is recounted (× `perUnit`) in the same transaction, with an `ADJUSTMENT` ledger row, `ref_type = unit_conversion`. It is hidden from the stock-in history.
- 409 while the product is in an open transfer.
- Once used, the size (`perUnit`) is locked and the mini unit can't be removed (409). The price can always change.

## API
- Product create / update: `mini: { unitId, perUnit, sellPrice }`, or `null` for none. Responses add `miniUnitId`, `miniUnit`, `miniPerUnit`, `miniSellPrice`.
- Sale line: `mini: true` sells by the mini unit.
- Stock in, stock out and transfer quantities are in the smallest unit.

## Files
- `src/common/mini-unit.ts`: the conversions. Use them, don't multiply by hand.
- `src/database/migrations/1798600000000-ProductMiniUnit.ts`
- `test/mini-units.e2e-spec.ts`
