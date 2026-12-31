import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCartStore } from '../cartStore'

describe('cartStore', () => {
  beforeEach(() => setActivePinia(createPinia()))

  const coffee = { productId: 'p1', name: 'Coffee', unitPrice: '1.10' }
  const rice = { productId: 'p2', name: 'Rice (kg)', unitPrice: '2.01' }

  it('adds items and merges quantities exactly', () => {
    const cart = useCartStore()
    cart.addItem(coffee)
    cart.addItem(coffee, '0.1')
    expect(cart.lines).toEqual([{ ...coffee, quantity: '1.1' }])
    expect(cart.lineTotals.p1).toBe('1.21')
  })

  it('computes totals with decimal math, rounded once', () => {
    const cart = useCartStore()
    cart.addItem(coffee, '3') // 3.30 (float math would give 3.3000000000000003)
    cart.addItem(rice, '0.5') // 1.005
    expect(cart.total).toBe('4.31') // 4.305 -> 4.31
  })

  it('removes a line when quantity drops to 0', () => {
    const cart = useCartStore()
    cart.addItem(coffee)
    cart.setQuantity('p1', '0')
    expect(cart.isEmpty).toBe(true)
  })

  it('clear resets everything', () => {
    const cart = useCartStore()
    cart.addItem(coffee)
    cart.clear()
    expect([cart.isEmpty, cart.total]).toEqual([true, '0.00'])
  })
})
