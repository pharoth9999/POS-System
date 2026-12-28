import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { locationService } from '@/services/locationService'
import { reportService } from '@/services/reportService'
import { saveFile } from '@/utils/download'
import { printPage } from '@/utils/print'
import DashboardView from '@/views/DashboardView.vue'
import ReportsView from '@/views/ReportsView.vue'

vi.mock('@/services/reportService', () => ({
  reportService: {
    sales: vi.fn<typeof reportService.sales>(),
    profit: vi.fn<typeof reportService.profit>(),
    stock: vi.fn<typeof reportService.stock>(),
    debts: vi.fn<typeof reportService.debts>(),
    members: vi.fn<typeof reportService.members>(),
    dashboard: vi.fn<typeof reportService.dashboard>(),
    export: vi.fn<typeof reportService.export>(),
  },
}))
vi.mock('@/services/locationService', () => ({
  locationService: { list: vi.fn<typeof locationService.list>().mockResolvedValue([]) },
}))
vi.mock('@/services/saleService', () => ({
  saleService: { get: vi.fn<() => Promise<never>>().mockRejectedValue(new Error('unavailable')) },
}))
vi.mock('@/utils/download', () => ({ saveFile: vi.fn<typeof saveFile>() }))
vi.mock('@/utils/print', () => ({ printPage: vi.fn<typeof printPage>() }))

const salesResult = {
  from: '2026-02-01',
  to: '2026-02-28',
  groupBy: 'day',
  rows: [
    {
      period: '2026-02-10',
      salesCount: 2,
      salesUsd: '120.00',
      paidUsd: '100.00',
      creditUsd: '20.00',
    },
  ],
}
const profitResult = {
  ...salesResult,
  rows: [{ period: '2026-02-10', salesUsd: '120.00', costUsd: '70.00', profitUsd: '50.00' }],
}

