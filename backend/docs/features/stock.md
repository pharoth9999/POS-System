# Stock in, stock out and balances
**Date:** 2026-12-02 · **Author:** POS team (with Claude)

## What it does
An admin can put stock into a warehouse or shop in one of two ways: as a **purchase** from a supplier (in USD or KHR), or as an **adjustment** with a reason. Opening stock is entered as an adjustment. An admin can also write stock off as DAMAGED, LOST or OTHER, and the balance can never go below 0. `GET /stock` shows the current quantity of every product at every location, with a location filter and a search box.

## How it works
| Endpoint (writes ADMIN only; `GET /stock` any logged-in user) | Body / query | Result |
| --- | --- | --- |
| `GET /api/stock` | `?location_id=&search=&page=&limit=` | Paginated `stock_levels` rows with `product` (+ `unit`, `imageUrl`, `thumbnailUrl`), `location`, and `held` / `available` (on hand − held for transfer requests) |
| `GET /api/stock/summary` | | Per active location: `products` (stock rows there, including those at 0) and `quantity` (every unit on hand, as a 3-decimal string). For the stock page's location cards |
| `POST /api/stock/in` | `{ type: "PURCHASE" \| "ADJUSTMENT", locationId, supplierId?, currency?, reason?, lines: [{ productId, quantity, unitCost? }] }` | `201 { locationId, purchaseId, movements: [{ id, productId, qtyChange, balance }] }` |
| `POST /api/stock/out` | `{ locationId, reason: "DAMAGED" \| "LOST" \| "OTHER", note? (required for OTHER), lines: [{ productId, quantity }] }` | Same shape, with negative `qtyChange` |
| `GET /api/locations` | | All locations, so the client can find ids (e.g. `WH_A`) |

Example: opening stock at Warehouse A.
```json
POST /api/stock/in
{ "type": "ADJUSTMENT", "locationId": "1", "reason": "Opening stock",
  "lines": [{ "productId": "12", "quantity": "48" }, { "productId": "13", "quantity": "2.5", "unitCost": "3.20" }] }
```

**Rules**
- Ids, quantities and costs are **strings**. Quantities are `> 0` with at most 3 decimals. Costs are `>= 0` with at most 2 decimals. A JSON number is rejected (400), even though the global pipe would otherwise convert it.
- A product may appear only once per request (400).
- The location must exist (404), be active, and not be `IN_TRANSIT`, which only transfers move stock into (400).
- **Stock in and stock out only at `WH_A`** (since 2026-12-09). WH_B and SHOP_C get 400 `Stock in is only allowed at WH_A, not SHOP_C. Other locations get stock through transfers.` (`Stock out …` for a write-off). They get stock through transfers and lose it through sales. `STOCK_ENTRY_LOCATION` in `stock.service.ts` holds the code; the check matches the code because names can be edited. See `decisions.md`.
- **Stock in:** products must exist and be active (400). **Stock out:** products must exist, and inactive products can still be written off.
- **PURCHASE:** `supplierId` and every line's `unitCost` are required. The supplier must be active. `currency` defaults to USD, and costs are in that currency.
- **ADJUSTMENT:** `reason` is required (stored in `stock_movements.note`). `unitCost` is optional and in USD; it defaults to the product's buy price.
- **Stock out:** if any line exceeds its balance, the whole request is rejected with 409 and nothing changes.

**Flow for one request**, all in one database transaction:
1. Check the location (`LocationsService.getForStockChange`) and the products (`ProductsService.findForStockChange`).
2. PURCHASE only: check the supplier, read the current USD/KHR rate (`SettingsService.getCurrentRate`), then insert `purchases` and `purchase_lines`. Unless `updateCost: false`, `ProductsService.applyPurchaseCosts()` then sets each product's `buy_price` to the line's `unit_cost_usd` (row locked FOR UPDATE, a `product_price_history` row and a `CHANGE_PRICE` audit row with the `purchaseId`, only when the price really changes); the response's `costUpdates` lists `{ productId, before, after }`. Adjustments never change the cost (see decisions.md, 2026-12-10).
3. For each line, sorted by product id: insert a `stock_movements` row, then raise or lower `stock_levels`.
4. Insert one `audit_log` row (`STOCK_IN` / `STOCK_OUT`) listing every movement and the new balances.

