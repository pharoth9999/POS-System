import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/locales'
import TopProductsChart from '@/components/dashboard/TopProductsChart.vue'

const products = [
  { id: '1', nameKm: 'កាហ្វេ', nameEn: 'Coffee', quantity: '40.000', salesUsd: '200.00' },
  { id: '2', nameKm: 'តែ', nameEn: null, quantity: '12.500', salesUsd: '50.00' },
  { id: '3', nameKm: 'ទឹក', nameEn: 'Water', quantity: '1.000', salesUsd: '1.00' },
]

describe('TopProductsChart', () => {
  it('draws one bar per top seller, scaled to the best one', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(TopProductsChart, { props: { products }, global: { plugins: [i18n] } })

    expect(wrapper.get('h2').text()).toBe('Top-selling products')
    const items = wrapper.findAll('[data-testid="top-products"] li')
    expect(items.map((li) => li.text())).toEqual([
      '1Coffee$200.0040 sold',
      // No English name: the Khmer one is shown.
      '2តែ$50.0012.5 sold',
      '3Water$1.001 sold',
    ])
    const widths = wrapper
      .findAll('[data-testid="top-product-bar"]')
      .map((bar) => (bar.element as HTMLElement).style.width)
    // 50 / 200 = 25 %; 1 / 200 is too thin to see, so it gets the 2 % sliver.
    expect(widths).toEqual(['100%', '25%', '2%'])

    i18n.global.locale.value = 'km'
    return wrapper.vm.$nextTick().then(() => {
      expect(wrapper.findAll('li')[0]!.text()).toContain('កាហ្វេ')
      i18n.global.locale.value = 'en'
    })
  })

  it('says so when nothing was sold', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(TopProductsChart, {
      props: { products: [] },
      global: { plugins: [i18n] },
    })
    expect(wrapper.find('li').exists()).toBe(false)
    expect(wrapper.text()).toContain('No products sold for this period.')
  })
})
