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