Files: `src/modules/stock/` (controller, service, `dto/`), plus small exported helpers in `locations`, `products`, `settings`, `suppliers` and `audit` (`AuditService`).

**Movement rows written**

| Request | `type` | `qty_change` | `ref_type` / `ref_id` | `reason` | `note` | `unit_cost` (USD) |
| --- | --- | --- | --- | --- | --- | --- |
| PURCHASE | `STOCK_IN` | + | `purchase` / purchase id | null | null | `unit_cost_usd` |
| ADJUSTMENT | `ADJUSTMENT` | + | `adjustment` / null | null | the reason | given cost or buy price |
| Stock out | `STOCK_OUT` | − | null | DAMAGED/LOST/OTHER | optional note | product buy price |

## Behind the scenes
**Request path:** cookie parser → global `JwtAuthGuard` (401 without a valid `access_token` cookie) → global `RolesGuard` (403 unless ADMIN, from `@Roles(Role.ADMIN)` on stock in and stock out; `GET /stock` is open to the cashier, who views stock at all locations) → `ValidationPipe` (whitelist, rejects unknown fields, 400 on bad input) → `StockController` → `StockService` → TypeORM.

**SQL for a KHR purchase**, captured from the Postgres log (the SELECT column lists are shortened):
```sql
START TRANSACTION
SELECT ... FROM "locations" WHERE "id" = $1 LIMIT 1
SELECT ... FROM "products" WHERE "id" IN ($1)
SELECT ... FROM "suppliers" WHERE "id" = $1 LIMIT 1
SELECT ... FROM "exchange_rates" WHERE from_currency = $1 AND to_currency = $2
  AND effective_from <= $3 ORDER BY effective_from DESC LIMIT 1
INSERT INTO "purchases"(...) VALUES (...) RETURNING "id", "created_at"
INSERT INTO "purchase_lines"(...) VALUES (...) RETURNING "id"
INSERT INTO "stock_movements"(...) VALUES (...) RETURNING "id", "created_at"
INSERT INTO "stock_levels" ("location_id", "product_id", "quantity") VALUES ($1, $2, $3)
  ON CONFLICT ("location_id", "product_id")
  DO UPDATE SET "quantity" = "stock_levels"."quantity" + EXCLUDED."quantity", "updated_at" = now()
  RETURNING "quantity"
INSERT INTO "audit_log"(...) VALUES (...)
COMMIT
```

**SQL for a stock out that exceeds the balance:**
```sql
START TRANSACTION
SELECT ... FROM "locations" ... ; SELECT ... FROM "products" ...
UPDATE "stock_levels" SET "quantity" = "quantity" - $3, "updated_at" = now()
  WHERE "location_id" = $1 AND "product_id" = $2 AND "quantity" >= $3 RETURNING "quantity"
-- 0 rows: not enough stock. Read the balance for the error message:
SELECT ... FROM "stock_levels" WHERE location_id = $1 AND product_id = $2 LIMIT 1
ROLLBACK
```

**Why each statement looks like this**
- **The upsert and the guarded UPDATE are single statements.** Postgres locks the `stock_levels` row while it changes it. If two requests change the same product at the same location, the second waits, then re-checks `quantity >= $3` against the new value. That's why we don't read the balance and then write it: two cashiers could both read "5" and both take 5.
- **Lines are processed in product-id order.** Every request locks rows in the same order, so two multi-line requests can't deadlock each other.
- **One transaction around everything.** `DataSource.transaction()` gives us an `EntityManager`, and every helper (location, product, supplier, rate, audit) takes that manager. If anything throws, TypeORM issues `ROLLBACK`: no movement, purchase, balance or audit row survives.
- **The database is the last line of defence:** `CHK_stock_levels_quantity_non_negative` (`quantity >= 0`) and `CHK_stock_movements_reason_only_stock_out` (a STOCK_OUT has a reason, and nothing else does). `stock_movements` is append-only: a trigger rejects UPDATE and DELETE.

