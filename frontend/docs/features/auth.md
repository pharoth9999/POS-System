# Frontend authentication
**Date:** 2026-03-01 · **Author:** POS team (with Codex)

## What it does
The frontend signs users in through the backend’s HttpOnly cookie, restores the session with `/auth/me` after reload, and protects routes by role. It provides a bilingual login page and a shared account menu with password change and logout actions.

## How it works
- `api.ts` is the only Axios instance and sets `withCredentials: true`. On 401, its configured handler clears the Pinia auth state and routes an existing session to `/login`.
- `authService.ts` calls `/auth/login`, `/auth/logout`, `/auth/me`, and `/auth/password`.
- `authStore.ts` keeps the current public user in memory only. `restoreSession()` calls `/auth/me`; no access or refresh token is stored in localStorage.
- `router/guard.ts` restores the session before each navigation, redirects anonymous users to login, and sends users without a route role to their role’s landing page.
- `LoginView.vue` matches the supplied split-card design and translates every visible string in English and Khmer.
- `UserMenu.vue` is shared by both layouts and opens the password-change modal or signs out.

## Behind the scenes
- Startup installs Pinia before the router. The router guard calls `restoreSession()`, which is idempotent and returns the in-flight `/auth/me` request if navigation happens concurrently.
- The browser sends the HttpOnly cookie automatically because Axios credentials are enabled. JavaScript never reads the cookie.
- A 401 from a protected request clears in-memory auth state and redirects an already-authenticated user to login. A login 401 remains on the login page so its generic credential error can be shown.
- API failures are converted with `toApiError()` and displayed using translated UI messages instead of raw server text.

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Router guard
  participant S as Auth store
  participant A as API client
  participant API as Backend
  B->>R: Open protected route
  R->>S: restoreSession()
  S->>A: GET /auth/me
  A->>API: Request with cookie credentials
  API-->>A: User or 401
  A-->>S: Response
  S-->>R: Auth state
  R-->>B: Allowed route or redirect
```

## Why this way
The server-set HttpOnly cookie keeps credentials unreadable to frontend JavaScript. The store holds only the non-secret user profile in memory; reloads recover it from the server.

## Trade-offs
The UI requires the backend to be reachable during session restoration. A network error is treated as no restored session, so the user is sent to login and can retry.

## Limits
Locale preference still uses the existing `pos.locale` localStorage key; authentication tokens and session data do not. The decorative login panel uses CSS illustration rather than a remote image, so the screen remains self-contained.

## How to test
Run `npm test`, `npm run type-check`, `npm run check:lint`, and `npm run build`. Store and router tests cover `/auth/me` restoration and role redirects.
