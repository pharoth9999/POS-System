import { describe, expect, it } from 'vitest'

import {
  moneyAtLeast,
  lineTotal,
  sumMoney,
  toMoneyString,
  toWholeMoneyString,
} from '../money'

describe('money', () => {
  it('adds without float drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3) // why this module exists
    expect(toMoneyString(sumMoney(['0.10', '0.20']))).toBe('0.30')
  })

  it('rounds half-up, unlike Number#toFixed', () => {
    expect((2.675).toFixed(2)).toBe('2.67')
    expect(toMoneyString('2.675')).toBe('2.68')
    expect(toWholeMoneyString('50000.5')).toBe('50001')
  })

  it('computes line totals exactly', () => {
    expect(toMoneyString(lineTotal('19.99', 3))).toBe('59.97')
    expect(toMoneyString(lineTotal('4.25', '1.5'))).toBe('6.38')
  })

  it('rounds once at the end, not per line', () => {
    const lines = ['1.005', '1.005', '1.005']
    expect(toMoneyString(sumMoney(lines))).toBe('3.02')
    expect(toMoneyString(sumMoney(lines.map(toMoneyString)))).toBe('3.03')
  })

  it('compares amounts exactly, and is false for an invalid one', () => {
    expect(moneyAtLeast('69.00', '69')).toBe(true)
    expect(moneyAtLeast('68.99', '69.00')).toBe(false)
    expect(moneyAtLeast('0.30', '0.3')).toBe(true)
    expect(moneyAtLeast('abc', '1.00')).toBe(false)
  })
})
