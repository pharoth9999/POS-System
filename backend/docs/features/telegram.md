# Telegram messages
**Date:** 2026-12-04 · **Author:** POS team (with Claude)

## What it does
The POS posts to the shop's Telegram group, which has three forum topics:

| Topic | Messages | Written by |
| --- | --- | --- |
| **invoice** | 🧾 every receipt | the sales module at checkout |
| **stock alert** | 📉 low stock at a location | the low-stock check in `StockService` |
| **transfer** | 📝 requested, 🚚 sent, ✅ received, ⚠️ received short (with reason and note), ❌ cancelled | `TransfersService` |

A sale or transfer never waits for Telegram, and never fails because of it. Messages are queued and sent in the background, with retries.

## How it works
1. **Queue:** the module making a change calls `TelegramService.enqueue(manager, kind, payload)` inside its own transaction. That inserts a `telegram_outbox` row (`PENDING`), which commits or rolls back together with the change.
2. **Send:** `TelegramOutboxWorker` runs every 5 seconds (`@nestjs/schedule` `@Interval`). It claims up to 10 due rows, oldest first.
   For each one, it builds the Khmer text (`telegram-messages.ts`) and calls `sendMessage` (`telegram-api.ts`) with `message_thread_id` set to the kind's topic.
3. **Result:**
   - Success: `SENT` and `sent_at`.
   - Failure: still `PENDING`, with `last_error` and a later `next_attempt_at`. The delay starts at 30 s and doubles up to 1 hour, or follows Telegram's `retry_after` on a 429.
   - After 10 attempts (about 9 hours): `FAILED`.

**Admin endpoints** (ADMIN only, under `/api/telegram`):

| Endpoint | Does |
| --- | --- |
| `GET /status` | `configured`, `sending`, the topic ids, counts of PENDING / SENT / FAILED, and the latest error |
| `POST /test` `{ "topic": "INVOICE" \| "STOCK_ALERT" \| "TRANSFER" }` | Posts a test message in that topic **now** (not through the queue). 502 with Telegram's reason if it refuses, 503 if not configured |
| `POST /outbox/retry-failed` | Puts every `FAILED` row back to `PENDING` with 0 attempts, e.g. after fixing a topic id |

**Payloads:** the interfaces in `telegram-messages.ts` are the contract: `TransferPayload`, `ReceiptPayload` and `LowStockPayload`.
- Transfers write theirs already.
- Sales and low-stock checks write these shapes through the transaction's outbox row. The low-stock check stores one active alert per product/location and queues only on activation.

**Files:** `src/modules/telegram/`
- `telegram.service.ts`: `enqueue`, `status`, `sendTest`, `retryFailed`.
- `telegram-outbox.worker.ts`: the sender.
- `telegram-api.ts`: the Bot API call.
- `telegram-messages.ts`: payload types and text.
- `telegram.controller.ts`, `dto/telegram.dto.ts`.

### Setup
1. Create the bot with @BotFather, add it to the group, and make it an admin, or at least allowed to post in the topics.
2. Find the ids: post a message in each topic, then open `https://api.telegram.org/bot<TOKEN>/getUpdates`.
   - `chat.id` is the group, starting with `-100`.
   - `message_thread_id` is the topic.
   - Shortcut: **Copy message link** on a topic message gives `t.me/c/1234567890/5/42`. The topic is `5`, and the chat id is `-1001234567890`.
3. Add them to `backend/.env` and restart the backend:
   ```env
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_CHAT_ID=-1001234567890
   TELEGRAM_TOPIC_INVOICE=2
   TELEGRAM_TOPIC_STOCK_ALERT=3
   TELEGRAM_TOPIC_TRANSFER=4
   ```
   Topic ids are optional; an empty one posts in the General topic. Without a token and chat id, the app runs normally and the queue just waits.
4. Check it: in Swagger, `POST /api/telegram/test` once per topic, then `GET /api/telegram/status`.

## Behind the scenes
- **Claiming rows, one statement:**
  ```sql
  UPDATE telegram_outbox o
  SET attempts = o.attempts + 1, next_attempt_at = now() + make_interval(secs => 120)
  FROM (SELECT id FROM telegram_outbox
        WHERE status = 'PENDING' AND next_attempt_at <= now()
        ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED) due
  WHERE o.id = due.id
  RETURNING o.id, o.kind, o.payload, o.attempts
  ```
  - `SKIP LOCKED`: a second instance (or an overlapping tick) skips rows another one is taking, so a message is never sent twice. A test runs two batches at once to check this.
  - The 120-second lease: if the backend dies after claiming, the row becomes due again after 2 minutes and is retried.
