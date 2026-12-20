# Exchange rates

Cashiers and admins enter the USD-to-KHR rate in Settings. The saved rate applies to new sales and debt payments, and each transaction retains its own rate.

## How it works

- `GET /api/exchange-rates/current` returns the active rate, source, and effective time to both roles.
- `POST /api/exchange-rates` accepts a positive decimal string in `rate` and returns the saved row with status 201. Entries typed by either role take effect immediately. Admins may also supply an effective time and view the rate history.
- The JWT cookie guard identifies the user. The controller passes that user ID to `SettingsService.appendRate`, which appends a manual rate to `exchange_rates`. Checkout selects the newest rate whose effective time has passed.
- The API returns 400 for invalid input, 403 if a cashier tries to supply an effective time, and 409 if a rate already exists for that effective time.

## Rate history

The external sync has been retired. Previously imported rates remain in the append-only ledger, and the current rate stays in effect until a newer entry takes effect.

## How to test

Run the exchange-rate end-to-end suite. In the POS, sign in as a cashier, open Settings, enter a rate, and save. Return to Sell and open the payment dialog to see the new rate.
