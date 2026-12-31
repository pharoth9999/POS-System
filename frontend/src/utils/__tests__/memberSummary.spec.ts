import { describe, expect, it } from 'vitest'

import type { MemberLevel, MemberSale } from '@/types'
import { nextLevel, unpaidReceiptCount } from '@/utils/memberSummary'

const level = (name: string, minTotalSpend: string) => ({ name, minTotalSpend }) as MemberLevel
const levels = [level('Diamond', '100000.00'), level('Silver', '10000.00'), level('Gold', '50000.00')]
const sale = (creditAmount: string, status = 'COMPLETED') => ({ creditAmount, status }) as MemberSale

describe('memberSummary', () => {
  it('finds the next level and what is left to spend', () => {
    expect(nextLevel(levels, '15000.50')).toEqual({ level: levels[2], remaining: '34999.50' })
    expect(nextLevel(levels, '50000.00')?.level.name).toBe('Diamond')
    expect(nextLevel(levels, '100000.00')).toBeNull()
  })

  it('counts the newest credit receipts that make up the debt', () => {
    const sales = [sale('69.00'), sale('0.00'), sale('10.00', 'VOIDED'), sale('69.00')]
    expect(unpaidReceiptCount(sales, '138.00')).toBe(2)
    // 69 was paid back: only the newest is still open.
    expect(unpaidReceiptCount(sales, '69.00')).toBe(1)
    expect(unpaidReceiptCount(sales, '70.00')).toBe(2)
    // Older receipts than the ones loaded are part of the debt.
    expect(unpaidReceiptCount(sales, '200.00')).toBeNull()
  })
})
