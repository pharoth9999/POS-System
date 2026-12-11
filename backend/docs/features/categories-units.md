# Product categories and units

**December 3, 2026 · PENG SEYHA with Codex**

## Using the API

An administrator can add new categories and units at any time. Both administrators and cashiers can list them. Requests use the session cookie issued by `POST /api/auth/login`.

| Method | Path under `/api` | Body or query | Success |
| --- | --- | --- | --- |
| GET | `/categories`, `/units` | Optional `page`, `limit`, `search` across both names, `isActive` (`true` / `false`, left out = both; anything else 400) | 200 with `items` (each with `productCount`) and `meta` |
| POST | `/categories` | Required `nameKm`, optional `nameEn` | 201 with created category |
| POST | `/units` | Required `nameKm`, optional `nameEn` and `abbreviation` (optional since 2026-12-11; the admin form no longer shows it) | 201 with created unit |
| PATCH | `/categories/:id`, `/units/:id` | One or more editable fields from the corresponding POST body | 200 with updated entry |
| PATCH | `/categories/:id/active`, `/units/:id/active` | `{"isActive": false}` to deactivate or `true` to reactivate | 200 with updated entry |
| DELETE | `/categories/:id`, `/units/:id` | ADMIN. Only an entry no product uses | 204; 409 `This unit is used by 12 products. Deactivate it instead.`; 404 unknown |

Khmer and English names each have their own unique constraint per table. Names are trimmed on input and compared using PostgreSQL’s case-sensitive equality. Deactivated names stay reserved. Lists include active and inactive entries, sorted by Khmer name, so an administrator can find and reactivate an entry. Existing product references continue to point to the same ID.

## Behind the scenes

The session guard authenticates the request and the role guard checks write access before body validation. The service locks the selected row for an edit, merges the supplied fields and saves it in the same transaction. This keeps simultaneous edits to different fields from overwriting each other. The database enforces uniqueness even when two admins create a name at the same time.

```mermaid
sequenceDiagram
  participant A as Admin
  participant API as Nest API
  participant DB as PostgreSQL
  A->>API: PATCH /api/units/:id/active
  API->>API: Check session, ADMIN role, ID and boolean
  API->>DB: Lock unit row and update active status
  DB-->>API: Commit
  API-->>A: 200 with updated unit
```

For a one-row units page, the TypeORM query log shows the row query and the separate total used by pagination.

```sql
SELECT "Unit"."id" AS "Unit_id", "Unit"."name_km" AS "Unit_name_km",
       "Unit"."name_en" AS "Unit_name_en", "Unit"."abbreviation" AS "Unit_abbreviation",
       "Unit"."is_active" AS "Unit_is_active"
FROM "units" "Unit"
ORDER BY "Unit"."name_km" ASC, "Unit"."id" ASC LIMIT 1 OFFSET 0;
SELECT COUNT(1) AS "cnt" FROM "units" "Unit";
```

Invalid input returns 400, a missing session 401, a cashier write 403, a missing entry 404 and a duplicate name 409. Category responses include creation and last-update timestamps. Older custom units may have a null abbreviation until an administrator edits them.

## Seed data

The seed includes the supplied Khmer entries for rice cookers, fans, locks and electrical wires, plus the units ដុំ, កេស, គ្រឿង and គ្រាប់. Existing starter entries are retained. English names and abbreviations can be edited. The client's remaining entries can be added through POST. Re-running the seed skips existing unique names.

## Checking in Postman

1. From `backend`, run `npm run migration:run`, `npm run seed` and `npm run start:dev`.
2. Import [the collection](./categories-units.postman_collection.json). Set local values for `adminUsername` and `adminPassword`.
3. Run the collection in order with Postman's cookie jar enabled. Each run creates and deactivates one test entry per table. Use a development database.
4. To check permissions manually, sign in as a cashier, list either collection and try creating an entry. Expect 200 for the list and 403 for the write. Automated tests cover all six write routes in `test/app.e2e-spec.ts`.

## Status filter (2026-12-07)
`CatalogQueryDto` (`common/dto/catalog-query.dto.ts`) adds `isActive` to the list query, and `CatalogService.findAll` adds it to every `where` branch (both name searches), so paging and totals count only matching rows.
The value goes through `@BooleanQuery()` (`common/decorators/boolean-query.decorator.ts`). Query values are strings, and implicit conversion would read `"false"` as `true`, so the decorator maps `"true"` / `"false"` itself and rejects anything else.
The product list's `isActive` uses the same decorator. Covered by the catalog cases in `test/app.e2e-spec.ts`.

## Delete (2026-12-07)
**What counts as "in use":** in this schema only `products` references categories (`category_id`) and units (`unit_id`). There are no child categories, variants or unit conversions. Deactivated products count too, because old sales still point at them.

**Check on the backend,** in `CatalogService.remove(id)`, in one transaction:
```sql
SELECT ... FROM "units" WHERE "id" = $1 FOR UPDATE                     -- 404 if missing
SELECT "unit_id"::text AS id, count(*)::int FROM "products" WHERE "unit_id" = ANY($1) GROUP BY 1
DELETE FROM "units" WHERE "id" = $1                                     -- only when the count is 0
```
- **In use:** 409 `This unit is used by 12 products. Deactivate it instead.` ("1 product" in the singular, "category" for categories).
- **The lock:** a product being added with this unit must take a key lock on the same row, so the count can't go stale before the delete. The foreign key stays as a last safety net and gives the same 409 without a count.
- **Configuration:** each subclass passes its label and column: `{ label: 'unit', productColumn: 'unit_id' }`.

**In the list:** every row has `productCount` (one grouped `count(*)` query for the page; `CategoryListItemDto` / `UnitListItemDto` in Swagger), so the client knows up front whether Delete is possible.

**Tests,** in `test/app.e2e-spec.ts`, for both catalogs:
- cashier 403;
- in use: 409 with "used by 1 product", and still listed with `productCount` 1;
- unused: `productCount` 0, delete 204, again 404;
- bad id 400.
