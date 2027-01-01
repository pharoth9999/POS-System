import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import TransferDetailPanel from '@/components/transfers/TransferDetailPanel.vue'
import { i18n } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Transfer } from '@/types'

const line = (id: string, code: string, nameKm: string, qtyRequested: string) => ({
  id,
  transferId: '4',
  productId: id,
  product: {
    id,
    code,
    nameKm,
    nameEn: null,
    unit: { id: '1', nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' },
  },
  qtyRequested,
  qtySent: null,
  qtyReceived: null,
  qtyShort: null,
  reason: null,
  receiveNote: null,
  resolution: null,
  resolvedBy: null,
  resolvedAt: null,
})
const transfer = {
  id: '4',
  status: 'REQUESTED',
  note: 'For the weekend',
  fromLocation: { name: 'Warehouse A' },
  toLocation: { name: 'Warehouse B' },
  createdAt: '2026-12-11T07:32:00.000Z',
  createdByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
  sentByUser: null,
  receivedByUser: null,
  cancelledByUser: null,
  sentAt: null,
  receivedAt: null,
  cancelledAt: null,
  lines: [
    line('1', 'LB-53027', 'ម៉ាស៊ីនទឹកក្រឡុក', '2.000'),
    line('2', 'GAS-004529', 'ចង្ក្រានហ្គាស', '1.000'),
  ],
} as unknown as Transfer

async function mountPanel(shown: Transfer) {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(TransferDetailPanel, {
    props: { transfer: shown },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('TransferDetailPanel', () => {
  const headers = (w: Awaited<ReturnType<typeof mountPanel>>) =>
    w.findAll('thead th').map((th) => th.text())

  it("shows each product's thumbnail, or a placeholder when it has no image", async () => {
    const [first, second] = transfer.lines
    const withImage = {
      ...transfer,
      lines: [
        {
          ...first,
          product: {
            ...first?.product,
            thumbnailUrl: '/img/1-thumb.webp',
            imageUrl: '/img/1.webp',
          },
        },
        second,
      ],
    } as Transfer
    const wrapper = await mountPanel(withImage)

    const images = wrapper.findAll('[data-testid="detail-line-image"]')
    expect(images).toHaveLength(1)
    expect(images[0]?.attributes('src')).toBe('/img/1-thumb.webp')
  })

  it('says on the To card how many products arrived short', async () => {
    const short = {
      ...transfer,
      status: 'RECEIVED_SHORT',
      receivedByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
      receivedAt: '2026-12-11T08:00:00.000Z',
      lines: transfer.lines.map((l, index) => ({ ...l, reason: index ? null : 'DAMAGED' })),
    } as unknown as Transfer
    const wrapper = await mountPanel(short)
    const to = wrapper.get('[data-testid="route-to"]')
    expect(to.text()).toContain('Received, 1 product short')
    expect(to.text()).toContain('Administrator')
    expect(to.find('.text-red-700').exists()).toBe(true)
    expect(wrapper.get('[data-testid="route-from"]').text()).toContain('Warehouse A')

    const onlyShort = wrapper.get('[data-testid="filter-short"]')
    await onlyShort.trigger('click')
    expect(onlyShort.attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-testid="detail-line-name"]')).toHaveLength(1)
    await onlyShort.trigger('click')
    expect(wrapper.findAll('[data-testid="detail-line-name"]')).toHaveLength(2)
  })

  it('shows a product that arrived over', async () => {
    const over = {
      ...transfer,
      status: 'RECEIVED_OVER',
      receivedByUser: { id: '1', username: 'admin', fullName: 'Administrator' },
      receivedAt: '2026-12-11T08:00:00.000Z',
      lines: transfer.lines.map((l, index) => ({
        ...l,
        qtySent: '10.000',
        qtyReceived: index ? '10.000' : '11.000',
        qtyShort: index ? '0.000' : '-1.000',
      })),
    } as unknown as Transfer
    const wrapper = await mountPanel(over)
    const to = wrapper.get('[data-testid="route-to"]')
    expect(to.text()).toContain('Received, 1 product over')
    expect(to.find('.text-amber-700').exists()).toBe(true)
    expect(wrapper.get('[data-testid="detail-line-over"]').text()).toBe('1 more than sent')
    expect(wrapper.text()).not.toContain('-1')

    expect(wrapper.find('[data-testid="filter-short"]').exists()).toBe(false)
    await wrapper.get('[data-testid="filter-over"]').trigger('click')
    expect(wrapper.findAll('[data-testid="detail-line-name"]')).toHaveLength(1)
  })

  it('shows only Product and Requested until the transfer is received', async () => {
    const inTransit = {
      ...transfer,
      status: 'IN_TRANSIT',
      lines: transfer.lines.map((l) => ({ ...l, qtySent: l.qtyRequested })),
    } as unknown as Transfer
    const shown = await mountPanel(inTransit)
    expect(headers(shown)).toEqual(['Product', 'Requested'])
    expect(shown.findAll('tbody tr').map((tr) => tr.findAll('td')[1]!.text())).toEqual([
      '2 item',
      '1 item',
    ])
    useSettingsStore().setLocale('km')
    await flushPromises()
    expect(shown.findAll('tbody tr').map((tr) => tr.findAll('td')[1]!.text())).toEqual([
      '2 គ្រឿង',
      '1 គ្រឿង',
    ])
    useSettingsStore().setLocale('en')
    await flushPromises()
    expect(shown.findAll('[data-testid="detail-line-name"]').map((p) => p.text())).toEqual([
      'ម៉ាស៊ីនទឹកក្រឡុក',
      'ចង្ក្រានហ្គាស',
    ])

    const direct = {
      ...inTransit,
      lines: inTransit.lines.map((l) => ({ ...l, qtyRequested: null })),
    } as unknown as Transfer
    expect(headers(await mountPanel(direct))).toEqual(['Product', 'Sent'])

    const received = {
      ...inTransit,
      status: 'RECEIVED',
      lines: inTransit.lines.map((l) => ({ ...l, qtyReceived: l.qtyRequested, qtyShort: '0.000' })),
    } as unknown as Transfer
    expect(headers(await mountPanel(received))).toEqual([
      'Product',
      'Requested',
      'Sent',
      'Received',
      'Short',
    ])
  })
})
