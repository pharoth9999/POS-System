import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useExchangeRate } from '@/composables/useExchangeRate'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { exchangeRateService } from '@/services/exchangeRateService'
import { printReceipt } from '@/utils/print'
import { saleService } from '@/services/saleService'
import { memberService } from '@/services/memberService'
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
vi.mock('@/utils/print', () => ({ printReceipt: vi.fn<(...args: unknown[]) => unknown>() }))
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
const lastToast = () => useToast().toasts.value.at(-1)?.message

describe('PosView', () => {
  beforeEach(() => {
    useExchangeRate().rate.value = ''
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    for (const item of useToast().toasts.value) useToast().dismiss(item.id)
    vi.mocked(stockService.allProducts).mockResolvedValue([gasStove])
  })

  it('shows skeleton cards while the products load, never "No data"', async () => {
    let finish!: (products: ProductStock[]) => void
    vi.mocked(stockService.allProducts).mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    )
    const w = await mountPos()
    expect(w.find('[data-testid="skeleton"]').exists()).toBe(true)
    expect(w.text()).not.toContain('No data')

    finish([gasStove])
    await flushPromises()
    expect(w.find('[data-testid="skeleton"]').exists()).toBe(false)
    expect(w.find(addProduct).exists()).toBe(true)
  })

  it('removes the skeleton and shows the error when the products fail to load', async () => {
    vi.mocked(stockService.allProducts).mockRejectedValue(new Error('down'))
    const w = await mountPos()
    expect(w.find('[data-testid="skeleton"]').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(true)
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

  it('on a phone, opens the cart from the bar and returns when it empties', async () => {
    const w = await mountPos()
    expect(w.find('[data-testid="view-cart"]').exists()).toBe(false)

    await w.get(addProduct).trigger('click')
    const bar = w.get('[data-testid="view-cart"]')
    expect(bar.text()).toContain('View cart')
    expect(bar.text()).toContain('$150.00')
    await bar.trigger('click')
    expect(w.find('[data-testid="back-to-products"]').exists()).toBe(true)

    useCartStore().clear()
    await flushPromises()
    expect(w.find('[data-testid="back-to-products"]').exists()).toBe(false)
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

  it('prints the receipt only for Save & print', async () => {
    vi.mocked(saleService.create).mockResolvedValue({
      receiptNo: 'RC-1',
      createdAt: '2026-12-31T03:00:00.000Z',
      customerName: null,
      items: [],
      total: '150.00',
      totalKhr: '610950',
      payments: [],
      creditAmount: '0.00',
    } as never)
    const cart = useCartStore()
    const wrapper = await mountPos()
    const sell = async (button: string) => {
      cart.addItem({ productId: '7', name: 'Gas stove', unitPrice: '150.00' })
      await flushPromises()
      await wrapper.findAll('button').find((b) => b.text() === i18n.global.t('pos.pay'))!.trigger('click')
      await wrapper.get('[data-testid="payment-exact"]').trigger('click')
      await wrapper.get(`[data-testid="${button}"]`).trigger('click')
      await flushPromises()
    }

    try {
      await sell('payment-submit-only')
      expect(printReceipt).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="receipt-paper-80mm"]').exists()).toBe(false)

      await sell('payment-submit')
      expect(printReceipt).toHaveBeenCalledTimes(1)
      expect(wrapper.find('[data-testid="receipt-paper-80mm"]').exists()).toBe(true)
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

  it('sells cases and cans of one product from the same stock', async () => {
    const juice = {
      ...gasStove,
      id: '9',
      nameEn: 'Juice',
      sellPrice: '9.60',
      unit: { id: '2', nameKm: 'កេស', nameEn: 'Case', abbreviation: null, isActive: true },
      miniUnit: { id: '3', nameKm: 'កំប៉ុង', nameEn: 'Can', abbreviation: null, isActive: true },
      miniPerUnit: 24,
      miniSellPrice: '0.50',
      available: '49.000',
      quantity: '49.000',
    } as unknown as ProductStock
    vi.mocked(stockService.allProducts).mockResolvedValue([juice])
    const cart = useCartStore()
    const w = await mountPos()
    const card = () => w.get<HTMLButtonElement>('button[aria-label^="Add item: Juice"]')
    const pick = (unit: 'main' | 'mini') =>
      w.get(`[data-testid="sell-unit"] [data-value="${unit}"]`).trigger('click')
    try {
      await card().trigger('click')
      await pick('mini')
      await card().trigger('click')
      await card().trigger('click')
      expect(cart.lines.map((line) => [!!line.mini, line.quantity])).toEqual([
        [false, '1'],
        [true, '2'],
      ])
      expect(cart.total).toBe('10.60')
      // 23 cans are left: not enough for a second case.
      expect(card().element.disabled).toBe(false)
      await pick('main')
      expect(card().element.disabled).toBe(true)
      await pick('mini')

      // The can line may not take the cans that the case line already uses.
      const input = w.findAll<HTMLInputElement>('input[type="number"]')[1]!
      await input.setValue('40')
      await input.trigger('change')
      expect(cart.lines[1]!.quantity).toBe('25')
      expect(card().element.disabled).toBe(true)
    } finally {
      w.unmount()
    }
  })
})
