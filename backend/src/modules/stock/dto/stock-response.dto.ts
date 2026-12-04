import { ApiProperty, IntersectionType, OmitType } from '@nestjs/swagger';
import { Location } from '../../locations/entities/location.entity.js';
import { ProductImageUrlsDto } from '../../products/dto/product-response.dto.js';
import { Product } from '../../products/entities/product.entity.js';
import { Unit } from '../../units/entities/unit.entity.js';
import { StockLevel } from '../entities/stock-level.entity.js';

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
}

/** Product inside a GET /stock row: the product with its unit (category isn't loaded). */
export class StockLevelProductDto extends IntersectionType(
  OmitType(Product, ['category', 'unit', 'imageKey'] as const),
  ProductImageUrlsDto,
) {
  @ApiProperty({ type: () => Unit })
  unit: Unit;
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
