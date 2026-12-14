import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BaseInput from '@/components/base/BaseInput.vue'

function mountGrouped(modelValue = '') {
  const wrapper = mount(BaseInput, {
    props: {
      label: 'Quantity',
      grouped: true,
      modelValue,
      'onUpdate:modelValue': (value: string) => wrapper.setProps({ modelValue: value }),
    },
    attachTo: document.body,
  })
  return wrapper
}

describe('BaseInput grouped', () => {
  it('shows thousands commas but keeps the model without them', async () => {
    const wrapper = mountGrouped('1200.50')
    const input = wrapper.get<HTMLInputElement>('input')
    expect(input.element.value).toBe('1,200.50')

    await input.setValue('1213432')
    expect(wrapper.props('modelValue')).toBe('1213432')
    expect(input.element.value).toBe('1,213,432')
    wrapper.unmount()
  })

  it('keeps the caret on the same digit when a comma appears', async () => {
    const wrapper = mountGrouped('123')
    const input = wrapper.get<HTMLInputElement>('input')
    // Type a 4 at the end: "1234" becomes "1,234", caret after the 4.
    input.element.value = '1234'
    input.element.setSelectionRange(4, 4)
    await input.trigger('input')
    expect(input.element.value).toBe('1,234')
    expect(input.element.selectionStart).toBe(5)
    wrapper.unmount()
  })

  it('leaves a normal input alone', async () => {
    const wrapper = mount(BaseInput, { props: { label: 'Name', modelValue: '1234' } })
    expect(wrapper.get<HTMLInputElement>('input').element.value).toBe('1234')
  })
})
