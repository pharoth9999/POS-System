# Product categories and units

**December 3, 2026 · PENG SEYHA with Codex**

## Using the API

An administrator can add new categories and units at any time. Both administrators and cashiers can list them. Requests use the session cookie issued by `POST /api/auth/login`.

| Method | Path under `/api` | Body or query | Success |
| --- | --- | --- | --- |
| GET | `/categories`, `/units` | Optional `page`, `limit`, `search` across both names | 200 with `items` and `meta` |
| POST | `/categories` | Required `nameKm`, optional `nameEn` | 201 with created category |
| POST | `/units` | Required `nameKm` and `abbreviation`, optional `nameEn` | 201 with created unit |
| PATCH | `/categories/:id`, `/units/:id` | One or more editable fields from the corresponding POST body | 200 with updated entry |
| PATCH | `/categories/:id/active`, `/units/:id/active` | `{"isActive": false}` to deactivate or `true` to reactivate | 200 with updated entry |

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
