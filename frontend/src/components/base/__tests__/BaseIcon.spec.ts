import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import BaseIcon from '@/components/base/BaseIcon.vue'
import { ICONS } from '@/components/base/icons'

describe('BaseIcon', () => {
  it('renders the icon path with the text colour and hides it from screen readers', () => {
    const svg = mount(BaseIcon, { props: { name: 'stock' }, attrs: { class: 'size-5' } }).get('svg')

    expect(svg.attributes('viewBox')).toBe(ICONS.stock[0])
    expect(svg.attributes('fill')).toBe('currentColor')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.classes()).toContain('size-5')
    expect(svg.get('path').attributes('d')).toBe(ICONS.stock[1])
  })
})
