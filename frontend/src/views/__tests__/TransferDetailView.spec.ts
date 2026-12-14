import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, AxiosHeaders } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { i18n } from '@/locales'
import { transferService } from '@/services/transferService'
import { useAuthStore } from '@/stores/authStore'
import type { Transfer } from '@/types'
import TransferDetailView from '@/views/TransferDetailView.vue'

vi.mock('@/services/transferService', () => ({
  transferService: {
    get: vi.fn<typeof transferService.get>(),
  },
}))

const unit = { id: '1', nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' }
const short = {
  id: '37',
  status: 'RECEIVED_SHORT',
  note: null,
  fromLocation: { id: '1', name: 'Warehouse A' },
  toLocation: { id: '2', name: 'Warehouse B' },
  createdAt: '2026-12-11T14:56:00.000Z',
  createdByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
  sentAt: '2026-12-11T14:56:00.000Z',
  sentByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
  receivedAt: '2026-12-11T15:10:00.000Z',
  receivedByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
  cancelledAt: null,
  cancelledByUser: null,
  lines: [
    {
      id: '30',
      transferId: '37',
      productId: '10',
      product: { id: '10', code: 'LB-53027', nameKm: 'ម៉ាស៊ីនទឹកក្រឡុក', nameEn: null, unit },
      qtyRequested: '4.000',
      qtySent: '4.000',
      qtyReceived: '3.000',
      qtyShort: '1.000',
      reason: 'DAMAGED',
      receiveNote: 'Box crushed',
      resolution: 'PENDING',
      resolvedBy: null,
      resolvedAt: null,
    },
  ],
} as unknown as Transfer

async function mountPage(role: 'ADMIN' | 'CASHIER' = 'ADMIN', path = '/transfers/37') {
  setActivePinia(createPinia())
  useAuthStore().user = { id: '1', username: 'u', full_name: 'U', role }
  i18n.global.locale.value = 'en'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/transfers', name: 'transfers', component: { template: '<div />' } },
      { path: '/transfers/:id', name: 'transferDetail', component: TransferDetailView },
      { path: '/pos/transfers', name: 'posTransfers', component: { template: '<div />' } },
      { path: '/pos/transfers/:id', name: 'posTransferDetail', component: TransferDetailView },
    ],
  })
  await router.push(path)
  const wrapper = mount(TransferDetailView, {
    global: { plugins: [i18n, router], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('TransferDetailView', () => {
  beforeEach(() => {
    vi.mocked(transferService.get).mockReset().mockResolvedValue(short)
  })

  it('shows the received transfer on a page with every column', async () => {
    const wrapper = await mountPage()
    expect(transferService.get).toHaveBeenCalledWith('37')
    expect(wrapper.get('[data-testid="transfer-title"]').text()).toBe('Transfer No. 37')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual([
      'Product', 'Requested', 'Sent', 'Received', 'Short',
    ])
    expect(wrapper.get('[data-testid="detail-line-name"]').text()).toBe('ម៉ាស៊ីនទឹកក្រឡុក • LB-53027')
    expect(wrapper.text()).toContain('Received by Administrator')

    // The reason opens under the product on a click, and closes again.
    expect(wrapper.find('[data-testid="detail-line-reason"]').exists()).toBe(false)
    const toggle = wrapper.get('[data-testid="detail-line-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.classes()).toContain('text-red-700') // a short line's product is red
    // The arrow sits before the product name.
    expect(toggle.element.firstElementChild?.getAttribute('data-testid')).toBe('detail-line-arrow')
    await toggle.trigger('click')
    const reason = wrapper.get('[data-testid="detail-line-reason"]')
    expect(reason.findAll('p').map((p) => p.text())).toEqual(['Shortage reason', 'Damaged : Box crushed']) // no status line
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await toggle.trigger('click')
    expect(wrapper.find('[data-testid="detail-line-reason"]').exists()).toBe(false)
    expect(wrapper.get('a').attributes('href')).toBe('/transfers')
    expect(wrapper.find('[data-testid="transfer-export-png"]').exists()).toBe(true)
  })

  it('has nothing to decide: the shortage was written off on receipt (no ⋮, no Write off)', async () => {
    vi.mocked(transferService.get).mockResolvedValue({
      ...short,
      lines: [{ ...short.lines[0]!, resolution: 'LOSS' }],
    } as Transfer)
    const wrapper = await mountPage()
    expect(wrapper.find('button[aria-haspopup="menu"]').exists()).toBe(false)
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain('Write off')
    await wrapper.get('[data-testid="detail-line-toggle"]').trigger('click')
    expect(wrapper.get('[data-testid="detail-line-reason"]').text()).not.toContain('Written off')
  })

  it('opens on the POS page for the cashier, with the POS back link', async () => {
    const wrapper = await mountPage('CASHIER', '/pos/transfers/37')
    expect(wrapper.find('button[aria-haspopup="menu"]').exists()).toBe(false)
    expect(wrapper.findAll('thead th')).toHaveLength(5)
    expect(wrapper.get('a').attributes('href')).toBe('/pos/transfers')
  })

  it('says when the transfer does not exist', async () => {
    vi.mocked(transferService.get).mockRejectedValue(
      new AxiosError('Not found', '404', undefined, undefined, {
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {},
      }),
    )
    const wrapper = await mountPage()
    expect(wrapper.get('[role="alert"]').text()).toContain('This transfer was not found.')
  })
})