- **Order:** rows are sent in id order within a batch. A failed row waits for its retry while newer rows go on; Telegram shows each message's own time.
- **Not under tests:** the worker only sends when the token and chat id are set and `NODE_ENV` isn't `test`. Vitest sets `NODE_ENV=test`, so a local e2e run with the real token in `.env` never posts to the group.
- **Test messages don't stay queued:**
  - The transfers e2e test deletes its outbox rows at the end. Otherwise the next backend start would post them to the group.
  - The Telegram e2e test sets existing PENDING rows aside, uses a fake Telegram, and restores them.
- **The token stays secret:**
  - It only lives in `.env`.
  - Errors never include it: network errors keep only the error code, not the URL, and Telegram's text is scrubbed.
  - `last_error` and the logs are safe to show.
- **Text:**
  - Telegram's HTML mode; every value is escaped.
  - Times in Asia/Phnom_Penh.
  - Quantities without trailing zeros.
  - Lists that would pass Telegram's 4096-character limit end with "… និង N មុខទៀត".

```mermaid
sequenceDiagram
  participant T as TransfersService
  participant DB as PostgreSQL
  participant W as TelegramOutboxWorker
  participant TG as Telegram
  T->>DB: BEGIN; transfer change; INSERT telegram_outbox (PENDING); COMMIT
  loop every 5 s
    W->>DB: UPDATE ... FOR UPDATE SKIP LOCKED RETURNING (claim ≤ 10)
    W->>TG: sendMessage(chat_id, message_thread_id, html)
    alt ok
      W->>DB: status = SENT
    else error
      W->>DB: last_error, next_attempt_at = now() + backoff (FAILED after 10)
    end
  end
```

## Why this way
- **Outbox instead of calling Telegram in the request:** the business rule is "if sending fails, the sale still succeeds". With an outbox, the message is saved in the same transaction as the sale, so it can't be lost, and Telegram being slow or down never slows the cashier.
- **Topics in `.env`, not in `settings`:** there's no settings screen yet, and the ids rarely change. The DBML's `settings.telegram_chat_id` key can take over when the Settings page is built (see `decisions.md`).
- **`@nestjs/schedule`:** Nest's own scheduler, as AGENTS.md asks, instead of a queue server. One small table and a 5-second tick are enough for a single shop.
- **A test endpoint that sends directly:** the admin sees at once whether the token, chat id and topic id are right, with Telegram's own reason when they're not ("message thread not found" means a wrong topic id).

## Trade-offs
- **Polling vs. notifying:** a message can wait up to 5 seconds. `LISTEN/NOTIFY` would be instant, but it adds a dedicated connection and more code; 5 seconds is fine for a group chat.
- **At-least-once:** if Telegram accepts a message but the backend dies before marking it `SENT`, it's sent again after the lease. That's rare; a duplicate message is better than a lost one.
- **No priority:** receipts, alerts and transfers share one queue. At shop volume that's fine. Telegram allows about 20 messages a minute in a group, so a big burst is spread out by the 429 handling.

## Limits
- Receipt, transfer and low-stock messages are queued by their owning modules; all are delivered by the outbox worker.
- Old `SENT` rows are never deleted; a cleanup job can come later.
- There's no Settings page for Telegram; the values come from `.env`.
- Message text is Khmer only.

## How to test
- **Unit tests** (`npm test`):
  - `telegram-messages.spec.ts`: every transfer event, short lines with reason and note, escaping, the Phnom Penh time, long-list cutting, receipts in USD and KHR, low stock;
  - `telegram-api.spec.ts`: request body and topic, General topic, 429 `retry_after`, the token never in errors, network errors, not configured, retry delays;
  - `env.validation.spec.ts`: topic ids.
- **E2e** (`npm run test:e2e`), `test/telegram.e2e-spec.ts`, with a fake Telegram:
  - oldest first to the right topics;
  - a failure, then a later retry, `retry_after`, and `FAILED` after 10 attempts;
  - retry-failed;
  - two batches at once send each row once;
  - the endpoints: 401 / 403 / 400 / 502.
- **For real:** with the values in `.env`, run `npm run start:dev`, then in Swagger call `POST /api/telegram/test` for each topic. Make a transfer, and within 5 seconds it appears in the transfer topic.
