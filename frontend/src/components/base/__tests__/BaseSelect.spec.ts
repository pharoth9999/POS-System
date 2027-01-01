import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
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
  it('shows the placeholder in the box only, opens a styled list, and picks an option', async () => {
    const wrapper = mountHost()
    const trigger = wrapper.get('button[role="combobox"]')
    expect(trigger.text()).toBe('Choose a fruit')
    expect(trigger.classes()).toContain('text-slate-400')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    // No visible label: the box is named for screen readers only.
    expect(wrapper.find('label').exists()).toBe(false)
    expect(trigger.attributes('aria-label')).toBe('Fruit')

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const options = wrapper.findAll('[role="option"]')
    // The placeholder can't be chosen, so the list leaves it out.
    expect(options.map((o) => o.text())).toEqual(['Apple', 'Banana', 'Cherry'])

    await options[1]!.trigger('click')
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
    // Opens on the first option.
    expect(trigger.attributes('aria-activedescendant')).toMatch(/-option-0$/)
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

  it('puts an "add" row first that emits add instead of choosing', async () => {
    const onAdd = vi.fn<() => void>()
    const wrapper = mount(BaseSelect, {
      props: { label: 'Category', modelValue: '', addLabel: 'Add category', onAdd },
      slots: {
        default: '<option value="" disabled>Select</option><option value="c1">Food</option>',
      },
      global: { stubs: { teleport: true } },
      attachTo: document.body,
    })
    await wrapper.get('[role="combobox"]').trigger('click')
    const rows = wrapper.findAll('[role="option"]')
    expect(rows.map((row) => row.text())).toEqual(['Add category', 'Food'])
    // The list opens on the first real option, not on the add row.
    expect(rows[1]!.classes()).toContain('bg-brand-50')

    await wrapper.get('[role="option"][data-add]').trigger('click')
    expect(onAdd).toHaveBeenCalledOnce()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows an icon before the chosen text when given one', () => {
    const wrapper = mount(BaseSelect, {
      props: { label: 'Period', modelValue: 'today', icon: 'calendar' },
      slots: { default: '<option value="today">Today</option>' },
    })
    const trigger = wrapper.get('button[role="combobox"]')
    // The calendar, then the chevron.
    expect(trigger.findAll('svg')).toHaveLength(2)
    expect(trigger.text()).toBe('Today')
    wrapper.unmount()
  })
})
