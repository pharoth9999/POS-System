import type { LocationCode, Role, Transfer, TransferStatus } from '@/types'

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
