import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { i18n } from '@/locales'
import { reportService } from '@/services/reportService'
import PerformanceChart from '@/components/dashboard/PerformanceChart.vue'

vi.mock('@/services/reportService', () => ({
  reportService: {
    profit: vi.fn<typeof reportService.profit>(),
    sales: vi.fn<typeof reportService.sales>(),
  },
}))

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
    expect(day.find('.dashboard-chart-guide').exists()).toBe(true)
    expect(tooltip.element.closest('.dashboard-chart-scroll')).not.toBeNull()
    await day.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    await day.trigger('click')
    expect(day.find('.dashboard-chart-guide').exists()).toBe(true)
    await day.trigger('blur')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    wrapper.unmount()
    i18n.global.locale.value = 'en'
  })
})

it('plots synthetic daily receipts, losses and empty dates and only compares valid prior sales', async () => {
  i18n.global.locale.value = 'en'
  vi.mocked(reportService.profit).mockResolvedValue({
    from: '2026-12-14',
    to: '2026-12-20',
    groupBy: 'day',
    rows: [
      { period: '2026-12-14', salesUsd: '1200.00', costUsd: '900.00', profitUsd: '300.00' },
      { period: '2026-12-16', salesUsd: '800.00', costUsd: '850.00', profitUsd: '-50.00' },
      { period: '2026-12-20', salesUsd: '0.00', costUsd: '0.00', profitUsd: '0.00' },
    ],
  })
  vi.mocked(reportService.sales).mockResolvedValue({
    from: '2026-12-07',
    to: '2026-12-13',
    groupBy: 'day',
    rows: [
      {
        period: '2026-12-12',
        salesCount: 5,
        salesUsd: '1600.00',
        paidUsd: '1600.00',
        creditUsd: '0.00',
      },
    ],
  })
  const wrapper = mount(PerformanceChart, {
    props: { rows: [], endDate: '2026-12-20' },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  expect(wrapper.findAll('.dashboard-chart-day')).toHaveLength(7)
  expect(wrapper.findAll('.chart-total').map((node) => node.text())).toEqual([
    '$2,000.00',
    '$250.00',
  ])
  expect(wrapper.get('.chart-change').text()).toBe('+25.0%')
  await wrapper.findAll('.dashboard-chart-day')[1]!.trigger('focus')
  expect(wrapper.get('[role="tooltip"]').text()).toContain('No sales')
  await wrapper.findAll('.dashboard-chart-day')[6]!.trigger('focus')
  expect(wrapper.get('[role="tooltip"]').text()).not.toContain('No sales')
  expect(wrapper.get('polyline').attributes('points')?.split(' ')).toHaveLength(7)
  expect(wrapper.get('details').attributes('open')).toBeUndefined()
  await wrapper.get('summary').trigger('click')
  expect(wrapper.get('details').attributes('open')).toBeDefined()
  vi.mocked(reportService.sales).mockRejectedValueOnce(new Error('offline'))
  await wrapper.setProps({ endDate: '2026-12-21' })
  await flushPromises()
  expect(wrapper.find('.chart-change').exists()).toBe(false)
  wrapper.unmount()
})
