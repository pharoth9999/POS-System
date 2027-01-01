# Decisions

Project-wide decisions, newest first. Each entry has the date, the decision and the reason.

## 2027-01-01: One stock count in the smallest unit for products with a mini unit
**Decision:** a product may have one smaller unit with its own price. Its stock is a single count in that smaller unit; costs stay per main unit. See `docs/features/mini-units.md`.
**Reason:** the shop sells the same product by the case and by the can. Fractions of a case drift with three decimals (1/24), separate case and can stocks need staff to record every opened case, and two products aren't linked.
**Cost:** the size (24 per case) is locked once the product is used, and raw quantity sums across products mix units. A third level would need a table of units per product.

## 2026-12-10: A purchase updates the product's cost (last purchase cost)
**Decision:** a `PURCHASE` stock in sets each product's `buy_price` to the line's USD unit cost (`purchase_lines.unit_cost_usd`, so a KHR purchase uses the converted price), unless the request sends `updateCost: false`. It runs in the purchase's transaction through `ProductsService.applyPurchaseCosts()`: the product row is locked FOR UPDATE, and each real change writes a `product_price_history` row and a `CHANGE_PRICE` audit row that names the purchase. Sell prices, adjustments, transfers and stock out never change the cost. The response lists the changes in `costUpdates`.
**Reason:** sales snapshot `buy_price` as their cost for profit, so a stale cost made every sale's profit wrong, and the tables kept showing the old cost. The owner chose "last purchase cost" over a weighted average: what you type is what the tables show, and the history keeps every price.
**Cost:** the cost follows the newest purchase, not the average of the stock on hand, so stock valued at quantity × cost can be off when prices move (10 at $50 + 10 at $60 shows $60, not $55). Switching to a weighted average later only changes `applyPurchaseCosts()`.

