import type { IsoDateString } from '@/types'

const DELETE_AFTER_DAYS = 10
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Whole days remaining until a deactivated account/member can be soft-deleted.
 * Returns `0` once 10 full days have passed, or `null` if `deactivatedAt` is absent.
 */
export function daysLeftToDelete(
  deactivatedAt: IsoDateString | null,
  now = Date.now(),
): number | null {
  if (!deactivatedAt) return null
  const elapsed = Math.max(0, now - new Date(deactivatedAt).getTime())
  const remainingMs = DELETE_AFTER_DAYS * DAY_MS - elapsed
  return remainingMs <= 0 ? 0 : Math.ceil(remainingMs / DAY_MS)
}
