import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { stockService } from '@/services/stockService'
import { useCartStore } from '@/stores/cartStore'
import type { Location, ProductStock } from '@/types'
import PosView from '@/views/PosView.vue'

vi.mock('@/services/locationService', () => ({
  locationService: {
    list: vi.fn<() => Promise<Location[]>>().mockResolvedValue([
      { id: '3', code: 'SHOP_C', name: 'Shop C', type: 'SHOP', canSell: true, isActive: true },
    ]),
  },
}))
vi.mock('@/services/categoryService', () => ({
  categoryService: {
    list: vi.fn<(...args: unknown[]) => unknown>().mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 100, total: 0, totalPages: 0 },
    }),
  },
}))
vi.mock('@/services/stockService', () => ({
  stockService: { allProducts: vi.fn<(...args: unknown[]) => unknown>() },
}))
vi.mock('@/services/exchangeRateService', () => ({
  exchangeRateService: {
    current: vi.fn<(...args: unknown[]) => unknown>().mockResolvedValue({ rate: '4073.0000' }),
  },
}))
vi.mock('@/services/saleService', () => ({ saleService: { create: vi.fn<(...args: unknown[]) => unknown>() } }))

const gasStove = {
  id: '7',
  code: 'GAS-004529',
  nameKm: 'ចង្ក្រានហ្គាស',
  nameEn: 'Gas stove',
  categoryId: '1',
  category: { id: '1', nameKm: 'គ្រឿងអគ្គិសនី', nameEn: 'Electronics', isActive: true },
  unit: { id: '1', nameKm: 'គ្រឿង', nameEn: 'Piece', abbreviation: 'pcs', isActive: true },
  imageUrl: null,
  thumbnailUrl: null,
  sellPrice: '150.00',
  available: '5.000',
  quantity: '5.000',
} as unknown as ProductStock

async function mountPos() {
  const wrapper = mount(PosView, {
    global: { plugins: [i18n], stubs: { teleport: true, MemberPicker: true, ReceiptPrint: true } },
  })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof mountPos>>
const quantityInput = (w: Wrapper) => w.get<HTMLInputElement>('input[type="number"]')
const increase = (w: Wrapper) => w.get('[data-testid="cart-increase"]')
const lastToast = () => useToast().toasts.value.at(-1)?.message

describe('PosView cart stock limit', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    for (const item of useToast().toasts.value) useToast().dismiss(item.id)
    vi.mocked(stockService.allProducts).mockResolvedValue([gasStove])
  })

  it('does not let a typed quantity go over the stock', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'ចង្ក្រានហ្គាស', unitPrice: '150.00' }, '2')
    const w = await mountPos()

    await quantityInput(w).setValue('1000')
    await quantityInput(w).trigger('change')
    expect(cart.lines[0]!.quantity).toBe('5')
    expect(quantityInput(w).element.value).toBe('5')
    expect(lastToast()).toBe('Only 5 in stock.')
    expect(increase(w).attributes('disabled')).toBeDefined()
  })

  it('+ stops at the stock and a bad entry keeps the old quantity', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'ចង្ក្រានហ្គាស', unitPrice: '150.00' }, '4')
    const w = await mountPos()

    expect(increase(w).attributes('disabled')).toBeUndefined()
    await increase(w).trigger('click')
    expect(cart.lines[0]!.quantity).toBe('5')
    expect(increase(w).attributes('disabled')).toBeDefined()

    await quantityInput(w).setValue('abc')
    await quantityInput(w).trigger('change')
    expect(cart.lines[0]!.quantity).toBe('5')
  })

  it('lowers a cart line that is already above the stock when the page loads', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'ចង្ក្រានហ្គាស', unitPrice: '150.00' }, '1000')
    await mountPos()

    expect(cart.lines[0]!.quantity).toBe('5')
    expect(lastToast()).toBe('Some quantities were lowered to what is in stock.')
  })
})
