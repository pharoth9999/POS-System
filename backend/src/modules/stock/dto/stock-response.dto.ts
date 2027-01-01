import { ApiProperty, IntersectionType, OmitType } from '@nestjs/swagger';
import { Location } from '../../locations/entities/location.entity.js';
import {
  ProductImageUrlsDto,
  ProductResponseDto,
} from '../../products/dto/product-response.dto.js';
import { Product } from '../../products/entities/product.entity.js';
import { Unit } from '../../units/entities/unit.entity.js';
import { StockLevel } from '../entities/stock-level.entity.js';
import { StockStatus } from '../stock-status.js';
import { StockInType } from './stock-in.dto.js';

/** One line of a stock in/out response. */
export class StockMovementResultDto {
  @ApiProperty({ example: '101', description: 'stock_movements.id' })
  id: string;

  @ApiProperty({ example: '12' })
  productId: string;

  @ApiProperty({
    example: '-2.000',
    description: 'Positive for stock in, negative for stock out. 3 decimals.',
  })
  qtyChange: string;

  @ApiProperty({
    example: '46.000',
    description: 'Balance at the location after this change. 3 decimals.',
  })
  balance: string;
}

/** Response of POST /stock/in and POST /stock/out. */
/** A product whose buy price a purchase changed. */
export class CostUpdateDto {
  @ApiProperty({ example: '1' })
  productId: string;

  @ApiProperty({ example: '50.00', description: 'Buy price before (USD)' })
  before: string;

  @ApiProperty({ example: '60.00', description: 'Buy price now (USD)' })
  after: string;
}

export class StockChangeResultDto {
  @ApiProperty({ example: '1' })
  locationId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '7',
    description: 'Set only for a PURCHASE',
  })
  purchaseId: string | null;

  @ApiProperty({
    type: [StockMovementResultDto],
    description: 'One per request line, in product-id order',
  })
  movements: StockMovementResultDto[];

  @ApiProperty({
    type: [CostUpdateDto],
    description:
      'PURCHASE with updateCost (the default): the products whose buy price changed. Empty otherwise.',
  })
  costUpdates: CostUpdateDto[];
}

/** Product inside a GET /stock row: the product with its unit (category isn't loaded). */
export class StockLevelProductDto extends IntersectionType(
  OmitType(Product, ['category', 'unit', 'miniUnit', 'imageKey'] as const),
  ProductImageUrlsDto,
) {
  @ApiProperty({ type: () => Unit })
  unit: Unit;

  @ApiProperty({ type: () => Unit, nullable: true })
  miniUnit: Unit | null;
}

/** One row of GET /stock: the balance of one product at one location. */
export class StockLevelDto extends OmitType(StockLevel, [
  'product',
  'location',
] as const) {
  @ApiProperty({ type: () => StockLevelProductDto })
  product: StockLevelProductDto;

  @ApiProperty({ type: () => Location })
  location: Location;

  @ApiProperty({
    example: '20.000',
    description:
      'Held for open transfer requests from this location (REQUESTED)',
  })
  held: string;

  @ApiProperty({
    example: '28.000',
    description:
      'quantity − held: what stock out, a transfer request or a direct send may take',
  })
  available: string;
}

/** Counts of what uses a product (products/product-usage.ts). */
export class ProductUsageDto {
  @ApiProperty({ example: 37, description: 'Sales that include it' })
  sales: number;

  @ApiProperty({ example: 2, description: 'Purchases that include it' })
  purchases: number;

  @ApiProperty({ example: 1, description: 'Transfers that include it' })
  transfers: number;

  @ApiProperty({
    example: 40,
    description: 'Stock movements (ledger rows, adjustments included)',
  })
  stockMovements: number;

  @ApiProperty({
    example: 1,
    description: 'Stock balance rows, at any location',
  })
  stockLevels: number;
}

/** The supplier of a product's most recent purchase at a location. */
export class LastSupplierDto {
  @ApiProperty({ example: '4' })
  id: string;

  @ApiProperty({ example: 'ABV' })
  code: string;

  @ApiProperty({ example: 'Angkor Beverages' })
  name: string;
}

/** One row of GET /stock/products: a product with its stock at the chosen location. */
export class ProductStockDto extends ProductResponseDto {
  @ApiProperty({
    type: () => LastSupplierDto,
    nullable: true,
    description:
      'Who the product was last bought from at this location (newest purchase). null when it never came in by purchase there (adjustments and transfers have no supplier).',
  })
  lastSupplier: LastSupplierDto | null;

  @ApiProperty({
    example: '48.000',
    description:
      'On hand at the location, in the smallest unit (mini units when miniPerUnit is set). 0 when it never had any.',
  })
  quantity: string;

