/** One button in a page list: a page number, or a gap shown as "…". */
export type PageItem = number | 'gap'

/**
 * The page buttons to show: the current page with `around` neighbours on each side (three
 * pages), plus the first and last page, and "…" for anything hidden between them.
 *
 *   pageItems(1, 5)   → [1, 2, 3, 'gap', 5]
 *   pageItems(1, 42)  → [1, 2, 3, 'gap', 42]
 *   pageItems(20, 42) → [1, 'gap', 19, 20, 21, 'gap', 42]
 *   pageItems(1, 4)   → [1, 2, 3, 4]          (nothing to hide)
 */
export function pageItems(page: number, totalPages: number, around = 1): PageItem[] {
  if (totalPages <= 1) return [1]
  const width = 2 * around + 1
  const start = Math.max(1, Math.min(page - around, totalPages - width + 1))
  const end = Math.min(totalPages, start + width - 1)
  const items: PageItem[] = []
  if (start > 1) items.push(1)
  if (start > 2) items.push('gap')
  for (let p = start; p <= end; p++) items.push(p)
  if (end < totalPages - 1) items.push('gap')
  if (end < totalPages) items.push(totalPages)
  return items
}