**What the frameworks do for us**
- `@nestjs/typeorm`'s `@InjectDataSource()` gives the shared connection pool. `transaction()` takes one connection from it for the whole callback.
- class-transformer builds the nested line DTOs (`@Type(() => StockInLineDto)`), and class-validator checks each one (`@ValidateNested({ each: true })`).
- `manager.query()` on Postgres returns `[rows, rowCount]` for UPDATE but only `rows` for INSERT. The service relies on that difference.

**Errors** (shape from `AllExceptionsFilter`: `{ statusCode, message, path, ... }`)

| Case | Status |
| --- | --- |
| No or expired cookie | 401 |
| Not ADMIN, on stock in or stock out | 403 |
| Bad body: numeric quantity, 4 decimals, missing reason/supplier/unitCost, unknown type, duplicate product | 400 |
| Inactive or IN_TRANSIT location, a location other than WH_A, inactive product (stock in), inactive supplier | 400 |
| Unknown location or supplier id | 404 |
| Stock out over balance: `Not enough stock for <code>: 9.000 available, 9.001 requested` | 409 |
| No USD/KHR exchange rate set (purchase) | 409 |

```mermaid
sequenceDiagram
  participant A as Admin
  participant G as Guards + ValidationPipe
  participant S as StockService
  participant DB as PostgreSQL
  A->>G: POST /api/stock/out (cookie, JSON)
  G->>S: StockOutDto + admin id
  S->>DB: START TRANSACTION
  S->>DB: check location + products
  loop each line, by product id
    S->>DB: UPDATE stock_levels ... WHERE quantity >= qty RETURNING quantity
    alt row returned
      S->>DB: INSERT stock_movements (STOCK_OUT, -qty, reason)
    else no row
      S->>DB: ROLLBACK
      S-->>A: 409 Not enough stock
    end
  end
  S->>DB: INSERT audit_log (STOCK_OUT)
  S->>DB: COMMIT
  S-->>A: 201 movements + new balances
```

## Products with stock at a location (2026-12-08)
`GET /stock/products?locationId=&stockStatus=&search=&categoryId=&isActive=&page=&limit=` feeds the admin products page.
It's the `GET /products` list (same filters, same order) with four fields added to each product:
`quantity` (on hand at the location, `"0.000"` when it never had any), `held`, `available` and `stockStatus`.

**Stock status** (`stock-status.ts`, one rule for both the TypeScript and the SQL):
- `OUT`: on hand is 0;
- `LOW`: on hand > 0 and **at or below** the low-stock threshold;
- `IN_STOCK`: above the threshold.

The threshold is the one global `settings.low_stock_threshold`, read with `SettingsService.getLowStockThreshold()`. It's `10` while the row isn't set (see `decisions.md`). The status uses **on hand**, not available, because "low stock" means what is physically on the shelf. Stock alerts reuse `stockStatusOf()` so the page and Telegram agree.

**Why in the stock module:** `StockModule` already imports `ProductsModule`, so the products module can't read stock without a circular import. `ProductsService.listQuery()` is public, and `StockService.findProducts()` adds a `LEFT JOIN` on `stock_levels` to it. Search, category and active filters stay in one place.

