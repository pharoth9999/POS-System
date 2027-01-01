import { AxiosError } from 'axios'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { activityService } from '@/services/activityService'
import type { AuditEntry, Paginated } from '@/types'
import { activityRange } from '@/utils/audit'
import ActivityView from '@/views/ActivityView.vue'

const admin = { id: '1', username: 'admin', fullName: 'Administrator', role: 'ADMIN' as const }
const dara = { id: '2', username: 'dara', fullName: 'Sok Dara', role: 'CASHIER' as const }

const PRICE: AuditEntry = {
  id: '30',
  createdAt: '2026-12-11T07:32:00.000Z',
  action: 'CHANGE_PRICE',
  entity: 'product',
  entityId: '12',
  actor: admin,
  target: { code: 'FA-1', name: 'កង្ហារ', nameEn: 'Stand fan' },
  before: { buyPrice: '20.00', sellPrice: '25.00' },
  after: { buyPrice: '20.00', sellPrice: '28.00' },
}
const STOCK_IN: AuditEntry = {
  id: '29',
  createdAt: '2026-12-11T02:20:00.000Z',
  action: 'STOCK_IN',
  entity: 'purchase',
  entityId: '7',
  actor: admin,
  target: { code: 'SUP-1', name: 'China Supplier', nameEn: null },
  before: null,
  after: { type: 'PURCHASE', locationId: '1', totalUsd: '320.00', movements: [{}, {}] },
}
const SIGN_IN: AuditEntry = {
  id: '28',
  createdAt: '2026-12-11T01:00:00.000Z',
  action: 'LOGIN',
  entity: 'auth',
  entityId: '2',
  actor: dara,
  target: null,
  before: null,
  after: null,
}
const pageOf = (items: AuditEntry[], total = items.length): Paginated<AuditEntry> => ({
  items,
  meta: { page: 1, limit: 20, total, totalPages: Math.ceil(total / 20) },
})

