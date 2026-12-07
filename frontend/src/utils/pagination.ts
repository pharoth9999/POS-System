/** One button in a page list: a page number, or a gap shown as "…". */
export type PageItem = number | 'gap'

/**
 * The page buttons to show: always the first and last page, the current page with `around`
 * neighbours on each side, and "…" for longer gaps. A gap of a single page shows that page
 * instead, so "…" always hides at least two.
 *
 *   pageItems(1, 42) → [1, 2, 3, 'gap', 42]
 *   pageItems(20, 42) → [1, 'gap', 19, 20, 21, 'gap', 42]
 */
export function pageItems(page: number, totalPages: number, around = 1): PageItem[] {
  if (totalPages <= 1) return [1]
  const width = 2 * around + 1
  const start = Math.max(1, Math.min(page - around, totalPages - width + 1))
  const end = Math.min(totalPages, start + width - 1)
  const items: PageItem[] = []
  if (start > 1) items.push(1)
  if (start === 3) items.push(2)
  else if (start > 3) items.push('gap')
  for (let p = start; p <= end; p++) items.push(p)
  if (end === totalPages - 2) items.push(totalPages - 1)
  else if (end < totalPages - 2) items.push('gap')
  if (end < totalPages) items.push(totalPages)
  return items
}