describe('ReportsView', () => {
  let wrapper: ReturnType<typeof mount<typeof ReportsView>>

  async function mountView() {
    wrapper = mount(ReportsView, { global: { plugins: [i18n], stubs: { teleport: true } } })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(reportService.sales).mockResolvedValue(salesResult)
    vi.mocked(reportService.profit).mockResolvedValue(profitResult)
    vi.mocked(reportService.debts).mockResolvedValue({ rows: [] })
    vi.mocked(reportService.export).mockResolvedValue(new Blob(['csv']))
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('loads the selected date range, charts sales, formats values and exports CSV', async () => {
    await mountView()
    const dates = wrapper.findAll('input[type="date"]')
    await dates[0]!.setValue('2026-02-01')
    await dates[1]!.setValue('2026-02-28')
    await flushPromises()

    expect(reportService.sales).toHaveBeenLastCalledWith({
      from: '2026-02-01',
      to: '2026-02-28',
      groupBy: 'day',
    })
    expect(wrapper.text()).toContain('2026-02-10')
    expect(wrapper.text()).toContain('$120.00')

    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(reportService.export).toHaveBeenCalledWith('sales', {
      from: '2026-02-01',
      to: '2026-02-28',
      groupBy: 'day',
      locationId: undefined,
    })
    expect(saveFile).toHaveBeenCalled()
  })

  it('shows empty and error states and translates report labels to Khmer', async () => {
    vi.mocked(reportService.sales).mockResolvedValue({ ...salesResult, rows: [] })
    await mountView()
    expect(wrapper.text()).toContain('No data')

    vi.mocked(reportService.profit).mockRejectedValueOnce(new Error('offline'))
    await wrapper.findAll('button')[2]!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    i18n.global.locale.value = 'km'
    await flushPromises()
    expect(wrapper.text()).toContain('របាយការណ៍')
    expect(wrapper.text()).toContain('នាំចេញ CSV')
  })

  it('shows four primary figures, with Total expenditure in place of money collected', async () => {
    vi.mocked(reportService.dashboard).mockResolvedValue({
      date: '2026-02-10',
      from: '2026-02-10',
      to: '2026-02-10',
      salesPaymentsUsd: '120.00',
      debtRepaymentsUsd: '5.00',
      collectedUsd: '125.00',
      newCreditUsd: '10.00',
      expenditureUsd: '64.25',
      outOfStockCount: 1,
      lowOnlyCount: 0,
      debtors: [],
      performance: [],
      salesCount: 3,
      salesUsd: '120.00',
      profitUsd: '50.00',
      cashUsd: '80.00',
      khqrUsd: '40.00',
      debtUsd: '40.00',
      lowStockCount: 1,
      lowStock: [
        {
          id: 'shop:1',
          locationId: '3',
          locationCode: 'SHOP_C',
          locationName: 'ផ្សារ',
          productId: '1',
          code: 'SKU-1',
          nameKm: 'ទំនិញ',
          nameEn: 'Product',
          quantity: '0.000',
          status: 'OUT',
        },
      ],
      topProducts: [
        { id: '1', nameKm: 'ទំនិញ', nameEn: 'Product', quantity: '2.000', salesUsd: '120.00' },
      ],
      customers: [
        {
          id: 'sale-1',
          receiptNo: 'RC-000001',
          createdAt: '2026-02-10T04:00:00Z',
          customerName: 'Sok Dara',
          totalUsd: '120.00',
          paymentMethods: ['CASH', 'KHQR'],
          creditUsd: '10.00',
        },
      ],
    })
    const dashboard = mount(DashboardView, {
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    await flushPromises()
    expect(dashboard.findAll('.dashboard-metric')).toHaveLength(4)
    const financial = dashboard.get('.dashboard-financial').text()
    expect(financial).toContain('Total expenditure')
    expect(financial).toContain('$64.25')
    expect(financial).not.toContain('Money collected')
    expect(dashboard.find('.dashboard-payment-details').exists()).toBe(false)
    expect(dashboard.find('.dashboard-top-products').exists()).toBe(false)
    expect(dashboard.findAll('.dashboard-metric button[aria-haspopup="dialog"]')).toHaveLength(2)
    expect(dashboard.findAll('.dashboard-metric button')).toHaveLength(4)
    const selectedRange = vi.mocked(reportService.dashboard).mock.lastCall?.[0]
    await dashboard.findAll('.dashboard-metric button[aria-haspopup="dialog"]')[0]!.trigger('click')
    await flushPromises()
    expect(reportService.dashboard).toHaveBeenLastCalledWith({
      ...selectedRange,
      page: 1,
      limit: 20,
    })
    expect(dashboard.text()).toContain('Total sales')
    expect(dashboard.text()).toContain('$120.00')
    expect(dashboard.text()).toContain('Cash received')
    expect(dashboard.text()).toContain('KHQR received')
    expect(dashboard.text()).toContain('Sok Dara')
    expect(dashboard.text()).toContain('RC-000001')
    expect(dashboard.text()).toContain('Product')
    expect(dashboard.text()).toContain('Out')
    dashboard.unmount()
  })

  it('shows genuine zero balances with compact empty states and no sales table', async () => {
    vi.mocked(reportService.dashboard).mockResolvedValue({
      date: '2026-12-14',
      from: '2026-12-14',
      to: '2026-12-14',
      salesPaymentsUsd: '0.00',
      debtRepaymentsUsd: '0.00',
      collectedUsd: '0.00',
      expenditureUsd: '0.00',
      newCreditUsd: '0.00',
      salesCount: 0,
      salesUsd: '0.00',
      profitUsd: '0.00',
      cashUsd: '0.00',
      khqrUsd: '0.00',
      debtUsd: '0.00',
      outOfStockCount: 0,
      lowOnlyCount: 0,
      lowStockCount: 0,
      debtors: [],
      performance: [],
      lowStock: [],
      topProducts: [],
      customers: [],
    })
    const dashboard = mount(DashboardView, {
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    await flushPromises()
    expect(dashboard.find('.dashboard-sales table').exists()).toBe(false)
    expect(dashboard.get('.dashboard-empty').text()).toBe('No sales for this period.')
    expect(dashboard.text()).toContain('No outstanding debt.')
    expect(dashboard.text()).toContain('No stock alerts.')
    expect(dashboard.get('.dashboard-debt-total strong').classes()).not.toContain('text-amber-700')
    expect(dashboard.find('[role="alert"]').exists()).toBe(false)
    expect(dashboard.find('[role="status"]').exists()).toBe(false)

    // The period filter is a BaseSelect; Custom dates adds the from / to fields.
    const filter = dashboard.get('[data-testid="period-filter"]')
    expect(filter.text()).toBe('Today')
    expect(dashboard.findAll('input[type="date"]')).toHaveLength(0)
    await filter.trigger('click')
    await dashboard.get('[role="option"][data-value="custom"]').trigger('click')
    expect(dashboard.findAll('input[type="date"]')).toHaveLength(2)

    // Print report prints the dashboard as it is on screen.
    await dashboard.get('[data-testid="dashboard-print"]').trigger('click')
    expect(printPage).toHaveBeenCalledOnce()
    dashboard.unmount()
  })

  it('shows members grouped by level and lists the top spenders', async () => {
    vi.mocked(reportService.members).mockResolvedValue({
      from: '2026-02-01',
      to: '2026-02-28',
      rows: [],
      byLevel: [{ level: 'Silver', memberCount: 1, spendUsd: '10.00' }],
      topSpenders: [
        {
          id: '1',
          code: 'MBR-1',
          name: 'Dara',
          level: 'Silver',
          salesCount: 1,
          spendUsd: '10.00',
        },
      ],
    })
    await mountView()
    await wrapper.findAll('button')[5]!.trigger('click')
    await flushPromises()
    expect(reportService.members).toHaveBeenCalled()
    expect(wrapper.text()).toContain('Members by level')
    expect(wrapper.text()).toContain('Top spenders')
    expect(wrapper.text()).toContain('Silver')
    expect(wrapper.text()).toContain('Dara')
  })
})
