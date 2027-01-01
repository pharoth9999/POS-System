import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import TransferDetailModal from '@/components/transfers/TransferDetailModal.vue'
import { i18n } from '@/locales'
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

  it('shows the timeline, total and who asked, then the products', async () => {
    const wrapper = await mountOpen()
    expect(wrapper.get('h2').text()).toMatch(/^TRF-\d{4}-0004$/)
    expect(wrapper.get('[data-testid="route-from"]').text()).toContain('Warehouse A')
    expect(wrapper.get('[data-testid="route-to"]').text()).toBe('Warehouse B')
    expect(wrapper.text()).toContain('Requested') // status
    expect(wrapper.text()).toContain('3 units')
    expect(wrapper.text()).toContain('For the weekend')
    expect(wrapper.text()).toContain('Requested by Administrator')
    expect(wrapper.get('h3').text()).toBe('2 products')
    const rows = wrapper.findAll('[data-testid="transfer-line"]')
    expect(rows.map((row) => row.findAll('span').map((cell) => cell.text()))).toEqual([
      ['ម៉ាស៊ីនទឹកក្រឡុក', 'LB-53027', '× 2'],
      ['ចង្ក្រានហ្គាស', 'GAS-004529', '× 1'],
    ])
  })

  it('shows the sent amounts for a direct send', async () => {
    const direct = {
      ...transfer,
      status: 'IN_TRANSIT',
      lines: transfer.lines.map((l) => ({ ...l, qtySent: '5.000', qtyRequested: null })),
    } as unknown as Transfer
    const wrapper = await mountOpen(direct)
    expect(wrapper.text()).toContain('10 units')
    expect(wrapper.get('[data-testid="transfer-line"]').text()).toContain('× 5')
  })

  it('saves the product list as a PNG named after the transfer', async () => {
    const wrapper = await mountOpen()
    await wrapper.get('[data-testid="transfer-export-png"]').trigger('click')
    await flushPromises()

    const image = vi.mocked(renderListImage).mock.calls[0]![0]
    expect(image.title).toMatch(/^TRF-\d{4}-0004$/)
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
    expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'TRF-2026-0004.png')
  })

  it('shows an error and saves nothing when the image cannot be made', async () => {
    vi.mocked(renderListImage).mockRejectedValueOnce(new Error('no canvas'))
    const wrapper = await mountOpen()
    await wrapper.get('[data-testid="transfer-export-png"]').trigger('click')
    await flushPromises()
    expect(saveFile).not.toHaveBeenCalled()
  })
})
