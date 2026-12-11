import { describe, expect, it } from 'vitest'

import { actionTone, auditSummary, auditValue, fieldChanges, humanize, periodStart } from '@/utils/audit'

describe('audit helpers', () => {
  it('colours actions by what they do', () => {
    expect(actionTone('CREATE')).toBe('green')
    expect(actionTone('CHANGE_PRICE')).toBe('blue')
    expect(actionTone('DELETE')).toBe('red')
    expect(actionTone('RESET_PASSWORD')).toBe('amber')
    expect(actionTone('LOGIN')).toBe('slate')
    expect(actionTone('SOMETHING_NEW')).toBe('slate')
  })

  it('humanizes names that have no translation', () => {
    expect(humanize('CHANGE_PRICE')).toBe('Change price')
    expect(humanize('sellPrice')).toBe('Sell price')
    expect(humanize('stock_movement')).toBe('Stock movement')
  })

  it('starts periods at midnight in Phnom Penh, counting today', () => {
    // 01:30 on 11 Dec in Phnom Penh is still 10 Dec in UTC.
    const now = new Date('2026-12-10T18:30:00.000Z')
    expect(periodStart('', now)).toBeUndefined()
    expect(periodStart('today', now)).toBe('2026-12-10T17:00:00.000Z')
    expect(periodStart('7d', now)).toBe('2026-12-04T17:00:00.000Z')
    expect(periodStart('30d', now)).toBe('2026-11-11T17:00:00.000Z')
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

  it('summarises up to two changed fields, then a product count, else nothing', () => {
    const summary = auditSummary({
      before: { buyPrice: '1.00', sellPrice: '2.00', nameKm: 'ក', nameEn: 'A' },
      after: { buyPrice: '1.50', sellPrice: '2.50', nameKm: 'ខ', nameEn: 'A' },
    })
    expect(summary).toMatchObject({ kind: 'changes', more: 1 })
    expect(summary?.kind === 'changes' && summary.changes.map((change) => change.key)).toEqual(['buyPrice', 'sellPrice'])

    expect(auditSummary({ before: null, after: { movements: [{}, {}, {}] } })).toEqual({ kind: 'items', count: 3 })
    expect(auditSummary({ before: null, after: { status: 'SENT', lines: [{}] } })).toEqual({ kind: 'items', count: 1 })
    expect(auditSummary({ before: null, after: null })).toBeNull()
    expect(auditSummary({ before: null, after: { passwordReset: true } })).toBeNull()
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
    expect(auditValue('deactivatedAt', '2026-12-11T07:32:00.000Z')).toEqual({
      kind: 'date',
      value: '2026-12-11T07:32:00.000Z',
    })
    expect(auditValue('code', 'FA-1')).toEqual({ kind: 'text', value: 'FA-1' })
    expect(auditValue('rate', '4100.0000')).toEqual({ kind: 'text', value: '4100.0000' })
    expect(auditValue('meta', { a: 1 })).toEqual({ kind: 'text', value: '{"a":1}' })
  })
})
