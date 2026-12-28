# Suppliers
**Date:** 2026-12-28 (first version 2026-12-02) · **Author:** POS team (with Claude)

## What it does
Admins keep a list of suppliers with only a **code** (typed by the admin, e.g. `ABV`) and a **name**. They can search it by code or name, filter active/inactive, add suppliers, edit them, deactivate them, and delete a supplier that no purchase names. A supplier on any purchase can only be deactivated, because the purchase points at it. A purchase (`POST /api/stock/in` with `type: "PURCHASE"`) must name an active supplier.

Until 2026-12-10 a supplier also had a contact person, phone, Telegram, email, address and note. The owner asked to store only the code and name; migration `SupplierCodeOnly1796800000000` dropped those columns (see `decisions.md`).

## How it works
| Endpoint (ADMIN only) | Notes |
| --- | --- |
| `GET /api/suppliers?page=&limit=&search=&isActive=` | Paginated, sorted by name. `search` matches code or name (case-insensitive). `isActive=true/false` filters; left out = both (`CatalogQueryDto`). |
| `GET /api/suppliers/:id` | 404 if missing |
| `POST /api/suppliers` | `{ code, name }`, both required and trimmed (code ≤ 50, name ≤ 200). 201 with `{ id, code, name, isActive, createdAt }`. Any other field (e.g. the old `phone`) is rejected with 400. |
| `PATCH /api/suppliers/:id` | Any of `code`, `name`, `isActive`. Leaving a field out keeps it; `null` is rejected (400). |
| `DELETE /api/suppliers/:id` | 204. 404 if missing. 409 "This supplier is used by N purchase(s). Deactivate it instead." when a purchase names it. |

- Each list row also carries `purchaseCount` (`SupplierListItemDto`): how many purchases name the supplier. One grouped `count(*)` over `purchases` for the page's ids, so the frontend can disable Delete without asking per row.

- Code and name are each unique, ignoring case: `abv` conflicts with `ABV` (409 "Supplier code "abv" is already used"), `Angkor Drinks` with `ANGKOR DRINKS` (409 "Supplier "…" already exists").
- Every create, update and delete writes an `audit_log` row (`entity: 'supplier'`, `CREATE` / `UPDATE` / `DELETE`) with before/after snapshots of `code`, `name`, `isActive`, in the same transaction as the change.
- Files: `src/modules/suppliers/` (controller, service, `dto/`, `entities/supplier.entity.ts`). `SuppliersService.getForPurchase()` is exported for the stock module.
- Schema (`database/pos-schema.dbml`): `suppliers(id, code varchar(50) not null unique, name varchar(200) not null unique, is_active, created_at)`.

## Behind the scenes
- **Request path:** auth guard → roles guard (ADMIN) → `ValidationPipe` (whitelist + forbidNonWhitelisted, so unknown fields are a 400) → `SuppliersController` → `SuppliersService`.
  - `create`, `update` and `remove` run in `DataSource.transaction()`, so the supplier row and its audit row commit together.
  - `remove` locks the supplier row (`FOR UPDATE`), counts its purchases, and refuses with 409 if any. A purchase saved between the count and the delete trips the foreign key (Postgres `23503`), which is also turned into the same 409.
- **SQL for a create** (TypeORM):
  ```sql
  START TRANSACTION
  SELECT 1 ... WHERE EXISTS (SELECT 1 FROM "suppliers" WHERE "code" ILIKE $1) LIMIT 1
  SELECT 1 ... WHERE EXISTS (SELECT 1 FROM "suppliers" WHERE "name" ILIKE $1) LIMIT 1
  INSERT INTO "suppliers"("code", "name", "is_active", "created_at") VALUES ($1, $2, DEFAULT, DEFAULT)
    RETURNING "id", "is_active", "created_at"
  INSERT INTO "audit_log"(...) VALUES (...)
  COMMIT
  ```
- **List with a search and a status:** `WHERE ("name" ILIKE '%x%' AND "is_active" = $2) OR ("code" ILIKE '%x%' AND "is_active" = $2) ORDER BY "name" LIMIT/OFFSET` (TypeORM's array-of-objects `where` becomes OR, so the status is repeated in each branch).
- **Escaping:** search and the duplicate checks escape `%`, `_` and `\` before using `ILIKE` (`escapeLike()`), so they match literally.
- **The migration:** drops `IDX_suppliers_phone` and the six columns, adds `code` as nullable, fills existing rows with `'SUP-' || id`, then sets `NOT NULL` and adds `UQ_suppliers_code`. `down` re-adds the columns empty; the old contact details are not restored.
- **Errors:** 400 for validation (including the removed fields), 404 for an unknown id, 409 for a taken code or name or for deleting a supplier on a purchase.

```mermaid
sequenceDiagram
  participant A as Admin
  participant S as SuppliersService
  participant DB as PostgreSQL
  A->>S: POST /api/suppliers {code, name}
  S->>DB: START TRANSACTION
  S->>DB: code taken? (ILIKE)
  S->>DB: name taken? (ILIKE)
  alt either taken
    S-->>A: 409
  else free
    S->>DB: INSERT suppliers
    S->>DB: INSERT audit_log (CREATE)
    S->>DB: COMMIT
    S-->>A: 201 supplier
  end
```

## Why this way
- **Code typed by the admin**, like product SKUs, so it can match the code the shop already uses for a supplier. Existing rows got `SUP-<id>` so the column could be `NOT NULL`; the admin renames them.
- **Delete only while unused:** `purchases.supplier_id` must keep pointing at a real row, so a supplier on a purchase can only be deactivated. One added by mistake (no purchases yet) can be deleted so it doesn't clutter the list. Until 2026-12-28 suppliers could never be deleted.
- **Case-insensitive duplicate checks:** they stop near-duplicates that would split a supplier's purchase history. The database's unique constraints are case-sensitive, so they're only a backstop.

## Trade-offs
- **Dropped contact details:** nothing in the app used them, and the owner wanted a minimal list. If they're needed again it's a new migration (and the old values are gone).
- **Duplicate check race:** the checks run before the insert. Two admins creating the same exact code at the same moment would give one of them a 500 from the unique constraint instead of a clean 409. The fix would be to map Postgres error `23505` to 409.

## Limits
- Error messages are English; the frontend shows its own translated text.

## How to test
- **Automated:** `npm run test:e2e`. In `test/stock.e2e-spec.ts`, the `suppliers` block covers create/list (search by code and by name, `isActive` filter)/update/deactivate, deleting an unused supplier (204, then 404) and refusing one on a purchase (409), a missing or blank code or name (400), the removed contact fields (400), duplicate name and duplicate code ignoring case on create and on rename (409), and refusing purchases from an inactive supplier. The `access` block checks that a cashier gets 403, including on DELETE.
- **Swagger:** `POST /api/suppliers` with `{ "code": "ABV", "name": "Angkor Beverages" }`, then the same with `"code": "abv"` (409), then `PATCH /api/suppliers/{id}` with `{ "isActive": false }`, then try a PURCHASE with that supplier; it should return 400.
