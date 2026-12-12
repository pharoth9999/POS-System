import { Decimal } from 'decimal.js';

/**
 * Stock status of one product at one location, from its on-hand quantity and the global
 * low-stock threshold: OUT at 0, LOW at or below the threshold, otherwise IN_STOCK.
 */
export enum StockStatus {
  IN_STOCK = 'IN_STOCK',
  LOW = 'LOW',
  OUT = 'OUT',
}

export function stockStatusOf(quantity: string, threshold: string): StockStatus {
  const onHand = new Decimal(quantity);
  if (onHand.lte(0)) return StockStatus.OUT;
  return onHand.lte(threshold) ? StockStatus.LOW : StockStatus.IN_STOCK;
}

/**
 * The same rule as SQL, for filtering. `qty` is an on-hand expression (e.g.
 * `COALESCE(sl.quantity, 0)`); `:threshold` must be bound by the caller.
 */
export function stockStatusSql(qty: string, status: StockStatus): string {
  switch (status) {
    case StockStatus.OUT:
      return `${qty} <= 0`;
    case StockStatus.LOW:
      return `${qty} > 0 AND ${qty} <= :threshold`;
    case StockStatus.IN_STOCK:
      return `${qty} > :threshold`;
  }
}
