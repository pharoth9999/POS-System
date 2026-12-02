# Product images
**Date:** 2026-12-02 · **Author:** POS team (with Claude)

## What it does
An admin can upload a photo for a product (JPEG, PNG or WebP, up to 2 MB), replace it, or remove it.
The backend turns every photo into two WebP files: a main image (fitted inside 1024×1024) and a thumbnail (inside 256×256).
Products in API responses carry `imageUrl` and `thumbnailUrl`, which the frontend can put straight into `<img src>`.
The same code stores the files in MinIO on a laptop and in Cloudflare R2 in production.

## How it works
| Endpoint (ADMIN only) | Body | Result |
| --- | --- | --- |
| `POST /api/products/:id/image` | `multipart/form-data`, field `file` | `200` product with `imageUrl`, `thumbnailUrl` |
| `DELETE /api/products/:id/image` | | `200` product with both URLs `null` |

Products inside `GET /api/stock` rows also carry both URLs. There's no product list or CRUD API yet.

**Files**
- `src/modules/storage/`: `StorageModule` builds the `S3Client` from `S3_*` env vars. `StorageService` provides `upload(key, buffer, contentType)`, `delete(key)` and `getPublicUrl(key)`.
- `src/modules/products/product-image.ts`: checks the upload and converts it with sharp (`toProductImages`), plus `thumbnailKey()`.
- `src/modules/products/products.service.ts`: `setImage`, `removeImage`, `withImageUrls`.
- `products.image_key` (migration `ProductImageKey`): the main image's key, e.g. `products/12/3f6c….webp`. The thumbnail is the same key ending in `-thumb.webp`.

**Upload flow**
1. 404 if the product doesn't exist.
2. Check the file: 400 if there's no `file`, 415 if the declared type isn't JPEG/PNG/WebP, or if sharp reads the bytes as anything else (a renamed GIF or a text file).
3. Convert: rotate upright from EXIF, resize without enlarging, encode WebP. The EXIF data (GPS, camera) is not copied.
4. Upload both files under a **new** uuid key.
5. One transaction: lock the product row, set `image_key`, write an `audit_log` row (`SET_IMAGE`, with the old and new key).
6. After the commit, delete the old files, if there were any.

**Remove flow:** one transaction (lock, set `image_key = NULL`, audit `REMOVE_IMAGE`), then delete the files.
A product with no image is returned unchanged, without an audit row.

## Behind the scenes
- **Request path:** cookie parser → `JwtAuthGuard` (401) → `RolesGuard` (403 unless ADMIN) → `FileInterceptor` (multer) → `ParseIdPipe` → `ProductsController` → `ProductsService` → S3 and Postgres.
  - Multer keeps the file in memory and stops reading at 2 MB + 1 byte. Nest turns multer's `LIMIT_FILE_SIZE` into a 413 `PayloadTooLargeException`, so the existing `AllExceptionsFilter` returns the usual error shape.
- **SQL for an upload**, from the Postgres log:
  ```sql
  SELECT ... FROM "products" WHERE "id" = $1 LIMIT 1               -- 404 check, before any work
  -- (convert + PUT both files to S3)
  START TRANSACTION
  SELECT ... FROM "products" WHERE ("id" = $1) LIMIT 1 FOR UPDATE   -- lock the row
  UPDATE "products" SET "image_key" = $1, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = $2
  INSERT INTO "audit_log"(...) VALUES (...)
  SELECT ... FROM "products" WHERE "id" = $1 LIMIT 1                -- the row to return
  COMMIT
  -- (DELETE the old files from S3)
  ```
- **Why this order:** the database never points at a file that doesn't exist.
  - New files are uploaded before the row changes. If the transaction fails, they're deleted again.
  - Old files are deleted only after the commit. If that delete fails, a file is left behind: it's logged, and the request still succeeds.
- **Why `FOR UPDATE`:** with two uploads to one product at the same time, the second waits for the first to commit, then reads the new key as its "old" key and deletes those files. Without the lock, both could read the same old key and one new image would be orphaned.
- **S3 client:** `forcePathStyle` comes from `S3_FORCE_PATH_STYLE`: MinIO serves `host:9000/bucket/key`, R2 serves virtual-host style.
  - Checksums are `WHEN_REQUIRED` because newer AWS SDKs add CRC checksums to every request by default, and not every S3-compatible store accepts them.
  - Files are written with `Cache-Control: public, max-age=31536000, immutable`. That's safe because a key never gets new content: a replaced image gets a new key.
