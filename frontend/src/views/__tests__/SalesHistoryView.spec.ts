import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
    get: vi.fn<typeof saleService.get>(),
  },
}))

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(SalesHistoryView, {
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('SalesHistoryView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists sales with customer, amounts and a Paid / Credit / Voided status', async () => {
    const wrapper = await mountPage()

    expect(saleService.list).toHaveBeenCalledWith({ page: 1, limit: 20 })
    expect(wrapper.get('[data-testid="sales-count"]').text()).toBe('Total • 3 sales')
    const [paid, credit, voided] = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(paid).toContain('RC-000005')
    expect(paid).toContain('General')
    expect(paid).toContain('Paid')
    expect(credit).toContain('Sok Dara')
    expect(credit).toContain('$63.00')
    expect(credit).toContain('Credit')
    expect(voided).toContain('Voided')
  })

  it('filters by period on the backend, like the Dashboard', async () => {
    const wrapper = await mountPage()
    const choose = async (value: string) => {
      await wrapper.get('[data-testid="sales-period"]').trigger('click')
      await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
      await flushPromises()
    }
    expect(saleService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20 })

    await choose('today')
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Phnom_Penh' }).format(
      new Date(),
    )
    expect(saleService.list).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      from: today,
      to: today,
    })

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
      total: '163.00',
      paidAmount: '163.00',
      creditAmount: '0.00',
      items: [
        {
          id: '1',
          productName: 'Gas stove',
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
  })
})
