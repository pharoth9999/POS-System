import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import {
  IsDecimalString,
  IsQuantity,
} from '../../../common/validators/decimal-string.validator.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import {
  ShortageReason,
  ShortageResolution,
} from '../entities/transfer-line.entity.js';
import { TransferStatus } from '../entities/transfer.entity.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class TransferLineInputDto {
  @ApiProperty({ example: '1' })
  @IsId()
  productId: string;

  @ApiProperty({
    example: '30',
    description:
      "Decimal string > 0, at most the sender's available stock (on hand − held), in the product's smallest unit: mini units when it has one (5 cases of 24 = 120)",
  })
  @IsQuantity()
  quantity: string;
}

/** Body of a request (POST /transfers/requests) and of a direct send (POST /transfers). */
export class CreateTransferDto {
  @ApiProperty({ example: '1', description: 'Sender: WH_A or WH_B' })
  @IsId()
  fromLocationId: string;

  @ApiProperty({
    example: '2',
    description: 'Receiver: WH_B (from WH_A) or SHOP_C (from WH_B)',
  })
  @IsId()
  toLocationId: string;

  @ApiPropertyOptional({ example: 'Weekly refill' })
  @Optional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note?: string;

  @ApiProperty({ type: [TransferLineInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => TransferLineInputDto)
  lines: TransferLineInputDto[];
}

export class ReceiveLineDto {
  @ApiProperty({ example: '1' })
  @IsId()
  productId: string;

  @ApiProperty({
    example: '27',
    description:
      'Arrived in good condition. Decimal string >= 0. Less than qtySent is a shortage; more also takes the extra from the sender (409 if it is not available there).',
  })
  @IsDecimalString({ integerDigits: 9, scale: 3, positive: false })
  qtyReceived: string;

  @ApiPropertyOptional({
    enum: ShortageReason,
    description: 'Required when the line is short; not allowed otherwise',
  })
  @Optional()
  @IsEnum(ShortageReason)
  reason?: ShortageReason;

  @ApiPropertyOptional({
    example: 'Box crushed in transport, 3 bottles broken',
    description:
      'Required for OTHER, optional for the other reasons',
  })
  @Optional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  receiveNote?: string;
}

export class ReceiveTransferDto {
  @ApiProperty({
    type: [ReceiveLineDto],
    description: 'Every line of the transfer, once',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ReceiveLineDto)
  lines: ReceiveLineDto[];
}

export const RESOLUTIONS = [
  ShortageResolution.LOSS,
  ShortageResolution.RETURNED,
] as const;

export class ResolveShortageDto {
  @ApiProperty({
    enum: RESOLUTIONS,
    description:
      'LOSS writes the shortage off; RETURNED puts it back at the sender',
  })
  @IsIn(RESOLUTIONS)
  resolution: (typeof RESOLUTIONS)[number];
}

export class TransferListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TransferStatus })
  @Optional()
  @IsEnum(TransferStatus)
  status?: TransferStatus;

  @ApiPropertyOptional({ example: '1' })
  @Optional()
  @IsId()
  fromLocationId?: string;

  @ApiPropertyOptional({ example: '2' })
  @Optional()
  @IsId()
  toLocationId?: string;
}
