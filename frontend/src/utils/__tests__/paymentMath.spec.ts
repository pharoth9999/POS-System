import { describe, expect, it } from 'vitest'
import { paymentPreview, tenderSummary } from '../paymentMath'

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

describe('tenderSummary', () => {
  const base = { totalUsd: '163.00', method: 'CASH' as const, currency: 'USD' as const, rate: '4100' }

  it('gives change for cash paid over the total', () => {
    expect(tenderSummary({ ...base, amount: '200' })).toMatchObject({
      totalInCurrency: '163.00',
      changeUsd: '37.00',
      changeKhr: '151700',
      short: false,
      overpaid: true,
      payments: [{ method: 'CASH', currency: 'USD', amount: '200.00' }],
    })
  })

  it('works in riel: the total in whole riel, the tender in KHR', () => {
    expect(tenderSummary({ ...base, method: 'KHQR', currency: 'KHR', amount: '668300' })).toMatchObject({
      totalInCurrency: '668300',
      short: false,
      overpaid: false,
      payments: [{ method: 'KHQR', currency: 'KHR', amount: '668300.00' }],
    })
  })

  it('reports what would go on debt (total − received), and no tender when nothing was paid', () => {
    expect(tenderSummary({ ...base, amount: '100' })).toMatchObject({ short: true, remainingUsd: '63.00' })
    expect(tenderSummary({ ...base, amount: '' })).toMatchObject({ short: true, remainingUsd: '163.00', payments: [] })
    expect(tenderSummary({ ...base, amount: '0' }).payments).toEqual([])
  })

  it('rejects amounts that are not money in the chosen currency', () => {
    expect(tenderSummary({ ...base, amount: '1.234' }).amountValid).toBe(false)
    expect(tenderSummary({ ...base, amount: 'abc' }).amountValid).toBe(false)
    expect(tenderSummary({ ...base, currency: 'KHR', amount: '1000.5' }).amountValid).toBe(false)
    expect(tenderSummary({ ...base, currency: 'KHR', amount: '1000' }).amountValid).toBe(true)
  })
})
