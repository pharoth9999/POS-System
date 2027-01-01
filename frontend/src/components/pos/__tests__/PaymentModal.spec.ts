import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import PaymentModal from '@/components/pos/PaymentModal.vue'
import { i18n } from '@/locales'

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
  it('starts as cash in dollars and shows change for more than the total', async () => {
    const w = await mountOpen()
    expect(w.get('[data-value="CASH"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-value="USD"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-value="CASH"] svg').attributes('aria-hidden')).toBe('true')
    expect(w.get('[data-value="KHQR"] svg').attributes('aria-hidden')).toBe('true')
    expect(w.get('[data-value="KHR"] [aria-hidden="true"]').text()).toBe('៛')
    // One box: the total in dollars and riel, with the rate.
    expect(w.get('[data-testid="payment-total"]').text()).toMatch(/^Total/)
    expect(w.get('[data-testid="payment-total-usd"]').text()).toBe('$163.00')
    expect(w.get('[data-testid="payment-total-khr"]').text()).toBe('≈ 668,300 ៛')
    expect(w.get('[data-testid="payment-total"]').text()).toContain('4,100 ៛')
    await type(w, '200')
    expect(w.get('[data-testid="payment-summary"]').text()).toContain('$37.00')
    expect(w.get('[data-testid="payment-summary"]').text()).toContain('151,700 ៛')
    await submit(w).trigger('click')
    expect(w.emitted('submit')).toEqual([[[{ method: 'CASH', currency: 'USD', amount: '200.00' }], true]])
  })

  it('KHQR in riel starts at the exact total', async () => {
    const w = await mountOpen()
    await w.get('[data-value="KHQR"]').trigger('click')
    await w.get('[data-value="KHR"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-value="KHQR"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-value="KHR"]').attributes('aria-pressed')).toBe('true')
    expect((amountInput(w).element as HTMLInputElement).value).toBe('668,300')
    expect(w.text()).toContain('Paid in full.')
    await submit(w).trigger('click')
    expect(w.emitted('submit')![0]).toEqual([[{ method: 'KHQR', currency: 'KHR', amount: '668300.00' }], true])
  })

  it('offers only Cash and KHQR, and KHQR cannot go over the total', async () => {
    const w = await mountOpen()
    expect(
      w.get('[aria-label="Payment method"]').findAll('button').map((b) => b.attributes('data-value')),
    ).toEqual(['CASH', 'KHQR'])
    await w.get('[data-value="KHQR"]').trigger('click')
    await type(w, '170')
    expect(w.get('[data-testid="payment-problem"]').text()).toContain("can't be more than the total")
    expect(submit(w).attributes('disabled')).toBeDefined()
  })

  it('fills a quick amount and can save without printing', async () => {
    const w = await mountOpen()
    const quick = () => w.findAll('[data-testid="quick-amount"]')
    expect(quick().map((b) => b.text())).toEqual(['$0.00', '$165.00', '$170.00', '$200.00'])
    await w.get('[data-testid="payment-exact"]').trigger('click')
    expect((amountInput(w).element as HTMLInputElement).value).toBe('163')
    await quick()[3]!.trigger('click')
    await w.get('[data-testid="payment-submit-only"]').trigger('click')
    expect(w.emitted('submit')![0]).toEqual([
      [{ method: 'CASH', currency: 'USD', amount: '200.00' }],
      false,
    ])
    await w.get('[data-value="KHQR"]').trigger('click')
    expect(quick()).toHaveLength(0)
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
    expect(w.emitted('submit')![0]).toEqual([[{ method: 'CASH', currency: 'USD', amount: '100.00' }], true])
  })

  it('needs an amount typed; 0 puts the whole sale on the member debt', async () => {
    const w = await mountOpen(true)
    expect(submit(w).attributes('disabled')).toBeDefined()
    await type(w, '0')
    expect(w.get('[data-testid="payment-debt"]').text()).toContain('$163.00')
    await submit(w).trigger('click')
    expect(w.emitted('submit')![0]).toEqual([[], true])
  })

  it.each([
    ['payment-submit', 'payment-submit-only'],
    ['payment-submit-only', 'payment-submit'],
  ])('while paying, only the pressed button (%s) spins and both are off', async (pressed, other) => {
    const w = await mountOpen()
    await type(w, '200')
    await w.get(`[data-testid="${pressed}"]`).trigger('click')
    await w.setProps({ busy: true })
    const button = (id: string) => w.get<HTMLButtonElement>(`[data-testid="${id}"]`)
    expect(button(pressed).find('.animate-spin').exists()).toBe(true)
    expect(button(other).find('.animate-spin').exists()).toBe(false)
    expect(button(pressed).element.disabled).toBe(true)
    expect(button(other).element.disabled).toBe(true)
  })
})
