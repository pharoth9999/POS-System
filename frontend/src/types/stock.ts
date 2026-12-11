import type { IsoDateString, MoneyString, PaginationQuery, QuantityString } from './api'
import type { Location } from './location'

/** backend: modules/stock/dto/stock-response.dto.ts (LocationStockSummaryDto), GET /stock/summary */
export interface LocationStockSummary {
  locationId: string
  /** Products with a stock row there, including those at 0. */
  products: number
  /** Every unit on hand there, summed across products. */
  quantity: QuantityString
}

/** backend: modules/stock/dto/stock-query.dto.ts */
export interface StockQuery extends PaginationQuery {
  location_id?: string
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockLevelProductDto, partly) */
export interface StockLevelProduct {
  id: string
  code: string
  nameKm: string
  nameEn: string | null
  categoryId: string
  sellPrice: MoneyString
  isActive: boolean
  imageUrl: string | null
  thumbnailUrl: string | null
  unit: { id: string; nameKm: string; nameEn: string | null; abbreviation: string | null }
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockLevelDto) */
export interface StockLevel {
  locationId: string
  productId: string
  /** On hand. */
  quantity: QuantityString
  /** Held for open transfer requests from this location. */
  held: QuantityString
  /** quantity − held: what can be requested, sent or written off. */
  available: QuantityString
  updatedAt: IsoDateString
  product: StockLevelProduct
  location: Location
}

/** backend: modules/stock/dto/stock-in.dto.ts */
export interface StockInLineRequest {
  productId: string
  quantity: QuantityString
  unitCost?: MoneyString
}

export interface StockInRequest {
  locationId: string
  type: 'PURCHASE' | 'ADJUSTMENT'
  supplierId?: string
  currency?: 'USD' | 'KHR'
  reason?: string
  /** PURCHASE only (default true): set each product's buy price to its line's unit cost. */
  updateCost?: boolean
  lines: StockInLineRequest[]
}

/** backend: modules/stock/entities/stock-movement.entity.ts */
export type StockOutReason = 'DAMAGED' | 'LOST' | 'OTHER'

/** backend: modules/stock/dto/stock-out.dto.ts */
export interface StockOutRequest {
  locationId: string
  reason: StockOutReason
  note?: string
  lines: Array<{ productId: string; quantity: QuantityString }>
}

/** backend: modules/stock/dto/stock-response.dto.ts */
export interface StockChangeResult {
  locationId: string
  purchaseId: string | null
  movements: Array<{
    id: string
    productId: string
    qtyChange: QuantityString
    balance: QuantityString
  }>
  /** Products whose buy price this purchase changed (empty for adjustments and stock out). */
  costUpdates: Array<{ productId: string; before: MoneyString; after: MoneyString }>
}

/** backend: modules/stock/dto/stock-query.dto.ts (StockInHistoryQueryDto), GET /stock/in-history */
export interface StockInHistoryQuery extends PaginationQuery {
  locationId?: string
  type?: StockInRequest['type']
  supplierId?: string
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockInHistoryItemDto): one product line of a stock in. */
export interface StockInHistoryItem {
  /** stock_movements.id */
  id: string
  createdAt: IsoDateString
  type: StockInRequest['type']
  locationId: string
  product: {
    id: string
    code: string
    nameKm: string
    nameEn: string | null
    unit: { id: string; nameKm: string; nameEn: string | null; abbreviation: string | null }
  }
  /** Units added. */
  quantity: QuantityString
  /** USD per unit. */
  unitCost: MoneyString | null
  /** quantity × unitCost in USD, computed by the backend. */
  lineTotal: MoneyString | null
  /** PURCHASE only. */
  purchaseId: string | null
  /** PURCHASE only. */
  supplier: { id: string; code: string; name: string } | null
  /** ADJUSTMENT only. */
  reason: string | null
  user: { id: string; fullName: string } | null
}
