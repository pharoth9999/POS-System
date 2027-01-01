import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../../../common/enums/role.enum.js';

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

/** One row of GET /activity. */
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
