import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601 } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { Role } from '../../../common/enums/role.enum.js';
import { AUDIT_AREAS, type AuditArea } from '../audit-areas.js';

export const ACTIVITY_DIRECTIONS = ['by', 'on'] as const;
export type ActivityDirection = (typeof ACTIVITY_DIRECTIONS)[number];

/** GET /users/:id/activity?direction=&area=&from=&page=&limit= */
export class UserActivityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ACTIVITY_DIRECTIONS,
    default: 'by',
    description:
      'by = what this user did (audit_log.user_id). on = what was done to this user account (entity user, entity_id = the user).',
  })
  @Optional()
  @IsIn(ACTIVITY_DIRECTIONS)
  direction?: ActivityDirection;

  @ApiPropertyOptional({
    enum: Object.keys(AUDIT_AREAS),
    description:
      'Only this area (a group of audit entities, see audit-areas.ts)',
  })
  @Optional()
  @IsIn(Object.keys(AUDIT_AREAS))
  area?: AuditArea;

  @ApiPropertyOptional({
    example: '2026-12-04T17:00:00.000Z',
    description: 'Only entries at or after this time (ISO 8601)',
  })
  @Optional()
  @IsISO8601()
  from?: string;
}

/** The user who made an audit entry. */
export class AuditActorDto {
  @ApiProperty({ example: '1' })
  id: string;

  @ApiProperty({ example: 'admin' })
  username: string;

  @ApiProperty({ example: 'Administrator' })
  fullName: string;

  @ApiProperty({ enum: Role, description: 'Their role now' })
  role: Role;
}

/** A readable name for the record an entry is about, looked up now (it may have changed since). */
export class AuditTargetDto {
  @ApiProperty({ type: String, nullable: true, example: 'FA-092923' })
  code: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'កង្ហារ' })
  name: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Baby Fan' })
  nameEn: string | null;
}

/** One row of GET /activity and GET /users/:id/activity. */
export class AuditEntryDto {
  @ApiProperty({ example: '512' })
  id: string;

  @ApiProperty({ example: '2026-12-11T07:32:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: 'CHANGE_PRICE' })
  action: string;

  @ApiProperty({
    example: 'product',
    description: 'See AUDIT_AREAS for the values',
  })
  entity: string;

  @ApiProperty({ type: String, nullable: true, example: '12' })
  entityId: string | null;

  @ApiProperty({ type: () => AuditActorDto, nullable: true })
  actor: AuditActorDto | null;

  @ApiProperty({
    type: () => AuditTargetDto,
    nullable: true,
    description:
      'Null when the record has no name (e.g. a sign-in) or no longer exists',
  })
  target: AuditTargetDto | null;

  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'The record before the change; secret-looking keys removed',
  })
  before: Record<string, unknown> | null;

  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'The record after the change; secret-looking keys removed',
  })
  after: Record<string, unknown> | null;
}
