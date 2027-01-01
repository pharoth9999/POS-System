import { Decimal } from 'decimal.js';

/**
 * A product can have a mini unit: a smaller unit it is also sold in (a case of 24 cans).
 * `miniPerUnit` is how many mini units are in one main unit; null = no mini unit.
 *
 * The rules every module follows (docs/features/mini-units.md):
 * - Stock is one number per product and location, counted in the smallest unit: mini units
 *   when the product has one, main units otherwise.
 * - Costs (`buy_price`, `unit_cost`, `unit_cost_usd`) are always per MAIN unit, so they stay
 *   exact at 2 decimals. Divide by `miniPerUnit` when multiplying by a quantity of mini units.
 * - A saved row keeps the `mini_per_unit` it was written with. Set = its quantity counts mini
 *   units; null = main units (also rows from before the product got its mini unit).
 */
export interface HasMiniUnit {
  miniPerUnit: number | null;
}

interface UnitNames {
  nameKm: string;
}

/** How many stock units one main unit is: 24 for a case of 24 cans, 1 without a mini unit. */
export const stockPerUnit = (product: HasMiniUnit): number =>
  product.miniPerUnit ?? 1;

/** A saved quantity in the product's stock units, given the `mini_per_unit` of its row. */
export function toStockQuantity(
  quantity: string,
  rowMiniPerUnit: number | null,
  product: HasMiniUnit,
): string {
  return rowMiniPerUnit === null
    ? new Decimal(quantity).times(stockPerUnit(product)).toFixed()
    : quantity;
}

/**
 * A quantity as Khmer text with its units: "3 កេស + 21 គ្រាប់" for 93 cans at 24 per case.
 * Without a mini unit, only the number ("30.000" → "30").
 */
export function stockText(
  quantity: string,
  miniPerUnit: number | null | undefined,
  unit?: UnitNames | null,
  miniUnit?: UnitNames | null,
): string {
  const total = new Decimal(quantity);
  if (!miniPerUnit || !unit || !miniUnit) return total.toString();
  const sign = total.isNegative() ? '-' : '';
  const main = total.abs().divToInt(miniPerUnit);
  const mini = total.abs().minus(main.times(miniPerUnit));
  const parts = [
    ...(main.isZero() ? [] : [`${main.toString()} ${unit.nameKm}`]),
    ...(mini.isZero() && !main.isZero()
      ? []
      : [`${mini.toString()} ${miniUnit.nameKm}`]),
  ];
  return sign + parts.join(' + ');
}
