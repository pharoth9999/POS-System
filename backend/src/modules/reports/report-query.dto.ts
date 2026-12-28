import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import { Optional } from '../../common/decorators/optional.decorator.js';
import { IsId } from '../../common/validators/is-id.validator.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ReportRangeDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Inclusive date in Asia/Phnom_Penh',
  })
  @Optional()
  @Matches(DATE)
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Inclusive date in Asia/Phnom_Penh',
  })
  @Optional()
  @Matches(DATE)
  to?: string;
}

export class SalesReportQueryDto extends ReportRangeDto {
  @ApiPropertyOptional({
    enum: ['hour', 'day', 'month'],
    default: 'day',
    description:
      'hour periods look like 2026-12-28T14:00 (Phnom Penh time); day and month like 2026-12-28',
  })
  @Optional()
  @IsIn(['hour', 'day', 'month'])
  groupBy: 'hour' | 'day' | 'month' = 'day';
}

export class StockReportQueryDto {
  @ApiPropertyOptional({
    description: 'Physical location ID. Omit for all warehouses and shops.',
  })
  @Optional()
  @IsId()
  locationId?: string;
}

export class DashboardQueryDto extends PaginationQueryDto {
  @Optional()
  @Matches(DATE)
  from?: string;

  @Optional()
  @Matches(DATE)
  to?: string;

  @ApiPropertyOptional({
    example: '2026-12-10',
    description: 'Calendar day in Asia/Phnom_Penh. Defaults to today.',
  })
  @Optional()
  @Matches(DATE)
  date?: string;
}
