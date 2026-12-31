import { describe, expect, it } from 'vitest'

import { quickAmounts } from '@/utils/debtPayment'

describe('quickAmounts', () => {
  it('offers round amounts below the debt, then the whole debt', () => {
    expect(quickAmounts('138.00', 'USD', '4073')).toEqual(['20', '50', '100', '138.00'])
    expect(quickAmounts('10.00', 'USD', '4073')).toEqual(['5', '10.00'])
    expect(quickAmounts('138.00', 'KHR', '4073')).toEqual(['20000', '50000', '100000', '562074'])
  })

  it('offers nothing without a debt, or for riel without a rate', () => {
    expect(quickAmounts('0.00', 'USD', '4073')).toEqual([])
    expect(quickAmounts('10.00', 'KHR', '')).toEqual([])
  })
})
