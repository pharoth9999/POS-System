# Suppliers page
**Date:** 2026-12-28 (first version 2026-12-10) · **Author:** POS team (with Claude)

## What it does
Admins open **Catalog → Suppliers** (`/suppliers`) to see every supplier's code and name, search by either, filter All / Active / Inactive, add a supplier, edit its code or name, deactivate or reactivate it, and delete it while no purchase names it. For a supplier on purchases the trash button is disabled and its tooltip says "Used by N purchases. Deactivate it instead." The Stock in drawer's purchase dropdown lists active suppliers as "code · name".

## How it works
- `views/SuppliersView.vue` (renders `<CatalogManagement kind="suppliers" />`, the form is `components/catalog/SupplierForm.vue`), route `suppliers` in `router/index.ts`, listed under the Catalog group in `AdminLayout.vue` `NAV`.
- Same layout as Categories and Units (`CatalogManagement.vue`): count + Add button row, toolbar with `BaseSearchInput` left and the status `BaseSelect` right, `BaseTable flush`, `BasePagination`, a centred `BaseModal` form, and confirm modals for (de)activation and delete. Rows use `<ActiveStatusButton>` and `<RowEditDeleteActions deletable>`. It doesn't reuse `CatalogManagement` itself, because that component is built around Khmer/English names and product counts.
- `services/supplierService.ts`: `list(query)`, `active()` (all active suppliers, every page, `isActive=true`), `create({ code, name })`, `update(id, { code?, name?, isActive? })`, `remove(id)`. Types in `types/supplier.ts` (`SupplierListItem` = `Supplier` + `purchaseCount`).
- Text: `suppliers.*` and `nav.suppliers` in `en.json` / `km.json`; the generic status, count and toast texts reuse `catalog.*`.

## Behind the scenes
- Search is debounced 250 ms and sent as `search`; the status filter becomes `isActive=true|false`, so paging and the count stay correct.
- The form trims both fields and refuses to call the API while either is empty or too long (code ≤ 50, name ≤ 200), showing "Enter a code … and a name …".
- A 409 (code or name already used, ignoring case) keeps the form open with "Another supplier already uses that code or name." Deactivate sends `PATCH /suppliers/:id` with `{ isActive: false }`.
- Delete sends `DELETE /suppliers/:id`, then toasts and reloads. If a purchase named the supplier after the list loaded, the API answers 409: the modal says it's on purchases, offers "Deactivate instead", and the list reloads so the count is current.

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
- Matches the other Catalog pages so admins see one pattern. Delete only for unused suppliers, because purchases reference suppliers (same rule as categories and units with products).

## Trade-offs
- Suppliers share `CatalogManagement` with Categories and Units (since 2027-01-01; before, it was a near-copy). What differs (service, columns, texts) is in `components/catalog/catalogKinds.ts`.

## Limits
- None known.

## How to test
- `npx vitest run src/views/__tests__/SuppliersView.spec.ts`: columns, status filter, add with trimming, required fields, 409 message, edit, deactivate, delete, Delete disabled with the tooltip for a supplier on purchases, and the 409 message.
- `src/layouts/__tests__/AdminLayout.spec.ts` checks Suppliers is in the Catalog group.
- In the browser: Catalog → Suppliers, add `ABV` / `Angkor Beverages`, try `abv` again (error), deactivate it, then check it's gone from the Stock in supplier dropdown.
