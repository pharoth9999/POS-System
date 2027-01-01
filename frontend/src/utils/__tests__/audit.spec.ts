import { describe, expect, it } from 'vitest'

import {
  actionTone,
  activityRange,
  auditSummary,
  auditValue,
  fieldChanges,
  humanize,
} from '@/utils/audit'

describe('audit helpers', () => {
  it('colours actions by what they do', () => {
    expect(actionTone('CREATE')).toBe('green')
    expect(actionTone('CHANGE_PRICE')).toBe('blue')
    expect(actionTone('DELETE')).toBe('red')
    expect(actionTone('STOCK_IN_DELETE')).toBe('red')
    expect(actionTone('RESET_PASSWORD')).toBe('amber')
    expect(actionTone('LOGIN')).toBe('slate')
    expect(actionTone('SOMETHING_NEW')).toBe('slate')
  })

  it('humanizes names that have no translation', () => {
    expect(humanize('CHANGE_PRICE')).toBe('Change price')
    expect(humanize('sellPrice')).toBe('Sell price')
    expect(humanize('stock_movement')).toBe('Stock movement')
  })

  it('turns a period into its first and last day, counting today', () => {
    const today = '2027-01-01'
    expect(activityRange('all', today)).toEqual({})
    expect(activityRange('today', today)).toEqual({ from: today, to: today })
    expect(activityRange('yesterday', today)).toEqual({ from: '2026-12-31', to: '2026-12-31' })
    expect(activityRange('7d', today)).toEqual({ from: '2026-12-26', to: today })
    expect(activityRange('30d', today)).toEqual({ from: '2026-12-03', to: today })
    expect(activityRange('custom', today)).toEqual({ from: '2026-12-26', to: today })
  })

  it('lists every field and marks only the ones that changed', () => {
    const changes = fieldChanges({
      before: { fullName: 'Dara', role: 'CASHIER', isActive: true },
      after: { fullName: 'Dara S.', role: 'CASHIER', isActive: true, deactivatedAt: null },
    })
    expect(changes.map((change) => [change.key, change.changed])).toEqual([
      ['fullName', true],
      ['role', false],
      ['isActive', false],
      ['deactivatedAt', false],
    ])
  })

  it('marks nothing as changed when one side is missing (a create)', () => {
    expect(fieldChanges({ before: null, after: { code: 'A' } })).toEqual([
      { key: 'code', before: undefined, after: 'A', changed: false },
    ])
  })

  it('does not call a field changed when only one side recorded it, and hides database ids', () => {
    const entry = {
      before: { debtBalance: '45.00' },
      after: { debtBalance: '25.00', paymentId: '9', amountUsd: '20.00' },
    }
    expect(fieldChanges(entry).map((change) => [change.key, change.changed])).toEqual([
      ['debtBalance', true],
      ['amountUsd', false],
    ])
  })

  it('summarises the first change and how many more, otherwise up to three facts', () => {
    expect(
      auditSummary({
        before: { buyPrice: '1.00', sellPrice: '2.00', nameEn: 'A' },
        after: { buyPrice: '1.50', sellPrice: '2.50', nameEn: 'A' },
      }),
    ).toMatchObject({ kind: 'change', change: { key: 'buyPrice' }, more: 1 })

    const facts = (after: Record<string, unknown> | null, before = null) => {
      const summary = auditSummary({ before, after })
      return summary?.kind === 'facts' ? summary.facts.map((fact) => fact.key) : summary
    }
    expect(facts({ type: 'PURCHASE', locationId: '1', totalUsd: '320.00', movements: [{}] })).toEqual([
      'locationId',
      'movements',
      'totalUsd',
    ])
    expect(facts({ passwordReset: true })).toEqual(['passwordReset'])
    expect(facts(null)).toBeNull()
    // A deleted stock in only has a before side.
    expect(
      auditSummary({ before: { locationId: '1', lines: [{}, {}] }, after: null }),
    ).toMatchObject({ kind: 'facts', facts: [{ key: 'locationId' }, { key: 'lines' }] })
  })

  it('works out how to show each value', () => {
    expect(auditValue('note', null)).toEqual({ kind: 'empty' })
    expect(auditValue('note', '')).toEqual({ kind: 'empty' })
    expect(auditValue('isActive', false)).toEqual({ kind: 'boolean', value: false })
    expect(auditValue('lines', [1, 2])).toEqual({ kind: 'items', count: 2 })
    expect(auditValue('role', 'ADMIN')).toEqual({ kind: 'role', value: 'ADMIN' })
    expect(auditValue('sellPrice', '12.50')).toEqual({ kind: 'money', value: '12.50', currency: 'USD' })
    expect(auditValue('total', '50000.00', { currency: 'KHR' })).toEqual({
      kind: 'money',
      value: '50000.00',
      currency: 'KHR',
    })
    // A debt payment in riel: the amount is riel, the debt stays in dollars.
    expect(auditValue('amount', '82000', { currency: 'KHR' })).toMatchObject({ currency: 'KHR' })
    expect(auditValue('debtBalance', '25.00', { currency: 'KHR' })).toMatchObject({
      currency: 'USD',
    })
    expect(auditValue('deactivatedAt', '2026-12-11T07:32:00.000Z')).toEqual({
      kind: 'date',
      value: '2026-12-11T07:32:00.000Z',
    })
    expect(auditValue('code', 'FA-1')).toEqual({ kind: 'text', value: 'FA-1' })
    expect(auditValue('rate', '4100.0000')).toEqual({ kind: 'text', value: '4100.0000' })
    expect(auditValue('meta', { a: 1 })).toEqual({ kind: 'text', value: '{"a":1}' })
  })
})
