# Stock transfers (with requests)
**Date:** 2026-12-03 · **Author:** POS team (with Claude) · **Status:** design agreed with the project owner, **not built yet**

This note is the spec for the transfers task in `docs/PLAN.md`. When the feature is built, update this file with the real endpoints, SQL and tests (`feature-docs` skill).

## What it does
- **Request:** Warehouse B asks Warehouse A for stock, or Shop C asks Warehouse B.
  The requested quantities are **held** at the sender, so nobody else can take them.
- **Send:** the sender ships **exactly** what was asked for.
- **Receive:** the receiver confirms what actually arrived in good condition. Missing or broken items are a shortage, with a reason and, for damage, a note saying what happened. An admin then resolves it.
- **Direct send:** A sender can also ship without a request, e.g. a regular refill.

## How it works

### Routes and people
Only two routes exist: **WH_A → WH_B** and **WH_B → SHOP_C**. Every other pair is refused (400). This is a service rule, because it depends on location codes.

| Action | A → B | B → C |
| --- | --- | --- |
| Request (up to the sender's *available* stock) | Admin | Cashier |
| Cancel a request (only while `REQUESTED`) | Admin | Cashier |
| Send the request, or send directly without one | Admin | Admin |
| Confirm receipt (reason for a shortage, note for damage) | Admin | Cashier |
| Resolve a shortage (`LOSS` / `RETURNED`) | Admin | Admin |

Users have no location. The admin acts for Warehouses A and B, and the cashier acts for Shop C.

### Statuses
```mermaid
stateDiagram-v2
  [*] --> REQUESTED: receiver requests
  [*] --> IN_TRANSIT: direct send
  REQUESTED --> IN_TRANSIT: sender sends exact amount
  REQUESTED --> CANCELLED: requester cancels
  IN_TRANSIT --> RECEIVED: all arrived
  IN_TRANSIT --> RECEIVED_SHORT: less arrived (reason per line)
```
- A transfer is one row from start to end. There's no separate requests table.
- `CANCELLED` can only come from `REQUESTED`. Once stock has left, it can't be cancelled.
- There is no "reject": the sender can't refuse a request.

### Held and available stock
- **held** (per sender location and product) = SUM(`qty_requested`) over lines of `REQUESTED` transfers from that location.
- **available** = `stock_levels.quantity` − held.
- Holding moves no stock and writes no movement. It's computed from open requests, so it can't drift from them.
- Everything that takes stock out of A or B must use **available**:
  - new requests,
  - direct sends,
  - stock out (`POST /stock/out`).

  Otherwise "send exact amount" could fail.
- Sending a request can't fail for lack of stock, because its quantities were held.
- The stock screen shows on hand, held and available. The request screen shows the sender's available amount per product.
  - Entering more shows a message like "Warehouse A has only 30 available"; the most you can request is 30.
  - The backend re-checks it (409), so a bypassed screen can't over-request.

### Quantities per line
| Column | Request | Direct send |
| --- | --- | --- |
| `qty_requested` | set when requested | null |
| `qty_sent` | null until sent, then = `qty_requested` | set when sent |
| `qty_received` | set on receipt | set on receipt |
| `qty_short` | generated: `qty_sent − qty_received` | same |
| `reason` | `DAMAGED` / `MISSING` / `MISCOUNT` / `OTHER`, required when short | same |
| `receive_note` | the receiver's explanation, required for `DAMAGED` and `OTHER` | same |

### Receiving broken items
Damage is reported **on receipt**. The sender always ships the full amount, even if something breaks while packing or on the road.

Example: 30 sent, 3 arrive broken.
1. The receiver enters `qty_received` = **27**. Received means *arrived in good condition*. `qty_short` becomes 3.
2. Reason **`DAMAGED`**, and `receive_note` "Box crushed in transport, 3 bottles broken". The note is required for `DAMAGED` and `OTHER`, and optional for `MISSING` and `MISCOUNT`.
3. The transfer becomes `RECEIVED_SHORT`. The Telegram message lists each short line with its reason and note.
4. The admin opens the pending shortages, reads the note, and resolves:
   - `LOSS`: the 3 are written off;
   - `RETURNED`: the 3 go back to the sender, e.g. for a supplier claim.

There's no photo upload; the note is the record.

### Stock movements
| Step | Movements (all in one transaction) |
| --- | --- |
| Request / cancel | none (only the hold changes) |
| Send | `TRANSFER_OUT` −`qty_sent` at the sender, `TRANSFER_IN` +`qty_sent` at `IN_TRANSIT` |
| Receive | `TRANSFER_OUT` −`qty_sent` at `IN_TRANSIT`, `TRANSFER_IN` +`qty_received` at the receiver. Any shortage stays in `IN_TRANSIT` until resolved |
| Resolve `LOSS` | `TRANSFER_LOSS` −`qty_short` at `IN_TRANSIT` |
| Resolve `RETURNED` | `TRANSFER_RETURN`: −`qty_short` at `IN_TRANSIT`, +`qty_short` back at the sender |

The movement layout is a proposal for the builder to confirm. The rule that matters: every location's `stock_levels` must equal the sum of its movements, and `IN_TRANSIT` holds exactly what's on the road or not yet resolved.

### Telegram
A `STOCK_TRANSFER` outbox row is written when a transfer is requested, cancelled, sent, received in full or short.
The new "requested" message tells the admin there's something to send.

## Behind the scenes
None yet: no endpoints or SQL exist. Points for the builder:
- **Requests at the same moment:** two requests for the same last 30 items must not both succeed.
  - Lock the sender's `stock_levels` rows (`SELECT … FOR UPDATE`, in product-id order like stock out).
  - Compute available inside the transaction.
  - The second request then sees 0 available and gets 409.
- **Stock out** must also lock and compare against available, not on-hand.
- **Checks:** wrong route → 400. Not enough available → 409. Cancelling or sending a transfer that isn't `REQUESTED` → 409. A cashier acting on a route other than B → C → 403.
- Reuse `StockService`'s pattern: ledger rows plus atomic `stock_levels` updates in one transaction, and an `AuditService` row.

## Why this way
- **One row per transfer, not a requests table:** request, shipment and receipt are one story. Each line keeps `qty_requested`, `qty_sent` and `qty_received` side by side, which makes it easy to report requested vs. sent vs. received.
- **Hold at request time** (agreed): it keeps the "you can request at most 30" promise true until the stock is sent.
- **Exact amount, no reject** (agreed): the sender's only job is to ship what was asked. Anything broken, whether while packing or on the road, is reported by the receiver as a `DAMAGED` shortage with a note (agreed 2026-12-03).
- **A note per line, not per transfer:** one transfer can have several products, each with its own problem. The note sits on the line it explains, where the admin resolving that shortage reads it.
- **Computed hold, not a stored column:** a `held` column on `stock_levels` would be one more cache to keep in step. Summing open requests is cheap with the `(status, from_location_id)` index, and it's always correct.

## Trade-offs
- **Requests can wait forever:** the sender can't reject, and nothing expires a request. Stock stays held until someone sends it or the requester cancels. The admin needs an "open requests" list, and the Telegram alert helps.
- **Cashier changes stock:** confirming receipt at Shop C moves stock. That's a deliberate exception to "only ADMIN changes stock".
- **No per-location users:** the admin can act for both A and B. Per-warehouse staff would need a location on users and new roles, which is out of scope.

## Limits
- **Schema not migrated:** the changes are in `database/pos-schema.dbml`, marked "planned 2026-12-03". The builder writes the migration (`TransferRequests`) and updates the entities.
- **The `sent_at` change:** the current schema has `sent_at NOT NULL DEFAULT now()` and `qty_sent NOT NULL`. Both become nullable.

## How to test (when built)
- Request within available stock: held goes up, available goes down.
- Request over available: 409, with the available amount in the message.
- Two requests at the same time for the last stock: one succeeds, the other gets 409.
- Stock out and direct send can't use held stock.
- Cancel: the hold is released. Cancel after sending: 409.
- Send: exact amounts, the hold is gone, stock is at `IN_TRANSIT`.
- Receive in full and short. A `DAMAGED` or `OTHER` shortage without a note: 400. A `MISSING` shortage without a note: allowed. Resolve LOSS and RETURNED. Balances equal the movements at every location.
- Wrong route: 400. A cashier on A → B: 403. A cashier requesting and receiving B → C: allowed.
