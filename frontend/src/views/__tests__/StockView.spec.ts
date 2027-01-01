import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { locationService } from '@/services/locationService'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import { useToast } from '@/composables/useToast'
import type { Location, LocationStockSummary, ProductStock } from '@/types'
import ProductEditorModal from '@/components/products/ProductEditorModal.vue'
import { categoryService } from '@/services/categoryService'
import { unitService } from '@/services/unitService'
import StockView from '@/views/StockView.vue'

const locations: Location[] = [
  { id: '1', code: 'WH_A', name: 'ឃ្លាំងពូជា', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '2', code: 'WH_B', name: 'ផ្ទះ', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '3', code: 'SHOP_C', name: 'ផ្សារ', type: 'SHOP', canSell: true, isActive: true },
  {
    id: '4',
    code: 'IN_TRANSIT',
    name: 'In Transit',
    type: 'TRANSIT',
    canSell: false,
    isActive: true,
  },
]
const SUMMARY: LocationStockSummary[] = [
  { locationId: '1', products: 3, quantity: '6150.500' },
  { locationId: '2', products: 1, quantity: '1.000' },
  { locationId: '3', products: 0, quantity: '0.000' },
  { locationId: '4', products: 0, quantity: '0.000' },
]

const category = { id: 'c1', nameKm: 'គ្រឿងអេឡិចត្រូនិច', nameEn: 'Electronics' }
const unit = { id: 'u1', nameKm: 'គ្រឿង', nameEn: 'Item' }
const product = (id: string, overrides: Partial<ProductStock>) =>
  ({
    id,
    code: `LB-${id}`,
    nameKm: `ម៉ាស៊ីន ${id}`,
    nameEn: `Blender ${id}`,
    category,
    unit,
    buyPrice: '49.00',
    sellPrice: '69.00',
    isActive: true,
    imageUrl: null,
    thumbnailUrl: null,
    quantity: '10.000',
    held: '0.000',
    available: '10.000',
    stockStatus: 'LOW',
    updatedAt: '2026-12-09T00:00:00.000Z',
    lastSupplier: null,
    ...overrides,
  }) as ProductStock
const NEVER_STOCKED = product('3', { nameEn: 'Juicer 3', quantity: '0.000', stockStatus: 'OUT' })
const PRODUCTS = [
  product('1', {
    imageUrl: 'http://img/1.webp',
    thumbnailUrl: 'http://img/1-thumb.webp',
    lastSupplier: { id: 's4', code: 'ABV', name: 'Angkor Beverages' },
  }),
  product('2', { quantity: '0.000', available: '0.000', stockStatus: 'OUT' }),
]

const push = vi.hoisted(() => vi.fn<(to: unknown) => void>())
/** The current route: 'stock' (back office) or 'posStock' (POS, view only). */
const route = vi.hoisted(() => ({ name: 'stock' }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }), useRoute: () => route }))

vi.mock('@/services/categoryService', () => ({
  categoryService: {
    list: vi.fn<typeof categoryService.list>(async () => ({
      items: [{ ...category, isActive: true }],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }) as Awaited<ReturnType<typeof categoryService.list>>),
  },
}))
vi.mock('@/services/unitService', () => ({
  unitService: {
    list: vi.fn<typeof unitService.list>(async () => ({
      items: [{ ...unit, abbreviation: null, isActive: true }],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }) as Awaited<ReturnType<typeof unitService.list>>),
  },
}))
vi.mock('@/services/locationService', () => ({
  locationService: { list: vi.fn<() => Promise<Location[]>>(async () => locations) },
}))
vi.mock('@/services/supplierService', () => ({
  supplierService: { active: vi.fn<typeof supplierService.active>(async () => []) },
}))
vi.mock('@/services/stockService', () => ({
  stockService: {
    // The table asks for what the location holds; Stock in asks for every active product.
    allProducts: vi.fn<typeof stockService.allProducts>(async (_id, filters) =>
      filters?.isActive ? [...PRODUCTS, NEVER_STOCKED] : PRODUCTS,
    ),
    allLevels: vi.fn<typeof stockService.allLevels>(async () => []),
    summary: vi.fn<typeof stockService.summary>(async () => SUMMARY),
    stockIn: vi.fn<typeof stockService.stockIn>(),
  },
}))

