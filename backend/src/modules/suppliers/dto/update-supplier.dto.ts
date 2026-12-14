import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Every field may be left out, none may be null. Written out rather than
 * PartialType(CreateSupplierDto), because PartialType lets null through.
 * Suppliers are deactivated with isActive: false, never deleted.
 */
export class UpdateSupplierDto {
  @ApiPropertyOptional()
  @Optional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code?: string;

  @ApiPropertyOptional()
  @Optional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @Optional()
  // Keep the raw JSON value: implicit conversion would turn "false" into true.
  @Transform(({ obj }: { obj: { isActive: unknown } }) => obj.isActive)
  @IsBoolean()
  isActive?: boolean;
}
