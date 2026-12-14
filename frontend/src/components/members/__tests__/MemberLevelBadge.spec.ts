import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { i18n } from '@/locales'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import type { MemberLevel } from '@/types'

const levels: MemberLevel[] = [
  { id: '1', name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  { id: '2', name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 },
  { id: '3', name: 'Diamond', minTotalSpend: '100000.00', sortOrder: 3 },
]

describe('MemberLevelBadge', () => {
  it('uses the stock-status pill shape while keeping each level color-coded', () => {
    const wrappers = levels.map((level) =>
      mount(MemberLevelBadge, {
        props: { level },
        global: { plugins: [i18n] },
      }),
    )

    expect(wrappers.map((wrapper) => wrapper.classes())).toEqual([
      expect.arrayContaining(['min-w-24', 'rounded-full',       'font-medium', 'bg-slate-100']),
      expect.arrayContaining(['min-w-24', 'rounded-full',       'font-medium', 'bg-amber-50']),
      expect.arrayContaining([
        'min-w-24',
        'rounded-full',
        'font-medium',
        'bg-[#B9F2FF]',
        'text-cyan-700',
      ]),
    ])
    expect(wrappers.every((wrapper) => !wrapper.classes().includes('border'))).toBe(true)
    wrappers.forEach((wrapper) => wrapper.unmount())
  })

  it('uses a gray background for the Standard level', () => {
    const wrapper = mount(MemberLevelBadge, {
      props: { level: null },
      global: { plugins: [i18n] },
    })

    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['rounded-full', 'font-medium', 'bg-gray-100']),
    )
    wrapper.unmount()
  })
})