async function mountPage(locale: 'en' | 'km' = 'en') {
  setActivePinia(createPinia())
  i18n.global.locale.value = locale
  const wrapper = mount(StockView, { global: { plugins: [i18n], stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

const cards = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
  wrapper.findAll('button[aria-pressed]:not([data-testid="low-stock-banner"])')

describe('StockView while the locations load', () => {
  it('shows skeleton rows, not "no products"', async () => {
    vi.mocked(locationService.list).mockReturnValueOnce(new Promise(() => undefined))
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="skeleton-row"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('No products found.')
  })

  it('stops loading when they fail', async () => {
    vi.mocked(locationService.list).mockRejectedValueOnce(new Error('down'))
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="skeleton-row"]').exists()).toBe(false)
  })
})

describe('StockView in the POS (view only)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.name = 'posStock'
  })
  afterEach(() => {
    route.name = 'stock'
  })

  it('opens on Shop C without stock in, stock out, history, cost or supplier, and never asks for suppliers', async () => {
    const wrapper = await mountPage()

    expect(supplierService.active).not.toHaveBeenCalled()
    // Its own shop first, then the warehouses that supply it.
    expect(cards(wrapper).map((card) => card.get('[data-testid="location-name"]').text())).toEqual(['ផ្សារ', 'ផ្ទះ', 'ឃ្លាំងពូជា'])
    expect(cards(wrapper)[0]!.attributes('aria-pressed')).toBe('true')
    expect(stockService.allProducts).toHaveBeenCalledWith('3')
    expect(wrapper.text()).not.toContain('Stock in')
    expect(wrapper.find('[data-testid="stock-history"]').exists()).toBe(false)
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers).not.toContain('Cost')
    expect(headers).not.toContain('Supplier')
    expect(headers).not.toContain('Actions')
    expect(headers).toContain('Sell price')

    // Warehouse A (the last card here) is view only too.
    await cards(wrapper)[2]!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Stock in')
    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain('Actions')
  })
})

describe('StockView location cards', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows each location by its own name, without the English nicknames', async () => {
    const wrapper = await mountPage()

    expect(cards(wrapper).map((card) => card.get('[data-testid="location-name"]').text())).toEqual([
      'ឃ្លាំងពូជា',
      'ផ្ទះ',
      'ផ្សារ',
    ])
    expect(wrapper.text()).not.toMatch(/Uncle Chea|Home Market/)
  })

  it('has a History button with the history icon next to Stock in that opens the stock-in history', async () => {
    const wrapper = await mountPage()

    const history = wrapper.get('[data-testid="stock-history"]')
    expect(history.text()).toBe('History')
    expect(history.find('svg').exists()).toBe(true)
    expect(history.element.nextElementSibling?.textContent).toContain('Stock in')

    await history.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'stockHistory' })
  })

  it('shows every unit on hand beside each name, counted by the backend', async () => {
    const wrapper = await mountPage()

    // Grouped; the hidden label is for screen readers.
    expect(
      cards(wrapper).map((card) => card.get('[data-testid="location-units"]').text()),
    ).toEqual(['6,150.5 units in stock', '1 units in stock', '0 units in stock'])
    // One request for all the buttons.
    expect(stockService.summary).toHaveBeenCalledOnce()
  })
})

describe('StockView low stock banner', () => {
  beforeEach(() => vi.clearAllMocks())

  it('counts the low and out-of-stock products at the location', async () => {
    const wrapper = await mountPage()
    const rows = await vi.mocked(stockService.allProducts).mock.results[0]!.value
    const low = rows.filter((row: { stockStatus: string }) => row.stockStatus !== 'IN_STOCK').length
    expect(low).toBeGreaterThan(0)
    expect(wrapper.get('[data-testid="low-stock-banner"]').text()).toContain(`${low} product`)
  })

  it('lists only those products on click, and all of them on a second click', async () => {
    const wrapper = await mountPage()
    const all = wrapper.findAll('tbody tr').length
    const banner = wrapper.get('[data-testid="low-stock-banner"]')
    const low = Number(banner.text().match(/\d+/)![0])

    await banner.trigger('click')
    expect(banner.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('tbody tr')).toHaveLength(low)

    await banner.trigger('click')
    expect(wrapper.findAll('tbody tr')).toHaveLength(all)
  })
})

