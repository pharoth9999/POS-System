# Suppliers
**Date:** 2026-12-02 · **Author:** POS team (with Claude)

## What it does
Admins keep a list of suppliers: name, contact person, phone, Telegram, email, address and a note. They can search it, add suppliers, edit them, and deactivate them. Suppliers are never deleted, because purchases point at them. A purchase (`POST /api/stock/in` with `type: "PURCHASE"`) must name an active supplier.

## How it works
| Endpoint (ADMIN only) | Notes |
| --- | --- |
| `GET /api/suppliers?page=&limit=&search=` | Paginated, sorted by name. `search` matches name or phone (case-insensitive). Includes inactive suppliers. |
| `GET /api/suppliers/:id` | 404 if missing |
| `POST /api/suppliers` | `{ name, contactName?, phone?, telegram?, email?, address?, note? }`. 201 with the saved supplier. |
| `PATCH /api/suppliers/:id` | Any of the fields above, plus `isActive`. Leaving a field out keeps it; `null` is rejected (400). |

- Names must be unique, ignoring case: `Angkor Drinks` and `ANGKOR DRINKS` conflict (409).
- Text fields are trimmed, and `email` must be a valid address.
- Every create and update writes an `audit_log` row (`entity: 'supplier'`, `CREATE` / `UPDATE`) with before/after snapshots, in the same transaction as the change.
- Files: `src/modules/suppliers/` (controller, service, `dto/`). `SuppliersService.getForPurchase()` is exported for the stock module.

## Behind the scenes
- **Request path:** JWT guard → roles guard (ADMIN) → `ValidationPipe` → `SuppliersController` → `SuppliersService`.
  - `create` and `update` run in `DataSource.transaction()`, so the supplier row and its audit row commit together.
- **SQL for a create**, from the Postgres log:
  ```sql
  START TRANSACTION
  SELECT 1 ... WHERE EXISTS (SELECT 1 FROM "suppliers" WHERE "name" ILIKE $1) LIMIT 1
  INSERT INTO "suppliers"(...) VALUES (...) RETURNING "id", "is_active", "created_at"
  INSERT INTO "audit_log"(...) VALUES (...)
  COMMIT
  ```
- **Escaping:** the name check escapes `%`, `_` and `\` before using `ILIKE`, so a name containing `%` can't match other names.
- **Errors:** 400 for validation, 404 for an unknown id, 409 for a duplicate name.

```mermaid
sequenceDiagram
  participant A as Admin
  participant S as SuppliersService
  participant DB as PostgreSQL
  A->>S: POST /api/suppliers
  S->>DB: START TRANSACTION
  S->>DB: name taken? (ILIKE)
  alt taken
    S-->>A: 409
  else free
    S->>DB: INSERT suppliers
    S->>DB: INSERT audit_log (CREATE)
    S->>DB: COMMIT
    S-->>A: 201 supplier
  end
```

## Why this way
- **Deactivate instead of delete:** the DBML says "Deactivate, never delete", and `purchases.supplier_id` must keep pointing at a real row.
- **Case-insensitive duplicate check:** this stops near-duplicates that would split a supplier's purchase history. The database's unique constraint is case-sensitive, so it's only a backstop.

## Trade-offs
- **Duplicate check race:** the check runs before the insert. If two admins create the same exact name at the same moment, one gets a 500 from the unique constraint instead of a clean 409. That's unlikely with one or two admins. The fix would be to map Postgres error `23505` to 409.
- **No uniqueness on phone:** one company can have several suppliers sharing a phone number.

## Limits
- There's no filter for active-only suppliers yet. The frontend should hide inactive ones when choosing a supplier for a purchase.
- Error messages are English.

## How to test
- **Automated:** `npm run test:e2e`. In `test/stock.e2e-spec.ts`, the `suppliers` block covers create/list/update/deactivate, the case-insensitive duplicate (409), and refusing purchases from an inactive supplier. The `access` block checks that a cashier gets 403.
- **Swagger:** `POST /api/suppliers`, then `PATCH /api/suppliers/{id}` with `{ "isActive": false }`, then try a PURCHASE with that supplier; it should return 400.
