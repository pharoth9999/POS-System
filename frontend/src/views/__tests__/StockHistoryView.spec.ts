import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import type { StockInHistoryItem } from '@/types'
import StockHistoryView from '@/views/StockHistoryView.vue'

const unit = { id: 'u1', nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'pcs' }
const ITEMS: StockInHistoryItem[] = [
  {
    id: '20',
    createdAt: '2026-12-11T07:32:00.000Z',
    type: 'PURCHASE',
    locationId: '1',
    product: { id: '1', code: 'FA-092923', nameKm: 'កង្ហារ', nameEn: 'Baby Fan', unit },
    quantity: '3.000',
    unitCost: '2.25',
    lineTotal: '6.75',
    purchaseId: '7',
    supplier: { id: 's4', code: 'ABV', name: 'Angkor Beverages' },
    reason: null,
    user: { id: '1', fullName: 'Dara Sok' },
  },
  {
    id: '19',
    createdAt: '2026-12-10T03:00:00.000Z',
    type: 'ADJUSTMENT',
    locationId: '1',
    product: { id: '2', code: 'GAS-004529', nameKm: 'ចង្ក្រានហ្គាស', nameEn: 'Gas stove', unit },
    quantity: '4.000',
    unitCost: '1.50',
    lineTotal: '6.00',
    purchaseId: null,
    supplier: null,
    reason: 'Opening stock',
    user: null,
  },
]

vi.mock('@/services/stockService', () => ({
  stockService: {
    inHistory: vi.fn<typeof stockService.inHistory>(async () => ({
      items: ITEMS,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    })),
  },
}))
vi.mock('@/services/supplierService', () => ({
  supplierService: {
    active: vi.fn<typeof supplierService.active>(async () => [
      { id: 's4', code: 'ABV', name: 'Angkor Beverages', isActive: true, createdAt: '2026-12-01T00:00:00.000Z' },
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

  it('lists each stock-in line: product, type, +quantity, cost, supplier or reason, and who', async () => {
    const wrapper = await mountPage()

    expect(stockService.inHistory).toHaveBeenCalledWith({ page: 1, limit: 20 })
    expect(wrapper.get('[data-testid="history-count"]').text()).toBe('2 lines')
    const [purchase, adjustment] = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(purchase).toContain('Baby Fan')
    expect(purchase).toContain('FA-092923')
    expect(purchase).toContain('Purchase')
    expect(purchase).toContain('+3')
    expect(purchase).toContain('$2.25')
    expect(purchase).toContain('$6.75')
    expect(purchase).toContain('Angkor Beverages')
    expect(purchase).toContain('Dara Sok')
    expect(adjustment).toContain('Adjustment')
    expect(adjustment).toContain('Opening stock')
    expect(adjustment).toContain('System')
  })

  it('sends the type and supplier filters to the backend, back on page 1', async () => {
    const wrapper = await mountPage()

    const open = async (label: string, value: string) => {
      const select = wrapper
        .findAll('[role="combobox"]')
        .find((box) => box.attributes('aria-label') === label || box.text().includes(label))!
      await select.trigger('click')
      await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
      await flushPromises()
    }
    await open('All types', 'ADJUSTMENT')
    expect(stockService.inHistory).toHaveBeenLastCalledWith({ page: 1, limit: 20, type: 'ADJUSTMENT' })

    await open('All suppliers', 's4')
    expect(stockService.inHistory).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      type: 'ADJUSTMENT',
      supplierId: 's4',
    })
  })
})
