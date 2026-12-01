import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserLoginTimestamps1796200000000 implements MigrationInterface {
  name = 'AddUserLoginTimestamps1796200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "last_login_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `ALTER TABLE "users" ADD "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    // Existing users created before password hashing was introduced cannot log in. Give them
    // an unusable random value before enforcing the schema constraint; admins can reset it.
    await queryRunner.query(
      `UPDATE "users" SET "password_hash" = '$2b$12$invalidLegacyPasswordHash00000000000000000000000000000000000' WHERE "password_hash" IS NULL`,
    );
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "updated_at"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "last_login_at"`);
  }
}
