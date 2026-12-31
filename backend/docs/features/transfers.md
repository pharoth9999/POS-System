# Stock transfers (with requests)
**Date:** 2026-12-04 (design agreed 2026-12-03) · **Author:** POS team (with Claude)

> **Update 2026-12-11: a request ships at once.** `POST /api/transfers/requests` now checks the sender's available stock and moves it
> sender → `IN_TRANSIT` in the same transaction (`TransfersService.shipNow()`, shared with direct send): status `IN_TRANSIT`, `sent_at` and `sent_by` set
> (the requester), `qty_requested` = `qty_sent`, audit `TRANSFER_REQUEST`, Telegram event `REQUESTED` (tells the warehouse what to pack). The next step is the
> receiver's confirmation. New requests never wait as `REQUESTED`, so they hold nothing and can't be sent or cancelled (409).
> `send` and `cancel` stay for requests made before this change that are still `REQUESTED`; their hold still counts until then.
> No schema change: every CHECK still holds. Sections below that describe the waiting step apply only to those older requests.

## What it does
Stock moves Warehouse A → Warehouse B → Shop C, and nothing arrives without the receiver confirming it.
- **Request:** Warehouse B asks Warehouse A for stock, or Shop C asks Warehouse B.
  The requested quantities are **held** at the sender, so nobody else can take them.
- **Send:** the sender ships **exactly** what was asked for. The stock is "in transit" until it's received.
- **Receive:** the receiver confirms what arrived in good condition. Missing or broken items are a shortage, with a reason and, for damage, a note saying what happened.
- **Shortage:** written off on receipt (since 2026-12-11): `resolution` = `LOSS`, nothing stays in `IN_TRANSIT`. Older lines still `PENDING` can be resolved (`LOSS` / `RETURNED`) through the API; the screens no longer offer it.
- **Direct send:** a sender can also ship without a request, e.g. a regular refill.
- **Cancel:** the requester can take a request back until it's sent.

## How it works

### Routes and people
Only two routes exist: **WH_A → WH_B** and **WH_B → SHOP_C**. Every other pair is refused (400). This is a service rule, because it depends on location codes.

