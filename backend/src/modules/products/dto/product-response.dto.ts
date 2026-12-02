import { ApiProperty, IntersectionType, OmitType } from '@nestjs/swagger';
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

/** A product as the API returns it: its columns plus image URLs (relations not loaded). */
export class ProductResponseDto extends IntersectionType(
  OmitType(Product, ['category', 'unit', 'imageKey'] as const),
  ProductImageUrlsDto,
) {}
