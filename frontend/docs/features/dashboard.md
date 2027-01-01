# Desktop dashboard
**Date:** 2026-12-14 · **Author:** Project team with Codex

## What it does
Provides six compact financial figures, a collection summary, recent sales, current customer debt, a seven-day sales/profit chart, location stock alerts and compact top products. Presets default to today; yesterday, Monday-based week, month and custom inclusive dates use Cambodia calendar dates.

## How it works
`DashboardView.vue` uses `reportService.dashboard` and shared BaseButton, BaseSelect, BaseTable, BaseModal and BasePagination. `utils/dashboard.ts` owns calendar presets and decimal-to-SVG geometry; `PerformanceChart.vue` draws an accessible grouped chart with exact-value titles and negative bars below zero. `SaleDetailsModal.vue` calls the existing GET /sales/:id API through saleService, displaying persisted products, quantities, prices, totals, tender and credit. No production mock data or chart dependency was added.

The white AdminLayout keeps its routes, language control, user menu/logout and Open POS action. Reports is now in the sidebar. View All opens paginated completed receipts. Debt customer links use memberDetail, which includes repayment history. View All Debts uses the existing /debts route; its placeholder was replaced with current outstanding balances. Inventory uses the existing stock route.

## Behind the scenes
Selecting a preset updates the date range → watcher → reportService → shared Axios client/session cookie → protected reports API → reactive dashboard render. Outdated main-dashboard responses are ignored. The real verified request `GET /api/reports/dashboard?from=2026-12-14&to=2026-12-14&limit=5` returned HTTP 200 from the isolated database, including $9 sales, $5.50 profit and two completed receipts. These are test-fixture results, not example numbers in the UI. Receipt detail and member/debt navigation were exercised in headless Chrome. Invalid custom order displays a translated error; network failures show retry; loading uses compact skeletons; no sales yields zero summaries and compact empty text.

```mermaid
sequenceDiagram
  participant Owner
  participant View as DashboardView
  participant API as reportService
  Owner->>View: Select period
  View->>API: dashboard(from, to, limit=5)
  API-->>View: HTTP 200 exact USD totals and rows
  View-->>Owner: Summary, receipts, chart, current alerts
  Owner->>View: Click receipt
  View->>API: saleService.get(id)
  API-->>View: Persisted receipt detail modal
```

## Why this way
The six figures have equal weight with minimal borders, no decorative gradient and no stock KPI in the financial strip. Debt and stock are explicitly current and remain independent of date selection. Week/month activity stays distinct from the seven-day chart ending on the selected final date. English and Khmer show one selected language, using existing number/date and quantity helpers.

## Trade-offs
An SVG chart avoids adding a library. Tooltips use SVG titles. The View All modal reuses the dashboard API with pagination. Desktop is prioritized; sections stack at smaller widths.

## Limits
The reference image was not included in the accessible attachment, so implementation follows the written layout. Verification screenshots use isolated seeded/E2E data, which includes test product names; no records were inserted into or removed from the development database. Labels and figures are USD equivalents of recorded payments. Repayment entry is not added here.

## How to test
Run npm run build, npm run check:lint, npm run type-check and npm test. dashboard utility tests cover Cambodia midnight/year boundaries, Monday weeks, leap dates and negative chart geometry. Report-view tests cover dashboard values, translations, report filters/export and states. Sidebar tests preserve catalog behavior and Reports navigation. Chrome captures in /tmp/chea-ny-dashboard cover English/Khmer at 1366×768, 1440×900 and 1920×1080; document scroll width matched viewport width at all six combinations. Additional captures show receipt details and empty/error states.

## Visual refinement — 2026-12-14

This pass inspected the actual running frontend at `http://localhost:5173`, API at port 3000 and Swagger before changing source. The supplied reference image was still unavailable; the existing section layout and written reference requirements were retained. Changes are limited to DashboardView, its PerformanceChart, dashboard-only locale keys and this documentation. Shared AdminLayout, other pages, services, backend, private configuration and database records were not edited.

Financial figures use 26–32px, ordinary dashboard text is generally 14–16px, with smaller secondary chart/stock-location annotations. Kantumruy Pro remains the existing self-hosted font. The six metrics remain horizontal at the requested desktop widths. Collections now occupy their own four-column panel with visible values. Date presets use the existing period model as visible buttons. Stock status remains available to screen readers while redundant visible pills are removed. Scoped styles cannot affect unrelated pages. Dashboard translations used by DebtsView and receipt details were preserved; only dashboard-owned wording was simplified.

