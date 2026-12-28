import { describe, expect, it, vi, afterEach } from 'vitest'
import { cambodiaToday, dashboardRange, revenueGeometry, smoothPath } from '../dashboard'
describe('dashboard calendar and chart', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('uses Cambodia midnight across year boundaries', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T17:01:00Z'))
    expect(cambodiaToday()).toBe('2027-01-01')
    expect(dashboardRange('yesterday')).toEqual({ from: '2026-12-31', to: '2026-12-31' })
    // Last week = the full Monday → Sunday before this week, whichever day today is.
    expect(dashboardRange('lastWeek', '2026-12-28')).toEqual({
      from: '2026-12-21',
      to: '2026-12-27',
    })
    expect(dashboardRange('lastWeek', '2026-12-31')).toEqual({
      from: '2026-12-21',
      to: '2026-12-27',
    })
    expect(dashboardRange('lastWeek', '2027-01-03')).toEqual({
      from: '2026-12-21',
      to: '2026-12-27',
    })
    expect(dashboardRange('lastWeek', '2027-01-04')).toEqual({
      from: '2026-12-28',
      to: '2027-01-03',
    })
    expect(dashboardRange('lastMonth', '2027-01-03')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(dashboardRange('lastMonth', '2028-03-31')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
  })
  it('scales revenue to 8 round steps with empty periods on the zero line', () => {
    const chart = revenueGeometry(['130.00', '0.00', '310.00'], 10, 170)
    expect(chart.ticks.map((tick) => tick.value)).toEqual([
      '400.00',
      '350.00',
      '300.00',
      '250.00',
      '200.00',
      '150.00',
      '100.00',
      '50.00',
      '0.00',
    ])
    expect(chart.ticks[0]!.y).toBe(10)
    expect(chart.points[1]).toBe(170)
    expect(chart.points[2]).toBeCloseTo(46)
    expect(revenueGeometry(['0.00']).ticks[0]!.value).toBe('8.00')
    expect(revenueGeometry(['1270000.00']).ticks.map((tick) => tick.value)[0]).toBe('1600000.00')
    expect(revenueGeometry(['150.00']).ticks[1]!.value).toBe('140.00')
  })

  it('draws a smooth curve that stays between its neighbouring points', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([[0, 10]])).toBe('M0,10')
    const d = smoothPath([
      [0, 100],
      [30, 170],
      [60, 170],
      [90, 20],
    ])
    expect(d.startsWith('M0,100C')).toBe(true)
    expect(d.endsWith('90,20')).toBe(true)
    // Control points of the flat $0 stretch (y = 170) stay on it: no dip below zero.
    const segment = d.split('C')[2]!.split(',').map(Number)
    expect(segment[1]).toBe(170)
    expect(segment[3]).toBe(170)
    for (const value of d.replace(/[MC]/g, ',').split(',').filter(Boolean).map(Number)) {
      expect(Number.isFinite(value)).toBe(true)
    }
  })
})
