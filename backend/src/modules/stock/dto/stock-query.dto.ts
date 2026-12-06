import { ApiPropertyOptional } from '@nestjs/swagger';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { IsId } from '../../../common/validators/is-id.validator.js';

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
