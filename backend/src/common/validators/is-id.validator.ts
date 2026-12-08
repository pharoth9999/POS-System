import { ValidateBy, type ValidationOptions } from 'class-validator';

/** PostgreSQL bigserial identifiers travel as positive decimal strings. */
export const isId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= 9223372036854775807n;

export const IsId = (options?: ValidationOptions) =>
  ValidateBy(
    { name: 'isId', validator: { validate: isId } },
    { message: '$property must be a positive bigint id string', ...options },
  );
