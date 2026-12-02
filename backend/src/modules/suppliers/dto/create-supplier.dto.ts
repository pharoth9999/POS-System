import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSupplierDto {
  @ApiProperty({ example: 'Angkor Beverages Co.' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ description: 'Contact person' })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  contactName?: string;

  @ApiPropertyOptional({ example: '012345678' })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ description: 'Telegram username or number' })
  @Optional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  telegram?: string;

  @ApiPropertyOptional()
  @Optional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(150)
  email?: string;

  @ApiPropertyOptional()
  @Optional()
  @IsString()
  @MaxLength(1000)
  address?: string;

  @ApiPropertyOptional()
  @Optional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
