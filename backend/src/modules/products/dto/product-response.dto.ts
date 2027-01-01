import { ApiProperty, IntersectionType, OmitType } from '@nestjs/swagger';
import { Category } from '../../categories/entities/category.entity.js';
import { Unit } from '../../units/entities/unit.entity.js';
import { Product } from '../entities/product.entity.js';

/** Public image URLs, built from S3_PUBLIC_URL. Both null when the product has no image. */
export class ProductImageUrlsDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'http://localhost:9000/pos-products/products/12/3f6c2a1e.webp',
    description: 'WebP, fitted inside 1024×1024',
  })
  imageUrl: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example:
      'http://localhost:9000/pos-products/products/12/3f6c2a1e-thumb.webp',
    description: 'WebP, fitted inside 256×256',
  })
  thumbnailUrl: string | null;
}

/** A product as every /products route returns it: its columns, category, unit and image URLs. */
export class ProductResponseDto extends IntersectionType(
  OmitType(Product, ['category', 'unit', 'miniUnit', 'imageKey'] as const),
  ProductImageUrlsDto,
) {
  @ApiProperty({ type: () => Category })
  category: Category;

  @ApiProperty({ type: () => Unit })
  unit: Unit;

  @ApiProperty({ type: () => Unit, nullable: true })
  miniUnit: Unit | null;
}
