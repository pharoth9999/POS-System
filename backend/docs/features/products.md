# Products
**Date:** 2026-12-04 (images 2026-12-02) · **Author:** POS team (with Claude)

## What it does
The admin keeps the product catalog: code or barcode, Khmer and English names, category, unit, buy and sell price.
The admin can also upload one photo per product.
Anyone logged in, including the cashier at the POS, can list, search and open products.
- **Search:** Khmer name, English name or code, with an exact barcode match listed first.
- **Deactivate, or delete only if unused:** a deactivated product disappears from the POS, but old sales, stock history and reports still point at it. A product nothing uses (e.g. added by mistake) can be deleted for good (2026-12-08, see below).
- **History:** every price change is kept in `product_price_history`, and every write is in `audit_log`.
- **Import:** the client's existing list can be loaded from a CSV file, optionally with photos.
- **Export:** the admin can download the (filtered) list as CSV or Excel. The columns match the import.

## How it works
| Endpoint | Who | Body / query | Result |
| --- | --- | --- | --- |
| `GET /api/products` | logged in | `search`, `categoryId`, `isActive`, `page`, `limit` | `200` `{ items, meta }` |
| `GET /api/products/export` | ADMIN | `format=csv\|xlsx`, plus `search`, `categoryId`, `isActive` | `200` file download |
| `GET /api/products/:id` | logged in | | `200` product |
| `POST /api/products` | ADMIN | `code`, `nameKm`, `nameEn?`, `categoryId`, `unitId`, `buyPrice`, `sellPrice` | `201` product |
| `PATCH /api/products/:id` | ADMIN | any of the same fields, at least one | `200` product |
| `PATCH /api/products/:id/active` | ADMIN | `{ "isActive": false }` | `200` product |
| `POST /api/products/:id/image` | ADMIN | `multipart/form-data`, field `file` | `200` product |
| `DELETE /api/products/:id/image` | ADMIN | | `200` product, both URLs `null` |

Every route returns the same product shape (`ProductResponseDto`): the columns, plus `category`, `unit`, `imageUrl` and `thumbnailUrl`.
`imageKey` is never sent. Products inside `GET /api/stock` rows carry the image URLs too.

**Fields and rules** (`dto/product.dto.ts`)
- `code`: 1–50 characters, trimmed, unique (`UQ_products_code`). Code or barcode.
- `nameKm` (required) / `nameEn` (optional): up to 200 characters, trimmed. `null` is rejected; leave the field out instead.
- `categoryId`, `unitId`: id strings. They must point at an **active** category and unit, otherwise 400.
- `buyPrice`, `sellPrice`: USD as strings, `>= 0`, at most 2 decimals and 10 digits before the point (`@IsMoneyAmount()`). JSON numbers are rejected.
  This follows the project money rule: no floats anywhere.
- There's no stock or low-stock field on a product. Stock lives in `stock_levels` per location, and the low-stock threshold is one global setting (see `decisions.md`).
  The products page lists products with their stock at one location through `GET /stock/products` (see `stock.md`), which reuses `ProductsService.listQuery()`.

**Files**
- `products.controller.ts`, `products.service.ts`: the routes above. `ProductsService` also exports `findForStockChange()`, `withImageUrls()` and `listQuery()` (the list filters and order) for other modules.
- `dto/product.dto.ts`: `CreateProductDto`, `UpdateProductDto`, `ProductListQueryDto`. `dto/product-response.dto.ts`: `ProductResponseDto`.
- `product-image.ts`: image checks and the sharp conversion. `modules/storage/`: the S3 client.
- `common/catalog.service.ts`: `assertActive()`, used to check the category and unit.
- `product-export.ts`: builds the export file. `common/csv.ts` (`parseCsv`, `toCsv`) and `common/xlsx.ts` (`toXlsx`): the file formats.
- `src/database/seeds/import-products.ts`: the CSV import. `db/products.sample.csv`: an example file.

