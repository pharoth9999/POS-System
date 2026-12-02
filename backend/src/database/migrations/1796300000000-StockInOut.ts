import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Stock in/out (2026-12-02). Both changes differ from the original DBML, agreed with the project owner:
 * - locations.is_active: inactive locations take no stock in or out.
 * - stock_movements.reason (enum stock_out_reason): why stock was written off. Set on STOCK_OUT only.
 *   The CHECK assumes no STOCK_OUT rows exist yet, which holds because this migration ships with the first stock out.
 */

export class StockInOut1796300000000 implements MigrationInterface {
  name = 'StockInOut1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "locations" ADD "is_active" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."stock_out_reason" AS ENUM('DAMAGED', 'LOST', 'OTHER')`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD "reason" "public"."stock_out_reason"`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" ADD CONSTRAINT "CHK_stock_movements_reason_only_stock_out" CHECK (("type" = 'STOCK_OUT') = ("reason" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP CONSTRAINT "CHK_stock_movements_reason_only_stock_out"`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_movements" DROP COLUMN "reason"`,
    );
    await queryRunner.query(`DROP TYPE "public"."stock_out_reason"`);
    await queryRunner.query(`ALTER TABLE "locations" DROP COLUMN "is_active"`);
  }
}
