import { AxiosError, type AxiosResponse } from 'axios'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import type { StockInHistoryDetail, StockInHistoryEntry } from '@/types'
import StockHistoryView from '@/views/StockHistoryView.vue'

const unit = { id: 'u1', nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'pcs' }
const fan = { id: '1', code: 'FA-092923', nameKm: 'កង្ហារ', nameEn: 'Baby Fan' }
const stove = { id: '2', code: 'GAS-004529', nameKm: 'ចង្ក្រានហ្គាស', nameEn: 'Gas stove' }
const blender = { id: '3', code: 'LB-53027', nameKm: 'ម៉ាស៊ីនក្រឡុក', nameEn: 'Blender' }
const juicer = { id: '4', code: 'JU-1', nameKm: 'ម៉ាស៊ីនច្របាច់', nameEn: 'Juicer' }

const PURCHASE: StockInHistoryEntry = {
  id: '20',
  createdAt: '2026-12-11T07:32:00.000Z',
  type: 'PURCHASE',
  locationId: '1',
  purchaseId: '7',
  supplier: { id: 's4', code: 'SUP-005', name: 'China Supplier' },
  reason: null,
  user: { id: '1', fullName: 'Administrator' },
  lineCount: 4,
  totalCost: '127900.00',
  products: [fan, stove, blender],
}
const ADJUSTMENT: StockInHistoryEntry = {
  id: '19',
  createdAt: '2026-12-10T03:00:00.000Z',
  type: 'ADJUSTMENT',
  locationId: '1',
  purchaseId: null,
  supplier: null,
  reason: 'Opening stock',
  user: null,
  lineCount: 1,
  totalCost: '6.00',
  products: [fan],
}
const DETAIL: StockInHistoryDetail = {
  ...PURCHASE,
  lines: [
    { id: '20', product: { ...fan, unit }, quantity: '100.000', unitCost: '10.00', lineTotal: '1000.00' },
    { id: '21', product: { ...stove, unit }, quantity: '1000.000', unitCost: '120.00', lineTotal: '120000.00' },
    { id: '22', product: { ...blender, unit }, quantity: '100.000', unitCost: '69.00', lineTotal: '6900.00' },
    { id: '23', product: { ...juicer, unit }, quantity: '0.000', unitCost: '0.00', lineTotal: '0.00' },
  ],
}

vi.mock('@/services/stockService', () => ({
  stockService: {
    inHistory: vi.fn<typeof stockService.inHistory>(async () => ({
      items: [PURCHASE, ADJUSTMENT],
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    })),
    inHistoryEntry: vi.fn<typeof stockService.inHistoryEntry>(async () => DETAIL),
    deleteStockIn: vi.fn<typeof stockService.deleteStockIn>(async () => {}),
  },
}))
vi.mock('@/services/supplierService', () => ({
  supplierService: {
    active: vi.fn<typeof supplierService.active>(async () => [
      { id: 's4', code: 'SUP-005', name: 'China Supplier', isActive: true, createdAt: '2026-12-01T00:00:00.000Z' },
    ]),
  },
}))

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(StockHistoryView, {
    global: { plugins: [i18n], stubs: { teleport: true, RouterLink: { template: '<a><slot /></a>' } } },
  })
  await flushPromises()
  return wrapper
}

describe('StockHistoryView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists one row per stock in: type, supplier or reason, product count with a preview, total and who', async () => {
    const wrapper = await mountPage()

    expect(stockService.inHistory).toHaveBeenCalledWith({ page: 1, limit: 20 })
    expect(wrapper.get('[data-testid="history-count"]').text()).toBe('2 stock ins')
    const [purchase, adjustment] = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(purchase).toContain('Purchase')
    expect(purchase).toContain('China Supplier')
    expect(purchase).toContain('4 products')
    expect(purchase).toContain('Baby Fan, Gas stove, Blender +1 more')
    expect(purchase).toContain('$127,900.00')
    expect(purchase).toContain('Administrator')
    expect(adjustment).toContain('Adjustment')
    expect(adjustment).toContain('Opening stock')
    expect(adjustment).toContain('1 product')
    expect(adjustment).toContain('System')
  })

  it('opens a stock in from its date, in a window with every product line and its total', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('[data-testid="history-open"]')[0]!.trigger('click')
    await flushPromises()

    expect(stockService.inHistoryEntry).toHaveBeenCalledWith('20')
    const detail = wrapper.get('[data-testid="history-detail"]')
    const lines = detail.findAll('tbody tr').map((row) => row.text())
    expect(lines).toHaveLength(4)
    expect(lines[0]).toContain('Baby Fan')
    expect(lines[0]).toContain('+100')
    expect(lines[0]).toContain('$10.00')
    expect(lines[0]).toContain('$1,000.00')
    expect(lines[1]).toContain('Gas stove')
    expect(lines[3]).toContain('Juicer')
    expect(detail.text()).toContain('China Supplier')
    expect(wrapper.get('[data-testid="history-detail-total"]').text()).toBe('$127,900.00')
  })

  it('opens it from the product count too', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('[data-testid="history-products"]')[1]!.trigger('click')
    await flushPromises()

    expect(stockService.inHistoryEntry).toHaveBeenCalledWith('19')
    expect(wrapper.find('[data-testid="history-detail"]').exists()).toBe(true)
  })

  it('deletes a stock in after a confirmation, and keeps the window open with why it was refused', async () => {
    const wrapper = await mountPage()
    const confirm = async () => {
      await wrapper.findAll('[data-testid="history-delete"] button')[0]!.trigger('click')
      expect(stockService.deleteStockIn).not.toHaveBeenCalled()
      await wrapper.get('[data-testid="history-delete-confirm"]').trigger('click')
      await flushPromises()
    }

    vi.mocked(stockService.deleteStockIn).mockRejectedValueOnce(
      new AxiosError('Conflict', undefined, undefined, undefined, {
        status: 409,
        data: {},
        headers: {},
      } as unknown as AxiosResponse),
    )
    await confirm()
    expect(wrapper.get('[role="alert"]').text()).toContain('already been sold')

    vi.mocked(stockService.deleteStockIn).mockClear()
    vi.mocked(stockService.inHistory).mockClear()
    await confirm()
    expect(stockService.deleteStockIn).toHaveBeenCalledWith('20')
    expect(stockService.inHistory).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="history-delete-confirm"]').exists()).toBe(false)
  })

  it('sends the type and supplier filters to the backend, back on page 1', async () => {
    const wrapper = await mountPage()

    const pick = async (label: string, value: string) => {
      const box = wrapper.findAll('[role="combobox"]').find((item) => item.text().includes(label))!
      await box.trigger('click')
      await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
      await flushPromises()
    }
    await pick('All types', 'ADJUSTMENT')
    expect(stockService.inHistory).toHaveBeenLastCalledWith({ page: 1, limit: 20, type: 'ADJUSTMENT' })

    await pick('All suppliers', 's4')
    expect(stockService.inHistory).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      type: 'ADJUSTMENT',
      supplierId: 's4',
    })
  })
})
