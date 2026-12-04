import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CategoryUnitCatalog1796500000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`ALTER TABLE categories
      ADD created_at timestamptz NOT NULL DEFAULT now(),
      ADD updated_at timestamptz NOT NULL DEFAULT now(),
      ADD CONSTRAINT "UQ_categories_name_en" UNIQUE (name_en)`);
    await db.query(`ALTER TABLE units
      ADD abbreviation varchar(16),
      ADD is_active boolean NOT NULL DEFAULT true,
      ADD CONSTRAINT "UQ_units_name_en" UNIQUE (name_en)`);
    // Preserve existing unit IDs while filling abbreviations for the original seed rows.
    await db.query(`UPDATE units AS u SET abbreviation = seed.abbreviation
      FROM (VALUES ('ដុំ', 'pc'), ('ប្រអប់', 'box'), ('កេស', 'cs'),
                   ('គីឡូក្រាម', 'kg'), ('លីត្រ', 'L')) AS seed(name_km, abbreviation)
      WHERE u.name_km = seed.name_km`);
  }

  async down(db: QueryRunner) {
    await db.query(
      `ALTER TABLE units DROP CONSTRAINT "UQ_units_name_en", DROP is_active, DROP abbreviation`,
    );
    await db.query(
      `ALTER TABLE categories DROP CONSTRAINT "UQ_categories_name_en", DROP updated_at, DROP created_at`,
    );
  }
}
