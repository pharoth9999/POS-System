import { Decimal } from 'decimal.js';

/**
 * Stock status of one product at one location, from its on-hand quantity and the global
 * low-stock threshold: OUT at 0, LOW at or below the threshold, otherwise IN_STOCK.
 * The threshold counts main units: 10 means 10 cases, whatever number of cans that is.
 */
export enum StockStatus {
  IN_STOCK = 'IN_STOCK',
  LOW = 'LOW',
  OUT = 'OUT',
}

export function stockStatusOf(
  quantity: string,
  threshold: string,
  miniPerUnit: number | null = null,
): StockStatus {
  const onHand = new Decimal(quantity);
  if (onHand.lte(0)) return StockStatus.OUT;
  return onHand.lte(new Decimal(threshold).times(miniPerUnit ?? 1)) ? StockStatus.LOW : StockStatus.IN_STOCK;
}

/**
 * The same rule as SQL, for filtering. `qty` is an on-hand expression (e.g.
 * `COALESCE(sl.quantity, 0)`) and `miniPerUnit` the product's column; `:threshold` must be bound
 * by the caller.
 */
export function stockStatusSql(
  qty: string,
  miniPerUnit: string,
  status: StockStatus,
): string {
  const limit = `:threshold * COALESCE(${miniPerUnit}, 1)`;
  switch (status) {
    case StockStatus.OUT:
      return `${qty} <= 0`;
    case StockStatus.LOW:
      return `${qty} > 0 AND ${qty} <= ${limit}`;
    case StockStatus.IN_STOCK:
      return `${qty} > ${limit}`;
  }
}