## 2026-12-10: Suppliers store only a code and a name
**Decision:** `suppliers` keeps `id`, `code` (new, `varchar(50) not null unique`, typed by the admin), `name`, `is_active` and `created_at`. The contact columns `contact_name`, `phone`, `telegram`, `email`, `address` and `note` (and the phone index) were dropped (migration `SupplierCodeOnly1796800000000`, DBML updated). Existing suppliers got the code `SUP-<id>`. Code and name are each unique ignoring case (409). The list takes `isActive` like categories and units.
**Reason:** the owner's request: a supplier is identified by its code and name only, and nothing in the app used the contact details.
**Cost:** the contact details are gone (the migration's `down` re-adds the columns empty). Bringing them back means a new migration.

## 2026-12-10: e2e tests use their own database, rebuilt every run
**Decision:** `npm run test:e2e` runs against `<DB_NAME>_e2e` (`pos_e2e` locally, `pos_ci_e2e` in CI) on the same Postgres server, never the development database. A Vitest global setup (`test/e2e-global-setup.ts`) drops it (`WITH (FORCE)`), creates it, runs `migration:run` and `seed` on it, and `vitest.config.e2e.ts` points the test workers at it through `env`. It refuses to run against a non-local host or with `NODE_ENV=production`.
**Reason:** the suites create products, categories, units, sales, transfers and suppliers and don't remove them, so every run (required before each backend commit) filled the development database with test data that showed up in the app. A fresh database per run also makes the tests independent of what's in the developer's data.
**Cost:** each run spends a few seconds on two builds, the migrations and the seed. Product image tests still upload to the shared MinIO bucket (they delete their own files).

## 2026-12-09: Stock in and stock out only at WH_A
**Decision:** `POST /stock/in` (purchases and adjustments) and `POST /stock/out` (write-offs) are allowed only at the location with code `WH_A` (named ឃ្លាំងពូជា locally). WH_B and SHOP_C return 400 "Stock in is only allowed at WH_A, not WH_B. Other locations get stock through transfers." They get stock through transfers and lose it through sales and transfer shortages. The check matches the code, not the name, because names can be edited.
**Reason:** the owner's request: goods enter the business at Warehouse A only, so every unit at B and C can be traced to a transfer.
**Cost:** WH_B and SHOP_C can't record damage, loss or a count correction after the goods have arrived. Damage on arrival is recorded when the transfer is received (`RECEIVED_SHORT` with a reason). Anything later needs a new feature (e.g. an admin-only adjustment at B and C) if the shop asks for it.

## 2026-12-08: Products can be hard-deleted, but only when nothing uses them
**Decision:** `DELETE /products/:id` deletes a product and its own rows (price history, low-stock alerts, image files) only when no sale, purchase, transfer, stock movement or stock balance references it; otherwise 409 with the counts ("This product has 37 sales and stock history. Mark it inactive instead."). Deactivating stays the way to retire a product that was ever used. The check and the delete share one transaction with the product row locked FOR UPDATE.
**Reason:** products added by mistake (a typo'd code, a duplicate) cluttered the list forever. Anything with history must stay, so receipts, reports and the stock ledger never lose their product. The lock makes concurrent sales wait and then fail, instead of referencing a product being deleted.
**Cost:** the audit log keeps the deleted product's id and fields, but nothing else does.

## 2026-12-08: Stock status: low at or below the threshold, 10 by default
**Decision:** a product is `OUT` at 0 on hand, `LOW` when on hand is above 0 and at or below `settings.low_stock_threshold`, and `IN_STOCK` above it (`modules/stock/stock-status.ts`). While the setting isn't set, the threshold is `10` (`DEFAULT_LOW_STOCK_THRESHOLD`). The status uses on hand, not available. Responses with CORS also expose `Content-Disposition`, so the browser can read a download's file name.
**Reason:** the products page needed the status before the Settings page and the low-stock alert exist. One function for both the TypeScript and the SQL keeps the page, the filter and the future Telegram alert in step. "At or below" matches the stock page's demo rule.
**Cost:** until the admin sets the threshold, every product with 1–10 on hand shows as low, whatever its usual volume.

## 2026-12-08: Members: `member_code_seq`, debt-checked soft delete, and cashier registration
**Decision:** Added PostgreSQL sequence `member_code_seq` and `members.deleted_at` in migration `MembersCodeSeqAndSoftDelete` (without `is_active`). Member codes are auto-generated server-side as `MBR-00001` (5+ digits) on creation. Both `ADMIN` and `CASHIER` can list, view, and create members (`GET /members`, `GET /members/:id`, `POST /members`); only `ADMIN` can edit (`PATCH /members/:id`) or soft-delete (`DELETE /members/:id`), and deletion is blocked (`409 Conflict`) if `debt_balance > 0`.
**Reason:** A DB sequence avoids duplicate code races under concurrent registrations at the counter. Cashiers need to register new customers on the spot at Shop C, while edits and deletion remain admin-controlled. Soft delete preserves `sales` and `debt_payments` foreign keys while protecting unpaid debt balances.
**Cost:** `database/pos-schema.dbml` carries `deleted_at` beyond the initial schema, and clearing an existing member's optional phone number is not supported via `PATCH` because `@Optional()` rejects `null`.

## 2026-12-04: Telegram: outbox + @nestjs/schedule worker, one group with three topics
**Decision:** messages are written to `telegram_outbox` in the change's own transaction and sent by `TelegramOutboxWorker` every 5 s (`FOR UPDATE SKIP LOCKED`, backoff from 30 s to 1 h, `FAILED` after 10 attempts). One group, three forum topics: invoice, stock alert, transfer. The bot token, chat id and topic ids come from `.env` (`TELEGRAM_*`), not from the `settings` table yet. Nothing is sent when `NODE_ENV=test`.
**Reason:** a sale must never fail or wait because of Telegram, and a message must not be lost if Telegram is down. There's no Settings page yet; when it's built, the chat id and topics can move to `settings`. Tests run against the same local database as development, so the worker must never post test data to the real group.

## 2026-12-04: Transfers built; receive takes only what arrived out of IN_TRANSIT
**Decision:** receive moves `qty_received` (not `qty_sent`) from `IN_TRANSIT` to the receiver. A shortage stays in `IN_TRANSIT` until an admin resolves it (`LOSS` or `RETURNED`). The admin may also act on WH_B → SHOP_C. `GET /stock` and `GET /locations` are open to every logged-in user.
**Reason:** the 2026-12-03 design said both "receive takes qty_sent out" and "the shortage stays in IN_TRANSIT", which contradict each other. The ledger stays exact this way. The cashier needs WH_B's available stock and the location ids to request, and AGENTS.md already said the cashier views stock at all locations. Shop C shouldn't be stuck when no cashier is logged in.

## 2026-12-04: Excel export with our own small .xlsx writer, not exceljs
**Decision:** `src/common/xlsx.ts` writes one-sheet .xlsx files (Office Open XML in a zip) with Node's built-in `zlib` (`deflateRawSync`, `crc32`), about 150 lines with tests. Exports use it with `toCsv()` from `common/csv.ts`.
**Reason:** `exceljs` 4.4.0 is the usual choice, but it hasn't been released since 2024. `npm audit` flags it (moderate, through an old `uuid`), and it adds 50 MB of dependencies. We only need to write simple tables.
If we ever need to *read* Excel files, formulas or several sheets, switch to a maintained library instead of growing this one.

## 2026-12-04: One global low-stock threshold, not per product
**Decision:** the products task asked for a `low_stock_threshold` per product. The owner chose to keep the single `settings.low_stock_threshold` from the DBML. Products also keep the DBML names `code` and `buy_price` (the task said `sku` and `cost_price`).
**Reason:** the DBML is the schema source of truth, and one threshold is enough for this shop. A per-product value can be added later as a nullable column that falls back to the global one.

## 2026-12-03: Transfers start with a request, and requested stock is held
**Decision:** agreed with the project owner. Spec in `docs/features/transfers.md`.
- Warehouse B requests stock from A (the admin), and Shop C requests from B (the cashier). Only those two routes exist.
- A request can't exceed the sender's available stock (on hand − open requests), and it holds that amount until it's sent or cancelled.
- The sender can't reject a request and must send exactly the requested amount. The requester can cancel before it's sent.
- Direct sends without a request are still allowed.
- Broken items are reported on receipt: received = good items, the rest is a `DAMAGED` shortage. Each line has a `receive_note`, required for `OTHER` (also for `DAMAGED` until 2026-12-31). No photos.

Schema changes are planned in the DBML and not migrated yet:
- `transfer_status.REQUESTED`;
- `transfers.created_at`, `sent_by`, `cancelled_by`, `cancelled_at`, with `sent_at` nullable;
- `transfer_lines.qty_requested` and `receive_note`, with `qty_sent` nullable.

**Reason:** this matches how the shop works: the receiver knows what it needs. Holding stock keeps the "you can request at most N" promise true until shipping.
**Cost:**
- Stock out and direct sends must check available stock, not on-hand.
- Requests can stay open forever, because there's no reject and no expiry.
- Cashiers now change stock when they confirm receipt at Shop C.

## 2026-12-02: Product images in S3-compatible storage (MinIO locally, R2 in production)
**Decision:** Product images go to an S3 bucket through `@aws-sdk/client-s3`. Locally that's MinIO in docker-compose,
in production Cloudflare R2. Only the `S3_*` env vars differ, and all are required at startup.
The backend converts every upload with sharp to WebP (1024 px main image plus a 256 px thumbnail) and stores it under a new uuid key.
The database keeps only the key (`products.image_key`). Responses carry public URLs built from `S3_PUBLIC_URL`.
Image routes are ADMIN only: the project has no MANAGER role.
**Reason:** R2 has no egress fees and speaks the S3 API, so the same code runs locally with no cloud account.
Re-encoding checks that the file really is an image, removes EXIF (GPS, camera), and keeps files small for the POS screen.
New keys mean a file never changes, so it can be cached for a year, and a replaced image never shows stale.
**Cost:** Uploads go through the backend (max 2 MB, held in memory) instead of direct-to-bucket presigned uploads.
That's fine for a few admins. `@aws-sdk/s3-request-presigner` isn't installed because nothing needs a signed URL:
the bucket is public-read and uploads are server-side. If a failed delete leaves a file behind, it's only logged.
MinIO no longer publishes Docker images, so compose and CI use the Pigsty community build (`pgsty/minio`, `pgsty/mc`).

## 2026-12-02: Stock changes: ledger + atomic balance update, two DBML additions
**Decision:** Every stock change inserts a `stock_movements` row and updates `stock_levels` in the same transaction.
Increases use `INSERT ... ON CONFLICT DO UPDATE`. Decreases use `UPDATE ... WHERE quantity >= $qty`, and no row back means 409.
Lines are processed in product-id order. Two columns were added beyond the DBML, as agreed with the project owner:
`locations.is_active`, and `stock_movements.reason` (enum `stock_out_reason`: DAMAGED, LOST, OTHER; set on STOCK_OUT only, enforced by a CHECK).
Audit rows go through the new `AuditService` using the caller's transaction.
DTO decimals must be JSON strings: `@IsDecimalString` validates the raw value, before the pipe's implicit conversion.
**Reason:** Single-statement updates make the "never below 0" rule hold under concurrent requests without explicit locks.
A fixed lock order prevents deadlocks. Reasons as an enum make loss reports possible.
**Cost:** The DBML (`database/pos-schema.dbml`) records both columns, with a note naming the migration.
The users and auth services still write audit rows their own way.

## 2026-11-30: Cookie JWT authentication and role guards
**Decision:** Reintroduce authentication with 12-hour HS256 JWTs in an HttpOnly cookie. A global guard reloads the active user on every protected request; route roles use a second global guard. Health, login, and logout are public, and user management requires ADMIN.
**Reason:** Deactivation and role changes must take effect immediately, and logout must be able to clear expired cookies.
**Cost:** JWTs are not individually revocable; account deactivation blocks access, otherwise a token remains valid until expiry. Login attempts are limited in per-process memory, so multiple API instances need a shared rate-limit store. Signing and verification use Node’s built-in `crypto` rather than an additional JWT package.

## 2026-11-29: Schema rebuilt from pos-schema.dbml
**Decision:** The DBML is the source of truth for the database. The two earlier migrations (`Init`, `DropRefreshTokens`)
were replaced by one `Init` generated from entities that match the DBML exactly: 24 tables, 13 enum types, `bigserial` ids
(typed `string`), and no shared `BaseEntity` (it was removed). Constraints and indexes have explicit names. The DBML's notes became
`@Check` constraints, pg_trgm GIN indexes, the `receipt_no_seq` sequence, a partial index on pending shortages, the generated
column `qty_short`, and append-only triggers on `exchange_rates`, `stock_movements` and `audit_log`.
The DB connection takes `DATABASE_URL`, or the `DB_*` parts when it isn't set. See `backend/db/README.md`.
**Reason:** The project owner asked for one versioned schema matching the agreed DBML. There was no production data yet, so starting
the migration history over was cheaper than altering uuid ids to bigint in place.
**Cost:** Existing local databases must be reset (`npm run db:reset`). User ids in the API are now numeric strings, not UUIDs.
The schema has no discount fields, so the `percentDiscount` / `applyPercentDiscount` helpers were unused (removed 2027-01-01).

## 2026-11-21: Authentication removed (to be rebuilt)
**Decision:** All login code was removed: the auth module (login, refresh, logout, `/auth/me`), JWT, the global
JWT and role guards, `@Public()` / `@Roles()` / `@CurrentUser()`, the login rate limit (`@nestjs/throttler`),
the `JWT_*` env vars, and the `refresh_tokens` table (migration `DropRefreshTokens`, which `migration:revert` can undo).
The users module stays as plain CRUD. Passwords are still hashed with bcrypt, and users keep their `role`.
**Reason:** The project owner asked for a clean slate to rebuild login later.
**Cost:** Every endpoint is open, including creating users and changing roles. Only run the API on a trusted
machine or network until auth is back. The two auth entries below are superseded and kept for history.

## 2026-11-21: Development runs only the DB in Docker
**Decision:** In development, `infra/docker-compose.yml` runs only Postgres 17, bound to `127.0.0.1:5433`
(overridable with `DB_PORT` in `backend/.env`). The backend (`npm run start:dev`) and frontend
(`npm run dev`) run directly on the host.
**Reason:** Fast hot reload: Nest's watch mode and Vite's HMR react to file changes instantly, with no bind
mounts or file-watching problems across the Docker VM on macOS. Easier debugging: breakpoints, `--inspect`
and stack traces work with no port forwarding or source-path mapping. The database is the part that
benefits from Docker (exact version, isolated data, one command to start).
**Cost:** Everyone needs Node 22+ installed locally, and dev doesn't run in the production container image.
Backend and frontend services can be added to compose later for a production-like check.
**Notes:** `db:down` never removes the volume. Destroying data needs an explicit `npm run db:reset` (typed
confirmation) or `docker volume rm`. `127.0.0.1` binding keeps the dev database off the shop LAN.

## 2026-11-21: Helmet for security headers
**Decision:** `app.use(helmet())` in `configureApp()` with default options.
**Reason:** It sets CSP, HSTS, `X-Content-Type-Options` and frame protection, and removes `X-Powered-By`, in one line. Swagger UI loads its scripts from files, so it works under the default CSP without exceptions.
**Note:** The default CSP includes `upgrade-insecure-requests`. If Swagger is ever opened over plain HTTP on a LAN IP (not `localhost`), the browser will try HTTPS for its assets. Serve it through nginx with TLS, or relax that directive.

## 2026-11-21: Money with decimal.js, rounded once at the end
**Decision:** Money columns are `decimal(12,2)` typed as `string`. All money math goes through `src/common/money/money.ts` (decimal.js) and is rounded half-up to 2 decimals only at the end.
**Reason:** JS numbers drift (`0.1 + 0.2`) and round wrong (`(2.675).toFixed(2) === '2.67'`). Rounding each line and then summing gives totals that differ from the receipt.

## 2026-11-21: Auth with @nestjs/jwt + bcrypt and rotating refresh tokens (superseded: auth removed)
**Decision:** 15-minute JWT access tokens. Refresh tokens are random, stored as SHA-256 hashes, and rotated on every use. Reusing a revoked token revokes all of that user's sessions. The user is reloaded from the DB on every request.
**Reason:** This is the stack the project asked for. Reloading the user makes deactivation and role changes take effect immediately.

## 2026-11-21: Login rate limit per IP + username, in memory (superseded: auth removed)
**Decision:** `@nestjs/throttler`: 5 login attempts per minute per IP + username, with in-memory storage.
**Reason:** All cashiers in a shop share one public IP, so a per-IP limit would let one person lock out the whole shop. The API runs as a single instance, so Redis isn't needed. If it ever runs more than one instance, the counters must move to Redis.

## 2026-11-21: CORS from an explicit origin list
**Decision:** `CORS_ORIGIN` is required and holds comma-separated exact origins. `*` and paths are rejected at startup.
**Reason:** A wildcard would let any website call the API from a logged-in browser.

## 2026-11-21: Postgres on port 5433 locally
**Decision:** `infra/docker-compose.yml` publishes Postgres on 5433.
**Reason:** Another local Postgres container already uses 5432.

## 2026-12-11: A transfer shortage is written off on receipt
**Decision:** when the receiver confirms less than was sent, the shortage is written off in the same transaction (`TRANSFER_LOSS` at `IN_TRANSIT`, line `resolution` = `LOSS`). There is no Write off / Return to sender step on the screens.
**Reason:** the shop asked for it: a broken or missing item is a loss, and waiting for an admin left stock parked in transit. The reason and note are still required, so the record says what happened.
**Consequences:** nothing stays in `IN_TRANSIT` after a receipt. `POST /transfers/lines/:lineId/resolve` and `GET /transfers/shortages` remained for lines still `PENDING` from before this change (removed 2027-01-01). Returning a shortage to the sender now needs a new transfer back.

## 2026-12-11: A transfer request ships at once
**Decision:** creating a request moves the stock sender → IN_TRANSIT immediately (status IN_TRANSIT); there is no REQUESTED waiting step, no Send and no Cancel for new requests. The receiver confirms what arrived as before.
**Reason:** the shop owner asked for it: the warehouse doesn't need to press Send, and the requester goes straight to confirming receipt. Trade-off: the sender can no longer check a request before stock leaves; a wrong request is fixed by receiving short and resolving (RETURNED), or by a transfer back. Older REQUESTED rows still work with send / cancel.

## 2026-12-11: The exchange rate follows the National Bank of Cambodia, exactly
**Decision:** USD→KHR is fetched automatically (start-up, 08:30 and 17:30 Phnom Penh) from Frankfurter's NBC provider and used without rounding; a new rate row only when it changes. See `docs/features/exchange-rates.md`.
**Reason:** the shop owner wants the official rate. NBC has no public API, and Frankfurter is free, keyless and republishes NBC's daily table. A failed fetch keeps the last rate, so sales never stop.

## 2026-12-12: A rate set by hand stays until NBC publishes a new figure
**Decision:** Settings has a **Set rate** field (`POST /api/exchange-rates`, source `MANUAL`). The NBC sync no longer replaces it with the NBC figure it already saved; only a different NBC figure does.
**Reason:** Frankfurter can lag NBC's website by a day (NBC showed 4,071 while Frankfurter still had 4,073). Without this, the next scheduled sync would put the stale figure back over the admin's correction.

## 2026-12-16 · Manual exchange rates

Cashiers and admins set the active USD-to-KHR rate from POS Settings. Manual entries replace the previous automatic updates. Historical rates remain associated with their original transactions.

## 2026-12-31: Receiving more than was sent takes the extra from the sender
**Decision:** the receiver may confirm more than was sent. The extra leaves the sender's stock in the same transaction, and the transfer becomes `RECEIVED_OVER`. If the sender doesn't have the extra available, the receipt is refused (409).
**Reason:** when 11 arrive and 10 were sent, the sender miscounted, and the extra item physically left its shelf. Adding it only at the receiver would create stock from nothing. The alternative, a second transfer for the extra, is easy to forget.
**Trade-off:** a typing mistake can now move stock, so the receive window warns before confirming.

## 2027-01-01: endpoints no screen used were removed
**Decision:** removed `POST /sales/:id/void`, `GET /debts/summary`, `GET /members/:id/debts`, `GET /users/:id/activity`, the three `/telegram` admin endpoints, and the report endpoints behind the deleted Reports page (`/profit`, `/stock`, `/debts`, `/members`, all CSV).
**Reason:** nothing in the app called them. The schema is unchanged: `sales.status = VOIDED` still exists and every total leaves such sales out.
**Consequence:** the app can't cancel a completed sale. The last two `PENDING` shortages (transfers 29 and 37, 1 Blender each) were written off as `LOSS`, then `GET /transfers/shortages` and `POST /transfers/lines/:id/resolve` were removed too. Any other database must have no `PENDING` lines before it gets this version.
