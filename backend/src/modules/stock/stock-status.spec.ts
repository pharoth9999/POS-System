import { describe, expect, it } from 'vitest';
import { StockStatus, stockStatusOf } from './stock-status.js';

describe('stockStatusOf', () => {
  it.each([
    ['0.000', StockStatus.OUT],
    ['0.001', StockStatus.LOW],
    ['10.000', StockStatus.LOW],
    ['10.001', StockStatus.IN_STOCK],
    ['240', StockStatus.IN_STOCK],
  ])('%s with threshold 10 is %s', (quantity, status) => {
    expect(stockStatusOf(quantity, '10')).toBe(status);
  });

  it('a threshold of 0 never shows LOW', () => {
    expect(stockStatusOf('1', '0')).toBe(StockStatus.IN_STOCK);
    expect(stockStatusOf('0', '0')).toBe(StockStatus.OUT);
  });
});
