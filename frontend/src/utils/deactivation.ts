import type { ActionMenuItem } from '@/components/base/BaseActionMenu.vue'
import type { IsoDateString } from '@/types'

export const DELETE_AFTER_DAYS = 10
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

/** Builds the Delete menu item: enabled in red at 0 days left, otherwise disabled with a countdown hint. */
export function deleteActionItem(
  deactivatedAt: IsoDateString | null,
  label: string,
  formatDaysLeft: (days: number) => string,
  fallbackHint: string,
): ActionMenuItem {
  const daysLeft = daysLeftToDelete(deactivatedAt)
  if (daysLeft === 0) return { key: 'delete', label, tone: 'danger' }
  const hint = daysLeft === null ? fallbackHint : formatDaysLeft(daysLeft)
  return { key: 'delete', label, disabled: true, hint, title: hint }
}
