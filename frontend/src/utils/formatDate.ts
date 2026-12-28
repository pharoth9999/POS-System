import type { IsoDateString } from '@/types'

export type DateStyle = 'date' | 'datetime' | 'time'

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }

/**
 * Formats an API timestamp in the shop's time zone. The backend stores UTC
 * (timestamptz). Display is always Asia/Phnom_Penh, whatever the device's
 * clock is set to.
 *
 * Dates are always dd/mm/yyyy (28/12/2026) in every language: Chrome has no Khmer
 * date data and would fall back to the US month-first order. `locale` still picks
 * the time style (e.g. "03:45 PM").
 */
export function formatDate(
  value: IsoDateString | Date,
  style: DateStyle = 'datetime',
  locale = 'km-KH',
  timeZone = 'Asia/Phnom_Penh',
): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const time = new Intl.DateTimeFormat(locale, { ...TIME, timeZone }).format(date)
  if (style === 'time') return time
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  const day = `${parts.day}/${parts.month}/${parts.year}`
  return style === 'date' ? day : `${day}, ${time}`
}
