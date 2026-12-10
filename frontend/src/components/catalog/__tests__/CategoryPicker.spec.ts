import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import CategoryPicker, { type CategoryPickerOption } from '@/components/catalog/CategoryPicker.vue'
import { i18n } from '@/locales'

const options: CategoryPickerOption[] = [
  { id: '', label: 'All categories', count: 3 },
  { id: '5', label: 'ស្រាបៀរ', searchText: 'ស្រាបៀរ Beer', count: 2 },
  { id: '6', label: 'ភេសជ្ជៈ', searchText: 'ភេសជ្ជៈ Drinks', count: 1 },
]

function mountPicker(modelValue = '') {
  return mount(CategoryPicker, {
    props: {
      options,
      modelValue,
      'onUpdate:modelValue': (value: string) => wrapper.setProps({ modelValue: value }),
    },
    global: { plugins: [i18n] },
    attachTo: document.body,
  })
}
let wrapper: ReturnType<typeof mountPicker>

beforeEach(() => {
  i18n.global.locale.value = 'en'
})
afterEach(() => wrapper?.unmount())

const trigger = () => wrapper.get('[data-testid="category-picker"]')
const rows = () => wrapper.findAll('button[data-value]').map((b) => b.attributes('data-value'))

describe('CategoryPicker', () => {
  it('shows "Categories" until one is chosen, then the chosen name', async () => {
    wrapper = mountPicker()
    expect(trigger().text()).toBe('Categories')
    await trigger().trigger('click')
    expect(trigger().attributes('aria-expanded')).toBe('true')
    await wrapper.get('button[data-value="5"]').trigger('click')
    expect(wrapper.props('modelValue')).toBe('5')
    expect(trigger().text()).toBe('ស្រាបៀរ')
    expect(wrapper.find('button[data-value]').exists()).toBe(false) // closed
  })

  it('searches both names and picks the only match with Enter', async () => {
    wrapper = mountPicker()
    await trigger().trigger('click')
    const search = wrapper.get('input[type="search"]')
    await search.setValue('drink')
    expect(rows()).toEqual(['6'])
    await search.trigger('keydown', { key: 'Enter' })
    expect(wrapper.props('modelValue')).toBe('6')

    await trigger().trigger('click')
    await wrapper.get('input[type="search"]').setValue('zzz')
    expect(wrapper.text()).toContain('No matching categories.')
  })

  it('closes on Escape and on a click outside', async () => {
    wrapper = mountPicker()
    await trigger().trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(rows()).toEqual([])

    await trigger().trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(rows()).toEqual([])
  })
})
