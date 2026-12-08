import type { IsoDateString, MoneyString, PaginationQuery, QuantityString } from './api'
import type { Location } from './location'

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

/** Static inventory rows used by the frontend stock demo. */
export interface DemoStockLocation {
  id: string
  code: string
  name: string
  nameKm: string
  description: string
  descriptionKm: string
  icon: 'warehouse' | 'shop'
}

export interface DemoStockItem {
  id: string
  code: string
  nameEn: string
  nameKm: string
  categoryEn: string
  categoryKm: string
  unitEn: string
  unitKm: string
  buyPrice: MoneyString
  sellPrice: MoneyString
  quantity: QuantityString
  lowStockAt: QuantityString
  updatedAt: IsoDateString
  icon: string
}

export interface DemoStockInLine {
  productId: string
  quantity: QuantityString
  unitCost: MoneyString
}

export interface DemoStockInRequest {
  locationId: string
  type: 'purchase' | 'adjustment'
  lines: DemoStockInLine[]
}

export interface DemoStockOutRequest {
  locationId: string
  productId: string
  quantity: QuantityString
  reason: string
}
