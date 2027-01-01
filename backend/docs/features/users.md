# User management
**Date:** 2026-12-01 · **Author:** POS team (with Codex)

## What it does
Admins can search and page through users, create accounts, edit names and roles, toggle account status, reset passwords, and soft-delete accounts after at least 10 days of deactivation. Users can change their own password after providing the current password.

## How it works
- `GET /api/users` accepts the shared `PaginationQueryDto` (`page`, `limit`, `search`).
- `POST /api/users` creates a cashier by default and bcrypt-hashes passwords with cost 12.
- `PATCH /api/users/:id` updates `fullName` and/or `role`.
- `PATCH /api/users/:id/active` accepts `{ "isActive": boolean }`; an admin cannot deactivate their own account.
- `DELETE /api/users/:id` soft-deletes only accounts deactivated for at least 10 days. The row remains for historical foreign keys; normal queries and login exclude it.
- `POST /api/users/:id/reset-password` accepts `{ "newPassword": string }` and records a reset audit event.
- `GET /api/users/:id/activity` (2026-12-11) returns audit entries, newest first, paged: `direction=by` (default) what the user did (`audit_log.user_id`), `direction=on` what was done to the account (entity `user`, `entity_id` = the user). Filters: `area` (a group of entities, `AUDIT_AREAS` in `audit/audit-areas.ts`) and `from` (ISO time). Unknown user 404, bad id/direction/area/from 400. Each entry has `actor` (id, username, fullName, role), `target` (code, name, nameEn of the record, looked up when read; null for sign-in) and `before` / `after` without secret-looking keys or storage keys (`withoutSecrets()`).
- Everyone's activity in one list is `GET /api/activity`, see `activity.md`.
- `PATCH /api/auth/password` accepts `{ "oldPassword": string, "newPassword": string }` for the authenticated user.
- The global JWT guard authenticates all routes by default and the user controller requires ADMIN. Password hashes are excluded from normal database selects and response serialization.
- User create, edit, activation/deactivation, admin reset, and self password change append audit rows. Audit payloads omit password hashes and plaintext passwords.

## Behind the scenes
- Request path: cookie parser → global JWT guard → global roles guard → validation pipe → controller → service → TypeORM.
- `UsersService` writes the user mutation and then writes an `audit_log` row containing the acting user, target user, action, and safe before/after fields.
- Self password change explicitly selects `password_hash`, compares the supplied old password with bcrypt, hashes the replacement at cost 12, saves it, and writes `PASSWORD_CHANGE`.
- Duplicate usernames return 409; missing users return 404; self-deactivation returns 400; an incorrect old password returns 401. Validation errors return 400.
- The activity route goes `UsersService.activity()` → `AuditService.findForUser()`: the users module never reads `audit_log` itself. Names are looked up per entity in one query each (`TARGET_SQL` in `audit.service.ts`), including soft-deleted users.
- SQL logging was not captured during this change; queries use TypeORM repositories.

```mermaid
sequenceDiagram
  participant A as Admin or user
  participant G as Global guards
  participant C as Controller
  participant S as Service
  participant DB as PostgreSQL
  A->>G: Request with access_token cookie
  G->>G: Verify active account and role
  G->>C: Allow authorized request
  C->>S: Validated operation and actor id
  S->>DB: Mutate user and append audit row
  S-->>A: Safe user response or success
```

## Why this way
Separate active-status and password routes keep ordinary profile edits from silently changing access or credentials. Deactivation preserves historical references from sales and audit records. Audit snapshots include only non-secret account fields.

## Trade-offs
User mutation and audit insert are separate repository operations; if an audit insert fails after a mutation, the request errors but the user change may already be committed.

## Limits
Activity names are looked up when read, so a renamed or deleted record shows its current name or none. Categories, units, settings and exchange rates aren't audited yet. A new audited entity must be added to `AUDIT_AREAS` (and `TARGET_SQL` for a name).

The backend uses `fullName` in request/response JSON, mapped to the database `full_name` column by the naming strategy. `deactivated_at` records the start of the inactivity window; `deleted_at` is the soft-delete timestamp. Existing inactive rows receive a fresh 10-day grace period in the migration. Search uses case-insensitive substring matching.

## How to test
Run `npm test`, `npm run type-check`, and `npm run check:lint`. E2E tests require a migrated and seeded PostgreSQL database and cover admin-only access, duplicate usernames, self-deactivation, and old-password checking. `test/users-activity.e2e-spec.ts` covers both directions, areas, `from`, paging, no password hash in the output, and the 400/403/404 cases; `audit/audit-areas.spec.ts` covers the key filter.
