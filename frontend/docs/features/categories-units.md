# Product categories and units

**December 7, 2026**

## What it does

Administrators can open Categories or Units from the admin sidebar, search by Khmer or English name, and add, edit, deactivate or reactivate entries. Inactive entries remain visible. The labels, validation messages and toasts are available in both languages.

## How it works

`CategoriesView.vue` and `UnitsView.vue` render the shared `CatalogManagement.vue` component on `/categories` and `/units`. The existing admin route guard protects both. The view uses `BaseTable`, `BaseModal`, `usePagination` and `useToast`. The category and unit services use the shared cookie-authenticated Axios client and the request and response shapes in `src/types/`.

## Behind the scenes

Typing a name sends a debounced `GET /api/categories?search=...` or `GET /api/units?search=...`. Both return `200` with `items` and pagination `meta`. Saving a new unit sends `POST /api/units` with a required `nameKm` and `abbreviation`, and an optional `nameEn`. A successful response is `201` with the created unit. Edits use `PATCH /api/units/:id`. Confirming deactivation sends `PATCH /api/units/:id/active` with `{"isActive":false}`. The response returns the updated unit and the UI reloads the current list.

```mermaid
sequenceDiagram
  participant Admin
  participant View as CatalogManagement
  participant Service as Category or unit service
  participant API as POS API
  Admin->>View: Confirm deactivation
  View->>Service: setActive(id, {isActive:false})
  Service->>API: PATCH /api/units/:id/active
  API-->>View: 200 with updated unit
  View->>API: Reload current list
  View-->>Admin: Updated status and success toast
```

The view uses `toApiError` for invalid input (400), missing entries (404), duplicate names (409), and connection failures. It keeps the modal open when saving fails.

## Why this way

Both lists use the same table, form and confirmation behavior. The units form adds an abbreviation field and uses the unit DTO limits. This uses the live endpoints because the catalog API landed on main via PRs #16 and #23.

## Trade-offs

Search is server-side and uses the API's name filters. Blank optional fields are omitted because the backend rejects empty strings and null in write requests.

## Limits

An existing English name or abbreviation cannot be cleared through the current API. Leaving it blank keeps it unchanged. A legacy unit with a null abbreviation can still be edited. New units require an abbreviation.

## How to test

Run `npm run check:lint`, `npm run type-check`, `npm test` and `npm run build-only` in `frontend`. Sign in as an admin and open Categories and Units from the sidebar. Search using Khmer and English names, add an entry, edit it, cancel a status change, and then confirm deactivation and reactivation. Switch the interface language and check the labels and toasts. `CatalogManagement.spec.ts` exercises these workflows with service mocks.
