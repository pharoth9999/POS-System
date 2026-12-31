import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useExchangeRate } from '@/composables/useExchangeRate'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { exchangeRateService } from '@/services/exchangeRateService'
import { memberService } from '@/services/memberService'
import { saleService } from '@/services/saleService'
import { stockService } from '@/services/stockService'
import { useCartStore } from '@/stores/cartStore'
import type { Location, ProductStock } from '@/types'
import { printReceipt } from '@/utils/print'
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
    current: vi.fn<typeof exchangeRateService.current>().mockResolvedValue({
      rate: '4073.0000',
      source: 'MANUAL',
      sourceRate: null,
      effectiveFrom: '2026-12-16T00:00:00.000Z',
    }),
    set: vi.fn<typeof exchangeRateService.set>(),
  },
}))
vi.mock('@/services/saleService', () => ({ saleService: { create: vi.fn<(...args: unknown[]) => unknown>() } }))
vi.mock('@/utils/print', () => ({ printReceipt: vi.fn<typeof printReceipt>() }))
vi.mock('@/services/memberService', () => ({
  memberService: {
    list: vi.fn<typeof memberService.list>().mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    }),
    create: vi.fn<typeof memberService.create>(),
  },
}))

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
    global: { plugins: [i18n], stubs: { teleport: true, ReceiptPrint: true } },
  })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof mountPos>>
const quantityInput = (w: Wrapper) => w.get<HTMLInputElement>('input[type="number"]')
const addProduct = 'button[aria-label="Add item: Gas stove"]'
/** Sells one gas stove for the exact amount in cash, choosing the paper size in the payment dialog. */
async function sell(w: Wrapper, paper: '80mm' | 'A4') {
  vi.mocked(saleService.create).mockResolvedValueOnce({
    receiptNo: 'R-000123',
    createdAt: '2026-12-31T00:00:00.000Z',
    customerName: null,
    items: [{ productName: 'Gas stove', quantity: '1.000', unitPrice: '150.00', lineTotal: '150.00' }],
    total: '150.00',
    totalKhr: '610950',
    payments: [{ direction: 'IN', currency: 'USD', amount: '150.00' }],
    creditAmount: '0.00',
  } as unknown as Awaited<ReturnType<typeof saleService.create>>)
  await w.get(addProduct).trigger('click')
  await w.findAll('button').find((b) => b.text() === i18n.global.t('pos.pay'))!.trigger('click')
  await w.get(`[data-paper="${paper}"]`).trigger('click')
  await w.get('[data-testid="payment-exact"]').trigger('click')
  await w.get('[data-testid="payment-submit"]').trigger('click')
  await flushPromises()
}
const lastToast = () => useToast().toasts.value.at(-1)?.message

