import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ToastContainer from '@/components/ToastContainer.vue'
import { ICONS } from '@/components/base/icons'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'

describe('ToastContainer', () => {
  const toast = useToast()
  beforeEach(() => {
    vi.useFakeTimers()
    i18n.global.locale.value = 'en'
  })
  afterEach(() => {
    for (const item of toast.toasts.value) toast.dismiss(item.id)
    vi.useRealTimers()
  })

  it('shows the type icon and a progress bar as long as the timeout', async () => {
    const wrapper = mount(ToastContainer, { global: { plugins: [i18n] } })
    toast.success('Receipt confirmed.')
    await wrapper.vm.$nextTick()
    const item = wrapper.get('[role="status"]')
    expect(item.text()).toContain('Receipt confirmed.')
    expect(item.get('svg path').attributes('d')).toBe(ICONS['check-circle'][1])
    expect(item.get('svg path').attributes('fill-rule')).toBe('evenodd')
    expect(item.get('[data-testid="toast-progress"]').attributes('style')).toContain(
      'animation-duration: 3500ms',
    )
  })

  it('pauses on hover and closes after the remaining time once the pointer leaves', async () => {
    const wrapper = mount(ToastContainer, { global: { plugins: [i18n] } })
    toast.error('Not enough stock.')
    await wrapper.vm.$nextTick()
    const item = wrapper.get('[role="alert"]')
    await item.trigger('mouseenter')
    vi.advanceTimersByTime(20_000)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    await item.trigger('mouseleave')
    vi.advanceTimersByTime(6000)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('has no progress bar for a toast that stays until closed', async () => {
    const wrapper = mount(ToastContainer, { global: { plugins: [i18n] } })
    toast.info('Stays', 0)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="toast-progress"]').exists()).toBe(false)
  })

  it('sits at the top right, above modals and dropdowns', () => {
    const wrapper = mount(ToastContainer, { global: { plugins: [i18n] } })
    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['fixed', 'top-4', 'sm:items-end', 'z-[70]']),
    )
    expect(wrapper.classes()).not.toContain('bottom-4')
  })
})
