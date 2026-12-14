import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { BooleanQuery } from '../../../common/decorators/boolean-query.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import { ProductListQueryDto } from '../../products/dto/product.dto.js';
import { StockStatus } from '../stock-status.js';
import { StockInType } from './stock-in.dto.js';

/** GET /stock?location_id=&search=&page=&limit= */
export class StockQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    name: 'location_id',
    example: '1',
    description: 'Only this location',
  })
  @Optional()
  @IsId()
  location_id?: string;
}

/** GET /stock/products?locationId=&stockStatus=&stocked=&supplierId=&search=&categoryId=&isActive=&page=&limit= */
export class ProductStockQueryDto extends ProductListQueryDto {
  @ApiProperty({
    example: '1',
    description: 'The location whose stock is shown (not IN_TRANSIT)',
  })
  @IsId()
  locationId: string;

  @ApiPropertyOptional({
    enum: StockStatus,
    description:
      'OUT = 0 on hand, LOW = at or below the low-stock threshold, IN_STOCK = above it',
  })
  @Optional()
  @IsEnum(StockStatus)
  stockStatus?: StockStatus;

  @ApiPropertyOptional({
    description:
      'true = only products this location holds (it has a stock row for them, even at 0), as GET /stock/summary counts them; false = only those it has never held. Left out = every product.',
  })
  @Optional()
  @BooleanQuery()
  stocked?: boolean;

  @ApiPropertyOptional({
    example: '4',
    description:
      'Only products whose most recent purchase at this location was from this supplier (see lastSupplier)',
  })
  @Optional()
  @IsId()
  supplierId?: string;
}

/** GET /stock/in-history?locationId=&type=&supplierId=&search=&page=&limit= */
export class StockInHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '1', description: 'Only this location' })
  @Optional()
  @IsId()
  locationId?: string;

  @ApiPropertyOptional({
    enum: StockInType,
    description: 'PURCHASE = bought from a supplier, ADJUSTMENT = correction or opening stock',
  })
  @Optional()
  @IsEnum(StockInType)
  type?: StockInType;

  @ApiPropertyOptional({
    example: '4',
    description: 'Only lines of purchases from this supplier',
  })
  @Optional()
  @IsId()
  supplierId?: string;
}
