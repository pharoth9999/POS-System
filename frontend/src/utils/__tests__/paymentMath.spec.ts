import { describe, expect, it } from 'vitest'
import { paymentPreview } from '../paymentMath'

describe('paymentPreview', () => {
  it('converts split USD and KHR tenders and reports change in both currencies', () => {
    expect(paymentPreview('10.00', '5.00', '24600', '4100')).toEqual({
      dueKhr: '41000', changeUsd: '1.00', changeKhr: '4100', remainingUsd: '0.00',
    })
  })

  it('reports an outstanding balance when tender is short', () => {
    expect(paymentPreview('10.00', '2.00', '4100', '4100')).toMatchObject({
      remainingUsd: '7.00', changeUsd: '0.00', changeKhr: '0',
    })
  })
})
