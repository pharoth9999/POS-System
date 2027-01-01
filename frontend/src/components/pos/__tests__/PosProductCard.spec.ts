import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import PosProductCard from '@/components/pos/PosProductCard.vue'
import { i18n } from '@/locales'
import type { Product } from '@/types'

const product = {
  id: '1',
  code: 'FA-092923',
  nameKm: 'កង្ហារ',
  nameEn: 'Baby Fan',
  sellPrice: '15.00',
  thumbnailUrl: null,
  category: { id: 'c1', nameKm: 'កង្ហារ', nameEn: 'Fans', isActive: true },
} as unknown as Product

function mountCard(props: { remaining: string; inCart?: boolean }) {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  return mount(PosProductCard, { props: { product, ...props }, global: { plugins: [i18n] } })
}

describe('PosProductCard', () => {
  it('shows the name, SKU, category, price and the stock left', () => {
    const text = mountCard({ remaining: '6.000' }).text()
    expect(text).toContain('Baby Fan')
    expect(text).toContain('FA-092923')
    expect(text).toContain('Fans')
    expect(text).toContain('$15.00')
    expect(text).toContain('Stock: 6')
  })

  it('emits add when clicked', async () => {
    const w = mountCard({ remaining: '6.000' })
    await w.trigger('click')
    expect(w.emitted('add')).toHaveLength(1)
  })

  it('is disabled and red when nothing is left', async () => {
    const w = mountCard({ remaining: '0' })
    expect(w.attributes('disabled')).toBeDefined()
    expect(w.get('p.text-red-600').text()).toContain('Stock: 0')
    await w.trigger('click')
    expect(w.emitted('add')).toBeUndefined()
  })

  it('shows the price of the unit picked and adds that one', async () => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    const juice = {
      ...product,
      unit: { nameKm: 'កេស', nameEn: 'Case', abbreviation: 'cs' },
      miniUnit: { nameKm: 'កំប៉ុង', nameEn: 'Can', abbreviation: null },
      miniPerUnit: 24,
      miniSellPrice: '0.50',
    } as unknown as Product
    const w = mount(PosProductCard, {
      props: { product: juice, remaining: '93.000' },
      global: { plugins: [i18n] },
    })
    expect(w.text()).toContain('Stock: 3 Case + 21 Can')
    expect(w.text()).toContain('$15.00')
    expect(w.get('[data-testid="card-unit"]').text()).toBe('/ Case')
    await w.trigger('click')
    await w.setProps({ mini: true })
    expect(w.text()).toContain('$0.50')
    expect(w.get('[data-testid="card-unit"]').text()).toBe('/ Can')
    await w.trigger('click')
    expect(w.emitted('add')).toEqual([[false], [true]])

    // Fewer than one case left: only cans.
    await w.setProps({ remaining: '23' })
    expect(w.attributes('disabled')).toBeUndefined()
    await w.setProps({ mini: false })
    expect(w.attributes('disabled')).toBeDefined()
  })

  it('rings the card when it is in the cart', () => {
    expect(mountCard({ remaining: '5', inCart: true }).classes()).toContain('border-brand-600')
    expect(mountCard({ remaining: '5' }).classes()).toContain('border-slate-200')
  })
})
