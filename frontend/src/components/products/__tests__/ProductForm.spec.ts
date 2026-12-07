import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import ProductForm from '@/components/products/ProductForm.vue'

describe('ProductForm', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('shows required and money validation errors and does not submit invalid values', async () => {
    const wrapper = mount(ProductForm, {
      props: { product: null, categories: [], units: [], saving: false, error: '' },
      global: { plugins: [i18n] },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('This field is required.')
    expect(wrapper.emitted('save')).toBeUndefined()

    await wrapper.get('input[name="code"]').setValue('SKU-1')
    await wrapper.get('input[name="nameKm"]').setValue('អង្ករ')
    await wrapper.get('select[name="categoryId"]').setValue('c1')
    await wrapper.get('select[name="unitId"]').setValue('u1')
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
        product: null, categories: [{ id: 'c1', label: 'Food' }],
        units: [{ id: 'u1', label: 'Each' }], saving: false, error: '',
        onSave: save,
      },
      global: { plugins: [i18n] },
    })

    await wrapper.get('input[name="code"]').setValue(' SKU-1 ')
    await wrapper.get('input[name="nameKm"]').setValue(' Rice ')
    await wrapper.get('input[name="nameEn"]').setValue(' Rice ')
    await wrapper.get('select[name="categoryId"]').setValue('c1')
    await wrapper.get('select[name="unitId"]').setValue('u1')
    await wrapper.get('input[name="buyPrice"]').setValue('1.00')
    await wrapper.get('input[name="sellPrice"]').setValue('1.50')
    await wrapper.get('form').trigger('submit')

    expect(save).toHaveBeenCalledWith({
      code: 'SKU-1', nameKm: 'Rice', nameEn: 'Rice', categoryId: 'c1',
      unitId: 'u1', buyPrice: '1.00', sellPrice: '1.50',
    })
  })
})