Before/after browser evidence: `/tmp/pos-dashboard-refinement/before` and `/tmp/pos-dashboard-refinement/after`. Both Khmer and English were captured at 1366×768, 1440×900 and 1920×1080; each document scroll width equalled its viewport width. Browser checks covered populated This Month sales, receipt details, View All, custom dates and empty states, with no record creation, update or deletion. Products, Members, Reports and Stock were inspected before and after. Frontend build, explicit type-check, strict lint and all 135 tests passed. `git diff --check` passed.

Git compatibility was checked twice after fetching origin. HEAD `61412b2` is 66 commits behind develop `2626de6`. `git merge-tree` checked committed trees with output objects redirected to `/tmp`, and per-file three-way merge checks included the existing uncommitted/untracked files. Neither check altered the branch or index. Existing textual conflicts remain in backend/.env.example, AdminLayout.vue, both locale JSONs, saleService.ts, types/sale.ts and DebtsView.vue. Develop removed the Debts route and expanded the sale-creation contract, so a later authorized integration must preserve those teammate changes alongside dashboard receipt lookup. This visual pass does not claim the entire existing PR is conflict-free.

## Final simplification — 2026-12-14

This section supersedes the six-metric visual layout above. The existing calculations and API contract are unchanged. Four primary cards now show Total sales, Gross profit, Transactions and Total money collected. Payment details is a native keyboard-accessible disclosure, closed initially, containing sales cash, sales KHQR, net sales payments, debt repayments and new credit. Debt totals appear only in the current-debt panel; debtor and urgent-stock previews are capped at three records. The date presets remain available in the existing compact BaseSelect, with only one localized date display. Empty recent sales shows a short message without an empty table. The chart is compact and links to Reports.

The user explicitly approved dashboard-specific locale edits and retaining Top Products collapsed, because Reports currently has no top-product view. Reports, shared layout, services, types, backend, migrations and private configuration remain unchanged. Stock quantities are shown without invented units: the current dashboard stock response does not expose unit information. Existing records with test-like names remain visible; no filtering or data cleanup was introduced.

Evidence for this pass is in `/tmp/pos-dashboard-simplify/before` and `/tmp/pos-dashboard-simplify/after`: actual localhost:5173 captures in English and Khmer at 1366×768, 1440×900 and 1920×1080, plus expanded-payment and populated-month captures. Both disclosures default closed and expand correctly; the payment disclosure exposes five values. Live checks verified receipts, View All pagination, presets/custom dates, compact empty state, inventory/report/debt navigation and loading/error/retry. No business record was created, changed, deleted or seeded. Authentication used the existing login API.

Frontend build, explicit type-check, strict lint, all 135 frontend tests and `git diff --check` passed. The existing dashboard test now asserts four cards, the API's $125 collected fixture, five preserved payment values and collapse/expand behavior. Existing chart tests retain zero/negative-value coverage.

Git was fetched again and compatibility rechecked without a merge or index/branch changes. The branch remains 66 commits behind origin/develop (`2626de6`); the same seven pre-existing working-tree conflict paths remain, including the two approved locale files. No new conflicting file paths were introduced. Develop's changed debt navigation and sale creation still require a separate authorized integration.

## Final polish — 2026-12-14

The four cards, collapsed disclosures, compact selector and existing sections are preserved. Sales and Transactions are now keyboard-accessible BaseButton controls that open the existing paginated sales modal with the selected `from`/`to` intact. Collected expands the existing payment disclosure and exposes its state through aria-expanded/aria-controls. Focus stays on the activating card. A new data load resets the disclosure's accessible expanded state. Gross Profit remains static: ReportsView has a Profit tab, but no supported deep link, and changing ReportsView/routes is outside this pass. The existing Reports link remains available.

Optional KHR estimates were skipped because settingsService/settingsStore do not expose an existing reliable rate source; this feature would require a shared settings/service extension. Actual KHR tender formatting in receipt details and all historical financial calculations remain unchanged.