**The SQL** (`locationId=1&stockStatus=LOW&search=main`, from the pg client):
```sql
SELECT … FROM "locations" WHERE "id" = $1 LIMIT 1                       -- 404 / 400 (inactive, IN_TRANSIT)
SELECT … FROM "settings" WHERE "key" = 'low_stock_threshold' LIMIT 1
SELECT "p".…, ("p"."code" = $1) AS "exact_code" FROM "products" "p"
  INNER JOIN "categories" "category" ON "category"."id" = "p"."category_id"
  INNER JOIN "units" "unit" ON "unit"."id" = "p"."unit_id"
  LEFT JOIN "stock_levels" "sl" ON "sl"."product_id" = "p"."id" AND "sl"."location_id" = $2
  WHERE ("p"."name_km" ILIKE $3 OR "p"."name_en" ILIKE $3 OR "p"."code" ILIKE $3)
    AND COALESCE("sl"."quantity", 0) > 0 AND COALESCE("sl"."quantity", 0) <= $4
  ORDER BY "exact_code" DESC, "p"."name_km" ASC, "p"."id" ASC LIMIT 10 OFFSET 0
SELECT COUNT(DISTINCT("p"."id")) … same joins and WHERE …
SELECT "product_id", "quantity" FROM "stock_levels" WHERE "location_id" = $1 AND "product_id" = ANY($2::bigint[])
SELECT l."product_id", SUM(l."qty_requested")::text AS "held" … (HELD_SQL, the page's ids only)
```
`stock_levels` has one row per (location, product), so the left join never duplicates a product and `LIMIT/OFFSET` is safe.
The filter runs in SQL, so the total and the pages count only the matching products. No locks: it's a read.

**`stocked`** (2026-12-09): `true` keeps only products the location holds (`sl.productId IS NOT NULL`: a stock row, even at 0), the same ones `GET /stock/summary` counts; the stock page uses it. `false` keeps only products it has never held. Left out, every product is listed (the products page).

**`lastSupplier`** (2026-12-10): each row carries `{ id, code, name }` of the supplier of the product's **newest purchase at this location**, or `null` when it never came in by purchase there (adjustments and transfers have no supplier). It's one extra query per page, for the page's product ids only:
```sql
SELECT DISTINCT ON (pl."product_id") pl."product_id", s."id"::text AS "id", s."code", s."name"
FROM "purchase_lines" pl
JOIN "purchases" pu ON pu."id" = pl."purchase_id"
JOIN "suppliers" s ON s."id" = pu."supplier_id"
WHERE pu."location_id" = $1 AND pl."product_id" = ANY($2::bigint[])
ORDER BY pl."product_id", pu."created_at" DESC, pu."id" DESC
```
`DISTINCT ON` keeps the first row per product in that order, i.e. the latest purchase; ties on `created_at` go to the higher purchase id. No schema change: the product has no supplier of its own. **`supplierId`** filters to products whose newest purchase here was from that supplier (a correlated subquery with the same order, `LIMIT 1`). Purchases happen only at WH_A, so at WH_B and SHOP_C `lastSupplier` is always `null`.

**Errors:** 400 without `locationId`, for an unknown `stockStatus` or `stocked` value, for a malformed `supplierId`, or for an inactive or IN_TRANSIT location; 404 for an unknown location.

## Location summary (2026-12-09)
`GET /stock/summary` gives the stock page's location cards their numbers in one small request, instead of the page downloading every `stock_levels` row of every location and counting in the browser. `StockService.summary()` runs one grouped query:

```sql
SELECT l."id"::text AS "locationId",
       COUNT(sl."product_id")::int AS "products",
       COALESCE(SUM(sl."quantity"), 0)::text AS "quantity"
FROM "locations" l
LEFT JOIN "stock_levels" sl ON sl."location_id" = l."id"
WHERE l."is_active"
GROUP BY l."id"
ORDER BY l."id"
```

