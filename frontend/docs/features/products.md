# Products page

**December 8, 2026** · Thy Pharoth (with Claude)

## What it does

`/products` lists every product with its stock at one location, following the products mockup: a "Warehouse A • 248 products" count, then search, category and status filters. Then a table of image, name, SKU, unit, buy price, sell price, stock, stock status and a ⋮ menu. An admin can add and edit products (with an image), deactivate or reactivate them, and export the filtered list as Excel or CSV.

## How it works

- **Data:** `stockService.products(query)` calls `GET /stock/products` (backend `docs/features/stock.md`). Each row is a `ProductStock`: the product plus `quantity`, `held`, `available` and `stockStatus` at the chosen location.
- **Filters** all run on the backend, so the count and the pages only count matching products:
  - `locationId`: always the first active location (Warehouse A), named in the count text. There's no location dropdown (removed on request); the Stock page shows the other locations.
  - `search` (250 ms debounce) and `categoryId`.
  - The status dropdown sends `stockStatus=IN_STOCK|LOW|OUT`, or `isActive=false` for **Inactive**. "All statuses" shows active and inactive products together; inactive ones carry an "Inactive" tag after the name.
  - Changing any filter goes back to page 1. The page size starts at 10.
- **Stock column:** on hand at the location, red when out. When some of it is held for transfer requests, a second line shows what's still available.
- **Status badge:** `<StockStatusBadge>` shows the backend's `stockStatus`. The page never compares quantities itself, so it can't disagree with the backend's threshold (OUT at 0, LOW at or below `settings.low_stock_threshold`, 10 while unset).
- **Add / edit:** `ProductEditorModal` (shared with Stock in's "+ Create product": the drawer, the quick add and the save live there; the page passes the product, categories and units and reloads on `saved`) wraps `ProductForm` in a `BaseModal` with `placement="right"`: a drawer that slides in from the right, like Add user, with Cancel / Save stuck to the bottom. The image is a `BaseImageDropzone`: drop a file on the dashed box or click "browse". It shows the current thumbnail with a Remove link. `ProductForm` checks the type (JPEG, PNG, WebP) and size (2 MB) before anything is sent, and previews the file with an object URL.
  On save, the view creates or updates the product first, then uploads the image (`POST /products/:id/image`, multipart) or removes it (`DELETE /products/:id/image`).
  If only the image fails, the product is still saved: the modal closes and an error toast explains why the image wasn't (too large, wrong type, storage down).
- **View an image:** a product's thumbnail in the table is a button. It opens `BaseImageViewer` with the full-size `imageUrl` (the thumbnail only while the full image is missing), full screen on a dark backdrop. Escape, ✕ or a click outside the image closes it.
- **Add a category or unit without leaving the form:** the Category and Unit dropdowns start with "+ Add category" / "+ Add unit" (`BaseSelect` `add-label`). It opens a small modal over the drawer with `CatalogEntryForm` (the same form as the Categories and Units pages). On save, `ProductEditorModal` calls `categoryService.create()` / `unitService.create()`, adds the new entry to the lists, and selects it in the product form through `ProductForm`'s exposed `choose()`. Everything typed in the product form stays. A duplicate name shows "That name is already in use." in the small modal. Escape closes only the small modal (`BaseModal` keeps a stack of open modals).
- **Deactivate / activate:** the ⋮ menu, then a confirmation modal.
- **Delete:** the ⋮ menu's last item. Each row carries `usage` (sales, purchases, transfers, stock rows) from the backend. If any count is above 0, Delete is disabled and its hint and tooltip say why, e.g. "Has 37 sales and stock history" (`Intl.ListFormat` joins the parts in the current language). Otherwise it asks "Delete {name}? This can't be undone." and calls `DELETE /products/:id`. If the backend refuses (409: used since the list loaded), the modal says so, offers **Deactivate instead**, and the list reloads with fresh counts. Past sales are safe either way: the backend never deletes a product anything points at.
- **Export:** the "Export" menu (`BaseActionMenu` with `text`) downloads `GET /products/export?format=xlsx|csv` with the current search, category and Inactive filters. The stock filter doesn't apply: the export has no stock columns. The file name comes from `Content-Disposition`, which the backend exposes through CORS. `saveFile()` saves it through a temporary link.
- **Layout:** the page fills the screen like the transfers page: the card reaches the bottom, `BaseTable flush fill` scrolls only the rows, and `BasePagination` sits in the footer.

## Behind the scenes

- `loadProducts()` numbers each request and ignores an answer that arrives after a newer one, so fast filter changes can't show stale rows.
- If a filter leaves the current page past the end (e.g. after deactivating the last row of the last page), it jumps to the last page and reloads.
- Categories and units are loaded once (every page of each) for the category filter and the form. Inactive ones only appear in the form when the product already uses them.
- `axios` defaults to JSON in `api.ts`, which would turn `FormData` into JSON, so `uploadImage()` sets `multipart/form-data` and the browser adds the boundary.

## Why this way

- **Stock from the backend, not merged in the browser:** joining `stockService.allLevels()` onto a page of products would make the stock-status filter count only the loaded rows. The backend endpoint keeps paging and totals right.
- **Image saved after the details:** the image route needs a product id, and a failed upload shouldn't lose the typed details.

## Trade-offs

- The Excel/CSV export has no stock columns; it's the import format.
- The location name in the pill comes from `locations.name` (English in the seed); locations have no Khmer name yet.

## Limits

- No CSV import from the page yet: the backend import is a script (`npm run import:products`).
- Prices are shown in USD. The mockup's riel prices would need the exchange rate on this page.
- No bulk actions.

## How to test

- `npm test` runs `src/views/__tests__/ProductsView.spec.ts`: the list and first location, the filters sent to the API, edit with image upload, image failure after a successful save, reactivation, export, and the full-screen image from a thumbnail. Also `ProductForm.spec.ts` (image type/size checks, chosen and removed image), delete (enabled when unused, disabled with the reason, refused with Deactivate instead), `productService.spec.ts` (multipart upload, export file name) `BaseActionMenu.spec.ts` (text trigger), `BaseSelect.spec.ts` (the add row) and `BaseModal.spec.ts` (stacked modals and Escape), `BaseImageViewer.spec.ts` (no caption, backdrop click, Escape above a modal). The quick-add test uses a real Teleport: the test-utils Teleport stub re-creates the drawer's content when a second modal opens, which the browser doesn't.
- By hand: run the backend and `npm run dev`, open `/products`, switch locations, filter by Low stock, then edit a product, choose a PNG, save, and check that the thumbnail appears in the row.
