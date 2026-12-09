import { inUseMessage, isInUse, NO_USAGE } from './product-usage.js';

describe('inUseMessage', () => {
  it('is null when nothing uses the product', () => {
    expect(inUseMessage(NO_USAGE)).toBeNull();
    expect(isInUse(NO_USAGE)).toBe(false);
  });

  it('names sales and stock history', () => {
    expect(
      inUseMessage({ ...NO_USAGE, sales: 37, stockMovements: 40, stockLevels: 1 }),
    ).toBe('This product has 37 sales and stock history. Mark it inactive instead.');
  });

  it('lists every kind of use, singular where it is one', () => {
    expect(
      inUseMessage({ sales: 1, purchases: 2, transfers: 1, stockMovements: 0, stockLevels: 1 }),
    ).toBe(
      'This product has 1 sale, 2 purchases, 1 transfer and stock history. Mark it inactive instead.',
    );
  });

  it('counts a stock row alone (e.g. a balance with no movement) as stock history', () => {
    const usage = { ...NO_USAGE, stockLevels: 1 };
    expect(isInUse(usage)).toBe(true);
    expect(inUseMessage(usage)).toBe(
      'This product has stock history. Mark it inactive instead.',
    );
  });
});
