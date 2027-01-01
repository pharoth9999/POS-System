# AGENTS.md: POS frontend

Vue 3 + Vite + TypeScript (strict) SPA for the 3-location POS (Warehouse A → Warehouse B → Shop C).
It talks to the NestJS API in `../backend` (business rules: `../backend/AGENTS.md`).
Roles: ADMIN (back office) and CASHIER (sells at Shop C). Default language Khmer, English fallback.

## Before you start
1. These packages may be newer than what you know. Check their docs before relying on memory:
   Vue 3.5, Vite 8, Vue Router 5, Pinia 4, vue-i18n 11, Tailwind CSS 4 (CSS-first, no `tailwind.config.js`),
   ESLint 10 + Oxlint, Vitest 4, TypeScript 6.
2. Search for existing code before writing new code (see "Reuse first").
3. When a task says how to test, follow it. When it says nothing, add focused tests for what you changed.

## Commands
- `npm run dev`: http://localhost:5173 (must match `CORS_ORIGIN` in `backend/.env`; the backend must be running)
- `npm run lint`: Oxlint + ESLint (auto-fixes). `npm run format`: Prettier.
- `npm run type-check`, `npm test` (single run), `npm run test:unit` (watch)
- `npm run build`: type-check + production build into `dist/`
- Before every commit: `npm run lint && npm run type-check && npm test && npm run build`
- CI (`.github/workflows/ci.yml`, on push/PR to `main` and `develop`) runs `check:lint` (Oxlint + ESLint without
  auto-fix, any warning fails), `type-check`, `test` and `build-only`. Run `npm run check:lint` to see what CI sees.

## Structure
- `src/main.ts`: creates the app and installs Pinia, i18n and the router.
- `src/router/index.ts`: routes with `meta.title` (typed in `router/meta.ts`). Layouts are parent routes. No guard.
- `src/layouts/`: `AdminLayout` (sidebar back office), `CashierLayout` (full-screen POS).
- `src/views/`: one page per route (`XxxView.vue`).
- `src/components/`: `base/` for generic UI, one folder per feature for the rest (`receipt/`, ...).
- `src/composables/`, `src/utils/`: shared logic (see "Reuse first").
- `src/services/`: `api.ts` (the single axios instance) and one `<x>Service.ts` per backend module.
- `src/stores/`: Pinia setup stores: `cartStore` (POS cart), `settingsStore` (language, shop settings).
- `src/types/`: interfaces mirroring the backend DTOs. Each one names its backend file in a comment.
- `src/locales/`: `en.json` (source of truth), `km.json`, `index.ts` (i18n instance).
- `src/assets/`: `main.css` (Tailwind + theme), `print.css` (receipts), `fonts/` (Kantumruy Pro, self-hosted).
- Tests: `__tests__/` next to the code, as `*.spec.ts`.
- `frontend/docs/`: `decisions.md` and `features/<module>.md`. Never put these in the repo-root `docs/` (only `PLAN.md`).

