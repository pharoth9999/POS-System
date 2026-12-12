import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { categoryService } from '@/services/categoryService'
import { productService } from '@/services/productService'
import { stockService } from '@/services/stockService'
import type { Category, Location, Paginated, ProductStock, Unit } from '@/types'
import { saveFile } from '@/utils/download'
import ProductsView from '@/views/ProductsView.vue'

const locations: Location[] = [
  { id: '1', code: 'WH_A', name: 'Warehouse A', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '2', code: 'WH_B', name: 'Warehouse B', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '3', code: 'SHOP_C', name: 'Shop C', type: 'SHOP', canSell: true, isActive: true },
  {
    id: '4',
    code: 'IN_TRANSIT',
    name: 'In transit',
    type: 'TRANSIT',
    canSell: false,
    isActive: true,
  },
]
const category = { id: 'c1', nameKm: 'ភេសជ្ជៈ', nameEn: 'Drinks', isActive: true } as Category
const unit = { id: 'u1', nameKm: 'កំប៉ុង', nameEn: 'Can', isActive: true } as Unit
const page = <T>(items: T[]): Paginated<T> => ({
  items,
  meta: { page: 1, limit: 100, total: items.length, totalPages: 1 },
})

vi.mock('@/services/locationService', () => ({
  locationService: { list: vi.fn<() => Promise<Location[]>>(async () => locations) },
}))
vi.mock('@/services/categoryService', () => ({
  categoryService: {
    list: vi.fn<() => Promise<Paginated<Category>>>(async () => page([category])),
    create: vi.fn<(body: unknown) => Promise<Category>>(),
  },
}))
vi.mock('@/services/unitService', () => ({
  unitService: { list: vi.fn<() => Promise<Paginated<Unit>>>(async () => page([unit])) },
}))
vi.mock('@/services/stockService', () => ({
  stockService: { products: vi.fn<typeof stockService.products>() },
}))
vi.mock('@/services/productService', () => ({
  productService: {
    create: vi.fn<typeof productService.create>(),
    update: vi.fn<typeof productService.update>(),
    setActive: vi.fn<typeof productService.setActive>(),
    remove: vi.fn<typeof productService.remove>(),
    uploadImage: vi.fn<typeof productService.uploadImage>(),
    removeImage: vi.fn<typeof productService.removeImage>(),
    exportFile: vi.fn<typeof productService.exportFile>(),
  },
}))
vi.mock('@/utils/download', () => ({ saveFile: vi.fn<typeof saveFile>() }))

