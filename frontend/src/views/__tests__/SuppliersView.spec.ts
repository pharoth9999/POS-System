import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, type AxiosResponse } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { supplierService } from '@/services/supplierService'
import SuppliersView from '@/views/SuppliersView.vue'

vi.mock('@/services/supplierService', () => ({
  supplierService: {
    list: vi.fn<typeof supplierService.list>(),
    create: vi.fn<typeof supplierService.create>(),
    update: vi.fn<typeof supplierService.update>(),
    remove: vi.fn<typeof supplierService.remove>(),
  },
}))

const supplier = {
  id: '7',
  code: 'ABV',
  name: 'Angkor Beverages',
  isActive: true,
  createdAt: '2026-12-10T00:00:00Z',
  purchaseCount: 0,
}
const page = (...items: (typeof supplier)[]) => ({
  items,
  meta: { page: 1, limit: 10, total: items.length, totalPages: 1 },
})
const conflict = new AxiosError('Conflict', undefined, undefined, undefined, {
  status: 409,
  headers: {},
} as AxiosResponse)

describe('SuppliersView', () => {
  const toast = useToast()
  let wrapper: ReturnType<typeof mount<typeof SuppliersView>>

  async function open() {
    wrapper = mount(SuppliersView, { global: { plugins: [i18n], stubs: { teleport: true } } })
    await flushPromises()
  }
  function button(label: string) {
    const match = wrapper.findAll('button').find((candidate) => candidate.text() === label)
    if (!match) throw new Error(`Missing button: ${label}`)
    return match
  }
  /** Clicks a row button by its action: Edit (pencil) or Activate / Deactivate (status pill). */
  async function rowAction(label: string) {
    const item = wrapper
      .findAll('tbody button')
      .find((candidate) => candidate.attributes('aria-label')?.startsWith(`${label}: `))
    if (!item) throw new Error(`Missing row button: ${label}`)
    await item.trigger('click')
  }
  async function fill(code: string, name: string) {
    const inputs = wrapper.get('[data-testid="supplier-form"]').findAll('input')
    await inputs[0]!.setValue(code)
    await inputs[1]!.setValue(name)
    await wrapper.get('[data-testid="supplier-form"]').trigger('submit')
    await flushPromises()
  }

  beforeEach(() => {
    vi.resetAllMocks()
    i18n.global.locale.value = 'en'
    vi.mocked(supplierService.list).mockResolvedValue(page(supplier))
  })
  afterEach(() => {
    wrapper?.unmount()
    for (const message of toast.toasts.value) toast.dismiss(message.id)
  })

  it('fills the screen like the products table: the card stretches and only the rows scroll', async () => {
    await open()
    expect(wrapper.get('section').classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'h-page']),
    )
    const scroller = wrapper.get('table').element.parentElement!
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
  })

  it('lists suppliers with only code, name, status and actions', async () => {
    await open()

    expect(wrapper.findAll('th').map((th) => th.text())).toEqual([
      'Code',
      'Name',
      'Status',
      'Actions',
    ])
    expect(wrapper.text()).toContain('ABV')
    expect(wrapper.text()).toContain('Angkor Beverages')
    expect(wrapper.get('[data-testid="supplier-count"]').text()).toBe('Suppliers • 1 item')
    expect(supplierService.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }))
  })

  it('filters by status on the backend', async () => {
    await open()
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="inactive"]').trigger('click')
    await flushPromises()

    expect(supplierService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ isActive: false, page: 1 }),
    )
  })

  it('adds a supplier with the trimmed code and name', async () => {
    vi.mocked(supplierService.create).mockResolvedValue({ ...supplier, id: '8', code: 'KHF' })
    await open()

    await button('Add supplier').trigger('click')
    await fill('  KHF ', ' Khmer Foods ')

    expect(supplierService.create).toHaveBeenCalledWith({ code: 'KHF', name: 'Khmer Foods' })
    expect(wrapper.find('[data-testid="supplier-form"]').exists()).toBe(false)
    expect(supplierService.list).toHaveBeenCalledTimes(2)
  })

  it('needs both fields before calling the API', async () => {
    await open()
    await button('Add supplier').trigger('click')
    await fill('KHF', '   ')

    expect(supplierService.create).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="supplier-form"] [role="alert"]').text()).toContain(
      'Enter a code',
    )
  })

  it('explains a taken code or name and keeps the form open', async () => {
    vi.mocked(supplierService.create).mockRejectedValue(conflict)
    await open()
    await button('Add supplier').trigger('click')
    await fill('ABV', 'Another')

    expect(wrapper.get('[data-testid="supplier-form"] [role="alert"]').text()).toBe(
      'Another supplier already uses that code or name.',
    )
  })

  it('edits the code and name of a supplier', async () => {
    vi.mocked(supplierService.update).mockResolvedValue({ ...supplier, code: 'ABV-1' })
    await open()
    await rowAction('Edit')

    const inputs = wrapper.get('[data-testid="supplier-form"]').findAll('input')
    expect((inputs[0]!.element as HTMLInputElement).value).toBe('ABV')
    await fill('ABV-1', 'Angkor Beverages')

    expect(supplierService.update).toHaveBeenCalledWith('7', {
      code: 'ABV-1',
      name: 'Angkor Beverages',
    })
  })

  it('deactivates after confirming', async () => {
    vi.mocked(supplierService.update).mockResolvedValue({ ...supplier, isActive: false })
    await open()

    expect(wrapper.findAll('tbody button').map((b) => b.attributes('aria-label'))).toEqual([
      'Deactivate: Angkor Beverages',
      'Edit: Angkor Beverages',
      'Delete: Angkor Beverages',
    ])
    await rowAction('Deactivate')
    expect(wrapper.text()).toContain('Deactivate Angkor Beverages?')
    const buttons = wrapper.findAll('button').filter((b) => b.text() === 'Deactivate')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()

    expect(supplierService.update).toHaveBeenCalledWith('7', { isActive: false })
  })

  it('deletes a supplier no purchase names, after confirming', async () => {
    vi.mocked(supplierService.remove).mockResolvedValue()
    await open()

    await rowAction('Delete')
    expect(wrapper.text()).toContain("Delete Angkor Beverages? This can't be undone.")
    const buttons = wrapper.findAll('button').filter((b) => b.text() === 'Delete')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()

    expect(supplierService.remove).toHaveBeenCalledWith('7')
    expect(toast.toasts.value.at(-1)).toMatchObject({ message: 'Deleted successfully.' })
    expect(supplierService.list).toHaveBeenCalledTimes(2) // reloaded
  })

  it('disables Delete for a supplier on purchases and says why', async () => {
    vi.mocked(supplierService.list).mockResolvedValue(page({ ...supplier, purchaseCount: 3 }))
    await open()

    const remove = wrapper.get('button[aria-label="Delete: Angkor Beverages"]')
    expect(remove.attributes('disabled')).toBeDefined()
    expect(wrapper.get(`[id="${remove.attributes('aria-describedby')}"]`).text()).toBe('Used by 3 purchases. Deactivate it instead.')
  })

  it('explains a delete refused because a purchase just named it, and offers to deactivate', async () => {
    vi.mocked(supplierService.remove).mockRejectedValue(conflict)
    await open()

    await rowAction('Delete')
    const buttons = wrapper.findAll('button').filter((b) => b.text() === 'Delete')
    await buttons[buttons.length - 1]!.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Angkor Beverages is named on purchases, so it can't be deleted.",
    )
    expect(wrapper.findAll('button').some((b) => b.text() === 'Deactivate instead')).toBe(true)
  })
})
