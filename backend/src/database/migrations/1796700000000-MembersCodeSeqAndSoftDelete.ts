import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Members feature (2026-12-08):
 * - member_code_seq: sequence for auto-generating member codes (MBR-00001).
 * - members.deleted_at: soft delete timestamp (allowed only when debt_balance = 0).
 */
export class MembersCodeSeqAndSoftDelete1796700000000 implements MigrationInterface {
  name = 'MembersCodeSeqAndSoftDelete1796700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "members" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE SEQUENCE "member_code_seq" AS bigint START WITH 1`,
    );
    await queryRunner.query(
      `SELECT setval('member_code_seq', COALESCE((SELECT MAX(substring(code from '^MBR-([0-9]+)$')::bigint) FROM "members"), 0) + 1, false)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP SEQUENCE "member_code_seq"`);
    await queryRunner.query(`ALTER TABLE "members" DROP COLUMN "deleted_at"`);
  }
}
