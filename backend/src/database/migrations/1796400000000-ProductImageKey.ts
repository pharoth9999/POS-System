import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * products.image_key: storage key of the product image (S3: MinIO locally, R2 in production).
 * Nullable, no default: existing products have no image. Also in database/pos-schema.dbml.
 */
export class ProductImageKey1796400000000 implements MigrationInterface {
  name = 'ProductImageKey1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD "image_key" character varying(255)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "image_key"`);
  }
}
