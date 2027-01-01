import type { IsoDateString, MoneyString, PaginationQuery, QuantityString } from './api'
import type { Location } from './location'
import type { MiniUnitProduct } from './product'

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
  miniUnit?: MiniUnitProduct['miniUnit']
  miniPerUnit?: number | null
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
  /** In the smallest unit: cans when the product is sold by the case and the can. */
  quantity: QuantityString
  /** Per main unit (the case). */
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

/** backend: modules/stock/dto/stock-response.dto.ts (StockInHistoryProductDto) */
export interface StockInHistoryProduct {
  id: string
  code: string
  nameKm: string
  nameEn: string | null
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockInHistoryEntryDto): one purchase or adjustment. */
export interface StockInHistoryEntry {
  /** Pass to GET /stock/in-history/:id. */
  id: string
  createdAt: IsoDateString
  type: StockInRequest['type']
  locationId: string
  /** PURCHASE only. */
  purchaseId: string | null
  /** PURCHASE only. */
  supplier: { id: string; code: string; name: string } | null
  /** ADJUSTMENT only. */
  reason: string | null
  user: { id: string; fullName: string } | null
  lineCount: number
  /** USD, computed by the backend. */
  totalCost: MoneyString
  /** The first 3 products, for a preview. */
  products: StockInHistoryProduct[]
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockInHistoryLineDto) */
export interface StockInHistoryLine {
  /** stock_movements.id */
  id: string
  product: StockInHistoryProduct & {
    unit: { id: string; nameKm: string; nameEn: string | null; abbreviation: string | null }
    miniUnit?: MiniUnitProduct['miniUnit']
  }
  quantity: QuantityString
  /** Set = the quantity counts mini units; null = main units (also from before it had one). */
  miniPerUnit?: number | null
  /** USD per main unit. */
  unitCost: MoneyString
  /** quantity × unitCost in USD, computed by the backend. */
  lineTotal: MoneyString
}

/** backend: modules/stock/dto/stock-response.dto.ts (StockInHistoryDetailDto), GET /stock/in-history/:id */
export interface StockInHistoryDetail extends StockInHistoryEntry {
  lines: StockInHistoryLine[]
}
