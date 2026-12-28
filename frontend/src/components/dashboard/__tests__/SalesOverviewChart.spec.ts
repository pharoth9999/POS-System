import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/locales'
import { reportService, type SalesReportRow } from '@/services/reportService'
import SalesOverviewChart from '@/components/dashboard/SalesOverviewChart.vue'

vi.mock('@/services/reportService', () => ({
  reportService: { sales: vi.fn<typeof reportService.sales>() },
}))

const row = (period: string, salesUsd: string, salesCount = 1): SalesReportRow => ({
  period,
  salesUsd,
  salesCount,
  paidUsd: salesUsd,
  creditUsd: '0.00',
})

function mountChart(from = '2026-12-14', to = '2026-12-20') {
  return mount(SalesOverviewChart, { props: { from, to }, global: { plugins: [i18n] } })
}

describe('SalesOverviewChart', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(reportService.sales).mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('draws a week of revenue by day, with weekday labels', async () => {
    vi.mocked(reportService.sales).mockImplementation(async (query) => ({
      ...query,
      rows: [row('2026-12-14', '100.00', 2), row('2026-12-18', '150.00', 3)],
    }))
    const wrapper = mountChart()
    await flushPromises()

    expect(reportService.sales).toHaveBeenCalledWith({
      from: '2026-12-14',
      to: '2026-12-20',
      groupBy: 'day',
    })
    expect(reportService.sales).toHaveBeenCalledTimes(1)
    expect(wrapper.get('h2').text()).toBe('Sales overview')
    // The period comes from the Dashboard filter: the chart has no date buttons of its own.
    expect(wrapper.find('button[aria-pressed]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-total"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-line"]').exists()).toBe(true)
    const points = wrapper.findAll('.overview-point')
    expect(points).toHaveLength(7)
    expect(points[4]!.attributes('aria-label')).toContain('Revenue: $150.00')
    expect(points[1]!.attributes('aria-label')).toContain('Revenue: $0.00')
    // 2026-12-14 is a Monday: the axis names the weekdays.
    expect(wrapper.findAll('svg > text').map((label) => label.text())).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ])
    i18n.global.locale.value = 'km'
    await flushPromises()
    expect(wrapper.findAll('svg > text')[0]!.text()).toBe('ច័ន្ទ')
    i18n.global.locale.value = 'en'

    await points[4]!.trigger('focus')
    expect(wrapper.get('[role="tooltip"]').text()).toBe('18 December 2026$150.00')
    await points[4]!.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
  })

  it('follows a new period and labels longer ones by date', async () => {
    vi.mocked(reportService.sales).mockImplementation(async (query) => ({ ...query, rows: [] }))
    const wrapper = mountChart()
    await flushPromises()
    await wrapper.setProps({ from: '2026-11-21', to: '2026-12-20' })
    await flushPromises()

    expect(reportService.sales).toHaveBeenCalledWith({
      from: '2026-11-21',
      to: '2026-12-20',
      groupBy: 'day',
    })
    expect(wrapper.findAll('.overview-point')).toHaveLength(30)
    expect(wrapper.findAll('[data-testid="overview-dot"]')).toHaveLength(30)
    const labels = wrapper.findAll('svg > text').filter((label) => label.isVisible())
    expect(labels.map((label) => label.text())).toEqual([
      '21 Nov',
      '26 Nov',
      '1 Dec',
      '6 Dec',
      '11 Dec',
      '16 Dec',
      '20 Dec',
    ])
  })

  it('draws one day by hour, up to the current hour for today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-20T07:30:00Z')) // 14:30 in Phnom Penh
    vi.mocked(reportService.sales).mockImplementation(async (query) => ({
      ...query,
      rows: [row('2026-12-20T09:00', '40.00'), row('2026-12-20T14:00', '20.00')],
    }))
    const wrapper = mountChart('2026-12-20', '2026-12-20')
    await flushPromises()

    expect(reportService.sales).toHaveBeenCalledWith({
      from: '2026-12-20',
      to: '2026-12-20',
      groupBy: 'hour',
    })
    // 00:00–14:00 are plotted; later hours haven't happened yet.
    expect(wrapper.findAll('.overview-point')).toHaveLength(15)
    expect(wrapper.findAll('.overview-point')[9]!.attributes('aria-label')).toContain(
      'Revenue: $40.00',
    )
    expect(wrapper.text()).toContain('09:00')

    // A past day (Yesterday) has all 24 hours.
    await wrapper.setProps({ from: '2026-12-19', to: '2026-12-19' })
    await flushPromises()
    expect(wrapper.findAll('.overview-point')).toHaveLength(24)
  })

  it('offers a retry when the report fails', async () => {
    vi.mocked(reportService.sales).mockRejectedValue(new Error('offline'))
    const wrapper = mountChart()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not load report data.')
  })
})
