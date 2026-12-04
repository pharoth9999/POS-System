# Stock transfers
**Date:** 2026-12-04 · **Author:** POS team (with Claude)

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
  - **Left:**
    - one tab per sending location (admin: Warehouse A and B; cashier: Warehouse B; Shop C never sends);
    - a search box, and category chips with counts;
    - a grid of product cards with photo, name, **available** stock and price.
    Out-of-stock cards are disabled. Tapping a card adds 1, or one more if it's already chosen.
  - **Right:**
    - From → To (the route follows from the sender: A → B, B → C);
    - the chosen products with − / + steppers and a typed quantity. + stops at the available amount, and more shows "Warehouse A has only 85 available." and blocks the submit;
    - remove, Clear all, a note, the total ("2 items • 35 units"), and the submit button.
  - After a 409 (someone took the stock first) the page reloads the stock and keeps the chosen lines. After success it returns to the list on the right tab (`?tab=open` or `inTransit`).
  - Stock comes from `stockService.allLevels(locationId)`, every page of `GET /stock` at once, so search, chips and counts work in the browser instantly.
- `views/TransfersView.vue` has four tabs:
  - **Open requests** (`REQUESTED`): Send (admin), Cancel.
  - **In transit** (`IN_TRANSIT`): Receive.
  - **Shortages** (admin only): short lines with their reason and note, each with **Return to sender** or **Write off**.
  - **History**: every status.
  - The cashier's lists are filtered to transfers going to Shop C (`toLocationId`).
- `components/transfers/`:
  - **`ReceiveTransferModal`:** every line starts at the sent amount. Typing less marks the line short:
    - a reason is then required;
    - DAMAGED and OTHER also need a note ("What happened?");
    - more than sent is refused.
    These are the same rules as the backend.
  - **`TransferDetailModal`:** who requested, sent, received or cancelled, and when, plus requested / sent / received / short, reason, note and decision per line.
  - **`TransferStatusBadge`**.
- `utils/transferRules.ts`: `canDo(role, action, transfer)` decides which buttons a row shows. Each action needs the right status, and the cashier gets cancel and receive on WH_B → SHOP_C only. The backend checks the same rules again.
- `utils/quantity.ts`: quantities are decimal strings like money. `isQuantity`, `quantityGreaterThan`, `quantityLessThan` and `formatQuantity` use decimal.js, never `Number()`.
- `services/transferService.ts`, `stockService.levels()`, `locationService.list()`. Types: `types/transfer.ts`, `types/stock.ts`, `types/location.ts`.
- `CashierLayout` has links for Sell and Transfers. A route with `meta.padded` scrolls and gets padding there (the POS screen manages its own scrolling).

## Why this way
- **A full page, not a dialog, for requests:** picking from a photo grid with category chips is faster on a touchscreen than a search list, and the chosen items stay visible on the right.
- **One view for both roles:** the screens are the same; only the routes and buttons differ. `transferRules.ts` keeps those rules in one tested place.
- **Available, not on hand:** stock held for someone else's request can't be requested again, so showing on hand would promise stock the backend then refuses.
- **Confirm before send, cancel and resolve:** each one moves stock or releases a hold, and none can be undone.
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
  - `components/transfers/__tests__/ReceiveTransferModal.spec.ts` (full receipt; reason, then note required for DAMAGED; more than sent refused; the exact request body);
  - `views/__tests__/TransferCreateView.spec.ts` (available stock, category counts and search; tap, stepper limit and total; over-available blocked; the exact request body and the return to open requests; the cashier gets only Warehouse B → Shop C and no direct send).
- **By hand:** start the backend and `npm run dev`.
  1. As admin, press **Request stock**, pick products from Warehouse A, send the request, then Send it from **Open requests**.
  2. Receive it with one line short: choose Damaged and write a note.
  3. Resolve the line in **Shortages**.
  4. As a cashier, open `/pos/transfers`: only Warehouse B → Shop C is offered, and Send isn't.