describe('PosView', () => {
  beforeEach(() => {
    useExchangeRate().rate.value = ''
    localStorage.clear()
    vi.mocked(printReceipt).mockReset()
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
    expect(w.get<HTMLButtonElement>(addProduct).element.disabled).toBe(true)
  })

  it('adds via the product card and stops at the stock limit', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'ចង្ក្រានហ្គាស', unitPrice: '150.00' }, '4')
    const w = await mountPos()

    try {
      expect(w.get('[data-testid="cart-line"]').findAll('button')).toHaveLength(2)
      const card = w.get<HTMLButtonElement>(addProduct)
      expect(cart.lines[0]!.quantity).toBe('4')
      await card.trigger('click')
      expect(cart.lines[0]!.quantity).toBe('5')
      expect(card.element.disabled).toBe(true)

      await quantityInput(w).setValue('abc')
      await quantityInput(w).trigger('change')
      expect(cart.lines[0]!.quantity).toBe('5')
    } finally {
      w.unmount()
    }
  })

  it('lowers a cart line that is already above the stock when the page loads', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'ចង្ក្រានហ្គាស', unitPrice: '150.00' }, '1000')
    await mountPos()

    expect(cart.lines[0]!.quantity).toBe('5')
    expect(lastToast()).toBe('Some quantities were lowered to what is in stock.')
  })

  it('uses buttons for payment and clearing the cart', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'Gas stove', unitPrice: '150.00' })
    const wrapper = await mountPos()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4' }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('kbd').exists()).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(cart.lines).toHaveLength(1)

    const clearButton = wrapper.findAll('button').find(button => button.text() === 'Clear cart')
    expect(clearButton).toBeDefined()
    await clearButton?.trigger('click')
    expect(cart.isEmpty).toBe(true)
    wrapper.unmount()
  })

  it('adds on card clicks and highlights the card in the cart', async () => {
    const wrapper = await mountPos()
    const cart = useCartStore()
    const card = wrapper.get(addProduct)

    try {
      expect(card.classes()).toContain('border-slate-200')
      await card.trigger('click')
      expect(cart.lines[0]?.quantity).toBe('1')
      expect(card.classes()).toContain('border-brand-600')
      await card.trigger('click')
      expect(cart.lines[0]?.quantity).toBe('2')
    } finally {
      wrapper.unmount()
    }
  })

  it('updates the checkout total when the shared rate changes', async () => {
    const cart = useCartStore()
    cart.addItem({ productId: '7', name: 'Gas stove', unitPrice: '150.00' })
    const wrapper = await mountPos()

    try {
      expect(wrapper.get('[data-testid="pos-total-khr"]').text()).toContain('610,950')
      useExchangeRate().rate.value = '4100.0000'
      await flushPromises()

      expect(wrapper.get('[data-testid="pos-total-khr"]').text()).toContain('615,000')
      expect(cart.lines).toHaveLength(1)

      const pay = wrapper.findAll('button').find(button => button.text() === i18n.global.t('pos.pay'))
      expect(pay).toBeDefined()
      await pay?.trigger('click')
      expect(wrapper.get('[data-testid="payment-total-khr"]').text()).toContain('615,000')
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['80mm', 'A4'] as const)('prints on %s right after the sale, with no second dialog', async (paper) => {
    const wrapper = await mountPos()
    try {
      // The receipt must already be on the page when printing starts.
      vi.mocked(printReceipt).mockImplementation(async () => {
        expect(wrapper.find('receipt-print-stub').exists()).toBe(true)
      })
      await sell(wrapper, paper)

      expect(printReceipt).toHaveBeenCalledExactlyOnceWith(paper)
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
      expect(useCartStore().isEmpty).toBe(true)
      expect(lastToast()).toBe('Sale recorded.')
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps the sale and says so when the receipt does not print', async () => {
    const wrapper = await mountPos()
    try {
      vi.mocked(printReceipt).mockRejectedValueOnce(new Error('no printer'))
      await sell(wrapper, '80mm')

      expect(useCartStore().isEmpty).toBe(true)
      expect(lastToast()).toContain('The sale was saved')
    } finally {
      wrapper.unmount()
    }
  })

  it('adds a member from the search picker and selects them for the sale', async () => {
    vi.mocked(memberService.create).mockResolvedValueOnce({
      id: '11',
      code: 'MBR-00011',
      name: 'Sok Dara',
      phone: null,
      levelId: null,
      level: null,
      visitCount: 0,
      totalSpend: '0.00',
      debtBalance: '0.00',
      createdBy: null,
      createdAt: '2026-12-16T00:00:00.000Z',
    })
    const wrapper = await mountPos()

    try {
      await wrapper.get('[data-testid="member-picker"]').trigger('click')
      const addMember = wrapper.findAll('button').find(button => button.text().includes('Add member'))
      expect(addMember).toBeDefined()
      await addMember?.trigger('click')

      const dialog = wrapper.get('[role="dialog"]')
      await dialog.get('input[required]').setValue(' Sok Dara ')
      await dialog.get('form').trigger('submit')
      await flushPromises()

      expect(memberService.create).toHaveBeenCalledWith({ name: 'Sok Dara' })
      expect(wrapper.text()).toContain('Sok Dara')
      expect(wrapper.text()).toContain('MBR-00011')
      expect(wrapper.find('[data-testid="member-picker"]').exists()).toBe(false)
      expect(lastToast()).toBe('Member added.')
    } finally {
      wrapper.unmount()
    }
  })
})
