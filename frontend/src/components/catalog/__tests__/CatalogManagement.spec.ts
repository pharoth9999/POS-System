import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'

import CatalogManagement from '@/components/catalog/CatalogManagement.vue'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { categoryService } from '@/services/categoryService'
import { unitService } from '@/services/unitService'

vi.mock('@/services/categoryService', () => ({
  categoryService: {
    list: vi.fn<typeof categoryService.list>(),
    create: vi.fn<typeof categoryService.create>(),
    update: vi.fn<typeof categoryService.update>(),
    setActive: vi.fn<typeof categoryService.setActive>(),
    remove: vi.fn<typeof categoryService.remove>(),
  },
}))
vi.mock('@/services/unitService', () => ({
  unitService: {
    list: vi.fn<typeof unitService.list>(),
    create: vi.fn<typeof unitService.create>(),
    update: vi.fn<typeof unitService.update>(),
    setActive: vi.fn<typeof unitService.setActive>(),
    remove: vi.fn<typeof unitService.remove>(),
  },
}))

const category = {
  id: '1',
  nameKm: 'ភេសជ្ជៈ',
  nameEn: 'Drinks',
  isActive: true,
  createdAt: '2026-12-07T00:00:00Z',
  updatedAt: '2026-12-07T00:00:00Z',
  productCount: 0,
}
const unit = {
  id: '2',
  nameKm: 'ប្រអប់',
  nameEn: 'Box',
  abbreviation: null,
  isActive: false,
  productCount: 0,
}
const page = <T>(...items: T[]) => ({
  items,
  meta: { page: 1, limit: 10, total: items.length, totalPages: 1 },
})

