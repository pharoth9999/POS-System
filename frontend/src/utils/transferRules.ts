import type { LocationCode, QuantityString, Role, Transfer, TransferStatus } from '@/types'
import { sumQuantities } from '@/utils/quantity'

/**
 * Transfer rules shared by the screens. The backend checks the same rules (400 / 403 / 409);
 * these only decide what to show. Spec: backend/docs/features/transfers.md.
 */
export interface TransferRoute {
  from: LocationCode
  to: LocationCode
}

/** The only two routes. */
export const TRANSFER_ROUTES: readonly TransferRoute[] = [
  { from: 'WH_A', to: 'WH_B' },
  { from: 'WH_B', to: 'SHOP_C' },
]

/** The cashier acts for Shop C only. */
const CASHIER_ROUTE: TransferRoute = { from: 'WH_B', to: 'SHOP_C' }

export type TransferAction = 'request' | 'sendDirect' | 'send' | 'cancel' | 'receive' | 'resolve'

const NEEDS_STATUS: Partial<Record<TransferAction, TransferStatus>> = {
  send: 'REQUESTED',
  cancel: 'REQUESTED',
  receive: 'IN_TRANSIT',
}

/** The routes this role may request on (or send on, for the admin). */
export function routesFor(role: Role, action: 'request' | 'sendDirect'): TransferRoute[] {
  if (role === 'ADMIN') return [...TRANSFER_ROUTES]
  return action === 'request' ? [CASHIER_ROUTE] : []
}

/** Whether `role` may do `action` on this transfer now (status and route). */
export function canDo(role: Role, action: TransferAction, transfer: Transfer): boolean {
  const status = NEEDS_STATUS[action]
  if (status && transfer.status !== status) return false
  if (role === 'ADMIN') return true
  return (
    (action === 'cancel' || action === 'receive') &&
    transfer.fromLocation.code === CASHIER_ROUTE.from &&
    transfer.toLocation.code === CASHIER_ROUTE.to
  )
}

/**
 * The code shown for a transfer: its id, zero-padded ("TRF-0012"). Transfers have no code
 * column; the list search accepts this, "TRF12" or the bare id.
 */
export function transferCode(id: string): string {
  return `TRF-${id.padStart(4, '0')}`
}

/** Line totals for the list: sent (or requested, before sending), received and short. */
export function transferTotals(transfer: Pick<Transfer, 'lines'>): {
  sent: QuantityString
  received: QuantityString | null
  short: QuantityString
} {
  const lines = transfer.lines
  const received = lines.every((line) => line.qtyReceived !== null)
  return {
    sent: sumQuantities(lines.map((line) => line.qtySent ?? line.qtyRequested ?? '0')),
    received:
      received && lines.length ? sumQuantities(lines.map((line) => line.qtyReceived!)) : null,
    short: sumQuantities(lines.map((line) => line.qtyShort ?? '0')),
  }
}

/** A → B and B → C get different route pill colours. */
export function isWarehouseRoute(transfer: Transfer): boolean {
  return transfer.toLocation.code === 'WH_B'
}