| Action | Endpoint | A → B | B → C |
| --- | --- | --- | --- |
| Request (up to the sender's *available* stock) | `POST /api/transfers/requests` | Admin | Cashier (or admin) |
| Cancel a request (only while `REQUESTED`) | `POST /api/transfers/:id/cancel` | Admin | Cashier (or admin) |
| Send the request | `POST /api/transfers/:id/send` | Admin | Admin |
| Send directly without a request | `POST /api/transfers` | Admin | Admin |
| Confirm receipt | `POST /api/transfers/:id/receive` | Admin | Cashier (or admin) |
| Resolve a shortage | `POST /api/transfers/lines/:lineId/resolve` | Admin | Admin |
| List (`?status=&fromLocationId=&toLocationId=&search=&page=&limit=`; `search` = transfer code `TRF-2026-0012` / `12`, or a product code / name on any line), one transfer | `GET /api/transfers`, `GET /api/transfers/:id` | anyone logged in | anyone logged in |
| Short lines waiting for a decision | `GET /api/transfers/shortages` | Admin | Admin |

- Users have no location. The admin acts for Warehouses A and B, and the cashier acts for Shop C.
- The admin can also act on B → C, for example when the cashier isn't there.
- The cashier gets 403 on A → B, and on sending and resolving.

Every write returns the whole transfer:
- `fromLocation`, `toLocation`;
- `lines` with `product` and its `unit` (`product.unit`: `nameKm`, `nameEn`, `abbreviation`), for "4 គ្រឿង" in the details;
- `createdByUser` / `sentByUser` / `receivedByUser` / `cancelledByUser`, with only `id`, `username` and `fullName`.

### Statuses
```mermaid
stateDiagram-v2
  [*] --> REQUESTED: receiver requests
  [*] --> IN_TRANSIT: direct send
  REQUESTED --> IN_TRANSIT: sender sends exact amount
  REQUESTED --> CANCELLED: requester cancels
  IN_TRANSIT --> RECEIVED: all arrived
  IN_TRANSIT --> RECEIVED_SHORT: less arrived (reason per line)
  IN_TRANSIT --> RECEIVED_OVER: more arrived, nothing short
```
- A transfer is one row from start to end; there's no separate requests table.
- `CANCELLED` can only come from `REQUESTED`: once stock has left, it can't be cancelled.
- There is no "reject": the sender can't refuse a request.
- Any other step from the wrong status is 409.

### Held and available stock
- **held** (per sender location and product) = SUM(`qty_requested`) over lines of `REQUESTED` transfers from that location.
- **available** = `stock_levels.quantity` − held.
- Holding moves no stock and writes no movement. It's computed from open requests, so it can't drift from them.
- Everything that takes stock out of A or B uses **available**:
  - new requests;
  - direct sends;
  - stock out (`POST /stock/out`).
- That's why sending a request can't fail for lack of stock: its quantities were held.
- `GET /api/stock` returns `quantity` (on hand), `held` and `available` per row. It's open to the cashier too, who needs B's available stock to request.
- The request screen shows the sender's available amount per product. Entering more shows "Warehouse A has only 30 available". The backend checks again and answers 409 with the same information, so a bypassed screen can't over-request.

### Quantities per line
| Column | Request | Direct send |
| --- | --- | --- |
| `qty_requested` | set when requested | null |
| `qty_sent` | null until sent, then = `qty_requested` (a CHECK enforces it) | set when sent |
| `qty_received` | set on receipt | set on receipt |
| `qty_short` | generated: `qty_sent − qty_received`; negative when more arrived | same |
| `reason` | `DAMAGED` / `MISSING` / `MISCOUNT` / `OTHER`; required when short, refused when not | same |
| `receive_note` | the receiver's explanation; required for `OTHER` (also a CHECK) | same |
| `resolution` | `LOSS` when short (set on receipt since 2026-12-11; older lines: `PENDING`, then `LOSS` / `RETURNED`) | same |

Receive must list **every** line once, each with `qtyReceived` from 0 up.

### More arrived than was sent (2026-12-31)
Example: 10 sent, the receiver counts 11. The sender miscounted, so the extra 1 really left the sender.
1. The receiver enters `qtyReceived` = **11**. No reason is needed (a reason on such a line is 400).
2. The extra 1 must be *available* at the sender, else 409 and nothing changes: the sender's stock has to be corrected first.
3. In the same transaction the extra moves sender → `IN_TRANSIT` (`moveToTransit()`), then all 11 move to the receiver. The sender is down 11 in total and the receiver up 11.
4. `qty_sent` stays 10, `qty_short` is −1, and the status is `RECEIVED_OVER`. If another line is short, the transfer is `RECEIVED_SHORT`.

### Receiving broken items
Example: 30 sent, 3 arrive broken.
1. The receiver enters `qtyReceived` = **27**. "Received" means *arrived in good condition*, so `qty_short` becomes 3.
2. Reason **`DAMAGED`**, with `receiveNote` "Box crushed in transport, 3 bottles broken". The note is required only for `OTHER`; here it is optional.
3. The transfer becomes `RECEIVED_SHORT`. The 3 are written off at once (`TRANSFER_LOSS` at `IN_TRANSIT`), and the line's `resolution` is `LOSS`, with who and when.
   The Telegram message lists each line with its reason and note. Nobody has to decide anything afterwards.

There's no photo upload; the note is the record.

### Stock movements
`ref_type = 'transfer'`, `ref_id` = the transfer id. All movements of one step are in one transaction.

| Step | Movements |
| --- | --- |
| Request / cancel | none (only the hold changes) |
| Send (or direct send) | `TRANSFER_OUT` −`qty_sent` at the sender, `TRANSFER_IN` +`qty_sent` at `IN_TRANSIT` |
| Receive | `TRANSFER_OUT` −`qty_received` at `IN_TRANSIT`, `TRANSFER_IN` +`qty_received` at the receiver (skipped when 0), and `TRANSFER_LOSS` −`qty_short` at `IN_TRANSIT` for a short line. For an extra, first `TRANSFER_OUT` −extra at the sender and `TRANSFER_IN` +extra at `IN_TRANSIT` |
| Resolve `LOSS` (older `PENDING` lines only) | `TRANSFER_LOSS` −`qty_short` at `IN_TRANSIT` |
| Resolve `RETURNED` (older `PENDING` lines only) | `TRANSFER_RETURN` −`qty_short` at `IN_TRANSIT`, `TRANSFER_RETURN` +`qty_short` at the sender |

The rule that matters: every location's `stock_levels` equals the sum of its movements, and `IN_TRANSIT` holds exactly what's on the road or not yet resolved.

> **Changed from the 2026-12-03 design:** the design said receive takes `qty_sent` out of `IN_TRANSIT`, but also that the shortage stays there until resolved. Both can't be true, so receive takes out `qty_received` and resolving takes out the rest.

### Telegram
Each step writes one `telegram_outbox` row (`kind = STOCK_TRANSFER`):
- **Events:** `REQUESTED`, `CANCELLED`, `SENT`, `RECEIVED`, `RECEIVED_SHORT` or `RECEIVED_OVER`.
- **Payload:** `transferId`, `event`, `from`, `to` (location codes), `fromName`, `toName`, `user`, `userName`, `time`, and `lines`.
  Each line has `product` (the code), `nameKm`, `qtyRequested`, `qtySent`, `qtyReceived`, `qtyShort`, `reason` and `receiveNote`.
- `REQUESTED` tells the admin there's something to send.
- Resolving a shortage writes an audit row, not a Telegram message.
- `TelegramOutboxWorker` posts them in the group's **transfer** topic within about 5 seconds (see `telegram.md`).

### Files
- `src/modules/transfers/transfers.service.ts`: every step. `transfers.controller.ts`: the routes. `dto/transfer.dto.ts`: request bodies and the list query.
- `entities/transfer.entity.ts`, `entities/transfer-line.entity.ts`. Migration `TransferRequests`, mirrored in `database/pos-schema.dbml`.
- `StockService` (`stock.service.ts`):
  - `lockAvailable(manager, locationId, productIds)` returns on hand, held and available per product;
  - `move(manager, …)` writes one movement and updates the balance.
- `TelegramService.enqueue()` writes an outbox row. `LocationsService.getTransit()` returns the `IN_TRANSIT` location.
- Frontend: `views/TransfersView.vue` (admin `/transfers`, cashier `/pos/transfers`), `components/transfers/`. See `frontend/docs/features/transfers.md`.

## Behind the scenes
- **Request path:** cookie parser → `JwtAuthGuard` (401) → `RolesGuard` (403 for a cashier on send, direct send, resolve and shortages) → `ValidationPipe` (400) → `ParseIdPipe` → `TransfersController` → `TransfersService`.
  The service runs the route check (400), and the cashier route check (403) for request, cancel and receive.
- **A request, in SQL** (one transaction; before 2026-12-11; a request now also does the send's moves below):
  ```sql
  SELECT ... FROM locations WHERE id = $1          -- sender, then receiver: exist, active, not IN_TRANSIT
  SELECT ... FROM products WHERE id IN (...)       -- exist and active
  SELECT product_id, quantity FROM stock_levels
   WHERE location_id = $1 AND product_id = ANY($2) ORDER BY product_id FOR UPDATE   -- lock, product-id order
  SELECT l.product_id, SUM(l.qty_requested) FROM transfer_lines l JOIN transfers t ON t.id = l.transfer_id
   WHERE t.status = 'REQUESTED' AND t.from_location_id = $1 AND l.product_id = ANY($2) GROUP BY l.product_id
  -- available = quantity − held; any line above it → 409, nothing written
  INSERT INTO transfers (... status 'REQUESTED', sent_at NULL ...)
  INSERT INTO transfer_lines (transfer_id, product_id, qty_requested) VALUES ...
  INSERT INTO audit_log ...; INSERT INTO telegram_outbox ...
  ```
- **Why the lock makes holds safe:** two requests for the same last 30 items both try to lock the same `stock_levels` row.
  The second waits until the first commits. It then reads the held sum again (each statement sees the latest commit in READ COMMITTED), finds 0 available, and gets 409.
  Stock out and direct send take the same locks. Sending updates the same rows. So "on hand ≥ held" always holds, and sending a request never fails.
- **Locks on steps:** send, cancel and receive start with `SELECT ... FROM transfers WHERE id = $1 FOR UPDATE`, then check the status. Two people pressing "send" at once give one 200 and one 409.
  Resolve locks the line the same way. Sender rows are always locked in product-id order, so two transfers can't deadlock.
- **Balances:** `StockService.move()` raises with an atomic upsert (`INSERT ... ON CONFLICT DO UPDATE quantity = quantity + x`). It lowers with `UPDATE ... WHERE quantity >= x`, which can't go below 0.
  Then it inserts the `stock_movements` row. This is the same pattern as stock in and out.
- **Database CHECKs back the rules up:**
  - `sent_at` is null exactly for `REQUESTED` and `CANCELLED`;
  - `cancelled_at` is set exactly for `CANCELLED`;
  - `qty_sent = qty_requested` when both are set;
  - a reason is required when a line is short;
  - a note is required for `OTHER`.
  A bug in the service would get a 500 instead of corrupting data.
- **Migration detail:** `transfer_status` gets `REQUESTED` by re-creating the enum type. `ALTER TYPE ... ADD VALUE` can't be used together with the new CHECKs in one transaction.
- **Errors:**

  | Case | Status |
  | --- | --- |
  | No or expired cookie | 401 |
  | Cashier: send, direct send, resolve, shortages, or any A → B action | 403 |
  | Wrong route; inactive or IN_TRANSIT location; unknown or inactive product; a product twice; bad receive lines; reason or note rules | 400 |
  | Unknown location, transfer or line | 404 |
  | Not enough available stock (message per line, e.g. `WH_A has only 70.000 TRF-1 available, 71 asked`); wrong status; shortage already resolved | 409 |

```mermaid
sequenceDiagram
  participant C as Cashier (Shop C)
  participant A as Admin
  participant T as TransfersService
  participant S as StockService
  participant DB as PostgreSQL
  C->>T: POST /transfers/requests (WH_B → SHOP_C, 20)
  T->>S: lockAvailable(WH_B) → 25 available
  T->>DB: INSERT transfer REQUESTED + lines; audit; outbox
  A->>T: POST /transfers/7/send
  T->>DB: SELECT transfer FOR UPDATE (REQUESTED)
  T->>S: move −20 WH_B, +20 IN_TRANSIT
  C->>T: POST /transfers/7/receive (17, DAMAGED, note)
  T->>S: move −3 IN_TRANSIT (TRANSFER_LOSS)
  T->>S: move −17 IN_TRANSIT, +17 SHOP_C
  T->>DB: line resolution LOSS; status RECEIVED_SHORT
```

### List search (2026-12-07)
`search` matches the transfer id (written `TRF-2026-0012`, which must also match the year created, or `TRF-0012`, `trf12`, `12`) or, through `EXISTS (SELECT 1 FROM transfer_lines … JOIN products …)`, a product code, Khmer name or English name on any of its lines.
`EXISTS` keeps every line of a matching transfer in the result; a join filter would drop the non-matching lines.
`%` and `_` are escaped. Covered by "searches by product code or name and by transfer code" in `test/transfers.e2e-spec.ts`.

## Why this way
- **One row per transfer, not a requests table:** request, shipment and receipt are one story. Each line keeps `qty_requested`, `qty_sent` and `qty_received` side by side, which makes "requested vs. sent vs. received" reports easy.
- **Hold at request time** (agreed): it keeps the "you can request at most 30" promise true until the stock is sent.
- **Exact amount, no reject** (agreed): the sender's only job is to ship what was asked. Anything broken, while packing or on the road, is reported by the receiver as a `DAMAGED` shortage with a note.
- **A note per line, not per transfer:** one transfer can have several products, each with its own problem. The admin resolving that shortage reads the note on its line.
- **Computed hold, not a stored column:** a `held` column would be one more cache to keep in step. Summing open requests is cheap with the `(status, from_location_id)` index, and always correct.
- **Stock changes go through `StockService`:** transfers never write `stock_levels` themselves, so the ledger rule and the lock order live in one place.
- **Admin can act on B → C too:** the spec's table names the cashier for Shop C, but blocking the admin would leave Shop C stuck when no cashier is logged in.

## Trade-offs
- **Requests can wait forever:** the sender can't reject, and nothing expires a request. Stock stays held until someone sends it or the requester cancels. The "Open requests" tab and the Telegram alert help.
- **Cashier changes stock:** confirming receipt at Shop C moves stock. That's a deliberate exception to "only ADMIN changes stock".
- **No per-location users:** the admin can act for both A and B. Per-warehouse staff would need a location on users and new roles, which is out of scope.
- **Reading is open:** any logged-in user can list transfers, stock and locations. Nothing there is secret from staff, and the cashier needs it.

## Limits
- No partial send, no editing a request (cancel and request again), no expiry.
- A product deactivated after it was requested can still be sent and received; it just can't be requested again.
- Error messages are English. The frontend shows its own translated messages.

## How to test
- **Automated:** `npm run test:e2e` runs `test/transfers.e2e-spec.ts` against a real database:
  - access and routes: 401, the wrong route 400, a cashier on A → B 403, a cashier can't send or see shortages;
  - request within available: held up, available down, nothing moves;
  - over available: 409 with the amount; stock out and direct send can't use held stock;
  - send: exact amounts to `IN_TRANSIT`, hold released, a second send or a cancel after sending 409;
  - full receive: `RECEIVED`, stock at WH_B;
  - cancel: releases the hold, moves nothing; cancelling or sending again 409;
  - two simultaneous requests for the same last stock: one 201, one 409;
  - short receive by the cashier on B → C:
    - every receive-body rule (missing line, no reason, OTHER without a note, reason on a full line);
    - `RECEIVED_SHORT`, the whole sent amount leaves `IN_TRANSIT` (received + written off), `resolution` `LOSS`, and the line is not in the pending-shortages list;
  - an older `PENDING` line (made with `legacyPending()`): resolve `LOSS` and `RETURNED`, each only once; a cashier can't resolve;
  - direct send and receive;
  - more than sent: `RECEIVED_OVER`, the extra leaves the sender; 409 with nothing changed when the sender doesn't have it; short + extra lines give `RECEIVED_SHORT`;
  - every location's balance equals its movements, and nothing of the test products is left in `IN_TRANSIT`;
  - list filters;
  - a Telegram row for each of the six events.
- **Swagger** (`/api/docs`): log in as admin.
  1. `POST /api/transfers/requests` with WH_A → WH_B and one line.
  2. `GET /api/stock?location_id=<WH_A>` shows `held`.
  3. `POST /api/transfers/{id}/send`, then `POST /api/transfers/{id}/receive` with fewer than sent, a reason and a note.
  4. `GET /api/transfers/shortages`, then `POST /api/transfers/lines/{lineId}/resolve`.
