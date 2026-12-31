import type {
  CreateTransferRequest,
  Paginated,
  ReceiveTransferRequest,
  Transfer,
  TransferListQuery,
} from '@/types'

import { api } from './api'

/**
 * backend: modules/transfers/transfers.controller.ts. The admin can do everything; the cashier
 * requests, cancels and receives WH_B → SHOP_C only (utils/transferRules.ts).
 */
export const transferService = {
  async list(query: TransferListQuery = {}): Promise<Paginated<Transfer>> {
    const { data } = await api.get<Paginated<Transfer>>('/transfers', { params: query })
    return data
  },

  async get(id: string): Promise<Transfer> {
    const { data } = await api.get<Transfer>(`/transfers/${id}`)
    return data
  },

  /** The receiver asks for stock; it's held at the sender. */
  async request(body: CreateTransferRequest): Promise<Transfer> {
    const { data } = await api.post<Transfer>('/transfers/requests', body)
    return data
  },

  /** ADMIN: send without a request. */
  async sendDirect(body: CreateTransferRequest): Promise<Transfer> {
    const { data } = await api.post<Transfer>('/transfers', body)
    return data
  },

  /** ADMIN: send a request (exact amounts). */
  async send(id: string): Promise<Transfer> {
    const { data } = await api.post<Transfer>(`/transfers/${id}/send`)
    return data
  },

  async cancel(id: string): Promise<Transfer> {
    const { data } = await api.post<Transfer>(`/transfers/${id}/cancel`)
    return data
  },

  async receive(id: string, body: ReceiveTransferRequest): Promise<Transfer> {
    const { data } = await api.post<Transfer>(`/transfers/${id}/receive`, body)
    return data
  },
}
