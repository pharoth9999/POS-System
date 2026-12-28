# Reports and dashboard
**Date:** 2026-12-14 · **Author:** Project team with Codex

## What it does
Admin reports aggregate sales, historical gross profit, physical stock, member spending and current debt. The dashboard combines selected-period financial activity with explicitly current debt and stock warnings.

## How it works
`ReportsController` retains the existing ADMIN role metadata and session protection. `ReportsService` reads PostgreSQL numeric values as strings. `SettingsService.getLowStockThreshold` and `stockStatusOf` supply the existing stock rules. No schema change or migration is needed.

- `GET /reports/sales`, `/profit`: inclusive `from`/`to`, `groupBy=day|month`; `/sales` also takes `groupBy=hour` (periods like `2026-12-28T14:00`, Phnom Penh time; the Dashboard's Sales overview, Today).
- `/stock`: optional physical `locationId`; `/debts`, `/members`: date-filtered activity plus current balances/levels. CSV routes remain supported.
- `GET /reports/dashboard?from=2026-12-14&to=2026-12-14&limit=5&page=1`: defaults to today in Cambodia. Legacy `date` remains accepted. Page and limit paginate completed receipts, with the frontend requesting a five-row preview. All date queries use inclusive start and exclusive next-midnight boundaries.

The dashboard returns `salesCount`, `salesUsd`, `profitUsd`, `cashUsd`, `khqrUsd`, `debtUsd`, `salesPaymentsUsd`, `debtRepaymentsUsd`, `collectedUsd`, `newCreditUsd`, `expenditureUsd`, recent `customers`, five `debtors`, seven `performance` rows, `outOfStockCount`, `lowOnlyCount`, urgent `lowStock`, and five `topProducts`.

`expenditureUsd` (added 2026-12-28) is the dashboard's **Total expenditure**: the sum of `purchases.total_usd` created in the range, i.e. what stock bought from suppliers cost. The app records no other expenses (rent, wages…), so this is purchases only. Adjustments and write-offs aren't purchases and aren't counted. `test/reports.e2e-spec.ts` inserts two purchases on the report date (42.50 in all) and checks an empty day gives 0.00.

Sales include credit and exclude voids. Profit uses saved sale-item quantity × unit_cost, never the current buy price. Cash is incoming CASH minus outgoing CASH change; KHQR uses recorded incoming USD equivalents. Collection totals use net sale paid_amount plus debt repayment amount_usd. Debt repayments are collections, never new revenue. Current member debt is independent of the period. The chart ends on the selected final date and fills missing days with zeros. Active-product, physical-location alerts exclude transit and count each product/location record separately.

## Behind the scenes
Session middleware → global authentication/role guards → validation pipe → controller → service → one REPEATABLE READ database snapshot. No balances are changed. Invalid dates return HTTP 400. Database failures reach the existing exception filter; the frontend displays a translated retry state.

Real SQL captured from the isolated verification database (`/tmp/dashboard-query.log`):

```sql
WITH daily_sales AS (
           SELECT s.id, s.total, s.paid_amount, s.credit_amount FROM sales s WHERE s.status = 'COMPLETED' AND s.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Phnom_Penh') AND s.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Phnom_Penh')
         ), costs AS (
           SELECT coalesce(sum(i.quantity * i.unit_cost), 0) AS cost
           FROM sale_items i JOIN daily_sales d ON d.id = i.sale_id
         )
         , repayments AS (
           SELECT coalesce(sum(s.amount_usd), 0.00) AS amount FROM debt_payments s WHERE s.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Phnom_Penh') AND s.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Phnom_Penh')
         ), payments AS (
           SELECT (coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'IN' AND p.method = 'CASH'), 0.00) -
                   coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'CHANGE' AND p.method = 'CASH'), 0.00))::text AS "cashUsd",
                  coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'IN' AND p.method = 'KHQR'), 0.00)::text AS "khqrUsd"
           FROM sale_payments p JOIN daily_sales d ON d.id = p.sale_id
         )
         SELECT count(*)::int AS "salesCount", coalesce(sum(total), 0.00)::text AS "salesUsd",
                round(coalesce(sum(total), 0) - (SELECT cost FROM costs), 2)::text AS "profitUsd",
                coalesce(sum(paid_amount), 0.00)::text AS "salesPaymentsUsd",
                (SELECT amount::text FROM repayments) AS "debtRepaymentsUsd",
                (coalesce(sum(paid_amount), 0.00) + (SELECT amount FROM repayments))::text AS "collectedUsd",
                coalesce(sum(credit_amount), 0.00)::text AS "newCreditUsd",
                (SELECT "cashUsd" FROM payments) AS "cashUsd",
                (SELECT "khqrUsd" FROM payments) AS "khqrUsd",
                (SELECT coalesce(sum(debt_balance), 0.00)::text FROM members) AS "debtUsd"
         FROM daily_sales -- PARAMETERS: ["2001-03-04","2001-03-04"]

```

```mermaid
sequenceDiagram
  participant UI as Dashboard
  participant API as ReportsController
  participant DB as PostgreSQL
  UI->>API: GET /reports/dashboard?from=...&to=...
  API->>DB: Begin REPEATABLE READ snapshot
  API->>DB: Aggregate completed sales, repayments, historical cost and alerts
  DB-->>API: Exact decimal strings and preview rows
  API-->>UI: HTTP 200 dashboard
```

## Why this way
A consistent snapshot prevents receipt counts, previews and financial values from describing different database moments. Stored currency conversions and sale costs preserve historical accuracy. The existing stock status helpers prevent threshold drift.

## Trade-offs
The paginated View All modal requests the full dashboard snapshot; it favors a small API extension over a second listing implementation. For a very large catalog, stock alert aggregation should move into a dedicated paginated SQL query.

## Limits
No discount fields exist. Recorded payments are transaction records, not bank reconciliation. Cash/KHQR cards cover sales tender; separate debt repayments contribute to Total money collected. Debt repayment entry remains outside this feature. Current debt can include seeded opening balances.

## How to test
Run build, type-check, check:lint, test, migration:check and test:e2e against a fresh isolated migrated/seeded DB. `reports.e2e-spec.ts` asserts $20 sales, $12 profit, $13 cash, $3 KHQR, $16 net sales payments, $7 repayments and $23 collected; tests also cover outgoing change, voids, pagination, zero days, Cambodia midnight, negative profit and inactive alerts. Development data must never be reset for these tests.
