import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import PaymentModal from '@/components/pos/PaymentModal.vue'
import { i18n } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

async function mountOpen(member = false) {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'en'
  const wrapper = mount(PaymentModal, {
    props: { open: false, total: '163.00', rate: '4100', member },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof mountOpen>>
const amountInput = (w: Wrapper) => w.get('[data-testid="payment-amount"]')
const submit = (w: Wrapper) => w.get('[data-testid="payment-submit"]')
async function type(w: Wrapper, value: string) {
  await amountInput(w).setValue(value)
  await flushPromises()
}

describe('PaymentModal', () => {
  beforeEach(() => localStorage.clear())

  it('chooses the receipt size under the amount and remembers it', async () => {
    const w = await mountOpen()
    expect(w.get('[data-paper="80mm"]').attributes('aria-pressed')).toBe('true')
    await w.get('[data-paper="A4"]').trigger('click')
    expect(w.get('[data-paper="A4"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-paper="80mm"]').attributes('aria-pressed')).toBe('false')
    expect(useSettingsStore().receiptPaperSize).toBe('A4')
    expect(localStorage.getItem('pos.receipt-paper-size')).toBe('A4')
    expect(w.emitted('submit')).toBeUndefined()
  })

  it('starts as cash in dollars and shows change for more than the total', async () => {
    const w = await mountOpen()
    expect(w.get('[data-method="CASH"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-currency="USD"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-method="CASH"] svg').attributes('aria-hidden')).toBe('true')
    expect(w.get('[data-method="KHQR"] svg').attributes('aria-hidden')).toBe('true')
    expect(w.get('[data-currency="KHR"] [aria-hidden="true"]').text()).toBe('៛')
    // One line: Total = dollars ≈ riel.
    expect(w.get('[data-testid="payment-total"]').text()).toMatch(/^Total/)
    expect(w.get('[data-testid="payment-total-usd"]').text()).toBe('$163.00')
    expect(w.get('[data-testid="payment-total-khr"]').text()).toBe('≈ 668,300 ៛')
    expect(w.get('footer').text()).toContain('4,100 ៛')
    await type(w, '200')
    expect(w.get('[data-testid="payment-summary"]').text()).toContain('$37.00')
    expect(w.get('[data-testid="payment-summary"]').text()).toContain('151,700 ៛')
    await submit(w).trigger('click')
    expect(w.emitted('submit')).toEqual([[[{ method: 'CASH', currency: 'USD', amount: '200.00' }]]])
  })

  it('KHQR in riel starts at the exact total', async () => {
    const w = await mountOpen()
    await w.get('[data-method="KHQR"]').trigger('click')
    await w.get('[data-currency="KHR"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-method="KHQR"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-currency="KHR"]').attributes('aria-pressed')).toBe('true')
    expect((amountInput(w).element as HTMLInputElement).value).toBe('668,300')
    expect(w.text()).toContain('Paid in full.')
    await submit(w).trigger('click')
    expect(w.emitted('submit')![0]).toEqual([[{ method: 'KHQR', currency: 'KHR', amount: '668300.00' }]])
  })

  it('offers only Cash and KHQR, and KHQR cannot go over the total', async () => {
    const w = await mountOpen()
    expect(w.findAll('[data-method]').map((b) => b.attributes('data-method'))).toEqual(['CASH', 'KHQR'])
    await w.get('[data-method="KHQR"]').trigger('click')
    await type(w, '170')
    expect(w.get('[data-testid="payment-problem"]').text()).toContain("can't be more than the total")
    expect(submit(w).attributes('disabled')).toBeDefined()
  })

  it('needs a member to leave the rest unpaid', async () => {
    const w = await mountOpen(false)
    await type(w, '100')
    expect(w.find('[data-testid="payment-debt"]').exists()).toBe(false)
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    expect(w.get('[data-testid="payment-problem"]').text()).toContain('Only a member can owe the rest')
    expect(submit(w).attributes('disabled')).toBeDefined()
  })

  it('puts total − received on the member debt without a checkbox', async () => {
    const w = await mountOpen(true)
    await type(w, '100')
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    expect(w.get('[data-testid="payment-debt"]').text()).toBe("The rest goes on the member's debt: $63.00")
    expect(submit(w).attributes('disabled')).toBeUndefined()
    await submit(w).trigger('click')
    expect(w.emitted('submit')![0]).toEqual([[{ method: 'CASH', currency: 'USD', amount: '100.00' }]])
  })

  it('needs an amount typed; 0 puts the whole sale on the member debt', async () => {
    const w = await mountOpen(true)
    expect(submit(w).attributes('disabled')).toBeDefined()
    await type(w, '0')
    expect(w.get('[data-testid="payment-debt"]').text()).toContain('$163.00')
    await submit(w).trigger('click')
    expect(w.emitted('submit')![0]).toEqual([[]])
  })
})
