import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, AxiosHeaders } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { userService } from '@/services/userService'
import type { AuditEntry, User } from '@/types'
import UserDetailView from '@/views/UserDetailView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '5' } }) }))
vi.mock('@/services/userService', () => ({
  userService: {
    get: vi.fn<typeof userService.get>(),
    activity: vi.fn<typeof userService.activity>(),
  },
}))

const DARA: User = {
  id: '5',
  username: 'dara',
  fullName: 'Dara Sok',
  role: 'CASHIER',
  isActive: true,
  deactivatedAt: null,
  lastLoginAt: '2026-12-11T01:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}
const admin = { id: '1', username: 'admin', fullName: 'Administrator' }

const PRICE: AuditEntry = {
  id: '30',
  createdAt: '2026-12-11T07:32:00.000Z',
  action: 'CHANGE_PRICE',
  entity: 'product',
  entityId: '12',
  actor: { id: '5', username: 'dara', fullName: 'Dara Sok' },
  target: { code: 'FA-092923', name: 'កង្ហារ', nameEn: 'Baby Fan' },
  before: { buyPrice: '10.00', sellPrice: '12.00' },
  after: { buyPrice: '10.00', sellPrice: '15.00' },
}
const STOCK_IN: AuditEntry = {
  id: '29',
  createdAt: '2026-12-11T06:00:00.000Z',
  action: 'STOCK_IN',
  entity: 'purchase',
  entityId: '7',
  actor: { id: '5', username: 'dara', fullName: 'Dara Sok' },
  target: { code: 'SUP-005', name: 'China Supplier', nameEn: null },
  before: null,
  after: { type: 'PURCHASE', movements: [{}, {}, {}] },
}
const TRANSFER: AuditEntry = {
  id: '28',
  createdAt: '2026-12-11T05:00:00.000Z',
  action: 'TRANSFER_REQUEST',
  entity: 'transfer',
  entityId: '4',
  actor: null,
  target: null,
  before: null,
  after: { status: 'REQUESTED', lines: [{}] },
}
const RENAMED: AuditEntry = {
  id: '27',
  createdAt: '2026-12-10T05:00:00.000Z',
  action: 'UPDATE',
  entity: 'user',
  entityId: '5',
  actor: admin,
  target: { code: 'dara', name: 'Dara Sok', nameEn: null },
  before: { fullName: 'Dara', role: 'CASHIER', isActive: true },
  after: { fullName: 'Dara Sok', role: 'CASHIER', isActive: true },
}

function page(items: AuditEntry[]) {
  return { items, meta: { page: 1, limit: 20, total: items.length, totalPages: 1 } }
}

async function mountPage() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(UserDetailView, {
    global: {
      plugins: [i18n],
      stubs: { teleport: true, RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' } },
    },
  })
  await flushPromises()
  return wrapper
}

/** The toolbar dropdowns in order: 0 = period, 1 = area (Activity tab only). */
async function pick(wrapper: Awaited<ReturnType<typeof mountPage>>, index: number, value: string) {
  await wrapper.findAll('[role="combobox"]')[index]!.trigger('click')
  await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
  await flushPromises()
}

describe('UserDetailView', () => {
  beforeEach(() => {
    vi.mocked(userService.get).mockResolvedValue(DARA)
    vi.mocked(userService.activity).mockImplementation(async (_id, query) =>
      page(query?.direction === 'on' ? [RENAMED] : [PRICE, STOCK_IN, TRANSFER]),
    )
  })
  afterEach(() => vi.clearAllMocks())

  it('shows the account and what the user did, newest first', async () => {
    const wrapper = await mountPage()
    const header = wrapper.get('[data-testid="user-header"]').text()
    expect(header).toContain('Dara Sok')
    expect(header).toContain('@dara')
    expect(header).toContain('Cashier')
    expect(header).toContain('Active')

    expect(userService.activity).toHaveBeenCalledWith('5', { page: 1, limit: 20, direction: 'by' })
    expect(wrapper.get('[data-testid="activity-count"]').text()).toBe('3 entries')
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Price changed')
    expect(rows[0]).toContain('Baby Fan')
    expect(rows[0]).toContain('FA-092923')
    expect(rows[0]).toContain('Sell price: $12.00 → $15.00')
    expect(rows[0]).not.toContain('Buy price')
    expect(rows[1]).toContain('Stock in')
    expect(rows[1]).toContain('China Supplier')
    expect(rows[1]).toContain('3 products')
    expect(rows[2]).toContain('TRF-0004')
    expect(rows[2]).toContain('1 product')
    // The user did these, so there is no "By" column on this tab.
    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain('By')
  })

  it('filters by period and area on the backend', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-11T03:00:00.000Z'), toFake: ['Date'] })
    try {
      const wrapper = await mountPage()
      await pick(wrapper, 0, '7d')
      expect(userService.activity).toHaveBeenLastCalledWith('5', {
        page: 1,
        limit: 20,
        direction: 'by',
        from: '2026-12-04T17:00:00.000Z',
      })
      await pick(wrapper, 1, 'stock')
      expect(userService.activity).toHaveBeenLastCalledWith('5', expect.objectContaining({ area: 'stock' }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows what was done to the account, with who did it, on the second tab', async () => {
    const wrapper = await mountPage()
    await wrapper.get('[role="tab"][data-tab="on"]').trigger('click')
    await flushPromises()

    expect(userService.activity).toHaveBeenLastCalledWith('5', { page: 1, limit: 20, direction: 'on' })
    expect(wrapper.get('[role="tab"][data-tab="on"]').attributes('aria-selected')).toBe('true')
    // Every entry here is about the account itself, so only the period filter is left.
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(1)
    expect(wrapper.findAll('thead th').map((th) => th.text())).toContain('By')
    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('Edited')
    expect(row).toContain('Full name: Dara → Dara Sok')
    expect(row).toContain('Administrator')
  })

  it('opens a drawer with every field, highlighting the ones that changed', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('[data-testid="activity-open"]')[0]!.trigger('click')
    await flushPromises()

    const detail = wrapper.get('[data-testid="activity-detail"]')
    expect(detail.text()).toContain('Baby Fan')
    const headers = detail.findAll('thead th').map((th) => th.text())
    expect(headers).toEqual(['Field', 'Before', 'After'])
    const fields = detail.findAll('tbody tr')
    expect(fields.map((row) => row.text())).toEqual(['Buy price$10.00$10.00', 'Sell price$12.00$15.00'])
    expect(fields[0]!.classes()).not.toContain('bg-amber-50')
    expect(fields[1]!.classes()).toContain('bg-amber-50')
  })

  it('shows one value column for an entry with only an "after" side', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('[data-testid="activity-open"]')[1]!.trigger('click')
    await flushPromises()

    const detail = wrapper.get('[data-testid="activity-detail"]')
    expect(detail.findAll('thead th').map((th) => th.text())).toEqual(['Field', 'Value'])
    expect(detail.text()).toContain('3 items')
  })

  it('says so when the user does not exist', async () => {
    const config = { headers: new AxiosHeaders() }
    vi.mocked(userService.get).mockRejectedValue(
      new AxiosError('Not Found', 'ERR_BAD_REQUEST', config, null, {
        status: 404,
        statusText: 'Not Found',
        data: {},
        headers: {},
        config,
      }),
    )
    const wrapper = await mountPage()
    expect(wrapper.get('[role="alert"]').text()).toContain('This user was not found.')
  })
})
