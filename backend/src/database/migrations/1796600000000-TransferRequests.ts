import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Transfers with requests (designed 2026-12-03, built 2026-12-04). Spec: docs/features/transfers.md.
 * - transfer_status gets REQUESTED. The type is re-created instead of `ALTER TYPE ... ADD VALUE`,
 *   because a value added that way can't be used (by the CHECKs below) in the same transaction.
 * - transfers: created_at, sent_by, cancelled_by, cancelled_at; sent_at becomes nullable (null until sent).
 * - transfer_lines: qty_requested, receive_note; qty_sent becomes nullable (null until sent).
 * No code wrote transfers before this migration, so existing rows are only backfilled for safety:
 * they were sent when created, by their creator.
 */
export class TransferRequests1796600000000 implements MigrationInterface {
  name = 'TransferRequests1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."transfer_status_new" AS ENUM('REQUESTED', 'IN_TRANSIT', 'RECEIVED', 'RECEIVED_SHORT', 'CANCELLED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" TYPE "public"."transfer_status_new" USING "status"::"text"::"public"."transfer_status_new"`,
    );
    await queryRunner.query(`DROP TYPE "public"."transfer_status"`);
    await queryRunner.query(
      `ALTER TYPE "public"."transfer_status_new" RENAME TO "transfer_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "status" SET DEFAULT 'IN_TRANSIT'`,
    );

    await queryRunner.query(
      `ALTER TABLE "transfers" ADD "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(`ALTER TABLE "transfers" ADD "sent_by" bigint`);
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD "cancelled_by" bigint`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD "cancelled_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "sent_at" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "sent_at" DROP DEFAULT`,
    );
    await queryRunner.query(
      `UPDATE "transfers" SET "created_at" = "sent_at", "sent_by" = "created_by"`,
    );

    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD "qty_requested" numeric(12,3)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD "receive_note" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ALTER COLUMN "qty_sent" DROP NOT NULL`,
    );

    await queryRunner.query(
      `CREATE INDEX "IDX_transfers_status_from_location_id" ON "transfers"  ("status", "from_location_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "CHK_transfers_cancelled_at_status" CHECK (("cancelled_at" IS NOT NULL) = ("status" = 'CANCELLED'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "CHK_transfers_sent_at_status" CHECK (("sent_at" IS NULL) = ("status" IN ('REQUESTED', 'CANCELLED')))`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD CONSTRAINT "CHK_transfer_lines_note_when_damaged_or_other" CHECK ("reason" IS NULL OR "reason" NOT IN ('DAMAGED', 'OTHER') OR length(trim("receive_note")) > 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD CONSTRAINT "CHK_transfer_lines_qty_sent_equals_requested" CHECK ("qty_requested" IS NULL OR "qty_sent" IS NULL OR "qty_sent" = "qty_requested")`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD CONSTRAINT "CHK_transfer_lines_qty_requested_positive" CHECK ("qty_requested" > 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "FK_transfers_sent_by" FOREIGN KEY ("sent_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ADD CONSTRAINT "FK_transfers_cancelled_by" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  /** Fails if REQUESTED transfers or unsent lines exist: they can't be described by the old schema. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "FK_transfers_cancelled_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "FK_transfers_sent_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP CONSTRAINT "CHK_transfer_lines_qty_requested_positive"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP CONSTRAINT "CHK_transfer_lines_qty_sent_equals_requested"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP CONSTRAINT "CHK_transfer_lines_note_when_damaged_or_other"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "CHK_transfers_sent_at_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP CONSTRAINT "CHK_transfers_cancelled_at_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_transfers_status_from_location_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ALTER COLUMN "qty_sent" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP COLUMN "receive_note"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP COLUMN "qty_requested"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "sent_at" SET DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" ALTER COLUMN "sent_at" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP COLUMN "cancelled_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfers" DROP COLUMN "cancelled_by"`,
    );
    await queryRunner.query(`ALTER TABLE "transfers" DROP COLUMN "sent_by"`);
    await queryRunner.query(`ALTER TABLE "transfers" DROP COLUMN "created_at"`);

    await queryRunner.query(
      `CREATE TYPE "public"."transfer_status_old" AS ENUM('IN_TRANSIT', 'RECEIVED', 'RECEIVED_SHORT', 'CANCELLED')`,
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
  }
}
