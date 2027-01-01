# Database: migrate, revert, seed

PostgreSQL 17 with TypeORM. The schema follows [`database/pos-schema.dbml`](../../database/pos-schema.dbml): 24 tables, 14 enum types.
Every migration after `Init` updates the DBML in the same commit, with a note naming the migration.
`synchronize` is off, so the schema changes only through migrations.

| What | Where |
| --- | --- |
| Entities (one per table) | `src/modules/<module>/entities/*.entity.ts` |
| Migrations | `src/database/migrations/` |
| Seed | `src/database/seeds/seed.ts` |
| DataSource for the CLI and seed | `src/database/data-source.ts` (shares `typeorm.options.ts` with the app) |

All commands run from `backend/`. Each one runs `npm run build` first, because the CLI loads the compiled files in `dist/`.

## Connecting

Set **either** `DATABASE_URL` **or** the `DB_*` parts in `backend/.env`. If both are set, `DATABASE_URL` is used.

```env
DATABASE_URL=postgres://pos:pos_password@localhost:5433/pos
# or
DB_HOST=localhost
DB_PORT=5433
DB_USER=pos
DB_PASS=pos_password
DB_NAME=pos
```

`infra/docker-compose.yml` always uses the `DB_*` values to create the container, so keep them even if you use `DATABASE_URL`.
To start the local database, run `npm run db:up` (Postgres on 127.0.0.1:5433).

## Migrate

```bash
npm run migration:run     # apply every pending migration, each one in a transaction
npm run migration:show    # [X] = applied, [ ] = pending
```

## Revert

```bash
npm run migration:revert  # undo the LAST applied migration only
```

Run it once per migration you want to undo. Right now there is a single `Init` migration, so one revert empties the schema.
Only TypeORM's own `migrations` and `typeorm_metadata` tables are left.
Reverting drops tables, so **it deletes their data**. Don't revert on a database whose data you need.

## Seed

```bash
npm run seed
```

The seed needs `ADMIN_PASSWORD` (8 characters minimum) in `.env`. `ADMIN_USERNAME` is optional and defaults to `admin`.
Set `SEED_CASHIER_PASSWORD` (8 characters minimum) to also create a local test cashier; `SEED_CASHIER_USERNAME` defaults to `cashier`.
It creates:

- locations `WH_A` Warehouse A, `WH_B` Warehouse B, `SHOP_C` Shop C (the only one with `can_sell`), and the virtual `IN_TRANSIT`
- member levels Silver / Gold / Diamond and four sample members, including a test debt member with sample purchases and repayments
- the admin user and, when configured, a test cashier
- 5 units and 5 categories (Khmer names plus English)
- five sample products and opening stock at `WH_A` and `SHOP_C`
- one USD → KHR exchange rate of 4100, created by the admin

The seed is idempotent: it adds missing rows and never overwrites existing ones, so it's safe to run again.
Product creations include their initial price-history and audit rows. Stock quantities are added through matching append-only stock movements, and are only added once. The exchange rate is only added if no USD/KHR rate exists yet, because that table is append-only.

## Import products from CSV

```bash
npm run import:products -- ./products.csv --dry-run   # check only
npm run import:products -- ./products.csv             # import
```

The file is UTF-8 with a header row (in Excel: **Save as → CSV UTF-8**, which keeps the Khmer text). Example: [`products.sample.csv`](products.sample.csv).

| Column | Required | Example |
| --- | --- | --- |
| `code` | yes | `8851234500017` (code or barcode, unique) |
| `name_km` | yes | `ឆ្នាំងបាយ Sharp 1.8L` |
| `name_en` | no | `Sharp rice cooker 1.8L` |
| `category` | yes | an active category's Khmer or English name: `Rice cookers` or `ឆ្នាំងបាយ` |
| `unit` | yes | an active unit's Khmer name, English name or abbreviation: `Piece`, `ដុំ` or `pc` |
| `buy_price`, `sell_price` | yes | USD, `>= 0`, max 2 decimals: `18.50` |
| `image` | no | a JPEG/PNG/WebP path relative to the CSV file, max 2 MB: `images/8851234500017.jpg` |
| `mini_unit`, `mini_per_unit`, `mini_sell_price` | no (all three or none) | the smaller unit it is also sold by, how many per `unit`, and its USD price: `Can`, `24`, `0.50` |

