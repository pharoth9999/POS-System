import { describe, expect, it } from 'vitest'

import { formatQuantity, isQuantity, quantityGreaterThan, quantityLessThan } from '@/utils/quantity'

describe('quantity', () => {
  it('accepts decimal strings like the backend (> 0, max 3 decimals)', () => {
    expect(isQuantity('30')).toBe(true)
    expect(isQuantity(' 2.5 ')).toBe(true)
    expect(isQuantity('0.001')).toBe(true)
    for (const bad of ['', '0', '-1', '1.2345', '1e3', 'abc', '1,5', '1234567890'])
      expect(isQuantity(bad)).toBe(false)
  })

  it('allows 0 when asked (nothing arrived)', () => {
    expect(isQuantity('0', { allowZero: true })).toBe(true)
    expect(isQuantity('-1', { allowZero: true })).toBe(false)
  })

  it('compares without floats', () => {
    expect(quantityGreaterThan('30.001', '30.000')).toBe(true)
    expect(quantityGreaterThan('30', '30.000')).toBe(false)
    expect(quantityLessThan('0.1', '0.3')).toBe(true)
  })

  it('formats for display', () => {
    expect(formatQuantity('30.000')).toBe('30')
    expect(formatQuantity('2.500')).toBe('2.5')
    expect(formatQuantity(null)).toBe('–')
  })
})
