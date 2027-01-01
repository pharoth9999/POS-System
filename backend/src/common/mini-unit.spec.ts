import { describe, expect, it } from 'vitest';
import { stockText, toStockQuantity } from './mini-unit.js';

const unit = { nameKm: 'Case' };
const mini = { nameKm: 'Can' };

describe('mini units', () => {
  it.each([
    ['93.000', '3 Case + 21 Can'],
    ['48.000', '2 Case'],
    ['5.000', '5 Can'],
    ['0.000', '0 Can'],
    ['-27', '-1 Case + 3 Can'],
    ['24.5', '1 Case + 0.5 Can'],
  ])('%s at 24 per case reads %s', (quantity, text) => {
    expect(stockText(quantity, 24, unit, mini)).toBe(text);
  });

  it('shows only the number without a mini unit', () => {
    expect(stockText('30.000', null, unit, null)).toBe('30');
  });

  it('counts a main-unit row in mini units, and leaves a mini-unit row alone', () => {
    expect(toStockQuantity('2', null, { miniPerUnit: 24 })).toBe('48');
    expect(toStockQuantity('2', 24, { miniPerUnit: 24 })).toBe('2');
    expect(toStockQuantity('2', null, { miniPerUnit: null })).toBe('2');
  });
});
