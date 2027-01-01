import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { i18n } from '@/locales'
import { locationService } from '@/services/locationService'
import { stockService } from '@/services/stockService'
import { transferService } from '@/services/transferService'
import { useAuthStore } from '@/stores/authStore'
import type { Location, StockLevel } from '@/types'
import TransferCreateView from '@/views/TransferCreateView.vue'

vi.mock('@/services/locationService', () => ({
  locationService: {
    list: vi.fn<() => Promise<Location[]>>().mockResolvedValue([
      {
        id: '1',
        code: 'WH_A',
        name: 'Warehouse A',
        type: 'WAREHOUSE',
        canSell: false,
        isActive: true,
      },
      {
        id: '2',
        code: 'WH_B',
        name: 'Warehouse B',
        type: 'WAREHOUSE',
        canSell: false,
        isActive: true,
      },
      { id: '3', code: 'SHOP_C', name: 'Shop C', type: 'SHOP', canSell: true, isActive: true },
    ]),
  },
}))
vi.mock('@/services/categoryService', () => ({
  categoryService: {
    list: vi.fn<(...args: unknown[]) => unknown>().mockResolvedValue({
      items: [
        { id: '5', nameKm: 'ស្រាបៀរ', nameEn: 'Beer', isActive: true },
        { id: '6', nameKm: 'ភេសជ្ជៈ', nameEn: 'Drinks', isActive: true },
      ],
      meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
    }),
  },
}))
vi.mock('@/services/stockService', () => ({
  stockService: { allLevels: vi.fn<(...args: unknown[]) => unknown>() },
}))
vi.mock('@/services/transferService', () => ({
  transferService: {
    request: vi.fn<(...args: unknown[]) => unknown>(),
    sendDirect: vi.fn<(...args: unknown[]) => unknown>(),
  },
}))

const level = (productId: string, nameKm: string, categoryId: string, available: string) =>
  ({
    locationId: '1',
    productId,
    quantity: available,
    held: '0.000',
    available,
    product: {
      id: productId,
      code: `P${productId}`,
      nameKm,
      nameEn: null,
      categoryId,
      sellPrice: '1.25',
      isActive: true,
      imageUrl: null,
      thumbnailUrl: null,
    },
  }) as unknown as StockLevel

async function mountPage(role: 'ADMIN' | 'CASHIER' = 'ADMIN', path = '/transfers/new') {
  setActivePinia(createPinia())
  useAuthStore().user = { id: '1', username: 'u', full_name: 'U', role }
  i18n.global.locale.value = 'en'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/transfers', name: 'transfers', component: { template: '<div />' } },
      { path: '/transfers/new', name: 'transferNew', component: TransferCreateView },
      { path: '/pos/transfers', name: 'posTransfers', component: { template: '<div />' } },
      { path: '/pos/transfers/new', name: 'posTransferNew', component: TransferCreateView },
    ],
  })
  await router.push(path)
  const wrapper = mount(TransferCreateView, {
    global: { plugins: [i18n, router], stubs: { teleport: true } },
  })
  await flushPromises()
  return { wrapper, router }
}

