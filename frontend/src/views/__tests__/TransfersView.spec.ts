import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { i18n } from '@/locales'
import { transferService } from '@/services/transferService'
import { useAuthStore } from '@/stores/authStore'
import type { Location, Transfer, TransferLine } from '@/types'
import TransfersView from '@/views/TransfersView.vue'

const locations: Location[] = [
  { id: '1', code: 'WH_A', name: 'Warehouse A', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '2', code: 'WH_B', name: 'Warehouse B', type: 'WAREHOUSE', canSell: false, isActive: true },
  { id: '3', code: 'SHOP_C', name: 'Shop C', type: 'SHOP', canSell: true, isActive: true },
]
vi.mock('@/services/locationService', () => ({
  locationService: { list: vi.fn<() => Promise<Location[]>>(async () => locations) },
}))
vi.mock('@/services/transferService', () => ({
  transferService: {
    list: vi.fn<typeof transferService.list>(),
    send: vi.fn<typeof transferService.send>(),
    cancel: vi.fn<typeof transferService.cancel>(),
    receive: vi.fn<typeof transferService.receive>(),
  },
}))

const line = (overrides: Partial<TransferLine>): TransferLine => ({
  id: '1',
  transferId: '1',
  productId: '10',
  product: { id: '10', code: 'P10', nameKm: 'ស្រាបៀរ', nameEn: null },
  qtyRequested: null,
  qtySent: null,
  qtyReceived: null,
  qtyShort: null,
  reason: null,
  receiveNote: null,
  resolution: null,
  resolvedBy: null,
  resolvedAt: null,
  ...overrides,
})
const transfer = (
  id: string,
  from: Location,
  to: Location,
  status: Transfer['status'],
  lines: TransferLine[],
) =>
  ({
    id,
    fromLocationId: from.id,
    toLocationId: to.id,
    fromLocation: from,
    toLocation: to,
    status,
    note: null,
    createdBy: '1',
    createdAt: '2026-11-27T02:45:00.000Z',
    createdByUser: { id: '1', username: 'admin', fullName: 'Admin' },
    sentBy: null,
    sentAt: null,
    sentByUser: null,
    receivedBy: null,
    receivedAt: null,
    receivedByUser: null,
    cancelledBy: null,
    cancelledAt: null,
    cancelledByUser: null,
    lines,
  }) as Transfer

const [whA, whB, shopC] = locations as [Location, Location, Location]
const requested = transfer('1', whA, whB, 'REQUESTED', [
  line({ qtyRequested: '120.000' }),
  line({ id: '2', productId: '11', qtyRequested: '0.500' }),
])
const short = transfer('3', whB, shopC, 'RECEIVED_SHORT', [
  line({
    id: '30',
    qtyRequested: '100.000',
    qtySent: '100.000',
    qtyReceived: '98.000',
    qtyShort: '2.000',
    reason: 'DAMAGED',
    receiveNote: 'Box crushed',
    resolution: 'PENDING',
  }),
])

let lastRouter: ReturnType<typeof createRouter>
const currentRoute = () => ({
  name: lastRouter.currentRoute.value.name,
  params: lastRouter.currentRoute.value.params,
})