describe('CatalogManagement', () => {
  const toast = useToast()
  let wrapper: ReturnType<typeof mount<typeof CatalogManagement>>

  async function open(kind: 'categories' | 'units') {
    wrapper = mount(CatalogManagement, {
      props: { kind },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    await flushPromises()
  }

  function button(label: string, within = '') {
    const buttons = within ? wrapper.get(within).findAll('button') : wrapper.findAll('button')
    const match = buttons.find((candidate) => candidate.text() === label)
    if (!match) throw new Error(`Missing button: ${label}`)
    return match
  }

  /** Opens the row's ⋮ menu and clicks an item in it. */
  async function rowAction(label: string) {
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    const item = wrapper
      .findAll('[role="menuitem"]')
      .find((candidate) => candidate.text() === label)
    if (!item) throw new Error(`Missing menu item: ${label}`)
    await item.trigger('click')
  }

  beforeEach(() => {
    vi.resetAllMocks()
    i18n.global.locale.value = 'en'
    vi.mocked(categoryService.list).mockResolvedValue(page(category))
    vi.mocked(unitService.list).mockResolvedValue(page(unit))
  })

  afterEach(() => {
    wrapper?.unmount()
    for (const message of toast.toasts.value) toast.dismiss(message.id)
    vi.useRealTimers()
  })

  it('fills the screen like the products table: the card stretches and only the rows scroll', async () => {
    await open('units')
    expect(wrapper.get('section').classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'h-page']),
    )
    const scroller = wrapper.get('table').element.parentElement!
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
  })

  it('searches categories and creates them through the form', async () => {
    vi.useFakeTimers()
    await open('categories')
    expect(wrapper.text()).toContain('Drinks')
    expect(categoryService.list).toHaveBeenCalledWith({ page: 1, limit: 10 })
    await wrapper.get('input[type="search"]').setValue('  Drink  ')
    await vi.advanceTimersByTimeAsync(250)
    expect(categoryService.list).toHaveBeenLastCalledWith({ page: 1, limit: 10, search: 'Drink' })

    vi.mocked(categoryService.create).mockResolvedValue(category)
    await button('Add category').trigger('click')
    await wrapper.get('form input').setValue('  ភេសជ្ជៈ  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(categoryService.create).toHaveBeenCalledWith({ nameKm: 'ភេសជ្ជៈ' })
    expect(toast.toasts.value.at(-1)?.type).toBe('success')
  })

  it('has no Abbreviation column or field, and adds a unit with names only', async () => {
    await open('units')
    const headers = wrapper.findAll('thead th').map((th) => th.text())
    expect(headers).not.toContain('Abbreviation')
    expect(headers).toContain('English name')

    await rowAction('Edit')
    expect(wrapper.find('input[maxlength="16"]').exists()).toBe(false)
    expect(wrapper.get('form').text()).not.toContain('Abbreviation')
    await button('Cancel', 'form').trigger('click')

    await button('Add unit').trigger('click')
    const inputs = wrapper.get('form').findAll('input')
    expect(inputs).toHaveLength(2)
    vi.mocked(unitService.create).mockResolvedValue({ ...unit, id: '9', nameKm: 'ដប', nameEn: 'Bottle' })
    await inputs[0]!.setValue('ដប')
    await inputs[1]!.setValue('Bottle')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(unitService.create).toHaveBeenCalledWith({ nameKm: 'ដប', nameEn: 'Bottle' })
  })

  it('edits a legacy unit and requires confirmation for each status change', async () => {
    await open('units')
    expect(wrapper.text()).toContain('Inactive')
    await rowAction('Edit')
    await wrapper.get('form').findAll('input')[1]!.setValue('Box')
    const updated = { ...unit, nameEn: 'Box' }
    vi.mocked(unitService.update).mockResolvedValue(updated)
    vi.mocked(unitService.list).mockResolvedValue(page(updated))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(unitService.update).toHaveBeenCalledWith('2', {
      nameKm: unit.nameKm,
      nameEn: 'Box',
    })

    await rowAction('Activate')
    expect(unitService.setActive).not.toHaveBeenCalled()
    await button('Cancel', '[role="dialog"]').trigger('click')
    expect(unitService.setActive).not.toHaveBeenCalled()
    await rowAction('Activate')
    vi.mocked(unitService.setActive).mockResolvedValue({ ...updated, isActive: true })
    vi.mocked(unitService.list).mockResolvedValue(page({ ...updated, isActive: true }))
    await button('Activate', '[role="dialog"]').trigger('click')
    await flushPromises()
    expect(unitService.setActive).toHaveBeenLastCalledWith('2', { isActive: true })

    await rowAction('Deactivate')
    expect(unitService.setActive).toHaveBeenCalledTimes(1)
    vi.mocked(unitService.setActive).mockResolvedValue(updated)
    vi.mocked(unitService.list).mockResolvedValue(page(updated))
    await button('Deactivate', '[role="dialog"]').trigger('click')
    await flushPromises()
    expect(unitService.setActive).toHaveBeenLastCalledWith('2', { isActive: false })
    expect(wrapper.text()).toContain('Inactive')
  })

  it('displays translated errors and keeps the form open after a duplicate', async () => {
    i18n.global.locale.value = 'km'
    await open('categories')
    await button('បន្ថែមប្រភេទទំនិញ').trigger('click')
    await wrapper.get('form input').setValue(category.nameKm)
    vi.mocked(categoryService.create).mockRejectedValue(
      new AxiosError('Duplicate', undefined, undefined, undefined, {
        status: 409,
        headers: {},
      } as AxiosResponse),
    )
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('form [role="alert"]').text()).toBe('ឈ្មោះនេះត្រូវបានប្រើរួចហើយ។')
    expect(toast.toasts.value.at(-1)?.type).toBe('error')
  })

  it('filters by status on the server and shows the count', async () => {
    vi.mocked(categoryService.list).mockResolvedValue(page(category))
    i18n.global.locale.value = 'en'
    await open('categories')
    expect(wrapper.text()).toContain('1 item')

    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="inactive"]').trigger('click')
    await flushPromises()
    expect(categoryService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, isActive: false }),
    )
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value=""]').trigger('click')
    await flushPromises()
    expect(categoryService.list).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ isActive: expect.anything() }),
    )
  })

  it('deletes an unused entry after confirmation', async () => {
    await open('categories')
    await rowAction('Delete')
    expect(wrapper.get('[role="dialog"]').text()).toContain("Delete ភេសជ្ជៈ? This can't be undone.")
    expect(categoryService.remove).not.toHaveBeenCalled()

    vi.mocked(categoryService.remove).mockResolvedValue(undefined)
    vi.mocked(categoryService.list).mockResolvedValue(page())
    await button('Delete', '[role="dialog"]').trigger('click')
    await flushPromises()
    expect(categoryService.remove).toHaveBeenCalledWith('1')
    expect(toast.toasts.value.at(-1)).toMatchObject({
      type: 'success',
      message: 'Deleted successfully.',
    })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('explains an entry in use and offers to deactivate it instead', async () => {
    await open('categories')
    await rowAction('Delete')
    vi.mocked(categoryService.remove).mockRejectedValue(
      new AxiosError('In use', undefined, undefined, undefined, {
        status: 409,
        headers: {},
      } as AxiosResponse),
    )
    await button('Delete', '[role="dialog"]').trigger('click')
    await flushPromises()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain("ភេសជ្ជៈ is used by products, so it can't be deleted.")
    expect(dialog.findAll('button').map((b) => b.text())).not.toContain('Delete')

    // The list reloads, so the menu shows the new count.
    expect(categoryService.list).toHaveBeenCalledTimes(2)

    await button('Deactivate instead', '[role="dialog"]').trigger('click')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Deactivate ភេសជ្ជៈ?')
    vi.mocked(categoryService.setActive).mockResolvedValue({ ...category, isActive: false })
    await button('Deactivate', '[role="dialog"]').trigger('click')
    await flushPromises()
    expect(categoryService.setActive).toHaveBeenCalledWith('1', { isActive: false })
  })

  it('puts the row actions in a ⋮ menu', async () => {
    await open('categories')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    const trigger = wrapper.get('button[aria-label="Actions for ភេសជ្ជៈ"]')
    await trigger.trigger('click')
    expect(wrapper.findAll('[role="menuitem"]').map((item) => item.text())).toEqual([
      'Edit',
      'Deactivate',
      'Delete',
    ])
  })

  it('disables Delete for an entry in use and says why', async () => {
    vi.mocked(unitService.list).mockResolvedValue(page({ ...unit, productCount: 12 }))
    await open('units')
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    const item = wrapper.findAll('[role="menuitem"]').find((b) => b.text().startsWith('Delete'))!
    expect(item.attributes('disabled')).toBeDefined()
    expect(item.text()).toContain('Used by 12 products')
    expect(item.attributes('title')).toBe('Used by 12 products. Deactivate it instead.')

    await item.trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(unitService.remove).not.toHaveBeenCalled()
  })

  it('says "1 product" in the singular', async () => {
    vi.mocked(categoryService.list).mockResolvedValue(page({ ...category, productCount: 1 }))
    await open('categories')
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    expect(wrapper.text()).toContain('Used by 1 product')
    expect(wrapper.text()).not.toContain('Used by 1 products')
  })

  it('scrolls the rows inside the card, keeping the header, toolbar and pager in view', async () => {
    await open('categories')
    const scroller = wrapper.get('table').element.parentElement!
    // The card fills the page (h-page) and the rows take the rest of it.
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
    expect(wrapper.get('thead').classes()).toContain('sticky')
  })
})
