# Authentication and authorization
**Date:** 2026-11-30 · **Author:** POS team (with Codex)

## What it does
The API authenticates users with a 12-hour `access_token` cookie. Every protected request verifies the token and reloads the user, so deactivated accounts and changed roles take effect immediately. User management routes require an ADMIN role.

## How it works
- `POST /api/auth/login` looks up the normalized username, compares its bcrypt hash, checks that the user is active, updates `last_login_at`, writes `LOGIN`, and sets an HttpOnly cookie.
- Login is limited to five attempts per source IP in any rolling 60-second window; a sixth attempt returns 429.
- `POST /api/auth/logout` is public so an expired or malformed session can still be cleared. It records the user id when the cookie is valid, otherwise writes an audit row with no user id, then clears the cookie.
- `GET /api/auth/me` is protected and returns the authenticated user’s public fields.
- `PATCH /api/auth/password` requires the old password and changes only the authenticated user’s password, then audits `PASSWORD_CHANGE`. A wrong old password returns 400, not 401, so the frontend’s 401 handler does not log the user out.
- `JwtStrategy` extracts the JWT from the `access_token` cookie, verifies HS256 and expiry, validates the claims, and rejects inactive users. `JwtAuthGuard` is registered globally; `@Public()` opts login, logout, and `/api/health` out of authentication.
- `RolesGuard` checks `@Roles(...)` metadata after authentication. `UsersController` requires `Role.ADMIN` at class level.

## Behind the scenes
- Request path: cookie-parser middleware → global `JwtAuthGuard` → global `RolesGuard` → controller → service → TypeORM.
- `cookie-parser` populates `request.cookies`; Passport’s `JwtStrategy` reads `access_token`, verifies the signature and expiry, and delegates strict claim and active-user validation to `AuthService.authenticatePayload`. The validated public user is attached to the request.
- Login database work selects the user including `password_hash`, updates `last_login_at`, then inserts an `audit_log` row. The hash column is excluded from normal selects and the login response is assembled from an explicit public-field mapping.
- Invalid or expired cookies and inactive accounts receive 401. A valid user without the required role receives 403. Login uses one 401 message for an unknown username, wrong password, or inactive user. Requests over the login limit receive 429.
- SQL logging was not captured during this change; queries are issued by TypeORM’s query builder/repository.

```mermaid
sequenceDiagram
  participant C as Client
  participant M as Cookie parser
  participant J as JwtAuthGuard
  participant R as RolesGuard
  participant H as Handler
  participant DB as PostgreSQL
  C->>M: Request with access_token cookie
  M->>J: Parsed cookie
  J->>DB: Verify signature, load active user
  J->>R: Attach current user
  R->>H: Check route role metadata
  H->>DB: Execute request operation
  H-->>C: Response
```

## Why this way
Reloading the account on each request applies deactivation and role changes without waiting for token expiry. Public logout lets clients clear stale cookies. The current database role, not the token’s role claim, drives authorization.

## Trade-offs
The API uses Node’s built-in `crypto` for HS256 signing and verification, avoiding another runtime package. JWT revocation is not stored server-side; deactivation blocks requests immediately, while other tokens remain valid until expiry.

## Limits
Login throttling is in-memory and per application process; run a shared store such as Redis if the API scales to multiple instances. Logout is best-effort audited for malformed or expired tokens with a null user id. The current guard authenticates every route by default; new public endpoints must use `@Public()` deliberately.

## How to test
Run `npm run type-check` and `npm run check:lint`. With the API and database running, log in, retain the cookie, call `/api/auth/me`, and call `/api/auth/logout`. Verify a cashier receives 403 from `/api/users` and that `/api/health` remains public.