Khmer header dates now use DD/MM/YYYY through the existing Cambodia-aware date formatter, and chart dates follow the same order. Dashboard-only Khmer labels follow the shop-owner wording in the brief. The zero-sales panel is compact and does not stretch to the adjacent debt panel. Current positive debt has an orange accent. Truncated debtor/product names expose full native titles. The seven-day chart now shows its period and exact-value HTML tooltips for pointer hover or keyboard focus; Escape dismisses the tooltip. Existing decimal chart geometry, zero days and negative bars are unchanged.

Evidence: `/tmp/pos-dashboard-polish/before` and `/tmp/pos-dashboard-polish/after` contain actual localhost screenshots in both languages at 1366×768, 1440×900 and 1920×1080. All six viewport/document widths matched. Read-only live checks exercised both modal cards, selected dates, collected disclosure, receipts, tooltip keyboard access, inventory/report/debt navigation and loading/error/retry. Products, Members, Reports and Stock were also inspected; their source files and shared layout are unchanged.

Production readiness: the development DOM contains `__vue-devtools-container__`; the final production preview on port 4173 contains no DevTools toolbar and makes no Vite development-client requests. The actual built dashboard rendered without page errors. Only the test browser adapted CORS response headers for the separate preview origin; backend CORS settings and Vite config were not edited. The temporary preview was stopped after verification.

Build, explicit type-check, strict lint, 137 tests across 33 files, and `git diff --check` passed. Dashboard tests verify card actions, selected-range modal requests, disclosures and genuine zero-data states; the new PerformanceChart test covers localized keyboard tooltips, exact zero/negative values and Escape. Production code contains no example financial data. Business records, private env, backend, shared services/types, routes and global styling were not changed.

A final fetch and non-destructive check still show develop `2626de6`, 66 commits ahead, with the same seven pre-existing conflict files. No additional conflicting paths were introduced; the approved locale files still require future reconciliation. This pass stops for user review without committing, pushing or integrating branches.

## Phone and tablet responsiveness — 2026-12-15

The existing four metrics, payment disclosure and date presets are retained. On phones the date controls wrap, custom date inputs fill their columns, and metric labels reserve two lines. Payment values can wrap instead of widening the page. The operations panels use a single column below 1280px. The seven-day chart keeps readable labels on phones inside a horizontally scrollable, named keyboard-focusable region; its tooltips still expose exact values. Desktop chart geometry and financial calculations are unchanged.

The shared AppHeader now wraps its controls only when needed, resolving overflow at 320px while retaining the sidebar toggle, language, account and logout controls. No authentication, API or global CSS changes are involved.

## Shop owner overview, 19 December 2026

The four cards show period sales, gross profit, receipt count and collections. Desktop preset buttons and the mobile date selector share one period model. Money collected opens or closes the payment breakdown. Cash and KHQR are components of sales payments. Collections already includes sales payments and debt repayments. Credit at sale describes the original receipt, even if the customer later repays it.

The seven-day chart ends on the selected range’s final date. Each bar uses the report API’s daily totals. Both profit queries deduct quantity times the unit cost recorded on each sale item. Current debt appears alongside the chart. View all opens the debts tab of Reports, while individual customer links open member history. Recent sales and stock alerts form the next row. All three stock preview rows use the API’s urgency ordering and configured threshold.

Browser checks compared Today, Yesterday, This week and This month against the local dashboard API. They also covered the payment disclosure, receipt modal, full receipt list, debt report, member history route, inventory route, chart tooltip, custom dates and retry after a simulated service failure. Screenshots cover Khmer and English at 1366, 1440, 1920, 768 and 390 pixels wide.

### Final review refinements

The Money collected card toggles payment details. The breakdown occupies space only while open. Total sales opens the period’s sales list with cash, KHQR and credit totals; individual receipts show the recorded tenders. Transactions opens the paginated receipt list. Gross profit opens the profit report with the same inclusive dates. Returning with the browser Back button restores the dashboard selection for that history entry. Numeric Khmer dashboard dates use day/month/year in Phnom Penh time.

Top products sits immediately under Recent sales. Each stock count opens a list across locations using the report’s configured stock status and active products, matching the population counted by the dashboard. The Stock management link remains available.

In the local sample, the completed sales on 14 and 17 December 2026 have totals of USD 70 and USD 50 and no sale item rows. The sample debt-history seed creates sale headers and tenders without product lines. With no recorded item cost to deduct, the API reports the same gross profit and sales. Normal checkout records unit cost on the sale item; changing the current catalog price does not rewrite that historical cost.

### Final chart and transaction overview

