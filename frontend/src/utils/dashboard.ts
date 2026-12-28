import { money } from './money'

export type DashboardPeriod = 'today' | 'yesterday' | 'lastWeek' | 'lastMonth' | 'custom'
/** The period filter's choices, in order (Dashboard; Sales history adds "All dates"). */
export const DASHBOARD_PERIODS = [
  'today',
  'yesterday',
  'lastWeek',
  'lastMonth',
  'custom',
] as const satisfies readonly DashboardPeriod[]
export function cambodiaToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
}
/**
 * Locale keys of the months (`dashboard.month.*` "Dec", `dashboard.monthLong.*` "December"):
 * the names come from the locale files because Chrome has no Khmer Intl data.
 */
export const MONTH_KEYS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const
/** The month key of a YYYY-MM-DD date. */
export const monthKey = (iso: string) => MONTH_KEYS[Number(iso.slice(5, 7)) - 1]!

export function dashboardRange(period: DashboardPeriod, today = cambodiaToday()) {
  const date = new Date(`${today}T00:00:00Z`)
  const day = (offset: number) => {
    const copy = new Date(date)
    copy.setUTCDate(copy.getUTCDate() + offset)
    return copy.toISOString().slice(0, 10)
  }
  if (period === 'yesterday') return { from: day(-1), to: day(-1) }
  // Last week: the whole Monday → Sunday week before this one (getUTCDay: Sunday = 0).
  if (period === 'lastWeek') {
    const monday = -((date.getUTCDay() + 6) % 7) - 7
    return { from: day(monday), to: day(monday + 6) }
  }
  if (period === 'lastMonth') {
    const lastDay = day(-date.getUTCDate())
    return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay }
  }
  return { from: today, to: today }
}

/**
 * Revenue line chart scale: `steps` equal gaps from $0 up. Each gap is the smallest 1, 2, 2.5 or
 * 5 × 10ⁿ dollars (at least $1) that fits the highest value, so the labels are round numbers
 * ($0, $50, $100 … $400). Values stay decimal until `y()` turns them into SVG coordinates
 * between `top` (the axis top) and `bottom` (zero).
 */
export function revenueGeometry(values: string[], top = 12, bottom = 172, steps = 8) {
  let highest = money('0')
  for (const value of values) if (money(value).gt(highest)) highest = money(value)
  const needed = highest.div(steps)
  let magnitude = money('1')
  while (magnitude.times(10).lte(needed)) magnitude = magnitude.times(10)
  const step =
    ['1', '2', '2.5', '5', '10'].map((n) => magnitude.times(n)).find((s) => s.gte(needed)) ??
    magnitude
  const axisMax = step.times(steps)
  const y = (value: string) =>
    money(axisMax)
      .minus(value)
      .div(axisMax)
      .times(bottom - top)
      .plus(top)
      .toNumber()
  return {
    ticks: Array.from({ length: steps + 1 }, (_, i) => {
      const value = step.times(steps - i).toFixed(2)
      return { value, y: y(value) }
    }),
    points: values.map(y),
    zero: bottom,
  }
}

/**
 * SVG path through the points as a smooth monotone curve (the same rule as d3's curveMonotoneX):
 * it never swings above or below its neighbouring points, so a $0 day stays on the zero line and
 * the curve doesn't dip under it. Expects x values in increasing order.
 */
export function smoothPath(points: Array<[number, number]>) {
  if (!points.length) return ''
  if (points.length === 1) return `M${points[0]![0]},${points[0]![1]}`
  const n = points.length
  const slope = (i: number) =>
    (points[i + 1]![1] - points[i]![1]) / (points[i + 1]![0] - points[i]![0])
  const tangents = points.map((_, i) => {
    if (i === 0 || i === n - 1) return 0
    const before = slope(i - 1)
    const after = slope(i)
    if (before * after <= 0) return 0
    const h0 = points[i]![0] - points[i - 1]![0]
    const h1 = points[i + 1]![0] - points[i]![0]
    const blend = (before * h1 + after * h0) / (h0 + h1)
    return Math.sign(before) * Math.min(Math.abs(before), Math.abs(after), Math.abs(blend) / 2) * 2
  })
  tangents[0] = n > 1 ? (3 * slope(0) - tangents[1]!) / 2 : 0
  tangents[n - 1] = (3 * slope(n - 2) - tangents[n - 2]!) / 2
  if (n === 2) tangents[0] = tangents[1] = slope(0)
  let d = `M${points[0]![0]},${points[0]![1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const dx = (x1 - x0) / 3
    d += `C${x0 + dx},${y0 + dx * tangents[i]!},${x1 - dx},${y1 - dx * tangents[i + 1]!},${x1},${y1}`
  }
  return d
}
