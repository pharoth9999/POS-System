import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import TransferDetailModal from '@/components/transfers/TransferDetailModal.vue'
import { i18n } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Transfer } from '@/types'
import { saveFile } from '@/utils/download'
import { renderListImage } from '@/utils/listImage'

vi.mock('@/utils/listImage', () => ({
  renderListImage: vi.fn<typeof renderListImage>(
    async () => new Blob(['png'], { type: 'image/png' }),
  ),
}))
vi.mock('@/utils/download', () => ({ saveFile: vi.fn<typeof saveFile>() }))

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

async function mountOpen(shown: Transfer = transfer) {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(TransferDetailModal, {
    props: { transfer: shown, open: true },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('TransferDetailModal', () => {
  beforeEach(() => vi.clearAllMocks())

  const headers = (w: Awaited<ReturnType<typeof mountOpen>>) =>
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
    const wrapper = await mountOpen(withImage)

    const images = wrapper.findAll('[data-testid="detail-line-image"]')
    expect(images).toHaveLength(1)
    expect(images[0]?.attributes('src')).toBe('/img/1-thumb.webp')
  })

  it('shows only Product and Requested until the transfer is received', async () => {
    const inTransit = {
      ...transfer,
      status: 'IN_TRANSIT',
      lines: transfer.lines.map((l) => ({ ...l, qtySent: l.qtyRequested })),
    } as unknown as Transfer
    const shown = await mountOpen(inTransit)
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
      'ម៉ាស៊ីនទឹកក្រឡុក • LB-53027',
      'ចង្ក្រានហ្គាស • GAS-004529',
    ])

    const direct = {
      ...inTransit,
      lines: inTransit.lines.map((l) => ({ ...l, qtyRequested: null })),
    } as unknown as Transfer
    expect(headers(await mountOpen(direct))).toEqual(['Product', 'Sent'])

    const received = {
      ...inTransit,
      status: 'RECEIVED',
      lines: inTransit.lines.map((l) => ({ ...l, qtyReceived: l.qtyRequested, qtyShort: '0.000' })),
    } as unknown as Transfer
    expect(headers(await mountOpen(received))).toEqual([
      'Product',
      'Requested',
      'Sent',
      'Received',
      'Short',
    ])
  })

  it('saves the product list as a PNG named after the transfer', async () => {
    const wrapper = await mountOpen()
    await wrapper.get('[data-testid="transfer-export-png"]').trigger('click')
    await flushPromises()

    const image = vi.mocked(renderListImage).mock.calls[0]![0]
    expect(image.title).toBe('Transfer No. 4')
    expect(image.subtitle).toBe('Warehouse A → Warehouse B')
    expect(image.meta).toEqual([
      expect.stringContaining('Requested by Administrator'),
      'For the weekend',
    ])
    expect(image.columns.map((column) => column.label)).toEqual([
      'No.',
      'Product',
      'Code',
      'Quantity',
    ])
    expect(image.rows).toEqual([
      ['1', 'ម៉ាស៊ីនទឹកក្រឡុក', 'LB-53027', '2 item'],
      ['2', 'ចង្ក្រានហ្គាស', 'GAS-004529', '1 item'],
    ])
    expect(image.footer).toBe('Total: 2 items • 3 units')
    i18n.global.locale.value = 'km'
    await wrapper.get('[data-testid="transfer-export-png"]').trigger('click')
    await flushPromises()
    expect(vi.mocked(renderListImage).mock.calls[1]![0].columns[3]!.label).toBe('ចំនួន')
    expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'TRF-0004.png')
  })

  it('shows an error and saves nothing when the image cannot be made', async () => {
    vi.mocked(renderListImage).mockRejectedValueOnce(new Error('no canvas'))
    const wrapper = await mountOpen()
    await wrapper.get('[data-testid="transfer-export-png"]').trigger('click')
    await flushPromises()
    expect(saveFile).not.toHaveBeenCalled()
  })
})
