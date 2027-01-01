import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { AppModule } from '../../app.module.js';
import { Category } from '../../modules/categories/entities/category.entity.js';
import { CreateProductDto } from '../../modules/products/dto/product.dto.js';
import { Product } from '../../modules/products/entities/product.entity.js';
import { PRODUCT_IMAGE_MAX_BYTES } from '../../modules/products/product-image.js';
import { PRODUCT_EXPORT_COLUMNS } from '../../modules/products/product-export.js';
import { ProductsService } from '../../modules/products/products.service.js';
import { Unit } from '../../modules/units/entities/unit.entity.js';
import { fromSafeCell, parseCsv } from '../../common/csv.js';

/**
 * Imports the client's product list from a CSV file (UTF-8, header row first):
 *
 *   code,name_km,name_en,category,unit,buy_price,sell_price,image,mini_unit,mini_per_unit,mini_sell_price
 *
 * - category / unit: the Khmer or English name of an existing *active* entry (a unit may also
 *   be given by its abbreviation). Add missing ones in the app first.
 * - prices: USD, e.g. 12.50. name_en and image may be empty.
 * - mini_unit, mini_per_unit, mini_sell_price: the smaller unit it is also sold in (a can, 24 per
 *   case, its own price). Leave all three empty, or the columns out, for a product without one.
 * - image: a JPEG/PNG/WebP path relative to the CSV file, max 2 MB. It goes through the same
 *   sharp conversion and S3 upload as POST /products/:id/image.
 *
 * A CSV from GET /products/export?format=csv works as it is: `is_active` and `image_url` are
 * ignored, and the export's `'` guard in front of formula-like text is removed.
 *
 * Every row is checked first; if any row is wrong, the errors are listed and nothing is written.
 * Rows whose code already exists are skipped (never overwritten), so a run can be repeated: a
 * skipped product that has no image yet gets the row's image. Pass --dry-run to only check.
 *
 *   npm run import:products -- ./products.csv [--dry-run]
 */
const COLUMNS = [
  'code',
  'name_km',
  'name_en',
  'category',
  'unit',
  'buy_price',
  'sell_price',
  'image',
  'mini_unit',
  'mini_per_unit',
  'mini_sell_price',
] as const;
/** A file from GET /products/export can be imported as it is: its extra columns are ignored. */
const KNOWN_COLUMNS = [...COLUMNS, ...PRODUCT_EXPORT_COLUMNS];
const REQUIRED = new Set([
  'code',
  'name_km',
  'category',
  'unit',
  'buy_price',
  'sell_price',
]);
const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

interface Row {
  line: number;
  dto: CreateProductDto;
  image: string | null;
}

/** name → id lookup over Khmer name, English name (and unit abbreviation), case-insensitive. */
function lookup(entries: Array<{ id: string; names: Array<string | null> }>) {
  const map = new Map<string, string>();
  for (const { id, names } of entries)
    for (const name of names) if (name) map.set(name.trim().toLowerCase(), id);
  return (name: string) => map.get(name.trim().toLowerCase());
}