**Create:** one transaction:
1. Category and unit are active.
2. Insert the product.
3. Insert the first `product_price_history` row.
4. Audit `CREATE`.

A duplicate code becomes 409 `Product code X already exists`.

**Edit:**
1. Lock the row (`FOR UPDATE`).
2. Compare every sent field with the current value. Prices are compared as decimals, so `"2.5"` equals `"2.50"`.
3. Only changed fields are written:
   - Changed name, code, category or unit: audit `UPDATE` with `before` and `after` of only those fields.
   - Changed price: a new `product_price_history` row with both current prices, and audit `CHANGE_PRICE`.
   - Nothing changed: nothing is written, and the product is returned as it is.

**Deactivate or reactivate:** lock, update `is_active`, audit `DEACTIVATE` / `ACTIVATE`. Sending the current status writes nothing.

**Delete (`DELETE /products/:id`, ADMIN, 204):** for a product nothing uses. In one transaction:
1. `SELECT … FROM products WHERE id = $1 FOR UPDATE` (404 if unknown). FOR UPDATE, not FOR NO KEY UPDATE: a sale, purchase, transfer or stock change that references the product takes a `KEY SHARE` lock for its foreign-key check, which conflicts with FOR UPDATE. So such a write waits for us and then fails on the missing row, instead of slipping in between our count and our delete.
2. `productUsage()` (`product-usage.ts`) counts, for the product:
   - sales (`COUNT(DISTINCT sale_id)` over `sale_items`);
   - purchases (`purchase_lines`);
   - transfers (`transfer_lines`);
   - stock movements (adjustments included);
   - `stock_levels` rows.

   Any count above 0 → 409 `This product has 37 sales and stock history. Mark it inactive instead.` (`inUseMessage()`).
3. Delete its own rows: `low_stock_alerts`, `product_price_history`, then the product. Audit `DELETE` with the product's fields in `before`.
4. After the commit, delete the image and thumbnail from storage (best effort, like replacing an image: a failure is logged and leaves an orphan file).

If a table added later references products and isn't counted, the delete fails with Postgres 23503 and becomes the same 409 ("still in use"), never a 500.
The products page gets the same counts per row (`usage` on `GET /stock/products`), so it can disable Delete and say why before anyone clicks.
The DBML has no variant, barcode or unit-conversion tables (a product has one `code`), so there's nothing else to delete.

**Images:** a JPEG, PNG or WebP up to 2 MB becomes two WebP files: a main image fitted inside 1024 px (quality 80) and a thumbnail inside 256 px (quality 70), stored under `products/{id}/{uuid}.webp` and `…-thumb.webp`.
1. 404 if the product doesn't exist.
2. Check the file: 400 if there's no `file`, 415 if the declared type isn't JPEG/PNG/WebP, or if sharp reads the bytes as anything else (a renamed GIF or a text file).
3. Convert: rotate upright from EXIF, resize without enlarging, encode WebP. EXIF data (GPS, camera) is not copied.
4. Upload both files under a **new** uuid key.
5. One transaction: lock the product row, set `image_key`, audit `SET_IMAGE` with the old and new key.
6. After the commit, delete the old files, if there were any.

Remove: one transaction (lock, `image_key = NULL`, audit `REMOVE_IMAGE`), then delete the files. A product with no image comes back unchanged, without an audit row.
The same code stores files in MinIO locally and in Cloudflare R2 in production (`infra/README.md`).

**CSV import:** `npm run import:products -- <file.csv> [--dry-run]`. Columns: `code,name_km,name_en,category,unit,buy_price,sell_price,image`.
- Category and unit are given by name; a unit can also be given by its abbreviation.
- `image` is a path relative to the CSV file.
- Every row is checked first with the same `CreateProductDto` rules. If anything is wrong, every problem is listed with its line number, and nothing is written.
- Products are then created through `ProductsService.create()` and `setImage()`, so they get the same price history, audit rows (with `user_id` null) and image conversion as the API.
- Codes that already exist are skipped, never overwritten, so a run can be repeated. Details are in `db/README.md`.

