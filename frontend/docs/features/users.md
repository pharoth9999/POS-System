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
- What a user did is on the Activity page, see `activity.md`.

## Why this way
The page mirrors existing backend endpoints and shared frontend components. Keeping list filtering and pagination on the server avoids loading all accounts into the browser.

## Limits
The backend currently supports username/full-name search and pagination, but no server-side role/status filter. The page therefore does not display filters that would only work on the currently loaded page.

## How to test
Run `npm test`, `npm run type-check`, `npm run check:lint`, and `npm run build`. Use an authenticated ADMIN session and confirm the page requests `/users`; create/edit/status/reset actions call the corresponding API routes.