async function checkRows(
  db: DataSource,
  csvPath: string,
): Promise<{ rows: Row[]; errors: string[] }> {
  const records = parseCsv(await readFile(csvPath, 'utf8'));
  const header = (records.shift() ?? []).map((name) =>
    name.trim().toLowerCase(),
  );
  const missing = [...REQUIRED].filter((column) => !header.includes(column));
  if (missing.length)
    return { rows: [], errors: [`Header is missing: ${missing.join(', ')}`] };
  const unknown = header.filter(
    (column) => !(KNOWN_COLUMNS as readonly string[]).includes(column),
  );
  if (unknown.length)
    return { rows: [], errors: [`Unknown columns: ${unknown.join(', ')}`] };

  const categoryId = lookup(
    (await db.getRepository(Category).findBy({ isActive: true })).map((c) => ({
      id: c.id,
      names: [c.nameKm, c.nameEn],
    })),
  );
  const unitId = lookup(
    (await db.getRepository(Unit).findBy({ isActive: true })).map((u) => ({
      id: u.id,
      names: [u.nameKm, u.nameEn, u.abbreviation],
    })),
  );

  const rows: Row[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const [index, record] of records.entries()) {
    const line = index + 2; // 1-based, after the header
    const cell = (column: (typeof COLUMNS)[number]) =>
      fromSafeCell(record[header.indexOf(column)]?.trim() ?? '');
    const problems: string[] = [];

    const category = categoryId(cell('category'));
    if (!category)
      problems.push(`unknown or inactive category "${cell('category')}"`);
    const unit = unitId(cell('unit'));
    if (!unit) problems.push(`unknown or inactive unit "${cell('unit')}"`);

    const hasMini =
      cell('mini_unit') || cell('mini_per_unit') || cell('mini_sell_price');
    const miniUnit = unitId(cell('mini_unit'));
    if (hasMini && !miniUnit)
      problems.push(
        `unknown or inactive mini unit "${cell('mini_unit')}" (mini_unit, mini_per_unit and mini_sell_price go together)`,
      );
    if (miniUnit && miniUnit === unit)
      problems.push('mini_unit must be a different unit from unit');

    const dto = plainToInstance(CreateProductDto, {
      code: cell('code'),
      nameKm: cell('name_km'),
      ...(cell('name_en') ? { nameEn: cell('name_en') } : {}),
      categoryId: category ?? '1',
      unitId: unit ?? '1',
      buyPrice: cell('buy_price'),
      sellPrice: cell('sell_price'),
      ...(hasMini
        ? {
            mini: {
              unitId: miniUnit ?? '1',
              perUnit: Number(cell('mini_per_unit')),
              sellPrice: cell('mini_sell_price'),
            },
          }
        : {}),
    });
    for (const error of await validate(dto))
      problems.push(
        ...Object.values(error.constraints ?? {}),
        ...(error.children ?? []).flatMap((child) =>
          Object.values(child.constraints ?? {}).map((text) => `mini ${text}`),
        ),
      );

    const firstLine = seen.get(dto.code);
    if (firstLine)
      problems.push(`code ${dto.code} is also on line ${firstLine}`);
    else seen.set(dto.code, line);

    let image: string | null = null;
    if (cell('image')) {
      image = resolve(dirname(csvPath), cell('image'));
      if (!IMAGE_TYPES[extname(image).toLowerCase()])
        problems.push(
          `image ${cell('image')} must be .jpg, .jpeg, .png or .webp`,
        );
      else {
        const info = await stat(image).catch(() => null);
        if (!info?.isFile()) problems.push(`image ${cell('image')} not found`);
        else if (info.size > PRODUCT_IMAGE_MAX_BYTES)
          problems.push(`image ${cell('image')} is larger than 2 MB`);
      }
    }

    if (problems.length) errors.push(`Line ${line}: ${problems.join('; ')}`);
    else rows.push({ line, dto, image });
  }
  return { rows, errors };
}

async function importProducts(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const file = args.find((arg) => !arg.startsWith('--'));
  if (!file)
    throw new Error('Usage: npm run import:products -- <file.csv> [--dry-run]');
  const csvPath = resolve(file);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(DataSource);
    const products = app.get(ProductsService);

    const { rows, errors } = await checkRows(db, csvPath);
    if (errors.length) {
      console.error(
        `${errors.length} problem(s), nothing imported:\n${errors.join('\n')}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(`${rows.length} rows OK.`);
    if (dryRun) return;

    let created = 0;
    let skipped = 0;
    let images = 0;
    const failedImages: string[] = [];
    for (const { line, dto, image } of rows) {
      const existing = await db
        .getRepository(Product)
        .findOneBy({ code: dto.code });
      if (existing) skipped++;
      const product = existing ?? (await products.create(dto, null));
      if (!existing) created++;
      if (!image || existing?.imageKey) continue;
      try {
        const buffer = await readFile(image);
        await products.setImage(
          product.id,
          {
            buffer,
            mimetype: IMAGE_TYPES[extname(image).toLowerCase()]!,
            size: buffer.length,
          },
          null,
        );
        images++;
      } catch (error) {
        failedImages.push(
          `Line ${line} (${dto.code}): ${(error as Error).message}`,
        );
      }
    }

    console.log(
      `Created ${created}, skipped ${skipped} existing, ${images} images uploaded.`,
    );
    if (failedImages.length) {
      console.error(
        `${failedImages.length} image(s) failed (the products exist; fix and run again):\n${failedImages.join('\n')}`,
      );
      process.exitCode = 1;
    }
  } finally {
    await app.close();
  }
}

importProducts().catch((error: unknown) => {
  console.error(
    'Import failed:',
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
