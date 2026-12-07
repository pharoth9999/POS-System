import { describe, expect, it } from 'vitest'

import { pageItems } from '@/utils/pagination'

describe('pageItems', () => {
  it('shows every page when there are few', () => {
    expect(pageItems(1, 1)).toEqual([1])
    expect(pageItems(1, 0)).toEqual([1])
    expect(pageItems(2, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('keeps first and last, the current page and its neighbours', () => {
    expect(pageItems(1, 42)).toEqual([1, 2, 3, 'gap', 42])
    expect(pageItems(20, 42)).toEqual([1, 'gap', 19, 20, 21, 'gap', 42])
    expect(pageItems(42, 42)).toEqual([1, 'gap', 40, 41, 42])
  })

  it('shows a single hidden page instead of "…"', () => {
    expect(pageItems(4, 42)).toEqual([1, 2, 3, 4, 5, 'gap', 42])
    expect(pageItems(39, 42)).toEqual([1, 'gap', 38, 39, 40, 41, 42])
  })
})
