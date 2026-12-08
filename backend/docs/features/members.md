# Members
**Date:** 2026-12-08 · **Author:** POS team

## What it does
Staff (both admins and cashiers) can list, search, view, and register loyalty members with an auto-generated code (`MBR-00001`). Admins can edit member names/phones and soft-delete members who have no unpaid debt (`debt_balance = 0`). After each sale, `MembersService.recordSale()` updates visit count, total spend, and tier (`Silver` / `Gold` / `Diamond`).

## How it works
| Endpoint | Who | Body / query | Result |
| --- | --- | --- | --- |
| `GET /api/members` | logged in (`ADMIN`, `CASHIER`) | `search`, `page`, `limit` | `200` `{ items, meta }` |
| `GET /api/members/:id` | logged in (`ADMIN`, `CASHIER`) | | `200` member + `level`, `sales`, `debtPayments` |
| `POST /api/members` | logged in (`ADMIN`, `CASHIER`) | `name`, `phone?` | `201` member |
| `PATCH /api/members/:id` | `ADMIN` | `name?`, `phone?` (at least one) | `200` member |
| `DELETE /api/members/:id` | `ADMIN` | | `204` (or `409` if `debtBalance > 0`) |

**Files**
- `src/modules/members/entities/member.entity.ts`, `entities/member-level.entity.ts`: `members` (with `IDX_members_name_trgm`, `deleted_at`) and `member_levels`. Exports `MEMBER_CODE_SEQUENCE` and `formatMemberCode()`.
- `src/database/migrations/1796700000000-MembersCodeSeqAndSoftDelete.ts`: adds `deleted_at` and `member_code_seq`.
- `src/database/seeds/seed.ts`: seeds `member_levels` (`Silver` $10,000, `Gold` $50,000, `Diamond` $100,000) and 3 sample members when `members` is empty.
- `src/modules/members/dto/member.dto.ts`, `dto/member-response.dto.ts`: `CreateMemberDto`, `UpdateMemberDto`, `MemberResponseDto`, `MemberDetailResponseDto`.
- `src/modules/members/members.service.ts`: CRUD, search, `resolveMemberLevel()`, `getForSale()`, `remove()`, and `recordSale(manager, memberId, saleTotal)`.
- `src/modules/members/members.controller.ts`: HTTP routes with `@ApiCookieSession()`, `@Roles(Role.ADMIN)` on edits/deletes, and Swagger decorators.

**Flow**
1. **Create (`POST /api/members`):** trims `name` and optional `phone` via `@CatalogText`, opens a transaction, reads `nextval('member_code_seq')`, formats `MBR-xxxxx`, inserts the `members` row (`visitCount: 0`, `totalSpend: '0.00'`, `debtBalance: '0.00'`), records `CREATE` in `audit_log`, and returns the member with `level: null`.
2. **Search (`GET /api/members`):** escapes `%`, `_`, `\` in `search`, matches `name`, `phone`, or `code` with `ILIKE`, and orders exact `code` or `phone` matches first, then newest members.
3. **Update (`PATCH /api/members/:id`):** locks the row (`FOR UPDATE`), applies changed fields, writes `UPDATE` to `audit_log`.
4. **Delete (`DELETE /api/members/:id`):** locks the row (`FOR UPDATE`), refuses with `409 Conflict` if `money(debtBalance).gt(0)`, otherwise soft-deletes (`deleted_at = now()`) and writes `DELETE` to `audit_log`.
5. **Sale completion (`MembersService.recordSale`):** called inside the future Sales transaction — locks the member row, increments `visitCount`, adds `saleTotal` with `decimal.js` (`money()`), and recomputes `levelId` from `member_levels.min_total_spend`.

## Behind the scenes
- **Guards & pipes:** Global `JwtAuthGuard` verifies the HttpOnly session cookie; `RolesGuard` enforces `@Roles(Role.ADMIN)` on `PATCH` and `DELETE` routes while leaving `GET` and `POST` open to `CASHIER` and `ADMIN`. `ParseIdPipe` validates `:id`, and `ValidationPipe` strips unknown fields and enforces `@CatalogText` + `@Optional()` (rejecting `null`).
- **SQL (from TypeORM):**
  ```sql
  SELECT nextval('member_code_seq')::text AS seq;
  INSERT INTO "members"("code", "name", "phone", "level_id", "visit_count", "total_spend", "debt_balance", "deleted_at", "created_by", "created_at")
  VALUES ($1, $2, $3, DEFAULT, DEFAULT, DEFAULT, DEFAULT, DEFAULT, $4, DEFAULT)
  RETURNING "id", "visit_count", "total_spend", "debt_balance", "deleted_at", "created_at";
  ```
- **Errors:** Duplicate `phone` triggers PostgreSQL `23505` (`UQ_members_phone`), caught by `onDuplicatePhone()` and mapped to `409 Conflict`. Unknown or soft-deleted `:id` throws `404 NotFoundException`. Deleting a member with `debtBalance > 0` throws `409 ConflictException`.

```mermaid
sequenceDiagram
  participant Admin
  participant Controller as MembersController
  participant Service as MembersService
  participant DB as PostgreSQL
  Admin->>Controller: DELETE /api/members/:id
  Controller->>Service: remove(id, actorId)
  Service->>DB: BEGIN / SELECT ... FOR UPDATE
  alt debt_balance > 0
    Service-->>Admin: 409 Conflict
  else debt_balance = 0
    Service->>DB: UPDATE members SET deleted_at = now()
    Service->>DB: INSERT INTO audit_log (DELETE)
    Service->>DB: COMMIT
    Controller-->>Admin: 204 No Content
  end
```

## Why this way
- `member_code_seq` guarantees unique sequential codes under concurrent requests at the counter without table locks or retry loops.
- Soft delete (`deleted_at`) preserves `sales.member_id` and `debt_payments.member_id` foreign keys while removing the member from lists and searches.
- Refusing deletion when `debtBalance > 0` prevents losing track of unpaid customer credit.

## Trade-offs
- Using `@Optional()` + `@CatalogText(30)` on `UpdateMemberDto.phone` prevents `{ "phone": null }` errors, at the cost that an existing phone cannot be cleared back to `null` (only replaced with another number).
- `findById()` queries the latest 20 `sales` and 20 `debtPayments` directly because the Sales and Debts modules are not built yet; once they land, those tables populate automatically without changing the member detail contract.

## Limits
- `SalesService` (Card 2) and `DebtsService` are currently stubs, so `recordSale()` is verified via a transaction in `members.e2e-spec.ts` until POS checkout is wired.
- `MembersView` POS-cart picker integration waits on `PosView.vue` (Card 2).

## How to test
- Unit tests: `npm test` (`src/modules/members/members.service.spec.ts` covers `resolveMemberLevel` thresholds and `formatMemberCode`).
- E2E tests (requires `npm run db:up`, `migration:run`, `seed`): `npx vitest run --config ./vitest.config.e2e.ts test/members.e2e-spec.ts`.
- Full check: `npm run check:lint && npm run type-check && npm test && npm run migration:check && npm run test:e2e`.
