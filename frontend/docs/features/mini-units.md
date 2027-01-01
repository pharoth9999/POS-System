# Mini units

The rules are in `backend/docs/features/mini-units.md`. Quantities from and to the API are in the smallest unit.

- **Product form:** "Has mini unit" shows the unit, how many per main unit, and its price. The size is locked once the product is used.
- **Sell screen:** the card has one button per unit with its price. The cart keeps a line per unit (`cartLineKey`), and both lines share the same stock.
- **Stock in, transfers, receiving:** `UnitQuantityInput` takes cases and cans and gives one total.
- **Stock, transfers, history, reports:** `stockLabel()` prints "3 Case + 21 Can".
- **Receipt and sale details:** each line names the unit it was sold by.
