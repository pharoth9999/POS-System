import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ReceiveTransferModal from '@/components/transfers/ReceiveTransferModal.vue'
import { i18n } from '@/locales'
import { transferService } from '@/services/transferService'
import type { Transfer } from '@/types'

vi.mock('@/services/transferService', () => ({
  transferService: {
    receive: vi.fn<(...args: unknown[]) => unknown>(),
    get: vi.fn<(...args: unknown[]) => unknown>(),
  },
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
  createdAt: '2026-12-11T07:32:00.000Z',
  fromLocation: { name: 'Warehouse A' },
  toLocation: { name: 'Warehouse B' },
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
  // Braces: a returned function (the mock) would run as this hook's cleanup.
  beforeEach(() => {
    vi.mocked(transferService.receive).mockReset()
  })

  it('starts every line at the sent amount and sends a full receipt', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED' })
    const wrapper = await mountOpen()
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.element.value)).toEqual(['30', '5'])
    expect(wrapper.findAll('[data-testid="receive-line-name"]').map((p) => p.text())).toEqual([
      'ផលិតផល 10',
      'ផលិតផល 11',
    ])
    expect(wrapper.findAll('[data-testid="receive-line-sent"]').map((p) => p.text())).toEqual([
      '30',
      '5',
    ])
    expect(wrapper.get('[data-testid="receive-total"]').text()).toBe('35 of 35 units')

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

  it('asks for a reason, and a note for OTHER, before sending a short line', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED_SHORT' })
    const wrapper = await mountOpen()
    await wrapper.findAll('input')[0]!.setValue('27')
    expect(wrapper.get('[data-testid="receive-shortage"]').text()).toContain('Short 3')
    expect(wrapper.get('[data-testid="receive-total"]').text()).toBe('32 of 35 units')

    await submit(wrapper)
    expect(wrapper.text()).toContain('Choose why it is short.')
    expect(transferService.receive).not.toHaveBeenCalled()

    // The reason is the shared BaseSelect dropdown.
    await wrapper.get('button[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="OTHER"]').trigger('click')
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
          reason: 'OTHER',
          receiveNote: 'Box crushed, 3 broken',
        },
        { productId: '11', qtyReceived: '5' },
      ],
    })
  })

  it('counts down and back up with − and +', async () => {
    const wrapper = await mountOpen()
    const less = wrapper.get('button[aria-label="One less: ផលិតផល 11"]')
    const more = wrapper.get('button[aria-label="One more: ផលិតផល 11"]')

    await less.trigger('click')
    expect(wrapper.findAll('input')[1]!.element.value).toBe('4')
    expect(wrapper.get('[data-testid="receive-shortage"]').text()).toContain('Short 1')

    await more.trigger('click')
    expect(wrapper.findAll('input')[1]!.element.value).toBe('5')
    expect(wrapper.find('[data-testid="receive-shortage"]').exists()).toBe(false)
  })

  it('leaves the note optional for any reason but OTHER', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED_SHORT' })
    const wrapper = await mountOpen()
    await wrapper.findAll('input')[0]!.setValue('27')
    await wrapper.get('button[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="DAMAGED"]').trigger('click')
    await submit(wrapper)
    await flushPromises()
    expect(transferService.receive).toHaveBeenCalledWith('7', {
      lines: [
        { productId: '10', qtyReceived: '27', reason: 'DAMAGED' },
        { productId: '11', qtyReceived: '5' },
      ],
    })
  })

  it('accepts more than was sent, with a warning', async () => {
    vi.mocked(transferService.receive).mockResolvedValue({ ...transfer, status: 'RECEIVED_OVER' })
    const wrapper = await mountOpen()
    await wrapper.get('button[aria-label="One more: ផលិតផល 11"]').trigger('click')
    const warning = wrapper.get('[data-testid="receive-extra"]').text()
    expect(warning).toContain('1 more than sent')
    expect(warning).toContain('taken from the stock of Warehouse A')
    expect(wrapper.find('[data-testid="receive-shortage"]').exists()).toBe(false)

    await submit(wrapper)
    await flushPromises()
    expect(transferService.receive).toHaveBeenCalledWith('7', {
      lines: [
        { productId: '10', qtyReceived: '30' },
        { productId: '11', qtyReceived: '6' },
      ],
    })
  })

  it("keeps the window open when the sender doesn't have the extra", async () => {
    vi.mocked(transferService.receive).mockRejectedValue(
      new AxiosError('', '', undefined, null, {
        status: 409,
        data: {},
        headers: {},
      } as AxiosResponse),
    )
    vi.mocked(transferService.get).mockResolvedValue(transfer)
    const wrapper = await mountOpen()
    await wrapper.findAll('input')[1]!.setValue('6')
    await submit(wrapper)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain("Warehouse A doesn't have enough stock")
    expect(wrapper.emitted('conflict')).toBeUndefined()

    // Received by someone else in the meantime: a conflict, as before.
    vi.mocked(transferService.get).mockResolvedValue({ ...transfer, status: 'RECEIVED' })
    await submit(wrapper)
    await flushPromises()
    expect(wrapper.emitted('conflict')).toHaveLength(1)
  })
})
