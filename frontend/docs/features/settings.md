# Settings

The Settings page lets an admin edit the global low-stock threshold. It loads the saved value from `GET /settings/low-stock-threshold` and saves a non-negative decimal string (up to three fractional digits) with `PATCH /settings/low-stock-threshold`. The default is 10 when no value has been saved.

The existing password change form remains available on the same page. Labels and feedback are localized in Khmer and English.
