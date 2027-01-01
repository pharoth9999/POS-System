# Activity page
**Date:** 2027-01-01 · **Author:** POS team (with Claude)

## What it does
Admins see who did what, when, and what changed (`/activity`, sidebar item under Users). They can filter by person, type and date, and open an entry to see the values before and after.

## How it works
- `ActivityView.vue` loads `activityService.list(query)` and pages on the server. Changing a filter goes back to page 1.
- Date choices: all, today, yesterday, last 7 days, last 30 days, or a custom range. `activityRange()` turns them into `from` / `to` calendar days.
- Computers show a `BaseTable`; phones show cards. The eye button, or a tap on a card, opens `ActivityDetailsDrawer`.
- `utils/audit.ts` holds the logic: `actionTone()` + `AUDIT_TONE_CLASS` (pill colours), `fieldChanges()`, `auditSummary()`, `auditValue()` and `humanize()` (the fallback for a name with no translation).
- `useAuditText()` turns actions, fields and values into Khmer or English, and ids (location, category, unit, supplier) into names.

## Behind the scenes
Choosing Sok Dara, Products and prices and a custom range sends:

`GET /api/activity?page=1&limit=20&userId=2&area=products&from=2026-12-26&to=2027-01-01`

The response is described in `backend/docs/features/activity.md`.

```mermaid
flowchart LR
  F[Filters] --> V[ActivityView] --> S[activityService] --> B[GET /activity]
  B --> V --> L[Table or cards] --> D[Details drawer]
```

## Why this way
Filtering on the backend keeps paging and totals right, however long the log gets.

## Trade-offs
The list shows a short summary to stay readable. The drawer has every recorded field.

## Limits
- Changes to categories, units, shop settings and exchange rates aren't recorded, so they don't show. Normal sales are in Sales history; only cancelled ones appear here.
- The person filter lists current users. Entries by a deleted user still show under All people.
- Record names are today's names. Stock entries show how many products moved, not each name.

## How to test
`npm test` (`ActivityView.spec.ts`, `audit.spec.ts`, `AdminLayout.spec.ts`). By hand: change a product price, open Activity, choose Products and prices, and open the entry.