  @ApiProperty({
    example: '20.000',
    description: 'Held for open transfer requests from the location',
  })
  held: string;

  @ApiProperty({ example: '28.000', description: 'quantity − held' })
  available: string;

  @ApiProperty({
    enum: StockStatus,
    example: StockStatus.IN_STOCK,
    description: 'From quantity and the low-stock threshold',
  })
  stockStatus: StockStatus;

  @ApiProperty({
    type: () => ProductUsageDto,
    description:
      'What uses the product. DELETE /products/:id works only when every count is 0.',
  })
  usage: ProductUsageDto;
}

/** One row of GET /stock/summary: what a location holds, for the stock page's location cards. */
export class LocationStockSummaryDto {
  @ApiProperty({ example: '1' })
  locationId: string;

  @ApiProperty({
    example: 248,
    description:
      'Products with a stock row at this location, including those at 0',
  })
  products: number;

  @ApiProperty({
    example: '6240.000',
    description:
      'Every unit on hand there, summed across products (mini units for a product that has one; different units of measure add up as plain numbers)',
  })
  quantity: string;
}

/** Who entered a stock in. */
export class StockInHistoryUserDto {
  @ApiProperty({ example: '1' })
  id: string;

  @ApiProperty({ example: 'Dara Sok' })
  fullName: string;
}

/** A product in the stock-in history (names and code; the unit only on a line). */
export class StockInHistoryProductDto {
  @ApiProperty({ example: '12' })
  id: string;

  @ApiProperty({ example: 'FA-092923' })
  code: string;

  @ApiProperty({ example: 'កង្ហារ' })
  nameKm: string;

  @ApiProperty({ type: String, nullable: true, example: 'Baby Fan' })
  nameEn: string | null;
}

/**
 * One row of GET /stock/in-history: one stock in (a purchase, or one adjustment),
 * with all its product lines counted and costed.
 */
export class StockInHistoryEntryDto {
  @ApiProperty({
    example: '101',
    description:
      'The id of the entry: its first stock_movements.id. Pass it to GET /stock/in-history/:id.',
  })
  id: string;

  @ApiProperty({ example: '2026-12-11T07:32:00.000Z' })
  createdAt: Date;

  @ApiProperty({ enum: StockInType })
  type: StockInType;

  @ApiProperty({ example: '1' })
  locationId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '7',
    description: 'PURCHASE only',
  })
  purchaseId: string | null;

  @ApiProperty({
    type: () => LastSupplierDto,
    nullable: true,
    description: 'PURCHASE only',
  })
  supplier: LastSupplierDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Opening stock',
    description: 'ADJUSTMENT only: the reason',
  })
  reason: string | null;

  @ApiProperty({ type: () => StockInHistoryUserDto, nullable: true })
  user: StockInHistoryUserDto | null;

  @ApiProperty({ example: 3, description: 'Product lines in this stock in' })
  lineCount: number;

  @ApiProperty({
    example: '127900.00',
    description: 'SUM(quantity × unit cost) in USD, rounded once at the end',
  })
  totalCost: string;

  @ApiProperty({
    type: [StockInHistoryProductDto],
    description: 'The first 3 products, in line order, for a preview',
  })
  products: StockInHistoryProductDto[];
}

/** The product on a stock-in line, with its unit. */
export class StockInHistoryLineProductDto extends StockInHistoryProductDto {
  @ApiProperty({ type: () => Unit })
  unit: Unit;

  @ApiProperty({ type: () => Unit, nullable: true })
  miniUnit: Unit | null;
}

/** One product line of a stock in. */
export class StockInHistoryLineDto {
  @ApiProperty({ example: '101', description: 'stock_movements.id' })
  id: string;

  @ApiProperty({ type: () => StockInHistoryLineProductDto })
  product: StockInHistoryLineProductDto;

  @ApiProperty({ example: '10.000', description: 'Units added. 3 decimals.' })
  quantity: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description:
      'Set = the quantity counts mini units, this many per main unit; null = main units',
  })
  miniPerUnit: number | null;

  @ApiProperty({
    example: '8.00',
    description: 'USD cost per main unit recorded on the line',
  })
  unitCost: string;

  @ApiProperty({
    example: '80.00',
    description: 'quantity × unitCost (÷ miniPerUnit) in USD, rounded',
  })
  lineTotal: string;
}

/** GET /stock/in-history/:id: one stock in with every product line. */
export class StockInHistoryDetailDto extends StockInHistoryEntryDto {
  @ApiProperty({ type: [StockInHistoryLineDto] })
  lines: StockInHistoryLineDto[];
}
