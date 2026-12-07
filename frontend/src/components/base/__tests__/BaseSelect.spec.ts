import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, ref } from 'vue'

import BaseSelect from '@/components/base/BaseSelect.vue'

/** A parent that uses BaseSelect like a page does: v-model and <option> children. */
const Host = defineComponent({
  components: { BaseSelect },
  props: { disabled: Boolean },
  setup: () => ({ value: ref(''), fruits: ['Apple', 'Banana', 'Cherry'] }),
  template: `
    <BaseSelect v-model="value" label="Fruit" name="fruit" :disabled="disabled">
      <option value="" disabled>Choose a fruit</option>
      <option v-for="fruit in fruits" :key="fruit" :value="fruit.toLowerCase()">{{ fruit }}</option>
    </BaseSelect>
    <p id="value">{{ value }}</p>`,
})

const mountHost = (props = {}) =>
  mount(Host, { props, global: { stubs: { teleport: true } }, attachTo: document.body })

describe('BaseSelect', () => {
  it('shows the placeholder, opens a styled list, and picks an option', async () => {
    const wrapper = mountHost()
    const trigger = wrapper.get('button[role="combobox"]')
    expect(trigger.text()).toBe('Choose a fruit')
    expect(trigger.classes()).toContain('text-slate-400')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('label').attributes('for')).toBe(trigger.attributes('id'))

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const options = wrapper.findAll('[role="option"]')
    expect(options.map((o) => o.text())).toEqual(['Choose a fruit', 'Apple', 'Banana', 'Cherry'])
    expect(options[0]!.attributes('aria-disabled')).toBe('true')

    await options[0]!.trigger('click') // the placeholder can't be chosen
    expect(wrapper.get('#value').text()).toBe('')
    await options[2]!.trigger('click')
    expect(wrapper.get('#value').text()).toBe('banana')
    expect(trigger.text()).toBe('Banana')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('works with the keyboard', async () => {
    const wrapper = mountHost()
    const trigger = wrapper.get('button[role="combobox"]')
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    // Opens on the first choosable option (the placeholder is skipped).
    expect(trigger.attributes('aria-activedescendant')).toMatch(/-option-1$/)
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await trigger.trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('#value').text()).toBe('banana')

    await trigger.trigger('keydown', { key: ' ' })
    await trigger.trigger('keydown', { key: 'c' })
    await trigger.trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('#value').text()).toBe('cherry')

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await trigger.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    expect(wrapper.get('#value').text()).toBe('cherry')
    wrapper.unmount()
  })

  it('closes on a click outside, and stays shut when disabled', async () => {
    const wrapper = mountHost()
    await wrapper.get('button[role="combobox"]').trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()

    const disabled = mountHost({ disabled: true })
    await disabled.get('button[role="combobox"]').trigger('click')
    expect(disabled.find('[role="listbox"]').exists()).toBe(false)
    disabled.unmount()
  })
})
