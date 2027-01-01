import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import DebtPaymentForm from '@/components/debts/DebtPaymentForm.vue'
import { i18n } from '@/locales'

describe('DebtPaymentForm', () => {
  it.each([
    ['Save & print receipt', true],
    ['Save without printing', false],
  ])('while saving, only the pressed button (%s) spins and both are off', async (label, print) => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    const w = mount(DebtPaymentForm, {
      props: {
        modelValue: { amount: '5', currency: 'USD', method: 'CASH', note: '' },
        member: { name: 'Dara', code: 'M1', debtBalance: '10.00' },
        rate: '4100',
        saving: false,
        error: '',
      },
      global: { plugins: [i18n] },
      attachTo: document.body,
    })
    const footer = () =>
      w.findAll<HTMLButtonElement>('button').filter((b) => b.text().startsWith('Save'))
    expect(footer()).toHaveLength(2)
    const pressed = footer().find((b) => b.text() === label)!
    await (print ? w.get('form').trigger('submit') : pressed.trigger('click'))
    expect(w.emitted('submit')).toEqual([[print]])

    await w.setProps({ saving: true })
    expect(footer().every((b) => b.element.disabled)).toBe(true)
    const spinning = footer().filter((b) => b.find('.animate-spin').exists())
    expect(spinning.map((b) => b.text())).toEqual([label])
    w.unmount()
  })
})