- **`imageKey` is never sent:** it's `@Exclude()`d on the entity, and the global `ClassSerializerInterceptor` drops it.
  - `withImageUrls()` adds `imageUrl` and `thumbnailUrl` (from `S3_PUBLIC_URL`) to the entity instance, so the serializer still applies `@Exclude()`.
- **Errors:**

  | Case | Status |
  | --- | --- |
  | No or expired cookie | 401 |
  | Not ADMIN | 403 |
  | Invalid id, no `file` field, unexpected file field | 400 |
  | Unknown product | 404 |
  | File over 2 MB | 413 |
  | Not a real JPEG, PNG or WebP | 415 |
  | S3 unreachable or refused the upload | 503 `Image storage is not available` |

```mermaid
sequenceDiagram
  participant A as Admin
  participant P as ProductsService
  participant S as S3 (MinIO / R2)
  participant DB as PostgreSQL
  A->>P: POST /products/12/image (file)
  P->>DB: product exists?
  P->>P: sharp: check + WebP 1024 / 256
  P->>S: PUT products/12/<new>.webp + -thumb.webp
  P->>DB: BEGIN; SELECT ... FOR UPDATE
  P->>DB: UPDATE image_key; INSERT audit_log; COMMIT
  P->>S: DELETE old files (best effort)
  P-->>A: 200 product + imageUrl, thumbnailUrl
```

## Why this way
- **S3 API everywhere:** R2 has no egress fees, and MinIO runs it locally without a cloud account. Switching is configuration only.
- **Re-encoding with sharp,** instead of storing the upload as it is:
  - it proves the file is an image,
  - it strips private EXIF data,
  - it gives the POS small, predictable files.
  - `limitInputPixels` (40 MP) stops a small file that decodes to a huge bitmap.
- **The key in the database, not the URL:** if the domain changes (r2.dev to a custom domain), only `S3_PUBLIC_URL` changes. Old rows stay correct.
- **ADMIN only:** the task mentioned MANAGER, but the project has only ADMIN and CASHIER. Product changes are ADMIN-only in `AGENTS.md`.

## Trade-offs
- **Upload through the backend vs. presigned direct upload:** a presigned URL would skip the backend, but then nothing could check or resize the file before it lands in the bucket.
  With a 2 MB limit and few admins, holding the file in memory is cheap. That's why `@aws-sdk/s3-request-presigner` isn't used.
- **Public bucket vs. signed read URLs:** product photos aren't secret, and public URLs can be cached by the CDN and the browser. Signed URLs would expire and break caching.
- **Best-effort cleanup:** a failed S3 delete leaves an orphan file instead of failing the request. Orphans cost a little storage and could be swept later by listing `products/` keys that no row references.

## Limits
- No product CRUD or list endpoint yet, so `imageUrl` appears only in the image routes and in `GET /stock`.
- One image per product.
- Animated WebP/PNG keeps only the first frame.
- Orphan files from failed deletes aren't cleaned up automatically.
- Error messages are English.

## How to test
- **Start the services:** `npm run db:up` starts Postgres and MinIO and creates the bucket. `backend/.env` needs the `S3_*` values from `.env.example`.
- **Automated:**
  - `npm test` runs `storage.service.spec.ts` (S3 client mocked: the commands sent, URL building, error pass-through) and `product-image.spec.ts` (sizes, type and content checks).
  - `npm run test:e2e` runs `test/product-image.e2e-spec.ts` against real MinIO:
    - 401 and 403,
    - GIF and fake-PNG rejected (415), over 2 MB rejected (413), missing file (400), unknown product (404),
    - a successful upload, with the public URL fetched and its WebP size checked,
    - the audit row,
    - no enlargement of small images,
    - replacing deletes the old files,
    - URLs in `GET /stock`,
    - DELETE.
  - CI starts MinIO in a step (`.github/workflows/ci.yml`).
- **Swagger** (`/api/docs`): log in, then `POST /api/products/{id}/image` → **Try it out** → choose a file. Open the returned `imageUrl` in the browser.
  The MinIO console at http://localhost:9001 shows the files under `pos-products/products/<id>/`.
