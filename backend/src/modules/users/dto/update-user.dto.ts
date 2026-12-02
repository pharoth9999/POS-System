import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { Role } from '../../../common/enums/role.enum.js';

/**
 * Every field may be left out, none may be null. Password and active status
 * have separate endpoints. Username is immutable.
 */
export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Sok Dara' })
  @Optional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ enum: Role })
  @Optional()
  @IsEnum(Role)
  role?: Role;

}
