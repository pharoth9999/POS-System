import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { printReceipt } from '@/utils/print'

import { i18n } from '@/locales'
import { saleService } from '@/services/saleService'
import type { SaleSummary } from '@/types'
import WheelDatePicker from '@/components/base/WheelDatePicker.vue'
import SalesHistoryView from '@/views/SalesHistoryView.vue'

const base: SaleSummary = {
  id: '5',
  receiptNo: 'RC-000005',
  locationId: '3',
  cashierId: '2',
  cashierName: 'Dara Cashier',
  memberId: null,
  customerName: null,
  customerPhone: null,
  total: '163.00',
  paidAmount: '163.00',
  creditAmount: '0.00',
  rate: '4073.0000',
  totalKhr: '663899',
  roundingUsd: '0.00',
  status: 'COMPLETED',
  createdAt: '2026-12-20T03:00:00.000Z',
}
const ROWS: SaleSummary[] = [
  base,
  {
    ...base,
    id: '4',
    receiptNo: 'RC-000004',
    memberId: '9',
    customerName: 'Sok Dara',
    cashierId: '7',
    cashierName: 'Admin User',
    paidAmount: '100.00',
    creditAmount: '63.00',
  },
  { ...base, id: '3', receiptNo: 'RC-000003', status: 'VOIDED' },
]

vi.mock('@/services/saleService', () => ({
  saleService: {
    list: vi.fn<typeof saleService.list>(async () => ({
      items: ROWS,
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
    })),
    summary: vi.fn<typeof saleService.summary>(async () => ({
      totalUsd: '489.00',
      paidUsd: '263.00',
      creditUsd: '63.00',
      count: 2,
    })),
    get: vi.fn<typeof saleService.get>(),
  },
}))

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
const todayQuery = { page: 1, limit: 20, from: today, to: today }

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(SalesHistoryView, {
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

vi.mock('@/utils/print', () => ({ printReceipt: vi.fn<typeof printReceipt>() }))

describe('SalesHistoryView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists sales with customer, cashier, amounts and a Paid / Credit / Voided status', async () => {
    const wrapper = await mountPage()

    expect(saleService.list).toHaveBeenCalledWith(todayQuery)
    const [paid, credit, voided] = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(paid).toContain('RC-000005')
    expect(paid).toContain('General')
    expect(paid).toContain('Paid')
    expect(credit).toContain('Sok Dara')
    expect(credit).toContain('$63.00')
    expect(credit).toContain('Credit')
    expect(voided).toContain('Voided')
    expect(wrapper.findAll('th').map((th) => th.text())).toContain('Cashier')
    expect(wrapper.findAll('[data-testid="sales-cashier"]').map((c) => c.text())).toEqual([
      'Dara Cashier',
      'Admin User',
      'Dara Cashier',
    ])
  })

  it('shows totals for the filtered sales above the table', async () => {
    const wrapper = await mountPage()
    expect(saleService.summary).toHaveBeenLastCalledWith({ from: today, to: today })
    const cards = wrapper.findAll('.sales-metric').map((card) => card.text())
    expect(cards).toEqual(['Total sales$489.00', 'Paid$263.00', 'Credit$63.00', 'Transactions2'])
  })

  it('filters by period on the backend, like the Dashboard', async () => {
    const wrapper = await mountPage()
    const choose = async (value: string) => {
      await wrapper.get('[data-testid="sales-period"]').trigger('click')
      await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
      await flushPromises()
    }
    expect(saleService.list).toHaveBeenLastCalledWith(todayQuery)

    await choose('all')
    expect(saleService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20 })

    await choose('today')
    expect(saleService.list).toHaveBeenLastCalledWith(todayQuery)

    await choose('custom')
    const [from, to] = wrapper.findAllComponents(WheelDatePicker)
    from!.vm.$emit('update:modelValue', '2026-12-01')
    to!.vm.$emit('update:modelValue', '2026-12-20')
    await flushPromises()
    expect(saleService.list).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      from: '2026-12-01',
      to: '2026-12-20',
    })

    vi.mocked(saleService.list).mockClear()
    wrapper.findAllComponents(WheelDatePicker)[0]!.vm.$emit('update:modelValue', '2026-12-25')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'The start date must be on or before the end date.',
    )
    expect(saleService.list).not.toHaveBeenCalled()

    await choose('all')
    expect(saleService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20 })
  })

  it('opens the receipt of a sale', async () => {
    vi.mocked(saleService.get).mockResolvedValue({
      id: '5',
      receiptNo: 'RC-000005',
      createdAt: base.createdAt,
      cashierName: 'Dara Cashier',
      memberName: null,
      customerName: null,
      status: 'COMPLETED',
      totalKhr: '663899',
      total: '163.00',
      paidAmount: '163.00',
      creditAmount: '0.00',
      items: [
        {
          id: '1',
          productName: 'Gas stove',
          productCode: 'PRD-000007',
          quantity: '1.000',
          unitPrice: '163.00',
          lineTotal: '163.00',
        },
      ],
      payments: [],
    })
    const wrapper = await mountPage()

    await wrapper.get('[data-testid="sales-receipt"]').trigger('click')
    await flushPromises()

    expect(saleService.get).toHaveBeenCalledWith('5')
    expect(wrapper.text()).toContain('Gas stove')
    expect(wrapper.text()).toContain('PRD-000007')
    expect(wrapper.get('[data-testid="sale-reprint"]').attributes('disabled')).toBeUndefined()
  })

  it('has view and print icons on each row; a voided sale cannot be printed', async () => {
    vi.mocked(saleService.get).mockResolvedValue({
      id: '5',
      receiptNo: 'RC-000005',
      createdAt: base.createdAt,
      cashierName: 'Dara Cashier',
      memberName: null,
      customerName: null,
      status: 'COMPLETED',
      total: '163.00',
      totalKhr: '663899',
      paidAmount: '163.00',
      creditAmount: '0.00',
      items: [],
      payments: [],
    })
    const wrapper = await mountPage()
    const prints = wrapper.findAll('[data-testid="sales-print"] button')
    expect(wrapper.findAll('[data-testid="sales-view"]')).toHaveLength(3)
    expect(prints).toHaveLength(3)
    expect(prints[2]!.attributes('disabled')).toBeDefined()

    await prints[0]!.trigger('click')
    await flushPromises()
    expect(saleService.get).toHaveBeenCalledWith('5')
    expect(printReceipt).toHaveBeenCalled()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })
})
