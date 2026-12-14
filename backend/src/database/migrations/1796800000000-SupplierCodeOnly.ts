import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Suppliers keep only a code and a name (2026-12-10).
 * - Drops contact_name, phone, telegram, email, address, note (and the phone index).
 * - Adds code varchar(50) NOT NULL UNIQUE. Existing suppliers get "SUP-<id>",
 *   which the admin can rename.
 * `down` brings the columns back empty: the dropped contact details are not restored.
 */
export class SupplierCodeOnly1796800000000 implements MigrationInterface {
  name = 'SupplierCodeOnly1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_suppliers_phone"`);
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP COLUMN "contact_name", DROP COLUMN "phone", DROP COLUMN "telegram", DROP COLUMN "email", DROP COLUMN "address", DROP COLUMN "note"`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" ADD "code" character varying(50)`,
    );
    await queryRunner.query(`UPDATE "suppliers" SET "code" = 'SUP-' || "id"`);
    await queryRunner.query(
      `ALTER TABLE "suppliers" ALTER COLUMN "code" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" ADD CONSTRAINT "UQ_suppliers_code" UNIQUE ("code")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP CONSTRAINT "UQ_suppliers_code"`,
    );
    await queryRunner.query(`ALTER TABLE "suppliers" DROP COLUMN "code"`);
    await queryRunner.query(
      `ALTER TABLE "suppliers" ADD "contact_name" character varying(150), ADD "phone" character varying(30), ADD "telegram" character varying(100), ADD "email" character varying(150), ADD "address" text, ADD "note" text`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_suppliers_phone" ON "suppliers" ("phone")`,
    );
  }
}