async function mountPage(role: 'ADMIN' | 'CASHIER' = 'ADMIN', path = '/transfers') {
  setActivePinia(createPinia())
  useAuthStore().user = { id: '1', username: 'u', full_name: 'U', role }
  i18n.global.locale.value = 'en'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/transfers', name: 'transfers', component: TransfersView },
      { path: '/transfers/new', name: 'transferNew', component: { template: '<div />' } },
      { path: '/transfers/:id', name: 'transferDetail', component: { template: '<div />' } },
      { path: '/pos/transfers', name: 'posTransfers', component: TransfersView },
      { path: '/pos/transfers/:id', name: 'posTransferDetail', component: { template: '<div />' } },
    ],
  })
  lastRouter = router
  await router.push(path)
  const wrapper = mount(TransfersView, {
    global: { plugins: [i18n, router], stubs: { teleport: true } },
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

describe('TransfersView', () => {
  beforeEach(() => {
    vi.mocked(transferService.list).mockResolvedValue({
      items: [requested, short],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    })
  })
  afterEach(() => vi.useRealTimers())

  it('shows each transfer as a row: code, route, totals, received and status', async () => {
    const wrapper = await mountPage()
    expect(transferService.list).toHaveBeenLastCalledWith({ page: 1, limit: 10 })
    expect(wrapper.text()).toContain('Total • 2 transfers')

    const [first, second] = wrapper.findAll('tbody tr')
    const cells = (row: typeof first) => row!.findAll('td').map((td) => td.text())
    expect(cells(first).slice(0, 6)).toEqual([
      'TRF-2026-0001',
      'Warehouse AWarehouse B',
      expect.stringMatching(/2026/),
      '2',
      '120.5',
      '—',
    ])
    expect(cells(first).slice(6, 8)).toEqual(['—', 'Requested'])
    expect(first!.get('td:nth-child(2) svg').attributes('aria-label')).toBe('→')

    expect(cells(second)[1]).toBe('Warehouse BShop C')
    const received = second!.get('td:nth-child(6) span')
    expect(received.text()).toBe('98')
    expect(cells(second)[6]).toBe('2')
    expect(received.classes()).toContain('text-slate-700')
  })

  it('offers to receive an in-transit transfer, in place of the eye', async () => {
    const inTransit = transfer('4', whA, whB, 'IN_TRANSIT', [line({ qtySent: '5.000' })])
    vi.mocked(transferService.list).mockResolvedValue({
      items: [inTransit],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="transfer-view"]').exists()).toBe(false)
    await wrapper.get('button[aria-label="Receive: TRF-2026-0004"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
  })

  it('sends the status, route and search filters to the API', async () => {
    const wrapper = await mountPage()
    await choose(wrapper, 'Status', 'IN_TRANSIT')
    expect(transferService.list).toHaveBeenLastCalledWith({
      page: 1,
      limit: 10,
      status: 'IN_TRANSIT',
    })

    await choose(wrapper, 'Route', 'WH_B>SHOP_C')
    expect(transferService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromLocationId: '2', toLocationId: '3' }),
    )

    vi.useFakeTimers()
    await wrapper.get('input[type="search"]').setValue(' TRF-2026-0003 ')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(transferService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'TRF-2026-0003' }),
    )
  })

  it('opens filtered from ?status=, as after a new request', async () => {
    await mountPage('ADMIN', '/transfers?status=IN_TRANSIT')
    expect(transferService.list).toHaveBeenLastCalledWith({
      page: 1,
      limit: 10,
      status: 'IN_TRANSIT',
    })
  })

  it('has no Requested filter: a request ships at once (older waiting ones show under All)', async () => {
    const wrapper = await mountPage('ADMIN', '/transfers?status=REQUESTED')
    expect(transferService.list).toHaveBeenLastCalledWith({ page: 1, limit: 10 })
    for (const box of wrapper.findAll('[role="combobox"]')) await box.trigger('click')
    expect(wrapper.find('[role="option"][data-value="REQUESTED"]').exists()).toBe(false)
    expect(wrapper.find('[role="option"][data-value="IN_TRANSIT"]').exists()).toBe(true)
  })

  it('opens the details from › with the actions this user may take', async () => {
    const wrapper = await mountPage()
    // The code and the eye icon both open the details.
    expect(wrapper.findAll('[data-testid="transfer-view"]').length).toBeGreaterThan(0)
    await wrapper.get('button[aria-label="Open transfer TRF-2026-0001"]').trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.findAll('button').map((b) => b.text())).toEqual(
      expect.arrayContaining(['Cancel request', 'Send']),
    )
  })

  it('limits the cashier to Shop C: B → C route only, no Send', async () => {
    vi.mocked(transferService.list).mockResolvedValue({
      items: [transfer('5', whB, shopC, 'REQUESTED', [line({ qtyRequested: '1.000' })])],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
    const wrapper = await mountPage('CASHIER')
    expect(transferService.list).toHaveBeenLastCalledWith({ page: 1, limit: 10, toLocationId: '3' })
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false) // no Shortages view

    await wrapper.get('button[aria-label="Open transfer TRF-2026-0005"]').trigger('click')
    const buttons = wrapper
      .get('[role="dialog"]')
      .findAll('button')
      .map((b) => b.text())
    expect(buttons).toContain('Cancel request')
    expect(buttons).not.toContain('Send')
  })

  it('opens a received transfer on its own page, not in the drawer', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false) // no separate Shortages view
    await wrapper.get('button[aria-label="Open transfer TRF-2026-0003"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(currentRoute()).toEqual({ name: 'transferDetail', params: { id: '3' } })
  })

  it('sends the cashier to the POS transfer page', async () => {
    vi.mocked(transferService.list).mockResolvedValue({
      items: [short],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
    const wrapper = await mountPage('CASHIER', '/pos/transfers')
    await wrapper.get('button[aria-label="Open transfer TRF-2026-0003"]').trigger('click')
    await flushPromises()
    expect(currentRoute()).toEqual({ name: 'posTransferDetail', params: { id: '3' } })
  })

  it('shows a centered empty message without a wide, empty table', async () => {
    vi.mocked(transferService.list).mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    })
    const wrapper = await mountPage()
    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.text()).toContain(i18n.global.t('transfers.empty.history'))
    expect(wrapper.find('button[aria-label^="Open transfer"]').exists()).toBe(false)
  })

  it('counts transfers in transit in a banner that filters the list, and back', async () => {
    const wrapper = await mountPage()
    expect(transferService.list).toHaveBeenCalledWith({ page: 1, limit: 1, status: 'IN_TRANSIT' })
    const banner = wrapper.get('[data-testid="in-transit-banner"]')
    expect(banner.text()).toContain('2 transfers are in transit')

    await choose(wrapper, 'Status', 'CANCELLED')
    await banner.trigger('click')
    await flushPromises()
    expect(banner.attributes('aria-pressed')).toBe('true')
    expect(transferService.list).toHaveBeenLastCalledWith({
      page: 1,
      limit: 10,
      status: 'IN_TRANSIT',
    })

    await banner.trigger('click')
    await flushPromises()
    expect(banner.attributes('aria-pressed')).toBe('false')
    expect(transferService.list).toHaveBeenLastCalledWith({ page: 1, limit: 10 })
  })

  it('has no banner when nothing is in transit', async () => {
    vi.mocked(transferService.list).mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    })
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="in-transit-banner"]').exists()).toBe(false)
  })

  it('fills the screen: the card stretches and only the rows scroll', async () => {
    const wrapper = await mountPage()
    const scroller = wrapper.get('table').element.parentElement!
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
    expect(wrapper.get('thead').classes()).toContain('sticky')
    expect(wrapper.get('section').classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'h-page']),
    )
  })
})
