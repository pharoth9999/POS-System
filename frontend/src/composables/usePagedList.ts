import { ref, type Ref, shallowRef, watch } from 'vue'

import type { usePagination } from '@/composables/usePagination'
import type { Paginated } from '@/types'

type Pager = ReturnType<typeof usePagination>

/**
 * The rows of a table page: loads at once and again whenever `query` changes, ignores answers that
 * arrive late, and steps back to the last page when the current one no longer exists.
 *
 *   const pager = usePagination({ limit: 10 })
 *   const search = useDebouncedSearch(pager)
 *   const { rows, loading, error, load } = usePagedList({ pager, query, list: userService.list })
 */
export function usePagedList<T, Q>(options: {
  pager: Pager
  /** null = nothing to load yet, or invalid filters: the table is empty. */
  query: Readonly<Ref<Q | null>>
  list: (query: Q) => Promise<Paginated<T>>
  /** E.g. show a toast. */
  onError?: (error: unknown) => void
  /** Keep showing the last rows when a reload fails. */
  keepOnError?: boolean
}) {
  const { pager, query, list, onError, keepOnError } = options
  const rows = shallowRef<T[]>([])
  const loading = ref(false)
  /** What the last load threw; null while it is fine. */
  const error = shallowRef<unknown>(null)
  let request = 0

  async function load() {
    const current = ++request
    error.value = null
    if (query.value === null) {
      rows.value = []
      loading.value = false
      return
    }
    loading.value = true
    try {
      const result = await list(query.value)
      if (current !== request) return
      pager.setMeta(result.meta)
      if (pager.page.value > pager.totalPages.value) {
        // The page is gone (e.g. its last row was deleted). The new page number loads again.
        pager.goTo(pager.totalPages.value)
        return
      }
      rows.value = result.items
    } catch (cause: unknown) {
      if (current !== request) return
      if (!keepOnError) rows.value = []
      error.value = cause
      onError?.(cause)
    } finally {
      if (current === request) loading.value = false
    }
  }

  watch(query, () => void load(), { immediate: true })

  return { rows, loading, error, load }
}

/** The text of a search box, passed to the pager (from page 1) once typing pauses. */
export function useDebouncedSearch(pager: Pager, delay = 250) {
  const search = ref('')
  watch(search, (value, _, onCleanup) => {
    const timer = setTimeout(() => {
      pager.resetToFirstPage()
      pager.search.value = value.trim()
    }, delay)
    onCleanup(() => clearTimeout(timer))
  })
  return search
}