vi.mock('@/services/activityService', () => ({
  activityService: { list: vi.fn<typeof activityService.list>() },
}))
const empty = async () => ({ items: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } })
vi.mock('@/services/userService', () => ({
  userService: {
    list: async () => ({
      items: [
        { id: '1', fullName: 'Administrator' },
        { id: '2', fullName: 'Sok Dara' },
      ],
      meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
    }),
  },
}))
vi.mock('@/services/locationService', () => ({
  locationService: { list: async () => [{ id: '1', name: 'Warehouse A' }] },
}))
vi.mock('@/services/categoryService', () => ({ categoryService: { list: () => empty() } }))
vi.mock('@/services/unitService', () => ({ unitService: { list: () => empty() } }))
vi.mock('@/services/supplierService', () => ({ supplierService: { list: () => empty() } }))

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(ActivityView, {
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}
async function pick(wrapper: VueWrapper, testId: string, value: string) {
  await wrapper.get(`[data-testid="${testId}"]`).trigger('click')
  await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
  await flushPromises()
}
const lastQuery = () => vi.mocked(activityService.list).mock.lastCall![0]

describe('ActivityView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(activityService.list).mockResolvedValue(pageOf([PRICE, STOCK_IN, SIGN_IN]))
  })

  it('lists who did what to which record, when, and what changed', async () => {
    const wrapper = await mountPage()
    expect(activityService.list).toHaveBeenCalledWith({ page: 1, limit: 20 })

    const [price, stockIn, signIn] = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(price).toContain('02:32 PM')
    expect(price).toContain('11/12/2026')
    expect(price).toContain('Administrator')
    expect(price).toContain('Changed price')
    expect(price).toContain('Stand fan')
    expect(price).toContain('Product · FA-1')
    expect(price).toMatch(/Sell price:\s*\$25\.00\s*\$28\.00/)
    expect(stockIn).toContain('Warehouse A · 2 products · $320.00')
    expect(signIn).toContain('Signed in')
    expect(signIn).toContain('Cashier')
    // The phone cards carry the same entries.
    expect(wrapper.findAll('[data-testid="activity-card"]')).toHaveLength(3)
  })

  it('filters by person, type and date on the backend, and clears them together', async () => {
    const wrapper = await mountPage()
    await pick(wrapper, 'activity-person', '2')
    await pick(wrapper, 'activity-type', 'signIn')
    await pick(wrapper, 'activity-period', 'yesterday')
    expect(lastQuery()).toEqual({
      page: 1,
      limit: 20,
      userId: '2',
      area: 'signIn',
      ...activityRange('yesterday'),
    })

    await wrapper.get('[data-testid="activity-clear"]').trigger('click')
    await flushPromises()
    expect(lastQuery()).toEqual({ page: 1, limit: 20 })
    expect(wrapper.find('[data-testid="activity-clear"]').exists()).toBe(false)
  })

  it('returns to the first page when a filter changes', async () => {
    vi.mocked(activityService.list).mockImplementation(async (query) => ({
      items: [PRICE],
      meta: { page: query!.page!, limit: 20, total: 60, totalPages: 3 },
    }))
    const wrapper = await mountPage()
    await wrapper.get('button[aria-label="Page 3"]').trigger('click')
    await flushPromises()
    expect(lastQuery()).toMatchObject({ page: 3 })
    await pick(wrapper, 'activity-type', 'products')
    expect(lastQuery()).toMatchObject({ page: 1, area: 'products' })
  })

  it('starts a custom range at the last 7 days and asks nothing while it is backwards', async () => {
    const wrapper = await mountPage()
    await pick(wrapper, 'activity-period', 'custom')
    expect(lastQuery()).toMatchObject(activityRange('7d'))

    const calls = vi.mocked(activityService.list).mock.calls.length
    const from = wrapper
      .findAllComponents({ name: 'WheelDatePicker' })
      .find((picker) => picker.props('label') === 'From')!
    from.vm.$emit('update:modelValue', '2099-01-01')
    await flushPromises()
    expect(activityService.list).toHaveBeenCalledTimes(calls)
    expect(wrapper.get('[role="alert"]').text()).toContain('start date')
  })

  it('opens an entry with every field before and after, marking only what changed', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('[data-testid="activity-view"] button, button[data-testid="activity-view"]')[0]!.trigger('click')
    const details = wrapper.get('[data-testid="activity-details"]')
    expect(details.text()).toContain('Stand fan')
    expect(details.findAll('tbody tr').map((row) => row.findAll('td').map((c) => c.text()))).toEqual([
      ['Buy price', '$20.00', '$20.00'],
      ['Sell price', '$25.00', '$28.00'],
    ])
    expect(details.findAll('[data-changed]').map((cell) => cell.text())).toEqual(['$28.00'])
  })

  it('opens a card on a phone, and says so when nothing else was recorded', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('[data-testid="activity-card"]')[2]!.trigger('click')
    expect(wrapper.get('[data-testid="activity-details"]').text()).toContain(
      'No other details were recorded',
    )
  })

  it('names actions, records and values in Khmer', async () => {
    const wrapper = await mountPage()
    i18n.global.locale.value = 'km'
    await flushPromises()
    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('បានប្តូរតម្លៃ')
    expect(row).toContain('តម្លៃលក់')
  })

  it('says when no entry matches, and shows an error when loading fails', async () => {
    vi.mocked(activityService.list).mockResolvedValue(pageOf([]))
    const wrapper = await mountPage()
    expect(wrapper.get('tbody').text()).toContain('No activity yet.')
    vi.mocked(activityService.list).mockRejectedValue(new AxiosError('down', 'ERR_NETWORK'))
    await pick(wrapper, 'activity-type', 'stock')
    expect(wrapper.get('tbody').text()).toContain('No activity matches these filters.')
    expect(useToast().toasts.value.at(-1)?.message).toBe(i18n.global.t('errors.network'))
  })
})
