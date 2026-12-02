import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IsQuantity, isDecimalString } from './decimal-string.validator.js';

const qty = { integerDigits: 9, scale: 3, positive: true };
const money = { integerDigits: 10, scale: 2, positive: false };

describe('isDecimalString', () => {
  it.each(['1', '0.5', '12.125', '999999999.999'])(
    'accepts quantity %s',
    (v) => {
      expect(isDecimalString(v, qty)).toBe(true);
    },
  );

  it.each(['0', '0.000', '-1', '1.2345', '1e3', '', ' 1', '1000000000', 'abc'])(
    'rejects quantity %s',
    (v) => {
      expect(isDecimalString(v, qty)).toBe(false);
    },
  );

  it('rejects numbers: decimals travel as strings', () => {
    expect(isDecimalString(1, qty)).toBe(false);
  });

  it('allows a zero money amount but not 3 decimals', () => {
    expect(isDecimalString('0', money)).toBe(true);
    expect(isDecimalString('0.00', money)).toBe(true);
    expect(isDecimalString('1.005', money)).toBe(false);
  });
});

describe('@IsQuantity on a DTO', () => {
  it('rejects a JSON number even with implicit conversion on', async () => {
    class Line {
      @IsQuantity()
      quantity: string;
    }
    const errors = async (quantity: unknown) =>
      (
        await validate(
          plainToInstance(
            Line,
            { quantity },
            { enableImplicitConversion: true },
          ),
        )
      ).length;
    expect(await errors(1)).toBe(1);
    expect(await errors(0.1)).toBe(1);
    expect(await errors('1.5')).toBe(0);
  });
});
