# User management
**Date:** 2026-03-10 · **Author:** POS team (with Codex)

## What it does
The admin Users page loads accounts from the backend, supports server-side search and paging, and lets admins create, edit, activate, deactivate, and reset passwords for accounts. It renders only data returned by the API; there are no seeded or hard-coded example rows in the view.

## How it works
- `UsersView.vue` loads `/users` through `userService.list()` on mount and whenever the search, page, or page size changes.
- The create, edit, activation, and password-reset actions call their matching user service methods. The backend remains the source of truth for uniqueness, roles, password hashing, and self-deactivation protection.
- Table rows display backend fields: name, username, role, active status, and last login. Role and active status use pill badges. Empty and network error states are translated.
- Search is debounced; request sequence ids prevent an older response from replacing newer results.
- User creation and changes refresh the current server-backed list and show translated toast feedback.
- Each name links to the user's page (`/users/:id`, `UserDetailView.vue`, route `userDetail`, sidebar item Users).

## User page: Activity and Account history (2026-12-11)
- The header shows the account (`userService.get`): name, @username, role, status, last login, created date.
- Two tabs read `GET /users/:id/activity` through `userService.activity(id, query)`, newest first, paged on the server:
  - **Activity** (`direction=by`): what this user did. Columns: date and time, action pill, record (type, name, code), details, ⟩.
  - **Account history** (`direction=on`): what was done to this account (created, edited, reset password…), with a **By** column for who did it.
- Filters: period (All time / Today / Last 7 days / Last 30 days → `from`, midnight in Phnom Penh, see `periodStart()`) and, on Activity only, area (`AUDIT_AREAS` in `types/audit.ts`, mirroring the backend).
- Details column: up to two changed fields ("Sell price: $12.00 → $15.00", "+1 more"), or "3 products" for stock and transfer entries.
- ⟩ opens a right drawer: when, who, the record, then every recorded field. With before and after, changed rows are highlighted; with only one side (a create), one Value column.
- `utils/audit.ts` holds the logic: `actionTone()` + `AUDIT_TONE_CLASS` (green adds, blue changes, red removes, amber passwords, grey sign-in), `fieldChanges()`, `auditSummary()`, `auditValue()` (money, dates, roles, yes/no, "N items") and `humanize()`, the fallback label for an action, entity or field with no `userActivity.*` translation.
- Record names come from the backend's `target` (looked up when read); a transfer is named `TRF-0004` with `transferCode()`. Members and other users link to their pages.
- `BaseTable` gained `row-class` (a function of the row) for the drawer's highlighted rows.

## Why this way
The page mirrors existing backend endpoints and shared frontend components. Keeping list filtering and pagination on the server avoids loading all accounts into the browser.

## Limits
Activity shows only what the backend audits. Categories, units, shop settings and exchange rates aren't audited yet, and sales are only audited when voided. Record names are today's names: a renamed product shows its new name on old entries.

The backend currently supports username/full-name search and pagination, but no server-side role/status filter. The page therefore does not display filters that would only work on the currently loaded page.

## How to test
Run `npm test`, `npm run type-check`, `npm run check:lint`, and `npm run build`. Use an authenticated ADMIN session and confirm the page requests `/users`; create/edit/status/reset actions call the corresponding API routes. Tests: `views/__tests__/UserDetailView.spec.ts` (tabs, filters, drawer, 404), `utils/__tests__/audit.spec.ts`, and the name link in `UsersView.spec.ts`. By hand: open Users → a name, change a product price as that user, and check the Activity tab and drawer.
