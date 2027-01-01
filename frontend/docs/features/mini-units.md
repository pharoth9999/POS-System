# Mini units

The rules are in `backend/docs/features/mini-units.md`. Quantities from and to the API are in the smallest unit.

- **Product form:** "Has mini unit" shows the unit, how many per main unit, and its price. The size is locked once the product is used.
- **Sell screen:** a **Wholesale | Retail** (លក់ដុំ | លក់រាយ) toggle beside the search (shown when some product has two units) sets which price and unit the cards show and add. The cart keeps a line per unit (`cartLineKey`), and both lines share the same stock.
- **Stock in, transfers, receiving:** `UnitQuantityInput` takes cases and cans and gives one total.
- **Stock, transfers, history, reports:** `stockLabel()` prints "3 Case + 21 Can".
- **Receipt and sale details:** each line names the unit it was sold by.
