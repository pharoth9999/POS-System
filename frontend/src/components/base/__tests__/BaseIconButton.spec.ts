import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BaseIconButton from '@/components/base/BaseIconButton.vue'

const mountButton = (props = {}) =>
  mount(BaseIconButton, {
    props: { icon: 'pencil', label: 'Edit', name: 'Baby Fan', ...props },
    attachTo: document.body,
  })

describe('BaseIconButton', () => {
  it('names the button for screen readers and shows what it does on hover', async () => {
    const wrapper = mountButton()
    expect(wrapper.get('button').attributes('aria-label')).toBe('Edit: Baby Fan')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()

    await wrapper.trigger('mouseenter')
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Edit')
    expect(document.querySelector('[role="tooltip"]')?.classList).toContain('bg-brand-600')

    await wrapper.trigger('mouseleave')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    wrapper.unmount()
  })

  it('shows on keyboard focus too', async () => {
    const wrapper = mountButton()
    await wrapper.get('button').trigger('focusin')
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Edit')
    wrapper.unmount()
  })

  it('explains a disabled button with its hint, for the pointer and for screen readers', async () => {
    const wrapper = mountButton({
      icon: 'trash',
      label: 'Delete',
      hint: 'Used by 3 products.',
      disabled: true,
    })
    const button = wrapper.get('button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(wrapper.get(`[id="${button.attributes('aria-describedby')}"]`).text()).toBe(
      'Used by 3 products.',
    )

    await wrapper.trigger('mouseenter')
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Used by 3 products.')
    wrapper.unmount()
  })

  it('turns the tooltip red for a dangerous action', async () => {
    const wrapper = mountButton({ icon: 'trash', label: 'Delete', tone: 'red' })
    await wrapper.trigger('mouseenter')
    expect(document.querySelector('[role="tooltip"]')?.classList).toContain('bg-red-600')
    wrapper.unmount()
  })
})
