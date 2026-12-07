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
  },
}))
vi.mock('@/services/unitService', () => ({
  unitService: {
    list: vi.fn<typeof unitService.list>(),
    create: vi.fn<typeof unitService.create>(),
    update: vi.fn<typeof unitService.update>(),
    setActive: vi.fn<typeof unitService.setActive>(),
  },
}))

const category = {
  id: '1',
  nameKm: 'ភេសជ្ជៈ',
  nameEn: 'Drinks',
  isActive: true,
  createdAt: '2026-12-07T00:00:00Z',
  updatedAt: '2026-12-07T00:00:00Z',
}
const unit = {
  id: '2',
  nameKm: 'ប្រអប់',
  nameEn: 'Box',
  abbreviation: null,
  isActive: false,
}
const page = <T>(...items: T[]) => ({
  items,
  meta: { page: 1, limit: 20, total: items.length, totalPages: 1 },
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

  it('searches categories and creates them through the form', async () => {
    vi.useFakeTimers()
    await open('categories')
    expect(wrapper.text()).toContain('Drinks')
    await wrapper.get('input[type="search"]').setValue('  Drink  ')
    await vi.advanceTimersByTimeAsync(250)
    expect(categoryService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: 'Drink' })

    vi.mocked(categoryService.create).mockResolvedValue(category)
    await button('Add category').trigger('click')
    await wrapper.get('form input').setValue('  ភេសជ្ជៈ  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(categoryService.create).toHaveBeenCalledWith({ nameKm: 'ភេសជ្ជៈ' })
    expect(toast.toasts.value.at(-1)?.type).toBe('success')
  })

  it('edits a legacy unit and requires confirmation for each status change', async () => {
    await open('units')
    expect(wrapper.text()).toContain('Inactive')
    await button('Edit').trigger('click')
    await wrapper.get('input[maxlength="16"]').setValue('box')
    const updated = { ...unit, abbreviation: 'box' }
    vi.mocked(unitService.update).mockResolvedValue(updated)
    vi.mocked(unitService.list).mockResolvedValue(page(updated))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(unitService.update).toHaveBeenCalledWith('2', {
      nameKm: unit.nameKm,
      nameEn: unit.nameEn,
      abbreviation: 'box',
    })

    await button('Activate').trigger('click')
    expect(unitService.setActive).not.toHaveBeenCalled()
    await button('Cancel', '[role="dialog"]').trigger('click')
    expect(unitService.setActive).not.toHaveBeenCalled()
    await button('Activate').trigger('click')
    vi.mocked(unitService.setActive).mockResolvedValue({ ...updated, isActive: true })
    vi.mocked(unitService.list).mockResolvedValue(page({ ...updated, isActive: true }))
    await button('Activate', '[role="dialog"]').trigger('click')
    await flushPromises()
    expect(unitService.setActive).toHaveBeenLastCalledWith('2', { isActive: true })

    await button('Deactivate').trigger('click')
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
})
