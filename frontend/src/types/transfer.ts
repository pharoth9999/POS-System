import type { IsoDateString, PaginationQuery, QuantityString } from './api'
import type { Location } from './location'
import type { MiniUnitProduct } from './product'

/** backend: modules/transfers/entities/transfer.entity.ts */
export const TransferStatus = {
  REQUESTED: 'REQUESTED',
  IN_TRANSIT: 'IN_TRANSIT',
  RECEIVED: 'RECEIVED',
  RECEIVED_SHORT: 'RECEIVED_SHORT',
  RECEIVED_OVER: 'RECEIVED_OVER',
  CANCELLED: 'CANCELLED',
} as const
export type TransferStatus = (typeof TransferStatus)[keyof typeof TransferStatus]

/** backend: modules/transfers/entities/transfer-line.entity.ts */
export const ShortageReason = {
  DAMAGED: 'DAMAGED',
  MISSING: 'MISSING',
  MISCOUNT: 'MISCOUNT',
  OTHER: 'OTHER',
} as const
export type ShortageReason = (typeof ShortageReason)[keyof typeof ShortageReason]

/** Reasons that need a receive note saying what happened. */
export const NOTE_REQUIRED_REASONS: readonly ShortageReason[] = ['OTHER']

export type ShortageResolution = 'PENDING' | 'LOSS' | 'RETURNED'

/** Who did a step: only these fields are sent. */
export interface TransferPerson {
  id: string
  username: string
  fullName: string
}

export interface TransferProduct {
  id: string
  code: string
  nameKm: string
  nameEn: string | null
  /** Public image URLs, null when the product has no image (added by the backend's withImageUrls). */
  imageUrl?: string | null
  thumbnailUrl?: string | null
  /** The product's unit (joined by the transfer detail query). */
  unit?: { id: string; nameKm: string; nameEn: string | null; abbreviation: string | null } | null
  miniUnit?: MiniUnitProduct['miniUnit']
}

export interface TransferLine {
  id: string
  transferId: string
  productId: string
  product: TransferProduct
  /** Set = the quantities count mini units; null = main units (also from before it had one). */
  miniPerUnit?: number | null
  /** Null for a direct send. */
  qtyRequested: QuantityString | null
  /** Null until sent. */
  qtySent: QuantityString | null
  /** Null until received. Received = arrived in good condition. */
  qtyReceived: QuantityString | null
  /** qtySent − qtyReceived, computed by the database. Negative when more arrived than was sent. */
  qtyShort: QuantityString | null
  reason: ShortageReason | null
  receiveNote: string | null
  resolution: ShortageResolution | null
  resolvedBy: string | null
  resolvedAt: IsoDateString | null
}

export interface Transfer {
  id: string
  fromLocationId: string
  toLocationId: string
  fromLocation: Location
  toLocation: Location
  status: TransferStatus
  note: string | null
  createdBy: string
  createdAt: IsoDateString
  createdByUser: TransferPerson
  sentBy: string | null
  sentAt: IsoDateString | null
  sentByUser: TransferPerson | null
  receivedBy: string | null
  receivedAt: IsoDateString | null
  receivedByUser: TransferPerson | null
  cancelledBy: string | null
  cancelledAt: IsoDateString | null
  cancelledByUser: TransferPerson | null
  lines: TransferLine[]
}

/** backend: modules/transfers/dto/transfer.dto.ts */
export interface TransferListQuery extends PaginationQuery {
  status?: TransferStatus
  fromLocationId?: string
  toLocationId?: string
}

export interface CreateTransferRequest {
  fromLocationId: string
  toLocationId: string
  note?: string
  lines: Array<{ productId: string; quantity: QuantityString }>
}

export interface ReceiveLineRequest {
  productId: string
  qtyReceived: QuantityString
  reason?: ShortageReason
  receiveNote?: string
}

export interface ReceiveTransferRequest {
  lines: ReceiveLineRequest[]
}
