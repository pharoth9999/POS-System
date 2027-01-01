import type { MigrationInterface, QueryRunner } from 'typeorm';

const LINE_TABLES = [
  'stock_movements',
  'purchase_lines',
  'transfer_lines',
  'sale_items',
] as const;

/**
 * A product's optional mini unit (a can from a case) with its own price, and on every saved
 * quantity the mini_per_unit it was counted with. Existing rows stay null = main units.
 */
export class ProductMiniUnit1798600000000 implements MigrationInterface {
  name = 'ProductMiniUnit1798600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD "mini_unit_id" bigint, ADD "mini_per_unit" integer, ADD "mini_sell_price" numeric(12,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "FK_products_mini_unit_id" FOREIGN KEY ("mini_unit_id") REFERENCES "units"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "CHK_products_mini_unit" CHECK (num_nulls("mini_unit_id", "mini_per_unit", "mini_sell_price") IN (0, 3))`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "CHK_products_mini_per_unit_min" CHECK ("mini_per_unit" >= 2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_price_history" ADD "mini_sell_price" numeric(12,2)`,
    );
    for (const table of LINE_TABLES)
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD "mini_per_unit" integer`,
      );
    await queryRunner.query(
      `ALTER TABLE "sale_items" ADD "unit_name" character varying(50)`,
    );
  }

  /** Only safe while no product has a mini unit: their stock stays counted in mini units. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sale_items" DROP COLUMN "unit_name"`);
    for (const table of [...LINE_TABLES].reverse())
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "mini_per_unit"`,
      );
    await queryRunner.query(
      `ALTER TABLE "product_price_history" DROP COLUMN "mini_sell_price"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "CHK_products_mini_per_unit_min"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "CHK_products_mini_unit"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "FK_products_mini_unit_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" DROP COLUMN "mini_sell_price", DROP COLUMN "mini_per_unit", DROP COLUMN "mini_unit_id"`,
    );
  }
}
