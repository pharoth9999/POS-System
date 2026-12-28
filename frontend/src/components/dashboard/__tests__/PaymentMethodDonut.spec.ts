import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/locales'
import PaymentMethodDonut from '@/components/dashboard/PaymentMethodDonut.vue'

const mountDonut = (cash: string, khqr: string, credit: string) =>
  mount(PaymentMethodDonut, { props: { cash, khqr, credit }, global: { plugins: [i18n] } })

describe('PaymentMethodDonut', () => {
  it('splits sales into Cash, KHQR and Credit with the total in the middle', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountDonut('60.00', '30.00', '10.00')

    expect(wrapper.get('h2').text()).toBe('Sales by payment method')
    expect(wrapper.get('[data-testid="donut-total"]').text()).toBe('$100.00')
    expect(wrapper.findAll('[data-testid="donut-legend"] li').map((li) => li.text())).toEqual([
      'Cash$60.0060.0%',
      'KHQR$30.0030.0%',
      'Credit$10.0010.0%',
    ])
    expect(wrapper.findAll('circle[data-method]')).toHaveLength(3)
    expect(wrapper.get('svg').attributes('aria-label')).toContain('KHQR: $30.00 (30.0%)')
    // Cash starts at the top; KHQR starts where Cash ends.
    const circumference = 2 * Math.PI * 70
    expect(Number(wrapper.get('circle[data-method="CASH"]').attributes('stroke-dashoffset'))).toBe(
      0,
    )
    expect(
      Number(wrapper.get('circle[data-method="KHQR"]').attributes('stroke-dashoffset')),
    ).toBeCloseTo(-circumference * 0.6)
  })

  it('leaves out an empty method and shows a message when there are no sales', () => {
    i18n.global.locale.value = 'en'
    const cashOnly = mountDonut('25.00', '0.00', '0.00')
    expect(cashOnly.findAll('circle[data-method]').map((c) => c.attributes('data-method'))).toEqual(
      ['CASH'],
    )
    expect(cashOnly.text()).toContain('100.0%')

    const none = mountDonut('0.00', '0.00', '0.00')
    expect(none.findAll('circle[data-method]')).toHaveLength(0)
    expect(none.get('[data-testid="donut-total"]').text()).toBe('$0.00')
    expect(none.text()).toContain('No sales for this period.')
  })
})
