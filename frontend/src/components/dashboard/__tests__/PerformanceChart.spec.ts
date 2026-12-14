import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/locales'
import PerformanceChart from '@/components/dashboard/PerformanceChart.vue'

describe('PerformanceChart accessible tooltips', () => {
  it('shows exact zero and negative values on keyboard focus and dismisses with Escape', async () => {
    i18n.global.locale.value = 'km'
    const wrapper = mount(PerformanceChart, {
      props: { rows: [{ period: '2026-12-14', salesUsd: '0.00', profitUsd: '-5.25' }] },
      global: { plugins: [i18n] },
    })
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    const day = wrapper.get('.dashboard-chart-day')
    await day.trigger('focus')
    const tooltip = wrapper.get('[role="tooltip"]')
    expect(tooltip.text()).toContain('14/12/2026')
    expect(tooltip.text()).toContain('5.25')
    expect(tooltip.text()).toContain('0.00')
    expect(tooltip.text()).toContain('ប្រាក់ចំណេញ')
    expect(day.attributes('aria-describedby')).toBe('dashboard-chart-tooltip')
    await day.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    wrapper.unmount()
    i18n.global.locale.value = 'en'
  })
})
