import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import { ProductListQueryDto } from '../../products/dto/product.dto.js';
import { StockStatus } from '../stock-status.js';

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

/** GET /stock/products?locationId=&stockStatus=&search=&categoryId=&isActive=&page=&limit= */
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
}
