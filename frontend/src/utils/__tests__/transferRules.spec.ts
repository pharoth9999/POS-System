import { describe, expect, it } from 'vitest'

import type { LocationCode, Transfer, TransferStatus } from '@/types'
import { canDo, routesFor } from '@/utils/transferRules'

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
})
