# Low-stock threshold and alerts

## Behavior

- The global `low_stock_threshold` is a non-negative decimal string with at most three fractional digits. It defaults to `10` when no value has been saved.
- A product is low when on-hand quantity is at or below the threshold (OUT at zero also alerts). The stock status rule is shared with product status.
- Every stock movement checks its resulting balance inside the movement transaction: sales, stock in/out, and transfers. `IN_TRANSIT` is excluded.
- `low_stock_alerts` stores the active alert period per product and location. The first crossing queues one `LOW_STOCK` Telegram outbox row. Further movements while low do not create duplicates. Recovery above the threshold sets `cleared_at`; another drop reactivates the row and queues another message.
- Changing the threshold re-evaluates existing balances in the settings transaction, activating or clearing alerts as needed.
- Telegram delivery is asynchronous through `TelegramOutboxWorker`. Delivery errors use the existing retry schedule; after 10 attempts the row becomes FAILED and can be requeued with `POST /api/telegram/outbox/retry-failed`.

## API

| Endpoint | Access | Result |
| --- | --- | --- |
| `GET /api/settings/low-stock-threshold` | ADMIN | `{ threshold: "10" }` |
| `PATCH /api/settings/low-stock-threshold` | ADMIN | Body `{ threshold: "10" }`; saves and returns the normalized value |

Thresholds are decimal strings, not JSON numbers. They may be zero and allow at most nine integer digits and three fractional digits.

## Files

- `src/modules/settings/`: threshold DTO, controller and service.
- `src/modules/stock/`: alert crossing checks and persistence.
- `src/modules/telegram/telegram-messages.ts`: escaped Khmer alert text.
- `test/low-stock-alerts.e2e-spec.ts`: threshold validation, one message per low period, recovery/re-arm, and Shop C sale coverage.
