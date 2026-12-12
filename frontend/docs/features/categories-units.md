# Product categories and units

**December 7, 2026**

## What it does

Administrators can open Categories or Units from the admin sidebar, search by Khmer or English name, and add, edit, deactivate or reactivate entries. Inactive entries remain visible. The labels, validation messages and toasts are available in both languages.

## How it works

`CategoriesView.vue` and `UnitsView.vue` render the shared `CatalogManagement.vue` component on `/categories` and `/units`. The existing admin route guard protects both. The view uses `BaseTable`, `BaseModal`, `usePagination` and `useToast`. The category and unit services use the shared cookie-authenticated Axios client and the request and response shapes in `src/types/`.

## Behind the scenes

Typing a name sends a debounced `GET /api/categories?search=...` or `GET /api/units?search=...`. Both return `200` with `items` and pagination `meta`. Saving a new unit sends `POST /api/units` with a required `nameKm` and an optional `nameEn` (no abbreviation since 2026-12-11; quantities show the unit name instead). A successful response is `201` with the created unit. Edits use `PATCH /api/units/:id`. Confirming deactivation sends `PATCH /api/units/:id/active` with `{"isActive":false}`. The response returns the updated unit and the UI reloads the current list.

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

## Table design (2026-12-07)
Both pages follow the product-table mockup: one white card holding everything.
- **Toolbar:** a pill with the count ("ប្រភេទ • 12 មុខ"), a search box with an icon (`BaseSearchInput`), and a status filter ("ស្ថានភាពទាំងអស់" / active / inactive). The status filter is sent to the API as `isActive`, so paging and the count stay correct.
- **Table:** `BaseTable flush`, so there's no second border inside the card. Rows scroll inside the card (`max-height="max(18rem, calc(100dvh - 21rem))"`) with a sticky header, so the toolbar and pager stay on screen. Khmer names are in bold. Status is a pill: green for active, red for inactive. Edit and Deactivate / Activate are text buttons.
- **Footer** (`BasePagination`): "បង្ហាញ 1–10 នៃ 45", a page-size `BaseSelect` that opens upwards (`placement="top"`, "ក្នុងមួយទំព័រ": 10 / 20 / 50 / 100; 10 per page by default; changing it goes back to page 1), and numbered pages with "…" (`utils/pagination.ts` `pageItems`: three pages around the current one, the first and last page, and "…" for anything hidden: 1 2 3 … 5).

## Row actions (2026-12-07)
Each row's actions sit behind a ⋮ button (`BaseActionMenu`): Edit, Deactivate (red) or Activate (green), and Delete (red). The menu opens below the button, or above it near the bottom of the screen, and works with the keyboard (↑ ↓, Esc).

## Delete (2026-12-07)
Each list row carries `productCount` from the API, and the ⋮ menu's **Delete** depends on it:
- **0 products:** Delete (red) asks "Delete {name}? This can't be undone." and then calls `DELETE /categories/:id` (or `/units/:id`).
- **1 or more:** Delete is disabled, with "Used by 12 products" written under it and "Used by 12 products. Deactivate it instead." as the tooltip. It's written in the menu too, because tooltips don't show on disabled buttons in every browser. Deactivate stays as it was.
- **Race:** if a product was added after the list loaded, the API answers 409. The dialog then explains and offers **Deactivate instead**, and the list reloads so the menu shows the new count.

## Why this way

Both lists use the same table, form and confirmation behavior. The units form has the same two name fields and uses the unit DTO limits (50 characters). This uses the live endpoints because the catalog API landed on main via PRs #16 and #23.

## Trade-offs

Search is server-side and uses the API's name filters. Blank optional fields are omitted because the backend rejects empty strings and null in write requests.

## Limits

An existing English name cannot be cleared through the current API. Leaving it blank keeps it unchanged. Units that already have an abbreviation keep it (the form never sends one), and it still shows next to quantities in the stock-in history.

## How to test

Run `npm run check:lint`, `npm run type-check`, `npm test` and `npm run build-only` in `frontend`. Sign in as an admin and open Categories and Units from the sidebar. Search using Khmer and English names, add an entry, edit it, cancel a status change, and then confirm deactivation and reactivation. Switch the interface language and check the labels and toasts. `CatalogManagement.spec.ts` exercises these workflows with service mocks, including the status filter. `BasePagination.spec.ts` and `utils/__tests__/pagination.spec.ts` cover the footer.
