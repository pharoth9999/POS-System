# Members

**December 8, 2026**

## What it does

Admins and cashiers can view the member directory, search by name, phone, or member code (`MBR-xxxxx`), open a member's profile to inspect visit count, total spend, debt balance, purchase history, and debt payments, and register new members. Admins can also edit member details and delete members who have no unpaid debt (`debtBalance = 0.00`).

## How it works

- `MembersView.vue` renders at `/members` (`AdminLayout`) and `/pos/members` (`CashierLayout`, linked from the cashier top bar in `CashierLayout.vue`) so cashiers can register members directly from the POS workspace.
- `MemberDetailView.vue` renders at `/members/:id` and `/pos/members/:id`, showing summary KPI cards and tables for recent purchases and debt payment history.
- On the cashier sales screen, **Add member** appears beside the member search field. The form shares `MemberFields.vue` with the member directory. Saving creates the member with `POST /api/members` and selects them for the current sale. The form shows validation and duplicate-phone errors so the cashier can correct the entry.
- `MemberLevelBadge.vue` displays the `Silver`, `Gold`, `Diamond`, or `Standard` pill using the stock-status badge shape and distinct tier colors; Standard is gray and Silver is silver-toned.
- `memberService.ts` wraps `GET /members`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, and `DELETE /members/:id` using the types in `src/types/member.ts`.

## Behind the scenes

Typing in `BaseSearchInput` debounces (`300 ms`) and queries `GET /api/members?search=...&page=...&limit=...`. Adding a member opens a right-side `BaseModal` drawer (`POST /api/members`); clicking outside closes the drawer while keeping the typed draft, **Clear all** resets the draft after confirmation, and saving clears the draft. Row actions use `BaseActionMenu`: everyone sees **View details**, while `auth.isAdmin` unlocks **Edit member** and **Delete member** (disabled with `"Cannot delete a member with unpaid debt."` whenever `debtBalance > 0`).

```mermaid
sequenceDiagram
  participant Admin
  participant View as MembersView
  participant Service as memberService
  participant API as POS API
  Admin->>View: Click Delete member & confirm
  View->>Service: remove(id)
  Service->>API: DELETE /api/members/:id
  alt debtBalance > 0
    API-->>View: 409 Conflict
    View-->>Admin: Error toast & list refresh
  else debtBalance = 0
    API-->>View: 204 No Content
    View->>API: Reload current page
    View-->>Admin: Success toast
  end
```

## Why this way

Sharing `MembersView.vue` and `MemberDetailView.vue` between `AdminLayout` and `CashierLayout` avoids duplicating screens while respecting role rules (`auth.isAdmin` hides admin-only edit/delete actions from cashiers). Matching `UsersView.vue`'s drawer, table, and `BaseActionMenu` keeps the two directory screens visually consistent.

## Trade-offs

Because the backend `UpdateMemberDto` rejects `null` and empty strings via `@Optional()`, leaving `phone` blank when editing omits `phone` from the `PATCH` body rather than clearing an existing phone number.

## Limits

The in-checkout POS member picker inside `PosView.vue` is deferred until the Sales screen (Card 2) replaces its placeholder. `useCartStore().memberId` is already prepared for it.

## How to test

- Unit / component tests: `npm test` (`src/views/__tests__/MembersView.spec.ts` and `src/locales/__tests__/locales.spec.ts`).
- Full check: `npm run check:lint && npm run type-check && npm test && npm run build-only`.
