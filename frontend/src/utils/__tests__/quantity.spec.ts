import { describe, expect, it } from 'vitest'

import {
  capQuantity,
  unitLabel,
  formatQuantity,
  formatQuantityGrouped,
  isQuantity,
  quantityGreaterThan,
  quantityLessThan,
} from '@/utils/quantity'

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

  it('groups thousands with commas for display', () => {
    expect(formatQuantityGrouped('6240.000', 'en-US')).toBe('6,240')
    expect(formatQuantityGrouped('1234567.500', 'en-US')).toBe('1,234,567.5')
    expect(formatQuantityGrouped('9.000', 'en-US')).toBe('9')
    expect(formatQuantityGrouped(null, 'en-US')).toBe('–')
  })

  it('capQuantity holds a typed quantity to the stock', () => {
    expect(capQuantity('3', '5.000')).toEqual({ quantity: '3', capped: false })
    expect(capQuantity('1000', '5.000')).toEqual({ quantity: '5', capped: true })
    expect(capQuantity('2.5', '2.000')).toEqual({ quantity: '2', capped: true })
    expect(capQuantity('0', '5.000')).toEqual({ quantity: '0', capped: false })
    expect(capQuantity('abc', '5.000')).toBeNull()
    expect(capQuantity('-1', '5.000')).toBeNull()
  })

  it('unitLabel: the Khmer name in Khmer, the abbreviation (else a name) in English', () => {
    const unit = { nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' }
    expect(unitLabel(unit, 'km')).toBe('គ្រឿង')
    expect(unitLabel(unit, 'en')).toBe('item')
    expect(unitLabel({ ...unit, abbreviation: null }, 'en')).toBe('Item')
    expect(unitLabel({ ...unit, abbreviation: null, nameEn: null }, 'en')).toBe('គ្រឿង')
    expect(unitLabel(null, 'km')).toBe('')
  })
})
