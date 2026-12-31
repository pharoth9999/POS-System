import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * transfer_status gets RECEIVED_OVER: more arrived than was sent. `ADD VALUE` is enough here
 * because nothing in this migration uses the new value.
 */
export class TransferReceivedOver1798500000000 implements MigrationInterface {
  name = 'TransferReceivedOver1798500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."transfer_status" ADD VALUE 'RECEIVED_OVER' AFTER 'RECEIVED_SHORT'`,
    );
  }

  /** Postgres can't drop an enum value, so the type is re-created. Over transfers become RECEIVED. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    // The CHECKs compare status with the old type, so they are dropped and added again.
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "CHK_transfers_sent_at_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "CHK_transfers_cancelled_at_status"`,
    );
    await queryRunner.query(
      `UPDATE "transfers" SET "status" = 'RECEIVED' WHERE "status" = 'RECEIVED_OVER'`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."transfer_status_old" AS ENUM('REQUESTED', 'IN_TRANSIT', 'RECEIVED', 'RECEIVED_SHORT', 'CANCELLED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" TYPE "public"."transfer_status_old" USING "status"::"text"::"public"."transfer_status_old"`,
    );
    await queryRunner.query(`DROP TYPE "public"."transfer_status"`);
    await queryRunner.query(
      `ALTER TYPE "public"."transfer_status_old" RENAME TO "transfer_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" SET DEFAULT 'IN_TRANSIT'`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "CHK_transfers_sent_at_status" CHECK (("sent_at" IS NULL) = ("status" IN ('REQUESTED', 'CANCELLED')))`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "CHK_transfers_cancelled_at_status" CHECK (("cancelled_at" IS NOT NULL) = ("status" = 'CANCELLED'))`,
    );
  }
}