**Export:** `GET /api/products/export?format=xlsx` (or `csv`) with the same filters as the list, and no paging: every matching product, in list order.
- The file is an attachment named `products-YYYY-MM-DD.csv` / `.xlsx`, dated in Phnom Penh time.
- Columns: `code, name_km, name_en, category, unit, buy_price, sell_price, is_active, image_url`.
  The first seven are the import columns, and category and unit are given by Khmer name. A CSV export can therefore be imported into another database as it is, because the import ignores `is_active` and `image_url`.
- **CSV:** UTF-8 with a BOM (without it, Excel shows Khmer as garbage), `\r\n`, and RFC 4180 quoting.
  Text starting with `=`, `+`, `-` or `@` gets a leading `'`, so a product named `=HYPERLINK(...)` can't run as a formula when someone opens the file. The import removes that `'` again.
- **Excel:** one sheet with a bold, frozen header row and column widths.
  Prices are real number cells shown as `0.00`, so they can be summed. The decimal string from Postgres goes into the XML as it is, without passing through a JS number.
  Text cells are never run as formulas in .xlsx, so they need no `'`.
- Who: ADMIN, because the file is for back-office work. The cashier can still see prices in the POS through `GET /products`.

## Behind the scenes
- **Request path:** cookie parser → `JwtAuthGuard` (401) → `RolesGuard` (403 when a write isn't from an ADMIN) → `ValidationPipe` (400) → `ParseIdPipe` → `ProductsController` → `ProductsService` → Postgres (and S3 for images) → `ClassSerializerInterceptor` (drops `imageKey`).
- **`isActive` in the query:** the global pipe's implicit conversion would turn the string `"false"` into `true`. `ProductListQueryDto` maps `"true"` / `"false"` itself and rejects anything else.
- **Search SQL**, from the TypeORM log (`?search=ក្រូច&isActive=true`):
  ```sql
  SELECT "p".*, "category".*, "unit".*, ("p"."code" = $1) AS "exact_code"
  FROM "products" "p"
  INNER JOIN "categories" "category" ON "category"."id" = "p"."category_id"
  INNER JOIN "units" "unit" ON "unit"."id" = "p"."unit_id"
  WHERE ("p"."name_km" ILIKE $2 OR "p"."name_en" ILIKE $2 OR "p"."code" ILIKE $2) AND "p"."is_active" = $3
  ORDER BY "exact_code" DESC, "p"."name_km" ASC, "p"."id" ASC
  LIMIT 20 OFFSET 0                       -- $1 = 'ក្រូច', $2 = '%ក្រូច%', $3 = true
  SELECT COUNT(DISTINCT("p"."id")) AS "cnt" FROM ... same joins and WHERE
  ```
  - `%`, `_` and `\` in the search text are escaped, so `50%` finds "50%" and not everything.
  - `OFFSET/LIMIT` instead of TypeORM's `skip/take`: both joins are many-to-one, so each product is one row, and TypeORM doesn't need its two-query "distinct ids" pagination.
- **Is it fast with 1,000+ products?** Measured on Postgres 17 with 2,000 products: a Khmer search, sorted and paged, runs in about **1.5 ms**.
  - The planner picks a sequential scan, which is cheaper than an index at this size.
  - `name_km` and `name_en` have pg_trgm GIN indexes (migration `Init`), and `show_trgm('ទឹកក្រូច')` shows pg_trgm builds trigrams for Khmer.
  - Because `code` has no trigram index, the `OR` can't use them yet. See Limits.
- **Thumbnails load fast:** about 256 px WebP files, served straight from MinIO or R2 with `Cache-Control: public, max-age=31536000, immutable`.
  That header is safe because a key never gets new content: a replaced image gets a new key. The browser and the CDN cache each thumbnail once.
- **Why `FOR UPDATE` on edits:**
  - Two admins changing the same product's price at once are run one after the other. Each history row then holds the prices that were really in effect.
  - Each audit `before` is the value the other edit left.
  - For images, the second upload reads the first one's key as its "old" key, so no file is orphaned.
- **Why the image order:** the database never points at a file that doesn't exist.
  - New files are uploaded before the row changes; if the transaction fails, they're deleted again.
  - Old files are deleted after the commit. A failed delete is logged and leaves an orphan, and the request still succeeds.
- **Errors** (all in the usual `{ statusCode, error, message, path, timestamp }` shape):

  | Case | Status |
  | --- | --- |
  | No or expired cookie | 401 |
  | Cashier calling a write route | 403 |
  | Invalid body, id or query; empty PATCH; `isActive` sent to `PATCH /:id`; unknown or inactive category or unit; no `file` | 400 |
  | Unknown product | 404 |
  | Duplicate code (a unique-violation on `UQ_products_code`, caught in `ProductsService`) | 409 |
  | Image over 2 MB | 413 |
  | Not a real JPEG, PNG or WebP | 415 |
  | S3 unreachable or refused the upload | 503 |

```mermaid
sequenceDiagram
  participant A as Admin
  participant P as ProductsService
  participant DB as PostgreSQL
  A->>P: PATCH /products/12 { sellPrice: "2.75" }
  P->>DB: BEGIN; SELECT ... FROM products WHERE id = 12 FOR UPDATE
  P->>P: compare: sellPrice 2.00 → 2.75 changed
  P->>DB: UPDATE products SET sell_price = '2.75'
  P->>DB: INSERT product_price_history (1.00, 2.75)
  P->>DB: INSERT audit_log CHANGE_PRICE {before, after}
  P->>DB: SELECT product + category + unit; COMMIT
  P-->>A: 200 product + imageUrl, thumbnailUrl
```

## Why this way
- **DBML names, not the task's:** the task said `sku`, `cost_price` and a per-product `low_stock_threshold`. The DBML has `code`, `buy_price` and one global threshold in `settings`, and the DBML is the source of truth.
  The owner chose to keep the global threshold (2026-12-04).
- **Reads for every logged-in user:** the cashier's POS needs to search products and show prices. Only writes are ADMIN-only, as the business rules say.
- **History row on create too:** `product_price_history` then answers "what was the price on date X" for every product, including before its first change.
- **Separate `UPDATE` and `CHANGE_PRICE` audit rows:** price changes are what the owner reviews most. They can be filtered by action without reading every edit.
- **Writes only what changed:** re-saving a form with the same values doesn't fill the history and audit log with no-op rows.
- **Category and unit must be active:** a deactivated category shouldn't get new products. Existing products keep theirs.
- **Images re-encoded with sharp:** it proves the file is an image, strips private EXIF data and gives the POS small, predictable files.
  `limitInputPixels` (40 MP) stops a small file that decodes to a huge bitmap.
- **The key in the database, not the URL:** if the domain changes (r2.dev to a custom domain), only `S3_PUBLIC_URL` changes.
- **Own .xlsx writer instead of `exceljs`:** see `decisions.md` (2026-12-04). The output was checked with openpyxl: values, types, the number format and the frozen header all read correctly, with no warnings.
- **The import script uses `ProductsService`** (through `NestFactory.createApplicationContext`) instead of SQL inserts, so imported products follow exactly the same rules, history and audit as products made in the app.

## Trade-offs
- **Search by `ILIKE '%term%'` vs. full-text search:** Postgres full-text search has no Khmer dictionary, and Khmer text has no spaces between words. A substring match works for any script and for partial barcodes.
  Results are sorted by name, not by relevance (`similarity()`), which is fine for a catalog of this size.
- **Export built in memory vs. streamed:** the whole file is built, then sent. About 1 KB per 10 products, so even 50,000 products is a few MB. Streaming would only matter far beyond that.
- **A CSV parser in 40 lines vs. a library:** the import needs RFC 4180 quoting and the Excel BOM, nothing more. It has its own unit test.
- **Import skips existing codes instead of updating them:** re-running is safe, but correcting prices needs the app (or a later "update" mode), so the price history and audit stay meaningful.
- **Upload through the backend vs. presigned direct upload:** a presigned URL would skip the backend, but then nothing could check or resize the file before it lands in the bucket.
- **Public bucket vs. signed read URLs:** product photos aren't secret, and public URLs can be cached by the CDN and the browser.

## Limits
- **Usage counts scan `purchase_lines`, `transfer_lines` and `stock_levels`:** no index there starts with `product_id`. It's fine at this shop's size; an index would need a DBML change.
- **The audit log keeps a deleted product's id and fields;** `audit_log` has no foreign key, so it isn't blocked.
- `code` has no pg_trgm index, so a search that also matches codes scans the table. That's about 1.5 ms at 2,000 products.
  Past ~50,000 products, add a trigram index on `code` (a schema change: update the DBML first).
- No relevance ranking: an exact code match comes first, everything else is by Khmer name.
- One image per product. Animated WebP/PNG keeps only the first frame. Orphan files from failed deletes aren't cleaned up automatically.
- The CSV import doesn't create categories or units, and doesn't update existing products.
- The export has no images inside the file, only their URLs, and no stock quantities (those are per location, in `GET /stock`). The column names are English.
- Error messages are English.

## How to test
- **Start the services:** `npm run db:up` (Postgres and MinIO). `backend/.env` needs the `S3_*` values from `.env.example`.
- **Automated:**
  - `npm test`: `product-image.spec.ts`, `storage.service.spec.ts`, `common/csv.spec.ts` (parse, write, formula guard round-trip), `common/xlsx.spec.ts` (zip parts, cells, escaping).
  - `npm run test:e2e`:
    - `test/products.e2e-spec.ts`:
      - Access: 401 without login; a cashier can read but gets 403 on create, edit, status and image upload.
      - Validation: number, negative, 3-decimal or oversized prices; empty or long code; unknown field; null name; inactive or unknown category or unit.
      - Duplicate code: 409 on create and edit.
      - History and audit: the first price-history row; `CHANGE_PRICE` vs `UPDATE`; no rows for unchanged values.
      - Deactivate and reactivate, with the `isActive` filter.
      - Delete: an unused product goes with its price history, low-stock alerts and an audit row (then 404); one with stock history (an adjustment) or a sale gets 409 with the message and nothing changes; cashier 403.
    - `src/modules/products/product-usage.spec.ts`: the 409 message for each kind of use.
      - Search: Khmer, English case-insensitive, exact code first, `%` and `_` as literal characters.
      - Paging, relations and image URLs in the list.
      - Export: ADMIN only, `format` required, filters applied, CSV header, BOM and formula guard, xlsx content type and zip signature.
    - `test/product-image.e2e-spec.ts` (real MinIO): wrong type (415), over 2 MB (413), missing file, upload returns working URLs, replace deletes old files, URLs in `GET /stock`, delete, and deleting the product removes both files.
  - CI runs both against Postgres and MinIO (`.github/workflows/ci.yml`).
- **Import:** `npm run import:products -- db/products.sample.csv --dry-run` checks the sample. Without `--dry-run`, it creates the 5 sample products.
- **Export by hand:** log in to Swagger, `GET /api/products/export` → `format=xlsx` → **Download file**, and open it in Excel, Numbers or LibreOffice.
- **Swagger** (`/api/docs`): log in, then try `POST /api/products`, `GET /api/products?search=...`, and `POST /api/products/{id}/image` → **Try it out** → choose a file.
  The MinIO console at http://localhost:9001 shows the files under `pos-products/products/<id>/`.