- Every row is checked first. If any row is wrong, all problems are listed with their line numbers and **nothing** is written.
- Products are created through `ProductsService`: same rules, price history and audit rows (user empty) as the app, and images are converted and uploaded like `POST /products/:id/image`. Images need MinIO or R2 running.
- A code that already exists is skipped, never overwritten. Running the file again is safe: it creates only what's missing, and adds an image to a skipped product that has none yet.
- Missing categories or units must be added in the app first.
- A CSV from `GET /api/products/export?format=csv` can be imported as it is: the extra `is_active` and `image_url` columns are ignored, and the `'` the export puts in front of formula-like text is removed. Images aren't copied, because the export has URLs, not files.

To wipe the local database and rebuild it, run `npm run db:reset`. It asks you to type the database name, then drops the schema and runs the migrations and the seed.

## Changing the schema

1. Update `database/pos-schema.dbml` first. It is the source of truth.
2. Change the entities to match it.
3. Run `npm run migration:generate -- src/database/migrations/<Name>` and **read the SQL**.
4. Check that `npm run migration:run`, `npm run migration:revert` and `npm run migration:run` again all work.
   Then run `npm run migration:check`, which must say "No changes in database schema were found". CI runs it too.

TypeORM gets a few things wrong, so check the generated SQL for these:

- **Shared enums** (`currency_code`, `payment_method`) get one `CREATE TYPE` per table, and the second one fails.
  Keep one `CREATE TYPE` before the first table that uses it, and one `DROP TYPE` after the last table is dropped.
- **Generated columns** (`transfer_lines.qty_short`) write a `typeorm_metadata` row with the database name baked in.
  Use `current_database()` instead, as `Init` does, or `migration:check` fails in CI (database `pos_ci`).

## What the generator doesn't produce (hand-written in `Init`)

| Rule (from the DBML) | How it's enforced |
| --- | --- |
| `pg_trgm` GIN indexes on `products.name_km`, `products.name_en`, `members.name` | `CREATE EXTENSION pg_trgm` and `USING gin (... gin_trgm_ops)`. The entities declare them `@Index({ synchronize: false })` so the schema diff ignores them. |
| `sales.receipt_no` comes from a DB sequence | the `receipt_no_seq` sequence. The sales service formats `nextval('receipt_no_seq')`. |
| `exchange_rates`, `stock_movements` and `audit_log` are append-only | `BEFORE UPDATE OR DELETE` triggers that call `forbid_update_delete()`, which raises `restrict_violation` |

## CHECK constraints (from the DBML notes, declared with `@Check`)

| Constraint | Rule |
| --- | --- |
| `CHK_exchange_rates_rate_positive` | `rate > 0` |
| `CHK_stock_levels_quantity_non_negative` | `quantity >= 0` |
| `CHK_transfers_different_locations` | `from_location_id <> to_location_id` |
| `CHK_transfer_lines_qty_sent_positive` | `qty_sent > 0` |
| `CHK_transfer_lines_qty_received_non_negative` | `qty_received >= 0` |
| `CHK_transfer_lines_reason_when_short` | `reason` is required when `qty_short > 0` |
| `CHK_sales_credit_needs_member` | `credit_amount = 0 OR member_id IS NOT NULL` (walk-in customers can't buy on credit) |
| `CHK_stock_movements_reason_only_stock_out` | `(type = 'STOCK_OUT') = (reason IS NOT NULL)`: a stock out always has a reason, and nothing else has one |

Some rules in the notes can't be a CHECK, so the services must enforce them:

- `sales.location_id` must have `can_sell = true`. This involves another table.
- Products and suppliers are deactivated, never deleted.
- `stock_levels` must equal `SUM(stock_movements.qty_change)`, and the member caches must be updated in the same transaction as the sale.

## Decimals

Every `decimal` column is typed `string` in TypeScript and comes back exactly as Postgres returns it (`"12.50"`), so there is no float rounding.

- Money uses `@MoneyColumn()`: `decimal(12,2)`, or `{ precision: 14 }` for amounts in the payment currency.
- Quantities use `@QuantityColumn()`: `decimal(12,3)`.
- Rates use `@RateColumn()`: `decimal(12,4)`.
- `sales.total_khr` uses `@DecimalColumn(14, 0)`.

`bigserial` ids and `bigint` foreign keys are also strings, because they don't fit safely in a JS number.
Validate them in routes with `ParseIdPipe`.