The chart has its own seven-day, thirty-day and twelve-completed-month controls ending at the dashboard's selected end date (the monthly mode uses the previous completed calendar month). It reads grouped profit data, fills dates with no completed sales with zeroes, and uses the existing sales report for the previous equivalent period. Sales percentage is omitted for unavailable or zero previous sales. The API does not expose complete historical cost coverage, so profit percentages are omitted and recorded-profit labels warn about missing cost data.

The five recent transactions load the persisted tender details through the existing sale endpoint. Stored USD equivalents are netted by payment method after change, and credit comes from the receipt. If a receipt cannot load, the preview retains its method labels. The receipt modal and full paginated list still open normally. Current debtor count uses all positive balances from the debt report. Stock product details read available quantities across active physical locations through existing stock endpoints. Transfers require the user to open and complete the existing workflow. Top Products is removed from the dashboard only.

## Summary cards, Print report and no Reports sidebar item — 2026-12-28
- **Summary cards:** each of the four cards (Total sales, Gross profit, Transactions, Total expenditure) shows a large tinted circle with the icon, then the label and the bold value in the card's colour: sales blue, profit green (red for a loss), transactions purple, expenditure red. The colours are the `METRIC_TONES` map in `DashboardView.vue`. The cards stay clickable; the small ▸ arrow is gone.
- **Total expenditure** (2026-12-28) replaced the Money collected card: red, banknote icon, the backend's `expenditureUsd` (what purchases from suppliers cost in the period; the app has no other expenses). Clicking it opens Stock → History, where the purchases are listed (that page has no date filter in its URL, so it opens unfiltered). The Payment details panel that the old card opened is gone; cash, KHQR and new credit still show in the Total sales list, but net sales payments and debt repayments no longer appear on the Dashboard (they're still in `collectedUsd` / `debtRepaymentsUsd` from the API).
- **Print report:** a button in the Dashboard header (next to the date filters) prints the Dashboard for the chosen period on A4. It calls `printPage()` in `utils/print.ts`, which sets `<html data-print="page">` and an A4 `@page` rule, then `window.print()`. `assets/print.css` normally hides the whole app when printing (receipts teleport into `body`); in page mode it shows `#app` again and opens up fixed heights and scroll boxes so tables flow onto more pages. The sidebar, the top bar, the date filters and the "View all / View reports" links carry `print:hidden` (or a print rule in the view), so only the figures, chart and tables print, in colour.
- **Filter period:** the row of period buttons (and the phone-size dropdown) became one `BaseSelect` with a calendar icon (`icon="calendar"`), labelled "Filter period" for screen readers. The box shows the chosen period (Today, Yesterday, This week, This month, Custom dates); Custom dates adds the From / To date fields next to it. The chosen dates still show under the Dashboard title. `ReportsView.spec.ts` checks the select and the custom fields.
- **Reports in the sidebar:** removed from the admin `NAV`. The Reports page and route stay; the Dashboard's View reports, debt View all and Gross profit card open it. The `reports` route has `meta.nav: 'dashboard'`, so Dashboard stays highlighted there.
- **Tests:** `DashboardView.spec.ts` checks the Print report button calls `printPage()`; `utils/__tests__/print.spec.ts` checks page mode and the A4 rule; `AdminLayout.spec.ts` checks the sidebar has no Reports item.
- **Limits:** the printout is the screen layout, not a separate report design. Chrome's print preview is the place to check page breaks; I haven't checked them in the browser.

## Sales overview line chart
**Date:** 2026-12-28

Replaces the "Sales and gross profit" bar chart (`PerformanceChart.vue`, removed). `components/dashboard/SalesOverviewChart.vue`
draws revenue (completed sales, `reportService.sales`) as a line with a light fill, counted back from Cambodia's today,
not from the Dashboard period filter:
- **Today**: by hour (`groupBy=hour`), 00:00 up to the current hour; later hours aren't plotted.
- **Last 7 days** (default) / **Last 30 days**: by day, empty days at $0.
- No total or comparison above the line (removed 2026-12-28): one request per span. Hover, tap or keyboard focus shows a
  tooltip (date or hour, revenue, sales); Escape closes it. Smooth monotone curve (`smoothPath()`), hollow dots, dashed grid.
