import { Transform } from 'class-transformer';
import { Decimal } from 'decimal.js';
import { type ValidationOptions, registerDecorator } from 'class-validator';

export interface DecimalStringOptions {
  /** Digits allowed before the point, e.g. 9 for decimal(12,3). */
  integerDigits: number;
  /** Digits allowed after the point, e.g. 3 for decimal(12,3). */
  scale: number;
  /** true: must be > 0. false: must be >= 0. */
  positive: boolean;
}

/**
 * A non-negative decimal sent as a string ("12.5", "3"), checked without ever
 * becoming a JS number. Fits a decimal(integerDigits + scale, scale) column.
 */
export function isDecimalString(
  value: unknown,
  options: DecimalStringOptions,
): boolean {
  if (typeof value !== 'string') return false;
  const pattern = new RegExp(
    `^\\d{1,${options.integerDigits}}(\\.\\d{1,${options.scale}})?$`,
  );
  if (!pattern.test(value)) return false;
  return options.positive ? new Decimal(value).gt(0) : true;
}

export function IsDecimalString(
  options: DecimalStringOptions,
  validationOptions?: ValidationOptions,
) {
  return (object: object, propertyName: string) => {
    // Validate what the client sent: the global pipe's implicit conversion would
    // otherwise turn a JSON number (already a float) into an accepted string.
    Transform(
      ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key],
    )(object, propertyName);
    registerDecorator({
      name: 'isDecimalString',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a decimal string ${options.positive ? '> 0' : '>= 0'} with at most ${options.integerDigits} digits before and ${options.scale} after the point`,
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) => isDecimalString(value, options),
      },
    });
  };
}

/** Quantity for a decimal(12,3) column, > 0. */
export const IsQuantity = (validationOptions?: ValidationOptions) =>
  IsDecimalString(
    { integerDigits: 9, scale: 3, positive: true },
    validationOptions,
  );

/** Money amount >= 0 for a decimal(12,2) column, or decimal(14,2) with integerDigits 12. */
export const IsMoneyAmount = (
  integerDigits: 10 | 12 = 10,
  validationOptions?: ValidationOptions,
) =>
  IsDecimalString(
    { integerDigits, scale: 2, positive: false },
    validationOptions,
  );