- The `LEFT JOIN` keeps a location with no stock rows, at 0 products and `0.000`.
- `products` counts rows, so a product that was stocked and is now at 0 still counts; one never stocked there doesn't.
- `quantity` adds up different units of measure (pieces, boxes) as plain numbers, so it's a rough size, not a count of items. The sum is a Postgres `numeric`, returned as text and padded to 3 decimals: no float.
- Every active location is listed, `IN_TRANSIT` included (what's on the road). The page shows the three it has cards for.
- No transaction or lock: it's a read for display, a snapshot that may be a moment old.
- It's a full scan of `stock_levels` grouped by location: one row per product per location, a few thousand rows here.

## Stock-in history (2026-12-11)
Two reads for the frontend's Stock → History page. Both read the ledger, not `purchase_lines`, so purchases and adjustments come from one place:

- `GET /stock/in-history?locationId=&type=&supplierId=&search=&page=&limit=` (`StockService.findStockInHistory()`): one **entry** per stock in, newest first. Entry fields: `id` (its first movement id), date, `type`, `purchaseId` and `supplier` (purchase) or `reason` (adjustment), `user` (id and full name only), `lineCount`, `totalCost` and `products` (the first 3, for a preview).
- `GET /stock/in-history/:id` (`findStockInEntry()`): the same entry plus every product line (`product` with unit, `quantity`, `unitCost`, `lineTotal`). Any movement id of the entry opens it; a movement that isn't a stock in is a 404.
- **Grouping:** entries are `stock_movements` of type `STOCK_IN` (purchase) or `ADJUSTMENT`, grouped by type, location, `created_at`, user, `ref_id` and note (`STOCK_IN_GROUP`). One stock in is one transaction, so its rows share `created_at` (Postgres sets it to the transaction time) and the rest. An adjustment has no row of its own to group on (its `ref_id` is null), so this is how its lines are found. Two adjustments by the same user with the same reason would only merge if they committed with the very same microsecond timestamp.
- `totalCost` is `SUM(qty_change × unit_cost)` in Postgres `numeric` (exact, unrounded), rounded once with `toMoneyString()`. Each `lineTotal` is rounded on its own for display.
- `type=PURCHASE` / `ADJUSTMENT` picks one kind (`STOCK_IN_MOVEMENT` maps the names). `supplierId` keeps purchases from that supplier. `search` keeps an entry when **any** of its products matches code or names (`HAVING bool_or(… ILIKE …)`). The total counts entries, in a second `COUNT(*)` over the same grouped query.
- Suppliers, users and preview products are loaded in one query each for the page. No schema change.
- Open to any user, like the other stock reads. Covered in `test/stock.e2e-spec.ts` ("GET /stock/in-history").

**Deleting a stock in** (2026-12-31): `DELETE /stock/in-history/:id` (`StockService.deleteStockIn()`, ADMIN, 204).

- The ledger is append-only, so nothing is erased there. Each movement gets a reversing `VOID` movement (`ref_type` `stock_movement`, `ref_id` = the original), and both history reads skip voided movements (`NOT_DELETED_SQL`). Same idea as voiding a sale.
- A purchase's `purchases` and `purchase_lines` rows are deleted, so it no longer counts for the supplier (delete, last supplier, product usage). The audit log keeps what it held (`STOCK_IN_DELETE`).
- 409, changing nothing, when a line is more than the location's *available* stock (already sold, transferred, written off, or held).
- Not undone: product costs the purchase updated, and the price history rows.

## Why this way
- **The ledger is the truth; `stock_levels` is a cache.** Every change inserts a `stock_movements` row and updates `stock_levels` in the same transaction, so `stock_levels.quantity` always equals `SUM(qty_change)` for that product and location. The DBML specifies this.
- **One `/stock/in` endpoint with a `type`**, as the task asked. Purchases need a supplier, a currency and a `purchases` row; adjustments need a reason. Conditional validation (`@ValidateIf`) keeps that in one DTO.
- **Costs are saved in USD on movements**, so stock value and profit reports never need a currency lookup. KHR costs are divided by the current rate with decimal.js and rounded half-up to 2 decimals only at the end (`toMoneyString`). The purchase keeps the original currency, its total, and a copy of the rate it used.
- **Two schema additions beyond the DBML, agreed 2026-12-02:**
  - `locations.is_active`, so a location can be closed without deleting it.
  - `stock_movements.reason` (enum `stock_out_reason`), so losses can be reported by reason.

  Migration: `1796300000000-StockInOut`.
- **`AuditService` (new, in `audit/`)** writes audit rows through the caller's transaction manager. The `users` and `auth` services still write audit rows their own way; they can move to `AuditService` later.

## Trade-offs
- **Lock order vs. speed:** processing lines one by one keeps the code simple and deadlock-free. A 500-line request runs about 1000 statements. That's fine for a shop, and could be batched later if needed.
- **409 vs. 400 for "not enough stock":** 409 means "valid request, but it conflicts with the current state". The client should show the message and let the user change the quantity.
- **Adjustments can only add stock.** A count that comes out lower than the system is entered as a stock out with reason `OTHER`, so every decrease is checked against the balance the same way.
- **No row-level lock on the product or supplier we read:** an admin could deactivate a product while a stock-in for it is running. The stock-in still completes, which is harmless.

## Limits
- **Stock out uses available stock** (since 2026-12-04): it locks the rows with `StockService.lockAvailable()` and refuses to write off stock held for transfer requests (409 `Not enough available stock for <code>: 70.000 available (100.000 on hand, 30.000 held for transfer requests), 71 requested`). See `transfers.md`.
- **Low-stock alerts:** after each balance change, the stock service compares the resulting quantity with the global threshold. Sales, stock in/out and transfers share the same check; `IN_TRANSIT` is excluded. One active `low_stock_alerts` row represents the current low period. The first low movement queues one `LOW_STOCK` outbox message; further movements do not duplicate it. Recovery above threshold clears the alert, and a later drop reactivates it and queues another message. Threshold edits re-evaluate existing balances.
- `TelegramOutboxWorker` sends queued messages outside stock and sale requests, retries failed delivery with backoff, and marks rows FAILED after 10 attempts for manual retry.
- **WH_B and SHOP_C can't record damage, loss or a count correction** after goods arrive: stock out is WH_A only. Damage on arrival goes on the transfer receive (`RECEIVED_SHORT`).
- **No undo or void endpoint.** A wrong entry is corrected with an opposite movement, because the ledger is append-only.
- **The response's `qtyChange` and `balance` are strings with 3 decimals**, the same as Postgres returns them.
- **Error messages are English.** The frontend should translate them by status code and show the message only as a detail.

## How to test
- **Automated:** `npm run test:e2e` runs `test/stock.e2e-spec.ts` (32 tests). It needs the Postgres container running; the e2e setup builds its own migrated, seeded `pos_e2e` database. It covers:
  - opening stock at WH_A,
  - a KHR purchase with exact USD conversion,
  - stock out lowering the balance,
  - an over-balance stock out rejected with nothing changed,
  - multi-line rollback,
  - movement and audit rows,
  - `GET /stock` filters,
  - `GET /stock/products`: stock 0 for a product without a row, each status filter with its total, 400/404,
  - 401/403,
  - validation cases.

  The decimal validator also has unit tests in `src/common/validators/`.
- **Swagger** (`http://localhost:3000/api/docs`): every route lists its response model (`StockLevelDto`,
  `StockChangeResultDto`, `Supplier`, `Location`) and its error codes, with the `ApiErrorDto` body.
  The frontend types in `src/types/` should match these models.
  1. Log in with `POST /api/auth/login`.
  2. `GET /api/locations` and note the `WH_A` id.
  3. `POST /api/stock/in` with the opening-stock example above.
  4. `GET /api/stock?location_id=<id>`.
  5. `POST /api/stock/out` with a quantity larger than the balance; it should return 409.
