import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CatalogText } from '../../../common/decorators/catalog-text.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';

export class CreateMemberDto {
  @ApiProperty({ maxLength: 150, example: 'Sok Dara' })
  @CatalogText(150)
  name: string;

  @ApiPropertyOptional({
    maxLength: 30,
    example: '012345678',
    description: 'Optional unique phone number',
  })
  @Optional()
  @CatalogText(30)
  phone?: string;
}

/** Every field is optional, but at least one must be sent. */
export class UpdateMemberDto {
  @ApiPropertyOptional({ maxLength: 150, example: 'Sok Dara' })
  @Optional()
  @CatalogText(150)
  name?: string;

  @ApiPropertyOptional({ maxLength: 30, example: '012345678' })
  @Optional()
  @CatalogText(30)
  phone?: string;
}
