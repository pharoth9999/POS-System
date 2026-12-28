import { describe, expect, it } from 'vitest'
import { formatDate } from '@/utils/formatDate'

describe('formatDate', () => {
  // 28 Dec 2026, 08:45 UTC = 15:45 in Phnom Penh (UTC+7).
  const value = '2026-12-28T08:45:00.000Z'

  it('shows the day first (dd/mm/yyyy) in every language', () => {
    expect(formatDate(value, 'date', 'en-US')).toBe('28/12/2026')
    expect(formatDate(value, 'date', 'km-KH')).toBe('28/12/2026')
    expect(formatDate(value, 'datetime', 'en-US')).toBe('28/12/2026, 03:45 PM')
    expect(formatDate(value, 'time', 'en-US')).toBe('03:45 PM')
  })

  it('uses the Phnom Penh day, not the device day', () => {
    // 23:30 UTC on the 31st is already 1 Jan in Phnom Penh.
    expect(formatDate('2026-12-31T23:30:00.000Z', 'date', 'en-US')).toBe('01/01/2027')
  })

  it('returns an empty string for a bad value', () => {
    expect(formatDate('not a date', 'date')).toBe('')
  })
})