## Reuse first (required)
Before writing a component, composable, util, type or service function, search `src/`. Use what exists.
If it almost fits, extend it with a prop or option instead of making a near-copy.
- UI: `BaseButton` (variants `primary`, `secondary`, `outline` = white with brand border and text (History, Print report, Send without request), `danger`, `ghost`, `ghost-danger` = red text, e.g. Remove), `AddButton` (`label`: the page's "+ Add …" button, only the + on a phone), `ConfirmDialog` (`v-model:open`, `title`, `message` or a slot, `confirm-label`, `variant`, `loading`, `@confirm`, `#action` to replace the button: every yes / no question), `DebtPaymentModal` (`v-model:open`, `member`, `@paid`, `@failed`: the whole Record debt payment window with its receipt), `OptionalMark` ("(optional)" after a label: `BaseInput` `optional` prop; don't write it in the locale string), `RequiredMark` (the red * after a required label: `BaseInput` adds it when `required`; use it by hand only on a custom field), `BaseInput` (`grouped`: shows thousands commas while typing, the model stays without them; for quantity and money inputs), `BaseSelect` (styled dropdown, not a native select: give it `<option>` children as usual; a disabled `value=""` option is the placeholder (shown in the empty box, left out of the list); it shows no label above the box: `label` only names it for screen readers; `placement="top"` opens upwards (default `auto`: below, or above when there's no room); `size="sm"` for a compact box and list; `plain-placeholder` shows the placeholder in the normal text colour, for an action dropdown like Export; `icon` puts an icon before the chosen text (the calendar period filter on the Dashboard and Sales history); `add-label` adds a "+ Add …" first row that emits `add` (e.g. create a category from the product form); the list is always as wide as the box; tests open it with a click on `[role="combobox"]` and click `[role="option"][data-value="…"]`), `BaseModal` (`#title-extra` slot for a badge after the title, `#footer` for buttons (`white-footer`: white behind them), `placement="right"` for a drawer; `#aside` + `#heading` slots for a two-column dialog: a tinted left column under the title, the heading, body and footer on the right; modals can stack: Escape closes only the top one), `BaseTable` (`nowrap`: every cell on one line, the table scrolls sideways (the Stock table);
  `flush`: no border, for a table inside a card; `fill`: grow inside a flex-column card and scroll the rows), `BaseSearchInput` (search box with icon), `MetricCard` (`icon`, `label`, `value`, `tone` blue/green/red/purple, `note`, `#action` slot for a button on the right: a summary figure card; Dashboard, Sales history and a member's page), `WheelDatePicker` (`v-model` = YYYY-MM-DD, `label`, `min`, `max`: a field showing "28 Dec 2026" that opens a centred window with iPhone-style day / month / year wheels (`WheelColumn`; its `loop` prop makes a wheel endless, as day and month are); Done saves, held to min / max; used for the custom date range on the Dashboard and Sales history; tests click `[data-testid="wheel-date-trigger"]`, `[role="option"]` rows, then `[data-testid="wheel-date-done"]`), `BaseImageDropzone` (dashed drop box with "browse" and a preview; emits `pick(file)` / `remove`, the parent checks type and size), `BaseImageViewer` (`v-model:open`, `src`, `alt`: one image full screen on a dark backdrop; Escape, ✕ or a click outside closes; shares the modal stack), `AlertBanner` (`icon`, `message`, `action`, `pressed`: the alert above a table that filters it on click; `tone` amber `warning` (low stock on Stock) or `brand` (in transit on Transfers)), `BaseChoiceTabs` (`v-model`, `label`, `options` with optional `icon` / `symbol`: two or three choices as tiles instead of a dropdown), `ArrowText` (`text`: draws each "→" as the arrow icon; `BaseSelect` already uses it, so keep "→" in locale strings), `LineItemRow` (one chosen product: name • code, a sub-line slot, −, quantity box, + when `increase-label` is given, trash; the POS cart and Request stock), `ReceiptPrint`.
  `UnitQuantityInput` (`v-model` = the total in the smallest unit, `product`, `label`: two boxes, e.g. Case and Can, for a product with a mini unit). Show stock with `stockLabel()` ("3 Case + 21 Can") from `utils/quantity.ts`; `splitStock()` / `joinStock()` convert. See `docs/features/mini-units.md`.
  Table pages fill the screen like Products: the page root is `flex min-h-[36rem] flex-col gap-4 h-page` (`@utility h-page` in `main.css`: screen height minus the top bar and padding), the card `flex min-h-0 flex-1 flex-col`, the table `fill`, the pager `shrink-0`.
  Every table sits in a rounded box with a `slate-300` border, like Products: a flush table goes in `rounded-xl border border-slate-300 overflow-hidden` (inset `mx-4 mb-4` inside a card); a table without `flush` draws that box itself. White bold header, `slate-300` row lines.
  Table pages follow the card layout in `CatalogManagement.vue`: toolbar (count text `text-sm text-slate-500` like UsersView, `BaseSearchInput`, filters) → `BaseTable flush` →
  `<BasePagination>` footer (range text, page size, numbered pages; wire it to `usePagination()` `goTo` / `setLimit`; with 10 rows or fewer it shows only the range text).
  Icons: `<BaseIcon name="stock" class="size-5 text-ink" />` (inline SVG, takes the text colour;
  add new icons to `components/base/icons.ts`; an icon with a cut-out symbol, like the Heroicons circles, adds `'evenodd'` as a third entry). `history` (clock with a back arrow) is for history pages. Don't use `<img>` for icons.
  Don't style a raw `<button>` or `<table>` when a Base component exists.
- Logic: `useMoney`, `usePagination` (`setLimit()` resets to page 1), `usePagedList({ pager, query, list, onError, keepOnError })` (the rows of a table page: loads on every query change, drops late answers, steps back from a page that is gone; a null query empties the table) with `useDebouncedSearch(pager)` for its search box, `useClickOutside(active, elements, onOutside)`, `useModalLayer(open, focusTarget)` (Escape, scroll lock and focus for a full-screen layer), `useToast` (success/info close after 3.5 s, errors after 6 s, with a progress bar; hover pauses; pass `0` to keep a toast until closed), `utils/pagination.ts` `pageItems()`; `money`, `formatMoney`, `formatDate`, `validators`, `print` (`printReceipt(size)`; `printPage()` prints the screen on A4, e.g. the Dashboard's Print report: mark what shouldn't print with `print:hidden`).
  Quantities (decimal strings, like money): `utils/quantity.ts` (`isQuantity`, `quantityGreaterThan`, `quantityLessThan`, `formatQuantity`).
  `addQuantity`, `sumQuantities`, `capQuantity(value, max)` (a typed quantity held to the stock; the POS cart), `unitLabel(unit, locale)` (the unit after a quantity: Khmer name in Khmer, abbreviation or name in English) too.
  Transfer details: `<TransferDetailModal>` (the window for transfers not yet received) and the send confirmation share `<TransferLineList :lines>` (name, code, × quantity); the confirmation also has `<TransferSummary :from :to :units>` (route with place icons, total). Both details use `<TransferOverview :transfer>` (status, code, requested by, and a From → To timeline); `<TransferDetailPanel :transfer>` (overview, note, every column; `utils/placeIcon.ts` picks a location's icon) is the body of `TransferDetailView` (the page for received transfers); `useTransferDetail()` (`steps`, `unit`, `lineAmounts`, `exportPng`).
  Transfer routes and who may do what: `utils/transferRules.ts` (`routesFor`, `canDo`, `isReceived`, `transferCode`, `transferTotals`, `lineOver` = how many more arrived than were sent). `<TransferStatusBadge>`.
  `utils/listImage.ts` `renderListImage({ title, subtitle, meta, columns, rows, footer })`: a list drawn on a canvas as a PNG blob in the app's font (the transfer details' Save as image); save it with `saveFile()`.
  Products: `<StockStatusBadge :status>` (In stock / Low / Out pill from the backend's `stockStatus`), `utils/download.ts` `saveFile(blob, name)` for downloads.
- Services: `stockService.levels()` and `allLevels(locationId)` (every page, with `held` / `available`), `stockService.products(query)` (products with stock and status at one location, filtered on the backend), `stockService.summary()` (per location: products held and units on hand), `stockService.allProducts(locationId)` (every product a location holds, all pages), `stockService.inHistory(query)` (stock ins, one entry per purchase or adjustment, paged) and `inHistoryEntry(id)` (one with its product lines; the Stock → History page),
  `productService.uploadImage()` / `removeImage()` / `exportFile()`, `locationService.list()`, `categoryService.list()`, `memberService`,
  `supplierService` (`list` (rows carry `purchaseCount`), `active()` = every active supplier, `create`, `update`, `remove` (409 when a purchase names it); a supplier is only `code` + `name`).
- Products UI: `<ProductEditorModal v-model:open v-model:categories v-model:units :product @saved>` is the whole Add / Edit product drawer (ProductForm, "+ Add category / unit", save then image upload); the parent loads categories and units (`fetchAllPages()` in `utils/pagination.ts`) and reloads on `saved(product, created)`. Used by the Products page and Stock in's "+ Create product". Error keys: `utils/productErrors.ts` (`productErrorKey`, `productImageErrorKey`).
- Audit entries (Activity page): `activityService.list(query)`, types in `types/audit.ts` (`AuditEntry`, `AUDIT_AREAS`), helpers in `utils/audit.ts` (`actionTone` + `AUDIT_TONE_CLASS`, `activityRange`, `fieldChanges`, `auditSummary`, `auditValue`, `humanize`), `useAuditText()` (translated actions, fields and values), `components/activity/` (`ActivityActionBadge`, `ActivitySummary`, `ActivityDetailsDrawer`). A newly audited action, entity or field needs its words under `activity` in both locale files. `BaseTable` `row-class` highlights rows.
- Saving, ordering, paying: `<BaseButton :loading>` (a small spinner in the button, which is also off). With two save buttons, spin only the one pressed and disable the other; hide the button's own icon while it spins (see `PaymentModal`).
- Loading states: skeletons, not "Loading…" text. `<BaseTable :loading>` already shows skeleton rows. Elsewhere put `<BaseSkeleton class="h-4 w-32">` blocks (one grey pulsing block each) in a `<SkeletonGroup>` (tells screen readers "Loading…"), shaped like the real content; `<SkeletonCardList>` is a phone's card list, `<PosProductCardSkeleton>` a Sell screen card. Start `loading` as `true` when the page loads on mount, so the empty text never flashes first.
- POS product card: `<PosProductCard :product :remaining :in-cart :mini @add>` (`components/pos/`: one product on the Sell screen; `remaining` = shop stock minus the cart, 0 disables it and turns the stock red).
- POS payment: `<PaymentModal v-model:open :total :rate :member @submit>` (`components/pos/`: method Cash/KHQR → currency → amount, change; a short amount goes on a member's debt by itself, no checkbox; `submit(tenders, print)`) and `utils/paymentMath.ts` `tenderSummary()` / `tenderQuickAmounts()` for its numbers. See `docs/features/sales.md`.
- Exchange rate: `exchangeRateService.current()` (`{ rate, source, sourceRate, effectiveFrom }`) and `set(rate)` for manual entry validated with `khrRate`. The admin Settings page uses `<ExchangeRateCard>`; cashiers change the rate from the top bar.
- Two-way toggle: `<PillToggle v-model :label :options="[a, b]" small>` (`components/base/`: a pill whose filled half slides). `<LanguageSwitcher>` (KH | EN) and the Sell screen's Wholesale | Retail use it.
- Signed-in user box: `<UserChip>` (`components/auth/`: grey rounded box with the avatar letter, bold name and role; inside a link or button, used by `UserMenu`).
- Icon buttons: `<BaseIconButton icon label :name :hint tone @click>` (`components/base/`): a 24 px icon button with a tooltip on hover (primary colour; red for `tone="red"`, the dangerous ones) and focus (`label`, or `hint` to explain a disabled one); teleported, so tables don't clip it. Screen readers hear "label: name". Use it for any icon-only button instead of a `title`.
- List rows (Products, Categories, Units, Suppliers, Members, Users): `<ActiveStatusButton :active :name @toggle>` (the Active / Inactive pill in the Status column, a button that asks to (de)activate) and `<RowEditDeleteActions :name @edit @delete>` (pencil + trash; extra icon buttons go in its default slot between them as `<BaseIconButton>` (Users: key = reset password; Users (de)activates from the status pill, like Products); `deletable` shows the trash, `delete-disabled` + `delete-title` explain an entry in use). Both in `components/base/`. On Members the name block is the link to the details page; cashiers get no row actions.
- Phone card actions: `<RowActionsMenu :name :actions @select>` (`components/base/`: a ⋮ button with a menu; each action is `{ key, label, icon, danger?, disabled?, hint? }`). The Members (admin) and Users cards use it.
- Log out: `<LogoutConfirm v-model:open>` (`components/auth/`: the "Log out?" confirmation; Yes ends the session and goes to login). Used by `<SidebarLogoutButton :collapsed>` (`components/layout/`: the Log out item at the bottom of both sidebars).
- Debt payment: use `<DebtPaymentModal>`; its body is `<DebtPaymentForm v-model :member :rate :saving :error @submit(print)>` (`components/debts/`: the whole Record debt payment form; default slot above the total) and `utils/debtPayment.ts` `quickAmounts()`.
- Member UI: `<MemberLevelBadge :level="member.level">` renders the Silver/Gold/Diamond/Standard pill. `utils/memberSummary.ts`: `nextLevel(levels, totalSpend)`, `unpaidReceiptCount(sales, debtBalance)`.
- `components/catalog/CategoryPicker.vue`: the "ប្រភេទទំនិញ ⌄" button that opens a searchable category list (`v-model` = id, `''` = all; `options` with `id`, `label`, optional `searchText`; `v-model:open` to pause page shortcuts). Used by the cashier Sell screen and Request stock. Tests open it with `[data-testid="category-picker"]` and click `button[data-value="…"]`.
- Catalog UI: `<CatalogManagement kind>` is the whole Categories, Units and Suppliers page (searchable table, form, confirmations); what differs per kind is in `components/catalog/catalogKinds.ts`.
  `CatalogEntryForm.vue` is the add/edit form alone (Khmer and English names, validation; units have no abbreviation field since 2026-12-11; emits `save` with trimmed values), also used by the product form's quick add.
- Layouts: a child route of `CashierLayout` with `meta.padded: true` scrolls and gets padding (e.g. `/pos/transfers`).
  An admin page that belongs to a sidebar item under another route name sets `meta.nav` (e.g. `transferNew` → `transfers`).
  The admin sidebar is the `NAV` list in `AdminLayout.vue`: a `link`, or a `group` that opens a list of links and has no page of its own
  (Catalog = products, categories, units, suppliers). A group opens by itself on one of its pages. A new page goes in `NAV` and gets a `nav.<name>` key.
  Both layouts are built from `components/layout/`: `AppSidebar` (white sidebar, mobile drawer `v-model:open`, desktop icons-only
  `v-model:collapsed` with its toggle; slots get `{ collapsed }`, `#footer` for the bottom items), `SidebarLink` (icon + label,
  `active`, `collapsed`) and `AppHeader` (☰, "Role / Page" breadcrumb, right-side slot).
  `useSidebarCollapse()` holds the closed/open choice (`localStorage` `pos.sidebarCollapsed`, shared by both screens).
  When closed, labels become `lg:sr-only` with a hover `title`, so every sidebar item needs an icon; clicking a group while closed opens the sidebar and the group.
  The cashier sidebar is `LINKS` in `CashierLayout.vue`; its pages also use `meta.nav` (e.g. `posTransferNew` → `posTransfers`).
  A back-office page reused in the POS switches on its route name (`posMembers`, `posStock`: `StockView` is view only there).
  The other way round, the cashier's Sales history is also an admin page (`salesHistory` at `/sales`, same `SalesHistoryView`).
- API: add a function to the existing `xxxService.ts`. Types: reuse `src/types/`, never redeclare a DTO in a component.
- A pattern used in 2+ places becomes a component, composable or util.
- When you add something reusable, list it above so the next agent finds it.
- In your final summary, say what you reused and what you added.

## Code rules
**Vue and TypeScript**
- `<script setup lang="ts">` + Composition API only. No Options API, no `defineComponent({...})`.
- Import with the `@/` alias (`@/stores/cartStore`), never long `../../` paths.

**API**
- Components never call axios. Views and stores call a `xxxService`, and services call `api`.
- Never create another axios instance or add interceptors elsewhere.
- Catch errors with `toApiError(error)` and show a translated message. Never show raw backend text.
- Types in `src/types/` must match the backend DTOs. When a DTO changes, update the type in the same change.

**i18n**
- Every user-visible string goes through `t('...')`. No hard-coded English or Khmer in templates.
- Add each key to BOTH `en.json` and `km.json`. A test fails if their keys or `{placeholders}` differ.

**Styling**
- Tailwind utility classes. Theme tokens (`--color-brand-*`, font) live in `@theme` in `assets/main.css`.
- Touch targets are at least 44px (`min-h-11`): POS screens are touchscreens.
- Clickable elements get the hand cursor from one rule in `main.css` (buttons, links, tabs, `role="option"` / `"menuitem"`, checkboxes…;
  disabled ones get `not-allowed`). Don't add `cursor-pointer` by hand; use a semantic element or role instead of a clickable `<div>`.
- Khmer needs room: `line-height` 1.5 or more, and never fixed heights on text containers.
- Dates: always `formatDate()`, which shows Asia/Phnom_Penh time on any device, with the day first (dd/mm/yyyy) in every language.

**Security**
- **No login right now** (removed 2026-11-21, see `docs/decisions.md`). Requests carry no token and every page is open.
  Don't add role checks or route guards piecemeal. When login returns, it comes back as a whole and its token logic goes in `api.ts` only.
- Only `.env.example` is committed. Only `VITE_*` variables reach the browser, so never put secrets in them.

## Money (no exceptions)
- Money comes from the API as strings ("12.50") and stays `MoneyString` in types and stores.
- All money math goes through `src/utils/money.ts` (decimal.js, mirrors `backend/src/common/money/money.ts`):
  `sumMoney`, `lineTotal`, `money(x).plus/minus/times`, `moneyAtLeast(a, b)` (exact a ≥ b, false if invalid).
- Never use `+ - * /`, `Number()`, `parseFloat()`, `toFixed()` or `Math.*` on money.
- **No money math in components.** Totals come from `cartStore` or the API. Components only format with `useMoney().format()`.
- Keep intermediate values unrounded. Round half-up to 2 decimals only at the end with `toMoneyString()`.
- The backend recomputes every total at checkout. Receipts print the backend's numbers, not the cart's.

## Receipts
- `<ReceiptPrint :receipt format="80mm|a4">` renders the receipt. It's hidden on screen and is the only thing printed.
- A sale without a member prints "Customer: General" (អតិថិជន: ទូទៅ); the POS doesn't ask a walk-in buyer for a name or phone.
- `printReceipt('80mm' | 'a4')` from `utils/print.ts` sets the `@page` size and calls `window.print()`.
- Print rules live in `assets/print.css` (`@media print`). Test both formats in the browser's print preview.

## Feature docs (required)
When you finish a feature, write or update `frontend/docs/features/<module>.md` in the same commit,
using the `feature-docs` skill. Project-wide frontend decisions go in `frontend/docs/decisions.md`.
