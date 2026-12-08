import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BaseActionMenu from '@/components/base/BaseActionMenu.vue'

const items = [
  { key: 'edit', label: 'Edit' },
  { key: 'locked', label: 'Locked', disabled: true, title: 'Not now', hint: 'Used by 3 products' },
  { key: 'delete', label: 'Delete', tone: 'danger' as const },
]
const mountMenu = (props = {}) =>
  mount(BaseActionMenu, {
    props: { label: 'Actions for Drinks', items, ...props },
    global: { stubs: { teleport: true } },
    attachTo: document.body,
  })

describe('BaseActionMenu', () => {
  it('opens from the ⋮ button and emits the chosen item', async () => {
    const wrapper = mountMenu()
    const trigger = wrapper.get('button[aria-haspopup="menu"]')
    expect(trigger.attributes('aria-label')).toBe('Actions for Drinks')
    expect(trigger.attributes('aria-expanded')).toBe('false')

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const buttons = wrapper.findAll('[role="menuitem"]')
    expect(buttons.map((b) => b.text())).toEqual(['Edit', 'LockedUsed by 3 products', 'Delete'])
    expect(buttons[1]!.attributes('disabled')).toBeDefined()
    expect(buttons[1]!.attributes('title')).toBe('Not now')
    expect(buttons[2]!.classes()).toContain('text-red-600')

    await buttons[2]!.trigger('click')
    expect(wrapper.emitted('select')).toEqual([['delete']])
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves with the keyboard, skipping disabled items, and closes on Escape', async () => {
    const wrapper = mountMenu()
    await wrapper.get('button[aria-haspopup="menu"]').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.vm.$nextTick()
    expect(document.activeElement?.textContent?.trim()).toBe('Edit')
    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement?.textContent?.trim()).toBe('Delete')
    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('button[aria-haspopup="menu"]').element)
    wrapper.unmount()
  })

  it('closes on a click outside and stays shut when disabled', async () => {
    const wrapper = mountMenu()
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    wrapper.unmount()

    const disabled = mountMenu({ disabled: true })
    await disabled.get('button[aria-haspopup="menu"]').trigger('click')
    expect(disabled.find('[role="menu"]').exists()).toBe(false)
    disabled.unmount()
  })

  it('shows a text button instead of ⋮ when given text', async () => {
    const wrapper = mountMenu({ text: 'Export', icon: 'arrow-down-tray' })
    const trigger = wrapper.get('button[aria-haspopup="menu"]')
    expect(trigger.text()).toBe('Export')
    expect(trigger.attributes('aria-label')).toBeUndefined()
    expect(trigger.findAll('svg')).toHaveLength(2)

    await trigger.trigger('click')
    expect(wrapper.findAll('[role="menuitem"]')).toHaveLength(3)
    wrapper.unmount()
  })
})
