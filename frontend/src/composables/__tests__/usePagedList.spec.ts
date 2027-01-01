import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope, ref } from 'vue'

import type { Paginated } from '@/types'

import { useDebouncedSearch, usePagedList } from '../usePagedList'
import { usePagination } from '../usePagination'

type Query = { page?: number; search?: string }
const answer = (items: string[], page = 1, totalPages = 1): Paginated<string> => ({
  items,
  meta: { page, limit: 10, total: items.length, totalPages },
})

describe('usePagedList', () => {
  let scope: EffectScope
  const list = vi.fn<(query: Query) => Promise<Paginated<string>>>()

  beforeEach(() => {
    list.mockReset()
    scope = effectScope()
  })
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  it('ignores an answer that arrives after a newer one', async () => {
    let slow!: (value: Paginated<string>) => void
    list.mockReturnValueOnce(new Promise((resolve) => (slow = resolve)))
    list.mockResolvedValueOnce(answer(['new']))
    const query = ref<Query | null>({ search: 'a' })
    const table = scope.run(() => usePagedList({ pager: usePagination(), query, list }))!

    query.value = { search: 'b' }
    await flushPromises()
    slow(answer(['old']))
    await flushPromises()
    expect(table.rows.value).toEqual(['new'])
    expect(table.loading.value).toBe(false)
  })

  it('goes to the last page when the current one is gone', async () => {
    const pager = usePagination()
    pager.page.value = 3
    list.mockResolvedValueOnce(answer([], 3, 2)).mockResolvedValueOnce(answer(['last'], 2, 2))
    const table = scope.run(() => usePagedList({ pager, query: pager.query, list }))!
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
    expect(table.rows.value).toEqual(['last'])
  })

  it('empties the table and loads nothing while the query is null', async () => {
    list.mockResolvedValue(answer(['a']))
    const query = ref<Query | null>({})
    const table = scope.run(() => usePagedList({ pager: usePagination(), query, list }))!
    await flushPromises()
    query.value = null
    await flushPromises()
    expect(table.rows.value).toEqual([])
    expect(list).toHaveBeenCalledTimes(1)
  })

  it.each([
    { keepOnError: false, left: [] },
    { keepOnError: true, left: ['a'] },
  ])('reports a failed reload (keepOnError: $keepOnError)', async ({ keepOnError, left }) => {
    const failure = new Error('down')
    const onError = vi.fn<(error: unknown) => void>()
    list.mockResolvedValueOnce(answer(['a'])).mockRejectedValueOnce(failure)
    const table = scope.run(() =>
      usePagedList({ pager: usePagination(), query: ref({}), list, onError, keepOnError }),
    )!
    await flushPromises()
    await table.load()
    expect(table.rows.value).toEqual(left)
    expect(table.error.value).toBe(failure)
    expect(onError).toHaveBeenCalledWith(failure)
  })

  it('searches from page 1 once typing pauses', async () => {
    vi.useFakeTimers()
    const pager = usePagination()
    pager.page.value = 4
    const search = scope.run(() => useDebouncedSearch(pager))!
    search.value = 'co'
    await vi.advanceTimersByTimeAsync(200)
    search.value = ' cola '
    await vi.advanceTimersByTimeAsync(200)
    expect(pager.search.value).toBe('')
    await vi.advanceTimersByTimeAsync(50)
    expect(pager.query.value).toMatchObject({ page: 1, search: 'cola' })
  })
})
