import { describe, expect, it } from 'vitest'
import { groupDigits, ungroupDigits } from '@/utils/numberInput'

describe('groupDigits', () => {
  it('adds commas to the whole-number part only', () => {
    expect(groupDigits('1213432')).toBe('1,213,432')
    expect(groupDigits('1200.50')).toBe('1,200.50')
    expect(groupDigits('1234.')).toBe('1,234.') // still typing the decimals
    expect(groupDigits('120.00')).toBe('120.00')
    expect(groupDigits('')).toBe('')
  })

  it('leaves anything that is not a plain number as typed', () => {
    expect(groupDigits('12a34')).toBe('12a34')
    expect(groupDigits('1.2.3')).toBe('1.2.3')
  })

  it('round-trips through ungroupDigits', () => {
    expect(ungroupDigits(groupDigits('9876543.210'))).toBe('9876543.210')
  })
})
