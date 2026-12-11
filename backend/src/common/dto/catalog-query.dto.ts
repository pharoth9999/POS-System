import { ApiPropertyOptional } from '@nestjs/swagger';
import { BooleanQuery } from '../decorators/boolean-query.decorator.js';
import { Optional } from '../decorators/optional.decorator.js';
import { PaginationQueryDto } from './pagination.dto.js';

/** `?search=&isActive=&page=&limit=` for categories, units and suppliers. */
export class CatalogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'true = active only, false = inactive only. Left out = both.',
  })
  @Optional()
  @BooleanQuery()
  isActive?: boolean;
}
