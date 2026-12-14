# Suppliers page
**Date:** 2026-12-10 · **Author:** POS team (with Claude)

## What it does
Admins open **Catalog → Suppliers** (`/suppliers`) to see every supplier's code and name, search by either, filter All / Active / Inactive, add a supplier, edit its code or name, and deactivate or reactivate it. Suppliers are never deleted. The Stock in drawer's purchase dropdown lists active suppliers as "code · name".

## How it works
- `views/SuppliersView.vue`, route `suppliers` in `router/index.ts`, listed under the Catalog group in `AdminLayout.vue` `NAV`.
- Same layout as Categories and Units (`CatalogManagement.vue`): title + Add button, toolbar with the count, `BaseSearchInput` and a status `BaseSelect`, `BaseTable flush`, `BasePagination`, a centred `BaseModal` form, and a confirm modal for (de)activation. It doesn't reuse `CatalogManagement` itself, because that component is built around Khmer/English names and delete.
- `services/supplierService.ts`: `list(query)`, `active()` (all active suppliers, every page, `isActive=true`), `create({ code, name })`, `update(id, { code?, name?, isActive? })`. Types in `types/supplier.ts`.
- Text: `suppliers.*` and `nav.suppliers` in `en.json` / `km.json`; the generic status, count and toast texts reuse `catalog.*`.

## Behind the scenes
- Search is debounced 250 ms and sent as `search`; the status filter becomes `isActive=true|false`, so paging and the count stay correct.
- The form trims both fields and refuses to call the API while either is empty or too long (code ≤ 50, name ≤ 200), showing "Enter a code … and a name …".
- A 409 (code or name already used, ignoring case) keeps the form open with "Another supplier already uses that code or name." Deactivate sends `PATCH /suppliers/:id` with `{ isActive: false }`.

```mermaid
sequenceDiagram
  participant Admin
  participant View as SuppliersView
  participant API as POS API
  Admin->>View: Add supplier (code, name)
  View->>API: POST /api/suppliers {code, name}
  alt 409
    API-->>View: code or name taken
    View-->>Admin: message in the form
  else 201
    API-->>View: supplier
    View->>API: GET /api/suppliers (reload)
    View-->>Admin: toast + updated list
  end
```

## Why this way
- Matches the other Catalog pages so admins see one pattern; no delete because purchases reference suppliers.

## Trade-offs
- A separate page instead of extending `CatalogManagement`: a little duplicated layout, but no branching for a third entity shape inside the shared component.

## Limits
- None known.

## How to test
- `npx vitest run src/views/__tests__/SuppliersView.spec.ts`: columns, status filter, add with trimming, required fields, 409 message, edit, deactivate.
- `src/layouts/__tests__/AdminLayout.spec.ts` checks Suppliers is in the Catalog group.
- In the browser: Catalog → Suppliers, add `ABV` / `Angkor Beverages`, try `abv` again (error), deactivate it, then check it's gone from the Stock in supplier dropdown.
