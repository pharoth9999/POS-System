import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import ProductForm from '@/components/products/ProductForm.vue'
import type { Product } from '@/types'

/** Opens a BaseSelect by its name and clicks the option with this value. */
async function choose(wrapper: ReturnType<typeof mount>, name: string, value: string) {
  await wrapper.get(`button[name="${name}"]`).trigger('click')
  await wrapper.get(`[role="option"][data-value="${value}"]`).trigger('click')
}

describe('ProductForm', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('shows required and money validation errors and does not submit invalid values', async () => {
    const wrapper = mount(ProductForm, {
      props: {
        product: null,
        categories: [{ id: 'c1', label: 'Food' }],
        units: [{ id: 'u1', label: 'Each' }],
        saving: false,
        error: '',
      },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('This field is required.')
    expect(wrapper.emitted('save')).toBeUndefined()

    await wrapper.get('input[name="code"]').setValue('SKU-1')
    await wrapper.get('input[name="nameKm"]').setValue('អង្ករ')
    await choose(wrapper, 'categoryId', 'c1')
    await choose(wrapper, 'unitId', 'u1')
    await wrapper.get('input[name="buyPrice"]').setValue('1.00')
    await wrapper.get('input[name="sellPrice"]').setValue('1.2.3')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Enter an amount like 12.50.')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('submits trimmed valid fields and prices', async () => {
    const save = vi.fn<(...args: unknown[]) => void>()
    const wrapper = mount(ProductForm, {
      props: {
        product: null,
        categories: [{ id: 'c1', label: 'Food' }],
        units: [{ id: 'u1', label: 'Each' }],
        saving: false,
        error: '',
        onSave: save,
      },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })

    await wrapper.get('input[name="code"]').setValue(' SKU-1 ')
    await wrapper.get('input[name="nameKm"]').setValue(' Rice ')
    await wrapper.get('input[name="nameEn"]').setValue(' Rice ')
    await choose(wrapper, 'categoryId', 'c1')
    await choose(wrapper, 'unitId', 'u1')
    await wrapper.get('input[name="buyPrice"]').setValue('1250.00')
    await wrapper.get('input[name="sellPrice"]').setValue('1500.50')
    // Prices show thousands commas while typing, but are sent without them.
    expect(wrapper.get<HTMLInputElement>('input[name="buyPrice"]').element.value).toBe('1,250.00')
    expect(wrapper.get<HTMLInputElement>('input[name="sellPrice"]').element.value).toBe('1,500.50')
    await wrapper.get('form').trigger('submit')

    expect(save).toHaveBeenCalledWith({
      code: 'SKU-1',
      nameKm: 'Rice',
      nameEn: 'Rice',
      categoryId: 'c1',
      unitId: 'u1',
      buyPrice: '1250.00',
      sellPrice: '1500.50',
    }, undefined)
  })

  it('submits a trimmed optional note', async () => {
    const { wrapper, onSave } = mountWith(existing)
    await wrapper.get('input[name="note"]').setValue(' Keep refrigerated ')
    await wrapper.get('form').trigger('submit')

    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ note: 'Keep refrigerated' })
  })

  it('sends an empty note when clearing a saved note', async () => {
    const { wrapper, onSave } = mountWith({ ...existing, note: 'Keep refrigerated' })
    await wrapper.get('input[name="note"]').setValue('   ')
    await wrapper.get('form').trigger('submit')

    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ note: '' })
  })

  const file = (type: string, size = 10) =>
    new File([new Uint8Array(size)], `photo.${type.split('/')[1]}`, { type })

  async function pick(wrapper: ReturnType<typeof mount>, chosen: File) {
    const input = wrapper.get<HTMLInputElement>('input[name="image"]')
    Object.defineProperty(input.element, 'files', { value: [chosen], configurable: true })
    await input.trigger('change')
  }

  function mountWith(product: Product | null, onSave = vi.fn<(...args: unknown[]) => void>()) {
    const wrapper = mount(ProductForm, {
      props: {
        product,
        categories: [{ id: 'c1', label: 'Food' }],
        units: [{ id: 'u1', label: 'Each' }],
        saving: false,
        error: '',
        onSave,
      },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    return { wrapper, onSave }
  }

  const existing = {
    id: 'p1', code: 'SKU-1', nameKm: 'Rice', nameEn: null, categoryId: 'c1', unitId: 'u1',
    buyPrice: '1.00', sellPrice: '1.50', isActive: true,
    imageUrl: 'http://img/p1.webp', thumbnailUrl: 'http://img/p1-thumb.webp',
  } as Product

  it('rejects an image of the wrong type or over 2 MB before upload', async () => {
    const { wrapper, onSave } = mountWith(existing)

    await pick(wrapper, file('image/gif'))
    expect(wrapper.text()).toContain('Choose a JPEG, PNG or WebP image.')
    await pick(wrapper, file('image/png', 2 * 1024 * 1024 + 1))
    expect(wrapper.text()).toContain('The image is larger than 2 MB.')

    await wrapper.get('form').trigger('submit')
    expect(onSave.mock.calls[0]?.[1]).toBeUndefined()
  })

  it('sends a chosen image with the save, and null to remove the saved one', async () => {
    URL.createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn<(url: string) => void>()
    const chosen = file('image/webp')

    const first = mountWith(existing)
    expect(first.wrapper.get('img').attributes('src')).toBe('http://img/p1-thumb.webp')
    await pick(first.wrapper, chosen)
    expect(first.wrapper.get('img').attributes('src')).toBe('blob:preview')
    await first.wrapper.get('form').trigger('submit')
    expect(first.onSave.mock.calls[0]?.[1]).toBe(chosen)

    const second = mountWith(existing)
    const remove = second.wrapper.findAll('button').find((b) => b.text() === 'Remove image')!
    await remove.trigger('click')
    expect(second.wrapper.find('img').exists()).toBe(false)
    await second.wrapper.get('form').trigger('submit')
    expect(second.onSave.mock.calls[0]?.[1]).toBeNull()
  })

  it('asks for the mini unit only when ticked, and sends it with its own price', async () => {
    const onSave = vi.fn<(...args: unknown[]) => void>()
    const wrapper = mount(ProductForm, {
      props: {
        product: null,
        categories: [{ id: 'c1', label: 'Drinks' }],
        units: [
          { id: 'u1', label: 'Case' },
          { id: 'u2', label: 'Can' },
        ],
        saving: false,
        error: '',
        onSave,
      },
      global: { plugins: [i18n], stubs: { teleport: true } },
    })
    await wrapper.get('input[name="code"]').setValue('JUICE')
    await wrapper.get('input[name="nameKm"]').setValue('ទឹកក្រូច')
    await choose(wrapper, 'categoryId', 'c1')
    await choose(wrapper, 'unitId', 'u1')
    await wrapper.get('input[name="buyPrice"]').setValue('7.80')
    await wrapper.get('input[name="sellPrice"]').setValue('9.60')
    expect(wrapper.find('input[name="miniPerUnit"]').exists()).toBe(false)

    await wrapper.get('[data-testid="has-mini"]').setValue(true)
    await choose(wrapper, 'miniUnitId', 'u1')
    await wrapper.get('input[name="miniPerUnit"]').setValue('1')
    await wrapper.get('form').trigger('submit')
    expect(onSave).not.toHaveBeenCalled()

    await choose(wrapper, 'miniUnitId', 'u2')
    await wrapper.get('input[name="miniPerUnit"]').setValue('24')
    await wrapper.get('input[name="miniSellPrice"]').setValue('0.50')
    expect(wrapper.get('[data-testid="mini-unit"]').text()).toContain('0.325')
    await wrapper.get('form').trigger('submit')
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      sellPrice: '9.60',
      mini: { unitId: 'u2', perUnit: 24, sellPrice: '0.50' },
    })
  })
})