const product = (id: string, overrides: Partial<ProductStock>): ProductStock => ({
  id,
  code: `SKU-${id}`,
  nameKm: `ទំនិញ ${id}`,
  nameEn: `Product ${id}`,
  categoryId: 'c1',
  category,
  unitId: 'u1',
  unit,
  buyPrice: '4.50',
  sellPrice: '5.50',
  isActive: true,
  imageUrl: null,
  thumbnailUrl: null,
  quantity: '120.000',
  held: '0.000',
  available: '120.000',
  stockStatus: 'IN_STOCK',
  usage: { sales: 0, purchases: 0, transfers: 0, stockMovements: 0, stockLevels: 0 },
  lastSupplier: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
})
const rows = [
  product('1', {
    imageUrl: 'http://img/1.webp',
    thumbnailUrl: 'http://img/1-thumb.webp',
    held: '20.000',
    available: '100.000',
    usage: { sales: 37, purchases: 0, transfers: 0, stockMovements: 40, stockLevels: 1 },
  }),
  product('2', { quantity: '0.000', available: '0.000', stockStatus: 'OUT', isActive: false }),
]

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(ProductsView, {
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

async function choose(
  wrapper: Awaited<ReturnType<typeof mountPage>>,
  label: string,
  value: string,
) {
  const select = wrapper
    .findAll('button[role="combobox"]')
    .find((b) => wrapper.get(`label[for="${b.attributes('id')}"]`).text() === label)!
  await select.trigger('click')
  await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
  await flushPromises()
}

const lastQuery = () => vi.mocked(stockService.products).mock.lastCall?.[0]

describe('ProductsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(stockService.products).mockResolvedValue({
      items: rows,
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    })
  })

  it('lists products with their stock at the first location', async () => {
    const wrapper = await mountPage()

    expect(lastQuery()).toEqual({ page: 1, limit: 10, locationId: '1' })
    expect(wrapper.text()).toContain('Warehouse A • 2 products')
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.get('img').attributes('src')).toBe('http://img/1-thumb.webp')
    expect(first!.text()).toContain('Product 1')
    expect(first!.text()).toContain('SKU-1')
    expect(first!.text()).toContain('120')
    expect(first!.text()).toContain('100 available')
    expect(first!.text()).toContain('In stock')
    expect(second!.text()).toContain('Out of stock')
    expect(second!.text()).toContain('Inactive')

    // No location dropdown: the page always shows the first location.
    expect(wrapper.findAll('button[role="combobox"]').map((b) => b.text())).not.toContain(
      'Warehouse A',
    )
  })

  it('shows the full-size image when the thumbnail is clicked, and Escape closes it', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="image-viewer"]').exists()).toBe(false)
    // A product without an image has no button to open.
    expect(
      wrapper.findAll('tbody tr')[1]!.find('button[aria-label^="View the image"]').exists(),
    ).toBe(false)

    await wrapper.get('button[aria-label="View the image of Product 1"]').trigger('click')
    const viewer = wrapper.get('[data-testid="image-viewer"]')
    expect(viewer.get('img').attributes('src')).toBe('http://img/1.webp')
    expect(viewer.text()).not.toContain('Product 1')

    await viewer.get('button[aria-label="Close"]').trigger('click')
    expect(wrapper.find('[data-testid="image-viewer"]').exists()).toBe(false)

    // Escape closes it too.
    await wrapper.get('button[aria-label="View the image of Product 1"]').trigger('click')
    expect(wrapper.find('[data-testid="image-viewer"]').exists()).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('[data-testid="image-viewer"]').exists()).toBe(false)
  })

  it('sends the category and status filters to the backend', async () => {
    const wrapper = await mountPage()

    await choose(wrapper, 'Filter by category', 'c1')
    await choose(wrapper, 'Status', 'LOW')
    expect(lastQuery()).toEqual({
      page: 1,
      limit: 10,
      locationId: '1',
      categoryId: 'c1',
      stockStatus: 'LOW',
    })

    await choose(wrapper, 'Status', 'inactive')
    expect(lastQuery()).toEqual({
      page: 1,
      limit: 10,
      locationId: '1',
      categoryId: 'c1',
      isActive: false,
    })
  })

  it('saves an edit, then uploads the chosen image', async () => {
    URL.createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn<(url: string) => void>()
    vi.mocked(productService.update).mockResolvedValue(rows[0]!)
    vi.mocked(productService.uploadImage).mockResolvedValue(rows[0]!)
    const wrapper = await mountPage()

    await wrapper.findAll('tbody tr')[0]!.get('button[aria-haspopup="menu"]').trigger('click')
    await wrapper.get('[role="menuitem"]').trigger('click')
    await wrapper.get('input[name="sellPrice"]').setValue('6.00')
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    const input = wrapper.get<HTMLInputElement>('input[name="image"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(productService.update).toHaveBeenCalledWith('1', { sellPrice: '6.00' })
    expect(productService.uploadImage).toHaveBeenCalledWith('1', file)
    expect(useToast().toasts.value.at(-1)).toMatchObject({
      type: 'success',
      message: 'Product updated.',
    })
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('keeps the saved product when only the image upload fails', async () => {
    const { AxiosError } = await import('axios')
    vi.mocked(productService.update).mockResolvedValue(rows[0]!)
    vi.mocked(productService.uploadImage).mockRejectedValue(
      new AxiosError('too big', '413', undefined, undefined, {
        status: 413,
        data: {},
        headers: {},
      } as never),
    )
    const wrapper = await mountPage()

    await wrapper.findAll('tbody tr')[0]!.get('button[aria-haspopup="menu"]').trigger('click')
    await wrapper.get('[role="menuitem"]').trigger('click')
    const input = wrapper.get<HTMLInputElement>('input[name="image"]')
    const file = new File(['x'], 'p.png', { type: 'image/png' })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(productService.update).not.toHaveBeenCalled() // only the image changed
    expect(useToast().toasts.value.at(-1)).toMatchObject({
      type: 'error',
      message: 'The product was saved, but not its image: The image is larger than 2 MB.',
    })
  })

  it('reactivates an inactive product after confirming', async () => {
    vi.mocked(productService.setActive).mockResolvedValue(rows[1]!)
    const wrapper = await mountPage()

    await wrapper.findAll('tbody tr')[1]!.get('button[aria-haspopup="menu"]').trigger('click')
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items.map((item) => item.text())).toEqual(['Edit', 'Activate', 'Delete'])
    await items[1]!.trigger('click')
    const confirm = wrapper
      .findAll('button')
      .filter((b) => b.text() === 'Activate')
      .at(-1)!
    await confirm.trigger('click')
    await flushPromises()

    expect(productService.setActive).toHaveBeenCalledWith('2', { isActive: true })
  })

  it('exports the filtered products as Excel', async () => {
    const blob = new Blob(['x'])
    vi.mocked(productService.exportFile).mockResolvedValue({ blob, fileName: 'products.xlsx' })
    const wrapper = await mountPage()
    await choose(wrapper, 'Filter by category', 'c1')

    await wrapper
      .findAll('button[aria-haspopup="menu"]')
      .find((b) => b.text() === 'Export')!
      .trigger('click')
    await wrapper.get('[role="menuitem"]').trigger('click')
    await flushPromises()

    expect(productService.exportFile).toHaveBeenCalledWith('xlsx', { categoryId: 'c1' })
    expect(saveFile).toHaveBeenCalledWith(blob, 'products.xlsx')
  })

  // A real Teleport here: the stub re-creates the drawer's content when a second modal opens.
  it('adds a category from the product form and selects it', async () => {
    const created = { ...category, id: 'c2', nameKm: 'អេឡិចត្រូនិក', nameEn: 'Electronics' }
    vi.mocked(categoryService.create).mockResolvedValue(created)
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    const wrapper = mount(ProductsView, { global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    const $ = <T extends Element = HTMLElement>(selector: string) =>
      document.querySelector<T>(selector)!

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Add product')!
      .trigger('click')
    await flushPromises()
    $<HTMLInputElement>('input[name="code"]').value = 'SKU-9'
    $('input[name="code"]').dispatchEvent(new Event('input'))
    $('button[name="categoryId"]').click()
    await flushPromises()
    $('[role="option"][data-add]').click()
    await flushPromises()
    const titles = [...document.querySelectorAll('[role="dialog"] h2')].map((h) => h.textContent)
    expect(titles).toEqual(['Add product', 'Add category'])

    const forms = document.querySelectorAll('form')
    const quickForm = forms[forms.length - 1]!
    const name = quickForm.querySelector('input')!
    name.value = ' អេឡិចត្រូនិក '
    name.dispatchEvent(new Event('input'))
    quickForm.dispatchEvent(new Event('submit'))
    await flushPromises()

    expect(categoryService.create).toHaveBeenCalledWith({ nameKm: 'អេឡិចត្រូនិក' })
    expect($('button[name="categoryId"]').textContent?.trim()).toBe('Electronics')
    // The product form kept what was typed before.
    expect($<HTMLInputElement>('input[name="code"]').value).toBe('SKU-9')
    wrapper.unmount()
  })

  it('disables Delete for a product in use and says why', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('tbody tr')[0]!.get('button[aria-haspopup="menu"]').trigger('click')
    const remove = wrapper.findAll('[role="menuitem"]').at(-1)!

    expect(remove.attributes('disabled')).toBeDefined()
    expect(remove.text()).toBe('DeleteHas 37 sales and stock history')
    expect(remove.attributes('title')).toBe(
      'This product has 37 sales and stock history. Mark it inactive instead.',
    )
  })

  it('deletes an unused product after confirming its name', async () => {
    vi.mocked(productService.remove).mockResolvedValue()
    const wrapper = await mountPage()
    await wrapper.findAll('tbody tr')[1]!.get('button[aria-haspopup="menu"]').trigger('click')
    await wrapper.findAll('[role="menuitem"]').at(-1)!.trigger('click')

    expect(wrapper.text()).toContain("Delete Product 2? This can't be undone.")
    await wrapper
      .findAll('button')
      .filter((b) => b.text() === 'Delete')
      .at(-1)!
      .trigger('click')
    await flushPromises()

    expect(productService.remove).toHaveBeenCalledWith('2')
    expect(useToast().toasts.value.at(-1)).toMatchObject({ message: 'Product deleted.' })
    expect(stockService.products).toHaveBeenCalledTimes(2) // reloaded
  })

  it('explains a delete refused because the product was just used', async () => {
    const { AxiosError } = await import('axios')
    vi.mocked(productService.remove).mockRejectedValue(
      new AxiosError('in use', '409', undefined, undefined, {
        status: 409,
        data: {},
        headers: {},
      } as never),
    )
    const wrapper = await mountPage()
    await wrapper.findAll('tbody tr')[1]!.get('button[aria-haspopup="menu"]').trigger('click')
    await wrapper.findAll('[role="menuitem"]').at(-1)!.trigger('click')
    await wrapper
      .findAll('button')
      .filter((b) => b.text() === 'Delete')
      .at(-1)!
      .trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Product 2 has just been used (a sale, purchase, transfer or stock change), so it can't be deleted.",
    )
    expect(wrapper.findAll('button').some((b) => b.text() === 'Deactivate instead')).toBe(true)
  })
})