const card = (wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper'], name: string) =>
  wrapper.get(`button[aria-label="Add ${name}"]`)
const button = (wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper'], label: string) =>
  wrapper.get(`button[aria-label="${label}"]`)

describe('TransferCreateView', () => {
  beforeEach(() => {
    vi.mocked(transferService.request).mockReset()
    vi.mocked(stockService.allLevels).mockResolvedValue([
      level('10', 'ABC Red', '5', '3.000'),
      level('11', 'Hanuman', '5', '85.000'),
      level('12', 'Coca-Cola', '6', '0.000'),
    ])
  })

  it('shows skeleton cards while the locations load, not "no products"', async () => {
    vi.mocked(locationService.list).mockReturnValueOnce(new Promise(() => undefined))
    const { wrapper } = await mountPage()
    expect(wrapper.find('[data-testid="skeleton"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('No products to transfer here.')
  })

  it('removes the skeleton when they fail', async () => {
    vi.mocked(locationService.list).mockRejectedValueOnce(new Error('down'))
    const { wrapper } = await mountPage()
    expect(wrapper.find('[data-testid="skeleton"]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
  })

  it("lists the sender's products with available stock and their categories", async () => {
    const { wrapper } = await mountPage()
    expect(stockService.allLevels).toHaveBeenCalledWith('1')
    const text = wrapper.text()
    expect(text).toContain('Stock: 3')
    expect(text).toContain('Out of stock')
    // A transfer moves stock, it isn't a sale: no price on the cards.
    expect(text).not.toContain('$1.25')
    expect(wrapper.text()).toContain('Products at Warehouse A')
    expect(wrapper.get('strong').text()).toBe('Warehouse A')
    // The admin picks the route from a dropdown, not from tabs.
    expect(wrapper.get('button[role="combobox"]').text()).toBe('From: Warehouse ATo: Warehouse B')
    expect(card(wrapper, 'Coca-Cola').attributes('disabled')).toBeDefined()

    // The category picker lists each category that has a product here.
    const picker = wrapper.get('[data-testid="category-picker"]')
    expect(picker.text()).toBe('Categories')
    await picker.trigger('click')
    const row = (id: string) => wrapper.get(`button[data-value="${id}"]`).text()
    expect(row('')).toBe('All categories')
    expect(row('5')).toBe('ស្រាបៀរ')
    expect(row('6')).toBe('ភេសជ្ជៈ')
    await wrapper.get('button[data-value="6"]').trigger('click')
    expect(picker.text()).toBe('ភេសជ្ជៈ')
    expect(wrapper.text()).not.toContain('Hanuman')

    await picker.trigger('click')
    await wrapper.get('button[data-value=""]').trigger('click')
    await wrapper.get('input[type="search"]').setValue('hanu')
    expect(wrapper.text()).toContain('Hanuman')
    expect(wrapper.text()).not.toContain('ABC Red')
  })

  it('adds with a tap, stops at the available amount, and totals the units', async () => {
    const { wrapper } = await mountPage()
    expect(card(wrapper, 'ABC Red').get('[data-testid="card-code"]').text()).toMatch(/^P\d+$/)
    const abcCode = card(wrapper, 'ABC Red').get('[data-testid="card-code"]').text()
    await wrapper.get('input[type="search"]').setValue(abcCode.toLowerCase())
    expect(wrapper.findAll('[data-testid="card-code"]').map((c) => c.text())).toEqual([abcCode])
    await wrapper.get('input[type="search"]').setValue('')
    await card(wrapper, 'ABC Red').trigger('click')
    expect(wrapper.findAll('[data-testid="line-code"]').map((p) => p.text())).toEqual([
      `• ${card(wrapper, 'ABC Red').get('[data-testid="card-code"]').text()}`,
    ])
    await card(wrapper, 'ABC Red').trigger('click')
    await card(wrapper, 'Hanuman').trigger('click')
    expect(wrapper.text()).toContain('Total: 2 items • 3 units')
    expect(wrapper.text()).not.toContain('$1.25') // nor on the chosen lines

    await card(wrapper, 'ABC Red').trigger('click') // 3 of 3
    await card(wrapper, 'ABC Red').trigger('click') // no more than available
    expect(wrapper.text()).toContain('Total: 2 items • 4 units')

    await button(wrapper, 'Remove Hanuman').trigger('click')
    expect(wrapper.text()).toContain('Total: 1 items • 3 units')

    // − takes one off; taking the last one removes the product.
    for (let left = 3; left > 0; left--) await button(wrapper, 'Less ABC Red').trigger('click')
    expect(wrapper.find('[data-testid="line-code"]').exists()).toBe(false)
  })

  it('blocks more than available, then sends the request and returns to In transit (a request ships at once)', async () => {
    vi.mocked(transferService.request).mockResolvedValue({} as never)
    const { wrapper, router } = await mountPage()
    await card(wrapper, 'Hanuman').trigger('click')
    await wrapper.get('input[aria-label="Quantity of Hanuman"]').setValue('90')
    expect(wrapper.text()).toContain('Warehouse A has only 85 available.')

    const submit = () =>
      wrapper
        .findAll('button')
        .find((b) => b.text() === 'Send request')!
        .trigger('click')
    await submit()
    expect(transferService.request).not.toHaveBeenCalled()

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false) // invalid: no confirmation

    await wrapper.get('input[aria-label="Quantity of Hanuman"]').setValue('20')
    await submit()
    // A confirmation first: route, lines and totals; nothing is sent yet.
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain('Send this request?')
    expect(dialog.findAll('dd').map((dd) => dd.text())).toEqual(['Warehouse A', 'Warehouse B'])
    expect(dialog.text()).toContain('Hanuman')
    // Name and code on one line: "name • code".
    expect(dialog.get('[data-testid="transfer-line"]').text()).toContain('P11')
    expect(dialog.text()).toContain('× 20')
    expect(transferService.request).not.toHaveBeenCalled()

    await dialog
      .findAll('button')
      .find((b) => b.text() === 'Back')!
      .trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(transferService.request).not.toHaveBeenCalled()

    await submit()
    await wrapper
      .get('[role="dialog"]')
      .findAll('button')
      .find((b) => b.text() === 'Send request')!
      .trigger('click')
    await flushPromises()
    expect(transferService.request).toHaveBeenCalledWith({
      fromLocationId: '1',
      toLocationId: '2',
      lines: [{ productId: '11', quantity: '20' }],
    })
    expect(router.currentRoute.value.fullPath).toBe('/transfers?status=IN_TRANSIT')
  })

  it('gives the cashier only Warehouse B → Shop C, and never direct send', async () => {
    const { wrapper } = await mountPage('CASHIER', '/pos/transfers/new?mode=send')
    expect(stockService.allLevels).toHaveBeenCalledWith('2')
    // One route only: plain text, no dropdown.
    expect(wrapper.find('button[role="combobox"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Warehouse A')
    expect(wrapper.text()).toContain('From:Warehouse BTo:Shop C')
    expect(wrapper.find('h1').text()).toBe('Request stock')
  })

  it('switches the sender from the route dropdown and reloads its products', async () => {
    const { wrapper } = await mountPage()
    await wrapper.get('button[role="combobox"]').trigger('click')
    const options = wrapper.findAll('[role="option"]').map((o) => o.text())
    expect(options).toEqual(['From: Warehouse ATo: Warehouse B', 'From: Warehouse BTo: Shop C'])
    await wrapper.get('[role="option"][data-value="1"]').trigger('click')
    await flushPromises()
    expect(stockService.allLevels).toHaveBeenLastCalledWith('2')
    expect(wrapper.get('button[role="combobox"]').text()).toBe('From: Warehouse BTo: Shop C')
    expect(wrapper.text()).toContain('Products at Warehouse B')
    // No sender tabs any more.
    expect(wrapper.findAll('button[role="tab"]').map((b) => b.text())).not.toContain('Warehouse A')
  })

  it('on a phone, goes from the truck button to the lines and back, and picks the route in a window', async () => {
    const { wrapper, router } = await mountPage()
    expect(wrapper.find('[data-testid="truck-button"]').exists()).toBe(false)

    await wrapper.get('[data-testid="route-button"]').trigger('click')
    await wrapper.findAll('[data-testid="route-option"]')[1]!.trigger('click')
    await flushPromises()
    expect(stockService.allLevels).toHaveBeenLastCalledWith('2')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    await card(wrapper, 'Hanuman').trigger('click')
    const truck = wrapper.get('[data-testid="truck-button"]')
    expect(truck.text()).toBe('1 product in the truck')
    await truck.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.step).toBe('review')

    await button(wrapper, 'More Hanuman').trigger('click')
    expect(wrapper.text()).toContain('Total: 1 items • 2 units')

    // Removing the last line leaves nothing to review.
    await button(wrapper, 'Remove Hanuman').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.step).toBeUndefined()
  })

  it('asks before a direct send too, then sends it', async () => {
    vi.mocked(transferService.sendDirect).mockResolvedValue({} as never)
    const { wrapper, router } = await mountPage('ADMIN', '/transfers/new?mode=send')
    await card(wrapper, 'Hanuman').trigger('click')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Send now')!
      .trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain('Send this stock now?')
    expect(dialog.text()).toContain('leaves Warehouse A now')
    expect(transferService.sendDirect).not.toHaveBeenCalled()

    await dialog
      .findAll('button')
      .find((b) => b.text() === 'Send now')!
      .trigger('click')
    await flushPromises()
    expect(transferService.sendDirect).toHaveBeenCalledWith({
      fromLocationId: '1',
      toLocationId: '2',
      lines: [{ productId: '11', quantity: '1' }],
    })
    expect(router.currentRoute.value.fullPath).toBe('/transfers?status=IN_TRANSIT')
  })
})
