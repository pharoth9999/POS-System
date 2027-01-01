import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, Matches } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import { AUDIT_AREAS, type AuditArea } from '../audit-areas.js';

/** GET /activity?userId=&area=&from=&to=&page=&limit= */
export class ActivityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2', description: 'Only what this user did' })
  @Optional()
  @IsId()
  userId?: string;

  @ApiPropertyOptional({
    enum: Object.keys(AUDIT_AREAS),
    description:
      'Only this area (a group of audit entities, see audit-areas.ts)',
  })
  @Optional()
  @IsIn(Object.keys(AUDIT_AREAS))
  area?: AuditArea;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'First Cambodia calendar day to include',
  })
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-21',
    description: 'Last Cambodia calendar day to include',
  })
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;
}
