import { Matches, type ValidationOptions } from 'class-validator';

/** A bigserial id sent as a string ("1", "42"). Same rule as ParseIdPipe. */
export const IsId = (validationOptions?: ValidationOptions) =>
  Matches(/^[1-9]\d{0,18}$/, {
    message: '$property must be a positive integer id string',
    ...validationOptions,
  });
