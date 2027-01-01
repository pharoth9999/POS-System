import type { BaseEntity, MoneyString, PaginationQuery, QuantityString } from './api'
import type { Category } from './category'
import type { Unit } from './unit'

/**
 * What a quantity needs to be shown in its units (utils/quantity.ts `stockLabel`). With a mini unit
 * (24 cans per case) stock is counted in mini units.
 */
export interface MiniUnitProduct {
  unit?: Pick<Unit, 'nameKm' | 'nameEn' | 'abbreviation'> | null
  miniUnit?: Pick<Unit, 'nameKm' | 'nameEn' | 'abbreviation'> | null
  /** Mini units in one main unit; null = no mini unit. */
  miniPerUnit?: number | null
}

/** backend: modules/products/dto/product.dto.ts (MiniUnitDto) */
export interface MiniUnitRequest {
  unitId: string
  perUnit: number
  sellPrice: MoneyString
}

/** backend: modules/products/dto/product-response.dto.ts (ProductResponseDto) */
export interface Product extends BaseEntity {
  code: string
  nameKm: string
  nameEn: string | null
  categoryId: string
  category: Category
  unitId: string
  unit: Unit
  buyPrice: MoneyString
  sellPrice: MoneyString
  /** The smaller unit it is also sold in, with its own price. All null without one. */
  miniUnitId?: string | null
  miniUnit?: Unit | null
  miniPerUnit?: number | null
  miniSellPrice?: MoneyString | null
  note?: string | null
  isActive: boolean
  imageUrl: string | null
  thumbnailUrl: string | null
}

/** backend: modules/products/dto/product.dto.ts (ProductListQueryDto) */
export interface ProductQuery extends PaginationQuery {
  categoryId?: string
  isActive?: boolean
}

/** backend: modules/products/dto/product.dto.ts (CreateProductDto) */
export interface CreateProductRequest {
  code: string
  nameKm: string
  nameEn?: string
  categoryId: string
  unitId: string
  buyPrice: MoneyString
  sellPrice: MoneyString
  /** null = none (on update: remove it, only while the product is unused). */
  mini?: MiniUnitRequest | null
  note?: string
}

/** backend: modules/products/dto/product.dto.ts (UpdateProductDto) */
export type UpdateProductRequest = Partial<CreateProductRequest>

/** backend: modules/products/dto/product.dto.ts (EXPORT_FORMATS) */
export type ProductExportFormat = 'csv' | 'xlsx'

/** backend: modules/stock/stock-status.ts. OUT at 0, LOW at or below the global threshold. */
export const StockStatus = {
  IN_STOCK: 'IN_STOCK',
  LOW: 'LOW',
  OUT: 'OUT',
} as const
export type StockStatus = (typeof StockStatus)[keyof typeof StockStatus]

/** backend: modules/stock/dto/stock-response.dto.ts (ProductStockDto) */
export interface ProductStock extends Product {
  /** On hand at the location, in mini units when it has one; "0.000" when it never had any. */
  quantity: QuantityString
  /** Held for open transfer requests from the location. */
  held: QuantityString
  available: QuantityString
  stockStatus: StockStatus
  /** What uses it; DELETE /products/:id works only when every count is 0. */
  usage: ProductUsage
  /** Who it was last bought from at this location; null if it never came in by purchase there. */
  lastSupplier: LastSupplier | null
}

/** backend: modules/stock/dto/stock-response.dto.ts (LastSupplierDto) */
export interface LastSupplier {
  id: string
  code: string
  name: string
}

/** backend: modules/stock/dto/stock-response.dto.ts (ProductUsageDto) */
export interface ProductUsage {
  /** Sales, purchases and transfers that include it (documents, not lines). */
  sales: number
  purchases: number
  transfers: number
  /** Stock ledger rows (adjustments included) and balance rows. */
  stockMovements: number
  stockLevels: number
}

/** backend: modules/stock/dto/stock-query.dto.ts (ProductStockQueryDto) */
export interface ProductStockQuery extends ProductQuery {
  locationId: string
  stockStatus?: StockStatus
  /** true: only products the location holds (a stock row, even at 0). */
  stocked?: boolean
  /** Only products whose newest purchase at the location was from this supplier. */
  supplierId?: string
}