describe('StockView stock in', () => {
  beforeEach(() => vi.clearAllMocks())

  it('opens as a drawer from the right, like Add user, with Cancel and Save at the bottom', async () => {
    const wrapper = await mountPage()
    await wrapper
      .findAll('header button')
      .find((b) => b.text() === 'Stock in')!
      .trigger('click')

    const drawer = wrapper.get('.drawer-panel')
    expect(drawer.get('h2').text()).toBe('Record stock in')
    const footer = drawer.get('form > div.sticky')
    expect(footer.findAll('button').map((b) => b.text())).toEqual(['Cancel', 'Save stock in'])

    await footer.get('button').trigger('click')
    expect(wrapper.find('.drawer-panel').exists()).toBe(false)
  })

  it('creates a product from the line\'s dropdown and puts it on that line with its cost', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('header button').find((b) => b.text() === 'Stock in')!.trigger('click')

    const productBox = wrapper
      .findAll('.drawer-panel [role="combobox"]')
      .find((box) => box.text().includes('Select a product'))!
    await productBox.trigger('click')
    const addRow = wrapper.get('[role="option"][data-add]')
    expect(addRow.text()).toContain('Create product')
    await addRow.trigger('click')
    await flushPromises()

    expect(categoryService.list).toHaveBeenCalled()
    expect(unitService.list).toHaveBeenCalled()
    const editor = wrapper.getComponent(ProductEditorModal)
    expect(editor.props('open')).toBe(true)
    expect(editor.props('product')).toBeNull()

    // The new product: the backend now lists it among the products for stock in.
    const created = product('9', { nameEn: 'Fan 9', code: 'FN-9', buyPrice: '7.50' })
    vi.mocked(stockService.allProducts).mockResolvedValueOnce([...PRODUCTS, NEVER_STOCKED, created])
    editor.vm.$emit('update:open', false)
    editor.vm.$emit('saved', created, true)
    await flushPromises()

    expect(stockService.allProducts).toHaveBeenLastCalledWith('1', { isActive: true })
    const drawer = wrapper.get('.drawer-panel')
    expect(drawer.findAll('[role="combobox"]').map((box) => box.text())).toContainEqual(
      expect.stringContaining('Fan 9 · FN-9'),
    )
    const costInput = drawer.findAll('input').find((input) => (input.element as HTMLInputElement).value === '7.50')
    expect(costInput).toBeDefined()
  })
})

