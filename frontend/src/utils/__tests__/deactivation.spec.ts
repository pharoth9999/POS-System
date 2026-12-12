import { describe, expect, it } from 'vitest'

import { daysLeftToDelete, deleteActionItem } from '@/utils/deactivation'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 15, 12, 0, 0)

describe('daysLeftToDelete', () => {
  it('returns null when deactivatedAt is missing', () => {
    expect(daysLeftToDelete(null, NOW)).toBeNull()
  })

  it('rounds partial remaining days up and returns 0 at 10+ days', () => {
    const justNow = new Date(NOW).toISOString()
    const twoDaysAgo = new Date(NOW - 2 * DAY_MS).toISOString()
    const nineDaysTwelveHoursAgo = new Date(NOW - 9.5 * DAY_MS).toISOString()
    const tenDaysAgo = new Date(NOW - 10 * DAY_MS).toISOString()

    expect(daysLeftToDelete(justNow, NOW)).toBe(10)
    expect(daysLeftToDelete(twoDaysAgo, NOW)).toBe(8)
    expect(daysLeftToDelete(nineDaysTwelveHoursAgo, NOW)).toBe(1)
    expect(daysLeftToDelete(tenDaysAgo, NOW)).toBe(0)
  })
})

describe('deleteActionItem', () => {
  it('shows remaining days when disabled and enables danger delete at 0', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * DAY_MS).toISOString()
    const tenDaysAgo = new Date(Date.now() - 10 * DAY_MS).toISOString()

    const disabledItem = deleteActionItem(
      twoDaysAgo,
      'Delete',
      (days) => `${days} days left`,
      'After 10 days',
    )
    expect(disabledItem).toMatchObject({
      key: 'delete',
      label: 'Delete',
      disabled: true,
      hint: '8 days left',
    })

    const enabledItem = deleteActionItem(
      tenDaysAgo,
      'Delete',
      (days) => `${days} days left`,
      'After 10 days',
    )
    expect(enabledItem).toEqual({ key: 'delete', label: 'Delete', tone: 'danger' })
  })
})
