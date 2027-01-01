import { describe, expect, it } from 'vitest'

import { tenderQuickAmounts } from '@/utils/paymentMath'

describe('tenderQuickAmounts', () => {
  it('offers 0, then round amounts above the total', () => {
    expect(tenderQuickAmounts('163.00', 'USD')).toEqual(['0', '165', '170', '200'])
    expect(tenderQuickAmounts('645.50', 'USD')).toEqual(['0', '650', '700'])
    expect(tenderQuickAmounts('37740', 'KHR')).toEqual(['0', '40000', '50000', '100000'])
  })

  it('offers nothing for a zero total', () => {
    expect(tenderQuickAmounts('0.00', 'USD')).toEqual([])
  })
})
