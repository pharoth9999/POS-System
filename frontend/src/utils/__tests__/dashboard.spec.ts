import { describe, expect, it, vi, afterEach } from 'vitest'
import { cambodiaToday, dashboardRange, performanceGeometry } from '../dashboard'
describe('dashboard calendar and chart', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('uses Cambodia midnight across year boundaries', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T17:01:00Z'))
    expect(cambodiaToday()).toBe('2027-01-01')
    expect(dashboardRange('yesterday')).toEqual({ from: '2026-12-31', to: '2026-12-31' })
    expect(dashboardRange('week', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    expect(dashboardRange('month', '2028-02-29')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })
  it('places losses below zero, revenue above zero and empty days at zero', () => {
    const chart = performanceGeometry([
      { salesUsd: '10.00', profitUsd: '-5.00' },
      { salesUsd: '0.00', profitUsd: '0.00' },
    ])
    expect(chart.bars[0]!.sales).toBeLessThan(chart.zero)
    expect(chart.bars[0]!.profit).toBeGreaterThan(chart.zero)
    expect(chart.bars[1]!.sales).toBe(chart.zero)
    expect(chart.ticks).toEqual(['10.00', '2.50', '-5.00'])
  })
})
