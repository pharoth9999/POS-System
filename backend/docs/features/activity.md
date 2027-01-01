# Activity (what everyone did)
**Date:** 2027-01-01 · **Author:** POS team (with Claude)

## What it does
`GET /api/activity` lists the audit log for admins: who did what, to which record, and when, newest first and paged.

| Query | Meaning |
| --- | --- |
| `userId` | Only what this user did |
| `area` | One group of entities from `AUDIT_AREAS` (`products`, `stock`, `sales`, `transfers`, `members`, `suppliers`, `users`, `signIn`) |
| `from`, `to` | `YYYY-MM-DD`, Cambodia calendar days, both included; either can be left out |
| `page`, `limit` | The shared paging |

A bad value returns 400. No session returns 401, and a cashier gets 403. An unknown `userId` returns an empty list.

## How it works
- `ActivityController` (`modules/audit/activity.controller.ts`) calls `AuditService.findAll(query)`.
- `findAll()` and `findForUser()` (`GET /users/:id/activity`) share the same paging code, so both return the same entry shape.
- Each entry has `actor` (id, username, fullName, role), `target` (code, name, nameEn, looked up when read) and `before` / `after` passed through `withoutSecrets()`.
- A transfer's `target.code` is `TRF-<year>-<id>`. It was null before this change.

## Behind the scenes
Request: `GET /api/activity?userId=1&area=products&from=2027-01-01&to=2027-01-01&limit=1`

```json
{
  "items": [
    {
      "id": "13",
      "createdAt": "2027-01-01T09:36:03.441Z",
      "action": "CHANGE_PRICE",
      "entity": "product",
      "entityId": "1",
      "actor": {
        "id": "1",
        "username": "admin",
        "fullName": "Administrator",
        "role": "ADMIN"
      },
      "target": {
        "code": "8851234500017",
        "name": "ឆ្នាំងបាយ Sharp 1.8L",
        "nameEn": "Sharp rice cooker 1.8L"
      },
      "before": {
        "buyPrice": "18.50",
        "sellPrice": "88.00"
      },
      "after": {
        "buyPrice": "10.00",
        "sellPrice": "88.00",
        "purchaseId": "1"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 1,
    "total": 9,
    "totalPages": 9
  }
}
```

```mermaid
sequenceDiagram
  participant A as Admin
  participant G as Global guards
  participant C as ActivityController
  participant S as AuditService
  participant DB as PostgreSQL
  A->>G: GET /activity with session cookie
  G->>C: ADMIN only
  C->>S: findAll(query)
  S->>DB: page of audit_log, newest first
  S->>DB: names of actors and records
  S-->>A: entries without secrets
```

## Why this way
The endpoint sits in the audit module because it isn't about one user. Dates are calendar days because the shop thinks in days, and the backend owns the time zone.

## Trade-offs
Names are looked up when read, which keeps the log small but shows today's name on old entries.

## Limits
- Categories, units, shop settings and exchange rates aren't audited, so they never appear.
- A normal sale isn't audited (it has its own record); only a cancelled one is.

## How to test
`npm run test:e2e -- test/users-activity.e2e-spec.ts` against a migrated and seeded database.
