import { describe, expect, it } from 'vitest'

import { pageItems } from '@/utils/pagination'

describe('pageItems', () => {
  it('shows every page only when nothing would be hidden', () => {
    expect(pageItems(1, 1)).toEqual([1])
    expect(pageItems(1, 0)).toEqual([1])
    expect(pageItems(1, 4)).toEqual([1, 2, 3, 4])
    expect(pageItems(3, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('shows 1, 2, 3, …, last from the first page', () => {
    expect(pageItems(1, 5)).toEqual([1, 2, 3, 'gap', 5])
    expect(pageItems(2, 5)).toEqual([1, 2, 3, 'gap', 5])
    expect(pageItems(1, 42)).toEqual([1, 2, 3, 'gap', 42])
  })

  it('keeps first and last, the current page and its neighbours', () => {
    expect(pageItems(4, 42)).toEqual([1, 'gap', 3, 4, 5, 'gap', 42])
    expect(pageItems(20, 42)).toEqual([1, 'gap', 19, 20, 21, 'gap', 42])
    expect(pageItems(5, 5)).toEqual([1, 'gap', 3, 4, 5])
    expect(pageItems(42, 42)).toEqual([1, 'gap', 40, 41, 42])
  })
})
