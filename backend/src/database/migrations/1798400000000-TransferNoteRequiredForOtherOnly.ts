import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A short transfer line needs a note only when the reason is OTHER (no longer for DAMAGED). */
export class TransferNoteRequiredForOtherOnly1798400000000 implements MigrationInterface {
  name = 'TransferNoteRequiredForOtherOnly1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP CONSTRAINT "CHK_transfer_lines_note_when_damaged_or_other"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD CONSTRAINT "CHK_transfer_lines_note_when_other" CHECK ("reason" IS NULL OR "reason" <> 'OTHER' OR length(trim("receive_note")) > 0)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" DROP CONSTRAINT "CHK_transfer_lines_note_when_other"`,
    );
    // NOT VALID: DAMAGED lines saved without a note since then stay as they are.
    await queryRunner.query(
      `ALTER TABLE "transfer_lines" ADD CONSTRAINT "CHK_transfer_lines_note_when_damaged_or_other" CHECK ("reason" IS NULL OR "reason" NOT IN ('DAMAGED', 'OTHER') OR length(trim("receive_note")) > 0) NOT VALID`,
    );
  }
}
