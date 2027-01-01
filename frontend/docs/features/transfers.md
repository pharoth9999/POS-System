# Stock transfers
**Date:** 2026-12-04 · **Author:** POS team (with Claude)

> **Update 2026-12-11: a request ships at once.** "Send request" now moves the stock straight to In transit (backend), the confirmation says so
> ("The stock leaves {from} now … until {to} confirms"), and the page returns to the list filtered on In transit. The status filter has no Requested any more;
> older requests still waiting show their Requested badge with Send / Cancel under All (`canDo` is unchanged for them).

## What it does
One page, **Transfers**, moves stock Warehouse A → Warehouse B → Shop C.
- The **admin** opens it from the sidebar (`/transfers`) and can:
  - request stock;
  - send requests, or send without a request;
  - receive deliveries;
  - decide what happens to shortages.
- The **cashier** opens it from the POS top bar (`/pos/transfers`). They request stock for Shop C from Warehouse B, cancel their requests, and confirm what arrived.

The rules are in `backend/docs/features/transfers.md`.

## How it works
- **Request page** `views/TransferCreateView.vue`: **Request stock** opens it at `/transfers/new` (admin) or `/pos/transfers/new` (cashier). **Send without request** opens it with `?mode=send` (admin only).
- **Request page on a phone or tablet** (below `xl`): two steps. The products step has a route button (a window to pick the route, admin only) and, once something is added, a truck button "N products in the truck". It opens the chosen lines (`?step=review`, so Back returns to the products), each with −, quantity, + and remove. Removing the last line, or reloading, returns to the products.
  - **Left:**
    - a line naming the sender ("ផលិតផលនៅ **ឃ្លាំងពូជា** · ស្តុកបង្ហាញគឺចំនួនដែលអាចផ្ទេរបាន"), which follows the route dropdown;
    - a search box and the shared category picker (`CategoryPicker`, the same one as the cashier's Sell screen), whose list shows only the categories with a product matching the current search (chips replaced 2026-12-10);
    - a grid of small product cards (square photo, name, **available** stock; at least 8.5rem wide, so 4–5 fit per row on a laptop). No price: a transfer moves stock, it isn't a sale (price removed 2026-12-10).
    Out-of-stock cards are disabled. Tapping a card adds 1, or one more if it's already chosen.
  - **Right:**
    - the route at the top: for the admin a dropdown ("ពី: ឃ្លាំងពូជា → ទៅ: ផ្ទះ" / "ពី: ផ្ទះ → ទៅ: ផ្សារ"; changing it reloads the product grid for that sender and clears the chosen lines); for the cashier, who has only B → C, plain text. Shop C never sends. (The sender tabs on the left were removed 2026-12-07.)
    - the chosen products, each a `LineItemRow` like the Sell screen's cart: name • code, the available stock, −, a typed quantity and the trash (− at 1 removes it). Tapping the product card adds one, up to the available amount, and typing more shows "Warehouse A has only 85 available." and blocks the submit;
    - remove, Clear all, the total ("2 items • 35 units"), and the submit button.
  - **Confirmation:** Send request / Send now first checks the form, then opens a confirmation with the route, each product × quantity, the totals, and what will happen (held at the sender, or leaving now). Only confirming calls the API; Back returns to the form.
  - After a 409 (someone took the stock first) the page reloads the stock and keeps the chosen lines. After success it returns to the list on the right tab (`?tab=open` or `inTransit`).
  - Stock comes from `stockService.allLevels(locationId)`, every page of `GET /stock` at once, so search, chips and counts work in the browser instantly.
- `views/TransfersView.vue` uses the shared table design (2026-12-07):
  - **Toolbar:** "សរុប N ការផ្ទេរ", a route filter (all / A → B / B → C; the cashier only has B → C), a status filter, and search by transfer code (`TRF-2026-0012`) or product. All filters go to the API (`fromLocationId` + `toLocationId`, `status`, `search`).
  - **Last column:** an in-transit transfer this user can receive shows a cube with a check (`cubeCheck`, tooltip **Receive**) that opens the receive window; every other row shows the eye. The code always opens the details.
  - **In transit banner** (`AlertBanner`, above the filters, like Stock's low stock one): how many transfers are on the way (the cashier: to Shop C), whatever the filters show (`GET /transfers?status=IN_TRANSIT&limit=1`, its `total`). **Show them** filters on In transit and clears the search and route; **Show all** clears the status. Hidden at zero.
  - **Columns:**
    - code;
    - route (the two location names with an arrow icon between them);
    - date and time;
    - number of items;
    - sent (the requested amount before sending);
    - received (green when complete, dark grey when short, "—" before receipt);
    - missing (the quantity that didn't arrive, red; "—" when nothing is missing);
    - status pill (amber requested, blue in transit, green received, red short, amber over, grey cancelled);
    - a › button.
  - **›** on a transfer still to act on opens `TransferDetailModal`, laid out like the send confirmation (on the left the overview described below, the total units and the note; name, code and × quantity per product on the right). Its footer holds the actions this user may take now (`canDo`): Send, Receive, Cancel request.
  - **›** on a received transfer (`RECEIVED` / `RECEIVED_SHORT` / `RECEIVED_OVER`, `isReceived()`) opens its own page instead: `/transfers/:id` (`transferDetail`), or `/pos/transfers/:id` (`posTransferDetail`) in the POS.
    `TransferDetailView` loads it with `transferService.get(id)` and shows the transfer code, status, Save as image and every column (at the top `TransferOverview`, since 2026-12-31: status, the code, who asked, and a timeline From → To with date and person; a step not reached is grey, a cancelled one shows Cancelled between them, and the To step is red with "Received, 1 product short" when short; each product with its code under the name, a short one tinted red with its reason and note; a product that arrived over is tinted amber with "1 more than sent"; clicking "Received, 1 product short" (or "over") in the timeline shows only those lines, and clicking it again shows all), in one white card that fills the screen like the table pages (the rows scroll). A shortage is written off when the receiver confirms (since 2026-12-11), so the page has nothing to decide: no Write off or Return to sender.
  - **Save as image** (2026-12-11, left of the footer, every transfer): an A4 portrait PNG `TRF-2026-0004.png` (1588 × 2246 px; taller only for a list longer than one page) with the centred transfer code as title (no status), route, who and when, the note, each product (No., name, code, Quantity = requested amount, or sent for a direct send) and the total, to send to the warehouse in a chat. Drawn on a canvas by `utils/listImage.ts` `renderListImage()` in the app's font (Khmer as on screen), saved with `saveFile()`; an error toast if the browser can't make it.
  - The page fills the screen below the top bar: the card stretches to the bottom, only the rows scroll (`BaseTable fill`, sticky header), and `BasePagination` (10 per page) stays at the bottom. On screens shorter than about 36rem the page scrolls instead.
  - **Short lines are written off on receipt** (since 2026-12-11; there's no separate Shortages view since 2026-12-07). Filter by "Received short", open the transfer (its own page): the table has no Reason column; a short line says "Damaged: <note>" in red under its code. The receive toast says "Receipt confirmed. The shortage was written off." `GET /transfers/shortages` and `POST …/resolve` still exist in the API for older `PENDING` lines, unused by the screens.
  - The cashier's list is limited to transfers to Shop C.
  - `?status=REQUESTED` preselects the status filter; the request page returns there after a new request.
  - `transferCode()` and `transferTotals()` (`utils/transferRules.ts`) build the code and the totals, with decimal.js, never `Number()`.
- `components/transfers/`:
  - **`ReceiveTransferModal`** (a wide window: a table of products with **Sent** and a − / typed / + **Received** box on the left; From / To, the total received, a **Shortages** card per short product and Confirm receipt / Cancel on the right; on a phone the two stack): every line starts at the sent amount. Typing less marks the line short:
    - a reason is then required;
    - OTHER also needs a note ("What happened?"); for the other reasons it is optional;
    - more than sent is accepted with an amber **More than sent** warning (the extra is also taken from the sender; since 2026-12-31). If the sender doesn't have it, the window stays open and says so.
    These are the same rules as the backend.
  - **`TransferDetailPanel`** (the transfer page; `useTransferDetail()` holds the steps text, units and the PNG export):** who requested, sent, received or cancelled, and when, plus the product lines. Until the receiver confirms, the table shows only Product ("name • code") and Requested (Sent for a direct send), each amount with its unit ("4 គ្រឿង"; the backend joins `product.unit`); after receipt it shows requested / sent / received / short, reason, note and decision per line.
  - **`TransferStatusBadge`**.
- `utils/transferRules.ts`: `canDo(role, action, transfer)` decides which buttons a row shows. Each action needs the right status, and the cashier gets cancel and receive on WH_B → SHOP_C only. The backend checks the same rules again.
- `utils/quantity.ts`: quantities are decimal strings like money. `isQuantity`, `quantityGreaterThan`, `quantityLessThan` and `formatQuantity` use decimal.js, never `Number()`.
- `services/transferService.ts`, `stockService.allLevels()`, `locationService.list()`. Types: `types/transfer.ts`, `types/stock.ts`, `types/location.ts`.
- `CashierLayout` has links for Sell and Transfers. A route with `meta.padded` scrolls and gets padding there (the POS screen manages its own scrolling).

## Why this way
- **A full page, not a dialog, for requests:** picking from a photo grid with category chips is faster on a touchscreen than a search list, and the chosen items stay visible on the right.
- **One view for both roles:** the screens are the same; only the routes and buttons differ. `transferRules.ts` keeps those rules in one tested place.
- **Available, not on hand:** stock held for someone else's request can't be requested again, so showing on hand would promise stock the backend then refuses.
- **Confirm before send and cancel:** each one moves stock or releases a hold, and none can be undone.
- **Raw backend messages are never shown:** 409, 403 and 400 map to translated messages (`transfers.errors.*`).

## Limits
- No live refresh: another user's changes appear after an action or a tab switch. A 409 says "changed by someone else" and reloads the list.
- The request page lists only active products that have a stock row at the sender. It loads the whole location at once (100 per request), which is fine for hundreds of products; with many thousands it should page from the server instead.
- Prices on the cards are shown in USD with `useMoney().format()`.
- Location names come from the database (the client's Khmer names), so they aren't translated.

## How to test
- `npm test`:
  - `utils/__tests__/quantity.spec.ts`;
  - `utils/__tests__/transferRules.spec.ts` (routes, status and role rules);
  - `components/transfers/__tests__/ReceiveTransferModal.spec.ts` (full receipt; reason, then note required for OTHER; more than sent warned about, and refused when the sender lacks it; the exact request body);
  - `views/__tests__/TransferDetailView.spec.ts` (the page, admin write-off, cashier view, not found), `views/__tests__/TransfersView.spec.ts` (received → page, POS page) and `components/transfers/__tests__/TransferDetailModal.spec.ts` (the PNG's title, route, rows, total and file name; error path) and `utils/__tests__/listImage.spec.ts` (drawn texts, canvas size, ellipsis). By hand: open a requested transfer, Save as image, check the Khmer names in the PNG.
  - `views/__tests__/TransfersView.spec.ts` (row cells: code, route, totals, the missing quantity; status, route and search filters sent to the API; `?status=`; the detail's actions per role; the cashier limited to Shop C).
  - `views/__tests__/TransferCreateView.spec.ts` (available stock, categories and search; tap, stepper limit and total; over-available blocked; the exact request body and the return to open requests; the cashier gets only Warehouse B → Shop C and no direct send).
- **By hand:** start the backend and `npm run dev`.
  1. As admin, press **Request stock**, pick products from Warehouse A, send the request, then Send it from **Open requests**.
  2. Receive it with one line short: choose Damaged and write a note.
  3. Resolve the line in **Shortages**.
  4. As a cashier, open `/pos/transfers`: only Warehouse B → Shop C is offered, and Send isn't.

## Phone and tablet responsiveness — 2026-12-15

Populated lists keep all transfer columns in a named, keyboard-focusable horizontal scrolling panel with a readable minimum width. Empty results render a centered message instead of a wide empty table. The existing filters, pager and action permissions remain unchanged. Transfer details similarly keep all quantities in a local scroll panel, and long route/step/note text wraps. Receive forms place product names and quantity inputs on separate rows on phones. Selected request products omit their thumbnail below 640px so the existing quantity and remove controls fit; thumbnails remain in the product picker and on larger screens.

Verification includes live Khmer/English pages and synthetic read-only transfer responses (the local database has no saved transfers). No request, send, receive, cancel or stock mutation is performed during browser testing. Phone/tablet/laptop/desktop checks cover 320, 390, 768, 1024, 1366 and 1920px widths.

## 2026-12-29: transfer code has the year
Transfers show as `TRF-2026-0039`: the year created (Phnom Penh) and the transfer id. The number doesn't restart each year.
Clicking the code or the eye icon at the end of the row opens the details (the arrow button was replaced).
