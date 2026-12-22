import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Optional free-form notes on products. */
export class ProductNote1798300000000 implements MigrationInterface {
  name = 'ProductNote1798300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" ADD "note" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "note"`);
  }
}