describe('StockView table', () => {
  beforeEach(() => vi.clearAllMocks())

  it('looks like the products table: photo, name and SKU, category, unit, prices, stock, ⋮', async () => {
    const wrapper = await mountPage()

    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual([
      'Product',
      'Category',
      'Unit',
      'Supplier',
      'Cost',
      'Sell price',
      'Stock',
      'Updated',
      'Status',
      'Actions',
    ])
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.text()).toContain('Blender 1')
    // The SKU sits under the name, in the same cell.
    expect(first!.findAll('td')[0]!.text()).toContain('LB-1')
    expect(first!.findAll('td')[1]!.text()).toBe('Electronics')
    expect(first!.get('img').attributes('src')).toBe('http://img/1-thumb.webp')
    expect(second!.text()).toContain('Out of stock')
  })

  it('shows the Supplier column and filter only at Warehouse A, and drops a supplier filter on leaving it', async () => {
    const wrapper = await mountPage()
    const headers = () => wrapper.findAll('thead th').map((th) => th.text())
    const supplierBox = () =>
      wrapper.findAll('[role="combobox"]').find((box) => box.text().includes('All suppliers'))

    expect(headers()).toContain('Supplier')
    await supplierBox()!.trigger('click')
    await wrapper.get('[role="option"][data-value="s4"]').trigger('click')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)

    for (const index of [1, 2]) {
      await cards(wrapper)[index]!.trigger('click')
      await flushPromises()
      expect(headers()).not.toContain('Supplier')
      expect(headers()).toContain('Cost')
      expect(supplierBox()).toBeUndefined()
      // The filter picked at Warehouse A no longer hides rows here.
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    }
  })

  it('keeps each row on one line and scrolls sideways instead of wrapping', async () => {
    const wrapper = await mountPage()
    expect(wrapper.get('table').classes()).toContain('whitespace-nowrap')
    expect(wrapper.get('table').element.parentElement!.classList).toContain('overflow-auto')
  })

  it('shows the last purchase supplier, or a dash, and filters by it', async () => {
    const wrapper = await mountPage()
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.text()).toContain('Angkor Beverages')
    expect(first!.text()).not.toContain('ABV')
    expect(second!.get('[title="Never bought from a supplier here"]').text()).toBe('—')

    await wrapper
      .findAll('button[role="combobox"]')
      .find((b) => b.text() === 'All suppliers')!
      .trigger('click')
    await wrapper.get('[role="option"][data-value="s4"]').trigger('click')

    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('tbody tr').text()).toContain('Blender 1')
  })

  it('filters by stock status on the page', async () => {
    const wrapper = await mountPage()
    const select = wrapper
      .findAll('button[role="combobox"]')
      .find((b) => b.text() === 'All statuses')!
    await select.trigger('click')
    await wrapper.get('[role="option"][data-value="OUT"]').trigger('click')

    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('opens the full image from a thumbnail', async () => {
    const wrapper = await mountPage()
    await wrapper.get('button[aria-label="View the image of Blender 1"]').trigger('click')
    expect(wrapper.get('[data-testid="image-viewer"] img').attributes('src')).toBe(
      'http://img/1.webp',
    )
  })

  it('has no actions column away from WH_A', async () => {
    const wrapper = await mountPage()
    await cards(wrapper)[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain('Actions')
  })
})

describe('StockView stock in products', () => {
  beforeEach(() => vi.clearAllMocks())

  it('offers every active product, also one the warehouse has never held', async () => {
    const wrapper = await mountPage()
    expect(wrapper.text()).not.toContain('Juicer 3') // not in the table

    await wrapper
      .findAll('header button')
      .find((b) => b.text() === 'Stock in')!
      .trigger('click')
    await flushPromises()
    expect(stockService.allProducts).toHaveBeenLastCalledWith('1', { isActive: true })

    // No product is chosen until the admin picks one, so Save waits.
    const productSelect = wrapper
      .get('.drawer-panel')
      .findAll('button[role="combobox"]')
      .find((b) => b.text() === 'Select a product')!
    expect(
      wrapper
        .get('.drawer-panel')
        .findAll('button')
        .find((b) => b.text() === 'Save stock in')!
        .attributes('disabled'),
    ).toBeDefined()
    await productSelect.trigger('click')
    expect(wrapper.findAll('[role="option"]').map((o) => o.text())).toContain('Juicer 3 · LB-3')
  })
})

describe('StockView purchase updates the product cost', () => {
  const toast = useToast()
  beforeEach(() => {
    vi.clearAllMocks()
    for (const message of toast.toasts.value) toast.dismiss(message.id)
    vi.mocked(supplierService.active).mockResolvedValue([
      { id: 's1', code: 'ABV', name: 'Angkor Beverages', isActive: true, createdAt: '' },
    ])
    vi.mocked(stockService.stockIn).mockResolvedValue({
      locationId: '1',
      purchaseId: '9',
      movements: [],
      costUpdates: [{ productId: '1', before: '49.00', after: '52.00' }],
    })
  })

  async function openStockIn() {
    const wrapper = await mountPage()
    await wrapper
      .findAll('header button')
      .find((b) => b.text() === 'Stock in')!
      .trigger('click')
    await flushPromises()
    // Pick Blender 1 (cost 49.00) on the empty first line.
    await wrapper
      .get('.drawer-panel')
      .findAll('button[role="combobox"]')
      .find((b) => b.text() === 'Select a product')!
      .trigger('click')
    await wrapper.get('[role="option"][data-value="1"]').trigger('click')
    return wrapper
  }
  const costInput = (wrapper: Awaited<ReturnType<typeof mountPage>>) => {
    const label = wrapper
      .get('.drawer-panel')
      .findAll('label')
      .find((candidate) => candidate.text().includes('Unit cost'))!
    return wrapper.get(`#${label.attributes('for')}`)
  }

  it('is ticked by default, sends updateCost: true, and says how many costs changed', async () => {
    const wrapper = await openStockIn()
    const box = wrapper.get<HTMLInputElement>('[data-testid="update-cost"]')
    expect(box.element.checked).toBe(true)

    await costInput(wrapper).setValue('52.00')
    await wrapper.get('.drawer-panel form').trigger('submit')
    await flushPromises()

    expect(stockService.stockIn).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'PURCHASE', supplierId: 's1', updateCost: true }),
    )
    expect(toast.toasts.value.map((m) => m.message)).toContain('Cost updated for 1 product.')
  })

  it('sends updateCost: false when unticked', async () => {
    const wrapper = await openStockIn()
    await wrapper.get('[data-testid="update-cost"]').setValue(false)
    await wrapper.get('.drawer-panel form').trigger('submit')
    await flushPromises()

    expect(stockService.stockIn).toHaveBeenCalledWith(
      expect.objectContaining({ updateCost: false }),
    )
  })

  it('warns when the new cost reaches the sell price, but still allows saving', async () => {
    const wrapper = await openStockIn()
    expect(wrapper.find('[data-testid="cost-warning"]').exists()).toBe(false)

    await costInput(wrapper).setValue('69.00')
    expect(wrapper.get('[data-testid="cost-warning"]').text()).toBe(
      'Cost $69.00 is at or above the sell price $69.00.',
    )
    const save = wrapper
      .get('.drawer-panel')
      .findAll('button')
      .find((b) => b.text() === 'Save stock in')!
    expect(save.attributes('disabled')).toBeUndefined()

    await wrapper.get('[data-testid="update-cost"]').setValue(false)
    expect(wrapper.find('[data-testid="cost-warning"]').exists()).toBe(false)
  })

  it('has no tickbox for an adjustment', async () => {
    const wrapper = await openStockIn()
    await wrapper
      .get('.drawer-panel')
      .findAll('button[role="combobox"]')
      .find((b) => b.text() === 'Purchase')!
      .trigger('click')
    await wrapper.get('[role="option"][data-value="ADJUSTMENT"]').trigger('click')
    expect(wrapper.find('[data-testid="update-cost"]').exists()).toBe(false)
  })
})
