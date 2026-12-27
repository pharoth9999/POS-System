import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds debt payment events to the asynchronous Telegram outbox. */
export class DebtPaymentTelegramOutbox1798200000000 implements MigrationInterface {
  name = 'DebtPaymentTelegramOutbox1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."outbox_kind" ADD VALUE IF NOT EXISTS 'DEBT_PAYMENT'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [rows] = (await queryRunner.query(
      `SELECT EXISTS (SELECT 1 FROM "telegram_outbox" WHERE "kind" = 'DEBT_PAYMENT') AS "exists"`,
    )) as [[{ exists: boolean }], number];
    if (rows[0]?.exists) {
      throw new Error('Cannot remove DEBT_PAYMENT while Telegram outbox rows exist');
    }
    await queryRunner.query(`ALTER TYPE "public"."outbox_kind" RENAME TO "outbox_kind_old"`);
    await queryRunner.query(
      `CREATE TYPE "public"."outbox_kind" AS ENUM('RECEIPT', 'LOW_STOCK', 'STOCK_TRANSFER')`,
    );
    await queryRunner.query(
      `ALTER TABLE "telegram_outbox" ALTER COLUMN "kind" TYPE "public"."outbox_kind" USING "kind"::text::"public"."outbox_kind"`,
    );
    await queryRunner.query(`DROP TYPE "public"."outbox_kind_old"`);
  }
}
