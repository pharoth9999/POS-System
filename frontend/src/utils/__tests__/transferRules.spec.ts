import { describe, expect, it } from 'vitest'

import type { LocationCode, Transfer, TransferStatus } from '@/types'
import { canDo, routesFor, transferCode, transferTotals } from '@/utils/transferRules'

const transfer = (from: LocationCode, to: LocationCode, status: TransferStatus) =>
  ({ status, fromLocation: { code: from }, toLocation: { code: to } }) as Transfer

describe('transferRules', () => {
  it('gives the admin both routes and the cashier only WH_B → SHOP_C requests', () => {
    expect(routesFor('ADMIN', 'request')).toEqual([
      { from: 'WH_A', to: 'WH_B' },
      { from: 'WH_B', to: 'SHOP_C' },
    ])
    expect(routesFor('CASHIER', 'request')).toEqual([{ from: 'WH_B', to: 'SHOP_C' }])
    expect(routesFor('CASHIER', 'sendDirect')).toEqual([])
  })

  it('needs the right status', () => {
    expect(canDo('ADMIN', 'send', transfer('WH_A', 'WH_B', 'REQUESTED'))).toBe(true)
    expect(canDo('ADMIN', 'send', transfer('WH_A', 'WH_B', 'IN_TRANSIT'))).toBe(false)
    expect(canDo('ADMIN', 'cancel', transfer('WH_A', 'WH_B', 'IN_TRANSIT'))).toBe(false)
    expect(canDo('ADMIN', 'receive', transfer('WH_A', 'WH_B', 'IN_TRANSIT'))).toBe(true)
    expect(canDo('ADMIN', 'receive', transfer('WH_A', 'WH_B', 'RECEIVED'))).toBe(false)
  })

  it('lets the cashier cancel and receive only WH_B → SHOP_C, and never send', () => {
    expect(canDo('CASHIER', 'cancel', transfer('WH_B', 'SHOP_C', 'REQUESTED'))).toBe(true)
    expect(canDo('CASHIER', 'receive', transfer('WH_B', 'SHOP_C', 'IN_TRANSIT'))).toBe(true)
    expect(canDo('CASHIER', 'send', transfer('WH_B', 'SHOP_C', 'REQUESTED'))).toBe(false)
    expect(canDo('CASHIER', 'cancel', transfer('WH_A', 'WH_B', 'REQUESTED'))).toBe(false)
    expect(canDo('CASHIER', 'receive', transfer('WH_A', 'WH_B', 'IN_TRANSIT'))).toBe(false)
  })

  it('shows the year created (Phnom Penh) and the padded id', () => {
    const createdAt = '2026-12-11T07:32:00.000Z'
    expect(transferCode({ id: '12', createdAt })).toBe('TRF-2026-0012')
    expect(transferCode({ id: '123456', createdAt })).toBe('TRF-2026-123456')
    // 31 Dec 18:00 UTC is already 2027 in Phnom Penh.
    expect(transferCode({ id: '12', createdAt: '2026-12-31T18:00:00.000Z' })).toBe('TRF-2027-0012')
  })

  it('totals sent (or requested), received and short without floats', () => {
    const line = (
      qtyRequested: string | null,
      qtySent: string | null,
      qtyReceived: string | null,
      qtyShort: string | null,
    ) => ({ qtyRequested, qtySent, qtyReceived, qtyShort }) as Transfer['lines'][number]
    expect(
      transferTotals({
        lines: [line('20.000', null, null, null), line('0.100', null, null, null)],
      }),
    ).toEqual({
      sent: '20.1',
      received: null,
      short: '0',
    })
    expect(
      transferTotals({
        lines: [line('20.000', '20.000', '17.000', '3.000'), line(null, '0.2', '0.2', '0')],
      }),
    ).toEqual({ sent: '20.2', received: '17.2', short: '3' })
    // One line 3 short, another 1 over: still 3 missing.
    expect(
      transferTotals({
        lines: [line(null, '20', '17', '3'), line(null, '10', '11', '-1')],
      }),
    ).toEqual({ sent: '30', received: '28', short: '3' })
  })
})
