import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BasePagination from '@/components/base/BasePagination.vue'
import { i18n } from '@/locales'

function mountPager(props: { page: number; totalPages: number; total: number; limit: number }) {
  i18n.global.locale.value = 'en'
  return mount(BasePagination, { props, global: { plugins: [i18n], stubs: { teleport: true } } })
}

describe('BasePagination', () => {
  it('shows the range, numbered pages with gaps, and marks the current page', () => {
    const wrapper = mountPager({ page: 1, totalPages: 42, total: 248, limit: 6 })
    expect(wrapper.text()).toContain('Showing 1–6 of 248')
    // Previous / next are arrow icons, named for screen readers and in a tooltip.
    const pages = wrapper.findAll('nav button').map((b) => b.attributes('aria-label'))
    expect(pages).toEqual(['Previous', 'Page 1', 'Page 2', 'Page 3', 'Page 42', 'Next'])
    expect(wrapper.find('nav button[aria-label="Previous"] svg').exists()).toBe(true)
    expect(wrapper.get('nav button[aria-label="Next"]').attributes('title')).toBe('Next')
    expect(wrapper.text()).toContain('…')
    expect(wrapper.get('[aria-current="page"]').text()).toBe('1')
    // Borderless buttons; the current page is solid brand blue with white text.
    expect(wrapper.get('[aria-current="page"]').classes()).toEqual(
      expect.arrayContaining(['bg-brand-600', 'text-white']),
    )
    expect(wrapper.get('[aria-current="page"]').classes()).not.toContain('text-slate-700')
    expect(wrapper.get('[aria-label="Page 2"]').classes()).not.toContain('border')
    expect(wrapper.get('nav button').attributes('disabled')).toBeDefined()
  })

  it('shows the last partial page and an empty list correctly', () => {
    expect(mountPager({ page: 3, totalPages: 3, total: 45, limit: 20 }).text()).toContain(
      'Showing 41–45 of 45',
    )
    expect(mountPager({ page: 1, totalPages: 1, total: 0, limit: 20 }).text()).toContain(
      'Showing 0–0 of 0',
    )
  })

  it('hides the page size and page buttons when every row fits on one page of 10', () => {
    for (const total of [0, 4, 10]) {
      const wrapper = mountPager({ page: 1, totalPages: 1, total, limit: 20 })
      expect(wrapper.text()).toContain(`of ${total}`)
      expect(wrapper.find('[data-testid="pagination-controls"]').exists()).toBe(false)
      expect(wrapper.find('nav').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Per page')
    }
  })

  it('shows them from 11 rows, even at a page size that fits them all', () => {
    const wrapper = mountPager({ page: 1, totalPages: 1, total: 11, limit: 20 })
    expect(wrapper.find('nav').exists()).toBe(true)
    expect(wrapper.text()).toContain('Per page')
  })

  it('emits page and page-size changes', async () => {
    const wrapper = mountPager({ page: 2, totalPages: 5, total: 100, limit: 20 })
    await wrapper.get('[aria-label="Page 5"]').trigger('click')
    await wrapper.findAll('nav button').at(-1)!.trigger('click')
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="50"]').trigger('click')
    expect(wrapper.emitted('update:page')).toEqual([[5], [3]])
    expect(wrapper.emitted('update:limit')).toEqual([[50]])
  })

  it('uses the BaseSelect dropdown for the page size, opening upwards', async () => {
    const wrapper = mountPager({ page: 1, totalPages: 3, total: 50, limit: 20 })
    const trigger = wrapper.get('[role="combobox"]')
    expect(trigger.text()).toBe('20')
    expect(
      trigger.attributes('aria-label') ??
        wrapper.get(`label[for="${trigger.attributes('id')}"]`).text(),
    ).toBe('Per page')
    await trigger.trigger('click')
    expect(wrapper.findAll('[role="option"]').map((o) => o.text())).toEqual([
      '10',
      '20',
      '50',
      '100',
    ])
    const style = wrapper.get('[role="listbox"]').attributes('style') ?? ''
    expect(style).toContain('bottom:')
    expect(style).not.toContain('top:')
    // Compact rows, and exactly as wide as the box (no minimum width).
    expect(wrapper.get('[role="option"]').classes()).toEqual(
      expect.arrayContaining(['min-h-9', 'text-sm']),
    )
    expect(wrapper.get('[role="listbox"]').classes()).not.toContain('min-w-44')
  })
})