- Axis: `revenueGeometry(values)` in `utils/dashboard.ts` rounds the top up to 1, 2 or 5 × 10ⁿ in 4 steps (decimal until the SVG coordinates).
- The Dashboard API still returns its seven `performance` rows; the page no longer uses them.

Tests: `components/dashboard/__tests__/SalesOverviewChart.spec.ts`, `utils/__tests__/dashboard.spec.ts`.

**2026-12-28:** the "Customer debts" panel (outstanding total, debtor count, top 3 debtors) was removed; Sales overview
now takes the full width of that row. The Dashboard API still returns `debtUsd` and `debtors`; debts stay on Reports → Debts
and on each member's page.

**2026-12-28 (later):** Sales overview has no date buttons of its own any more: it follows the Dashboard's period filter
(`<SalesOverviewChart :from :to>`). One day (Today, Yesterday, a one-day custom range) is drawn by hour, up to the current
hour for today; longer periods by day: weekday labels up to 7 days, "29 Dec" labels (about 7) beyond that. The y axis has
8 round steps without cents; the tooltip is dark navy with the full date ("16 December 2026").

**Period filter (2026-12-28):** `DASHBOARD_PERIODS` in `utils/dashboard.ts`: Today, Yesterday, Last week (the whole Monday → Sunday week before this one),
Last month (whole previous calendar month), Custom date range.
A saved choice the list no longer has (e.g. the old Last 7 / Last 30 days, This week or This month, removed 2026-12-28) falls back to Today. Sales history uses the same list.

## Sales by payment method (donut)
**Date:** 2026-12-28

`components/dashboard/PaymentMethodDonut.vue`, on its own row under Sales overview (Sales overview takes the whole row). Slices: Cash (`cashUsd`,
net of change), KHQR (`khqrUsd`) and Credit (`newCreditUsd`, left on a member's debt); together they make total sales,
shown in the middle. Legend: amount and share (decimal, 1 place). A method with $0 has no slice; no sales shows a grey ring
and "No sales for this period." Follows the Dashboard period filter. Pure SVG (stroke-dasharray), no chart library.
Tests: `components/dashboard/__tests__/PaymentMethodDonut.spec.ts`.

**2026-12-28:** Recent sales and Stock alerts were removed with their logic: the per-receipt `saleService.get` payment
breakdown (`paymentBreakdown()` deleted from `utils/dashboard.ts`), the stock-by-location popup and
`StockAlertsModal.vue` (deleted). The Dashboard now shows the four cards, then Sales overview + Sales by payment method.
The Total sales / Transactions cards still open the paged sales list. The API still returns `customers`, `lowStock`,
`outOfStockCount` and `lowOnlyCount`; the page no longer shows them. Stock levels and alerts live on the Stock page.

## Top-selling products (horizontal bars)
**Date:** 2026-12-28

`components/dashboard/TopProductsChart.vue`, in the row under Sales overview next to Sales by payment method (2 equal
columns from `lg`, stacked below). Data: the dashboard API's `topProducts` (top 5 by sales amount in the period, highest
first). Each row: rank, name (Khmer in Khmer, else English or Khmer), amount and "N sold"; the bar's length is its share
of the top seller (at least 2 % so a small seller still shows), the top one in solid brand blue. Empty period: "No
products sold for this period." Tests: `components/dashboard/__tests__/TopProductsChart.spec.ts`.

**2026-12-28:** the four summary cards are plain figures, not buttons. Removed with them: the paged sales/transactions
popup (`loadAll`, `BaseTable` + `BasePagination`), its receipt drawer (`SaleDetailsModal` stays, used by Sales history),
and the jumps to Reports → Profit (Gross profit) and Stock → History (Total expenditure). The Reports page then had no
link in the app, and was deleted on 2027-01-01.


## 2026-12-28: custom dates use a wheel picker
- With **Custom date range**, From and To are no longer the browser's date boxes. Each shows the date as "28 Dec 2026";
  a click opens a window in the middle of the screen with three iPhone-style wheels (day, month, year).
- Scroll a wheel, click a row or use the arrow keys; the row in the light blue band is the choice. **Done** saves it, **Cancel** or ✕ keeps the old date.
- The day wheel follows the month (28–31 days). Dates after today become today.
- The day and month wheels have no end: after 31 comes 1, after Dec comes Jan, like the iPhone. The year wheel stops at its first and last year.
- Component: `components/base/WheelDatePicker.vue` (+ `WheelColumn.vue`).
