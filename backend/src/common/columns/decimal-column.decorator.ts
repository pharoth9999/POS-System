import { Decimal } from 'decimal.js';
import { Column, type ColumnOptions, type ValueTransformer } from 'typeorm';

/**
 * Keeps decimals exact: reads return Postgres's string ("12.500"), writes take a
 * string or a Decimal. No rounding here; Postgres applies the column's scale.
 * For money use @MoneyColumn() instead, which rounds half-up to 2 decimals.
 */
export const decimalTransformer: ValueTransformer = {
  to: (value?: string | Decimal | null) =>
    value instanceof Decimal ? value.toFixed() : value,
  from: (value?: string | null) => value,
};

type DecimalColumnOptions = Omit<ColumnOptions, 'type' | 'precision' | 'scale'>;

/** decimal(precision, scale) typed as `string`. */
export function DecimalColumn(
  precision: number,
  scale: number,
  options: DecimalColumnOptions = {},
) {
  return Column({ ...options, type: 'decimal', precision, scale, transformer: decimalTransformer });
}

/** Quantities are decimal(12,3). */
export const QuantityColumn = (options: DecimalColumnOptions = {}) => DecimalColumn(12, 3, options);

/** Exchange rates are decimal(12,4). */
export const RateColumn = (options: DecimalColumnOptions = {}) => DecimalColumn(12, 4, options);
