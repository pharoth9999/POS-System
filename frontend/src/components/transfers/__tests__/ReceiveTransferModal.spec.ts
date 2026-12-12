import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ReceiveTransferModal from '@/components/transfers/ReceiveTransferModal.vue'
import { i18n } from '@/locales'
import { transferService } from '@/services/transferService'
import type { Transfer } from '@/types'

vi.mock('@/services/transferService', () => ({
  transferService: { receive: vi.fn<(...args: unknown[]) => unknown>() },
}))

const line = (id: string, productId: string, qtySent: string) => ({
  id,
  transferId: '7',
  productId,
  product: {
    id: productId,
    code: `P${productId}`,
    nameKm: `ផលិតផល ${productId}`,
    nameEn: null,
    unit: { id: '1', nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' },
  },
  qtyRequested: qtySent,
  qtySent,
  qtyReceived: null,
  qtyShort: null,
  reason: null,
  receiveNote: null,
  resolution: null,
  resolvedBy: null,
  resolvedAt: null,
})
const transfer = {
  id: '7',
  status: 'IN_TRANSIT',
  lines: [line('1', '10', '30.000'), line('2', '11', '5.000')],
} as unknown as Transfer

async function mountOpen() {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(ReceiveTransferModal, {
    props: { transfer, open: false },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await wrapper.setProps({ open: true })
  return wrapper
}
const submit = (wrapper: Awaited<ReturnType<typeof mountOpen>>) =>
  wrapper
    .findAll('button')
    .find((b) => b.text() === 'Confirm receipt')!
    .trigger('click')

describe('ReceiveTransferModal', () => {
  beforeEach(() => vi.mocked(transferService.receive).mockReset())

  it('starts every line at the sent amount and sends a full receipt', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED' })
    const wrapper = await mountOpen()
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.element.value)).toEqual(['30', '5'])
    expect(wrapper.findAll('[data-testid="receive-line-name"]').map((p) => p.text())).toEqual([
      'ផលិតផល 10 • P10',
      'ផលិតផល 11 • P11',
    ])
    expect(wrapper.get('[data-testid="receive-line-sent"]').text().replace(/\s+/g, ' ')).toBe('Sent 30 item')

    await submit(wrapper)
    await flushPromises()
    expect(transferService.receive).toHaveBeenCalledWith('7', {
      lines: [
        { productId: '10', qtyReceived: '30' },
        { productId: '11', qtyReceived: '5' },
      ],
    })
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('asks for a reason, and a note for DAMAGED, before sending a short line', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED_SHORT' })
    const wrapper = await mountOpen()
    await wrapper.findAll('input')[0]!.setValue('27')
    expect(wrapper.text()).toContain('1 line short')

    await submit(wrapper)
    expect(wrapper.text()).toContain('Choose why it is short.')
    expect(transferService.receive).not.toHaveBeenCalled()

    // The reason is the shared BaseSelect dropdown.
    await wrapper.get('button[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="DAMAGED"]').trigger('click')
    await submit(wrapper)
    expect(wrapper.text()).toContain('Say what happened for this reason.')
    expect(transferService.receive).not.toHaveBeenCalled()

    const note = wrapper.findAll('input').find((input) => input.attributes('maxlength') === '500')!
    await note.setValue('  Box crushed, 3 broken ')
    await submit(wrapper)
    await flushPromises()
    expect(transferService.receive).toHaveBeenCalledWith('7', {
      lines: [
        {
          productId: '10',
          qtyReceived: '27',
          reason: 'DAMAGED',
          receiveNote: 'Box crushed, 3 broken',
        },
        { productId: '11', qtyReceived: '5' },
      ],
    })
  })

  it('refuses more than was sent', async () => {
    const wrapper = await mountOpen()
    await wrapper.findAll('input')[1]!.setValue('6')
    expect(wrapper.text()).toContain('More than the 5 sent.')
    await submit(wrapper)
    expect(transferService.receive).not.toHaveBeenCalled()
  })
})
