import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BaseModal from '@/components/base/BaseModal.vue'
import { ICONS } from '@/components/base/icons'
import { i18n } from '@/locales'

describe('BaseModal', () => {
  it('closes from an X icon button labelled for screen readers', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(BaseModal, {
      props: { open: true, title: 'Details' },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    const close = wrapper.get('button[aria-label="Close"]')
    expect(close.text()).toBe('')
    expect(close.get('svg path').attributes('d')).toBe(ICONS['x-mark'][1])

    await close.trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('shows extra content right after the title', () => {
    const wrapper = mount(BaseModal, {
      props: { open: true, title: 'Transfer 64' },
      slots: { 'title-extra': '<span class="badge">Received</span>' },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    const heading = wrapper.get('h2')
    expect(heading.element.nextElementSibling?.textContent).toBe('Received')
  })

  it('with a modal on top of another, Escape closes only the top one', async () => {
    const mountModal = (title: string) =>
      mount(BaseModal, {
        props: { open: false, title },
        global: { plugins: [i18n], stubs: { teleport: true } },
      })
    const drawer = mountModal('Add product')
    const top = mountModal('Add category')
    await drawer.setProps({ open: true })
    await top.setProps({ open: true })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(top.emitted('update:open')).toEqual([[false]])
    expect(drawer.emitted('update:open')).toBeUndefined()

    await top.setProps({ open: false })
    expect(document.body.style.overflow).toBe('hidden') // the drawer is still open
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(drawer.emitted('update:open')).toEqual([[false]])
    await drawer.setProps({ open: false })
    expect(document.body.style.overflow).toBe('')
    drawer.unmount()
    top.unmount()
  })
})
