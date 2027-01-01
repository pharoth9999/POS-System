import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import UnitQuantityInput from '@/components/base/UnitQuantityInput.vue'

const product = {
  unit: { nameKm: 'កេស', nameEn: 'Case', abbreviation: null },
  miniUnit: { nameKm: 'កំប៉ុង', nameEn: 'Can', abbreviation: null },
  miniPerUnit: 24,
}

function setup(modelValue: string) {
  const w = mount(UnitQuantityInput, {
    props: {
      modelValue,
      product,
      label: 'Quantity',
      'onUpdate:modelValue': (value: string) => w.setProps({ modelValue: value }),
    },
    global: { plugins: [createPinia()] },
  })
  const box = (key: 'main' | 'mini') => w.get<HTMLInputElement>(`[data-testid="quantity-${key}"]`)
  return { w, box }
}

describe('UnitQuantityInput', () => {
  it('splits the stock into cases and cans, and joins what is typed', async () => {
    const { w, box } = setup('93.000')
    expect([box('main').element.value, box('mini').element.value]).toEqual(['3', '21'])
    await box('main').setValue('5')
    expect(w.props('modelValue')).toBe('141')
    await box('mini').setValue('')
    expect(w.props('modelValue')).toBe('120')
  })

  it('leaves the boxes as typed, also above one case of cans', async () => {
    const { w, box } = setup('24')
    await box('main').setValue('')
    await box('mini').setValue('30')
    expect(w.props('modelValue')).toBe('30')
    expect([box('main').element.value, box('mini').element.value]).toEqual(['', '30'])
  })

  it('is empty while a box is unreadable, and follows a new value from outside', async () => {
    const { w, box } = setup('24')
    await box('mini').setValue('abc')
    expect(w.props('modelValue')).toBe('')
    expect(box('mini').element.value).toBe('abc')
    await w.setProps({ modelValue: '49' })
    expect([box('main').element.value, box('mini').element.value]).toEqual(['2', '1'])
  })
})
