# AGENTS.md: POS backend

NestJS + TypeORM + PostgreSQL API for a 3-location POS (Warehouse A → Warehouse B → Shop C).
Roles: ADMIN and CASHIER. Modular architecture: one folder per feature in `src/modules/`.

## Before you start
1. NestJS here is likely newer than what you know. Check https://docs.nestjs.com/llms.txt before relying on memory.
   Agent skills are in `.claude/skills/` (update: `npx @nestjs/skills add --agent all`).
2. Search for existing code before writing new code (see "Reuse first").
3. When a task says how to test, follow it. When it says nothing, add focused tests for what you changed.

## Commands
Only the database runs in Docker in development. The backend and frontend run locally. See `infra/README.md`.
- `npm run db:up`: start Postgres (127.0.0.1:5433) and wait until it's healthy
- `npm run db:down`: stop the container and keep the data. Never use `down -v` or delete `pos-system_pos_pgdata` unless asked.
- `npm run db:logs`: follow the Postgres logs
- `npm run db:reset`: **DESTRUCTIVE**. Drops the schema, then runs migrations + seed. Only when the user asks, local only.
- `npm run start:dev`: http://localhost:3000/api, Swagger at /api/docs
- `npm run migration:generate -- src/database/migrations/<Name>`, `npm run migration:run`, `npm run seed`
- Before every commit: `npm run lint && npm test && npm run test:e2e`
- `test:e2e` runs against its own database, `<DB_NAME>_e2e` (`pos_e2e`), which `test/e2e-global-setup.ts` drops and rebuilds
  (migrations + seed) before every run. Never point e2e tests at the development database.
- CI (`.github/workflows/ci.yml`, on push/PR to `main` and `develop`) runs `check:lint` (Oxlint, warnings fail),
  `type-check`, `test`, `build`, `migration:run`, `migration:check` (fails if an entity changed without a migration),
  `seed` and `test:e2e`, against a fresh Postgres 17. Run `npm run migration:check` locally after changing entities.

## Structure
- `src/main.ts`: starts the app. `src/app.setup.ts`: `configureApp()` holds ALL global HTTP setup
  (prefix, CORS, pipes, filters, interceptors). main.ts and e2e tests both call it, so add global setup there.
- `src/config/`: env config, validated at startup. New env vars go in `.env.example` and the validation.
- `src/database/`: data source, migrations, seeds. The CLI and seed run from compiled `dist/`, so those scripts build first.
  How to migrate, revert and seed, and what the migration generator gets wrong: `backend/db/README.md`.
- `src/common/`: shared code (see "Reuse first").
- `src/modules/<name>/`: `<name>.module.ts`, `.controller.ts`, `.service.ts`, `entities/`, `dto/`.
- Tests: unit tests beside the code as `*.spec.ts`, e2e tests in `test/`.
- `backend/docs/`: `decisions.md` and `features/<module>.md`. Never put these in the repo-root `docs/` (only `PLAN.md`).

## Reuse first (required)
Before writing a helper, DTO, decorator, guard, column or service method, search `src/common/`,
the module's own folder and other modules' exported services. Use what exists. If it almost fits, extend it, don't copy it.
- Already in `src/common/`: `@MoneyColumn()` (`{ precision: 14 }` for payment-currency amounts),
  `@QuantityColumn()` / `@RateColumn()` / `@DecimalColumn(p, s)` (`columns/`), `ParseIdPipe` (bigint route ids),
  enums `Role`, `CurrencyCode`, `PaymentMethod`, `@Optional()`, money helpers (`money/money.ts`),
  `PaginationQueryDto` + `paginate()`, `CatalogQueryDto` (adds `isActive`), filters.
  `@BooleanQuery()` (`decorators/`) for a `true`/`false` query param (implicit conversion would read "false" as true).
  Mini units (`mini-unit.ts`): `stockPerUnit()`, `toStockQuantity()`, `stockText()`. Stock is counted in the smallest unit and costs are per main unit; read `docs/features/mini-units.md` before touching quantities or costs.
  Sale and stock lines use `ProductQuantityDto` (productId and quantity).
  DTO validators (`validators/`): `@IsId()`, `@IsQuantity()`, `@IsMoneyAmount()`, `@IsDecimalString()`.
  They take decimals as strings and reject JSON numbers.
  Swagger (`decorators/api-docs.decorator.ts`): `@ApiCookieSession()` on a controller behind login,
  `@ApiPaginatedResponse(Model)` for `paginate()` results, `@ApiErrorResponses({ 404: '...' })` (body `ApiErrorDto`).
  Document every route's response and errors so the frontend can copy the types from `/api/docs`.
- Exported module helpers that take a transaction's `EntityManager`: `AuditService.record()` (audit),
  `LocationsService.getForStockChange()`, `ProductsService.findForStockChange()`, `SettingsService.getCurrentRate()`,
  `SuppliersService.getForPurchase()`, `LocationsService.getTransit()`, `MembersService.getForSale()`,
  `MembersService.recordSale(manager, memberId, saleTotal, creditAmount?)`,
  `MembersService.reverseSale(manager, memberId, saleTotal, creditAmount)`, `TelegramService.enqueue()` (outbox row; the payload must match the interface in
  `telegram/telegram-messages.ts`, which also holds the message text; see `docs/features/telegram.md`).
  Change stock only through `StockService`: `lockAvailable(manager, locationId, productIds)` locks the rows and returns
  on hand / held / available; `move(manager, …)` writes one ledger row and updates the balance atomically.
  Anything taking stock out of a location must check *available*, not on hand (see `docs/features/transfers.md`).
  Stock-in history is `StockService.findStockInHistory()` (one entry per purchase or adjustment, `GET /stock/in-history`) and `findStockInEntry(id)` (its lines, `GET /stock/in-history/:id`); entries are ledger rows grouped by `STOCK_IN_GROUP`. Read it from there, not `purchase_lines`.
- Exchange rate: `SettingsService.getCurrentRate(manager)` for sales and `SettingsService.appendRate(dto, actorId)` for manual updates (see `docs/features/exchange-rates.md`).
- Reading the audit log: `AuditService.findAll(query)` (`GET /activity`: everyone; filters `userId`, `area`, `from`, `to`) and `AuditService.findForUser(userId, query)` (`GET /users/:id/activity`) (both add actor and a looked-up `target` name per entity via `TARGET_SQL`). `AUDIT_AREAS` and `withoutSecrets()` in `audit/audit-areas.ts`: put a newly audited entity in an area, and never return before/after without `withoutSecrets()`.
- Catalogs share `CatalogService` for paginated reads and transactional edits, `@CatalogText(max)` for trimmed names, and `SetActiveDto` for status changes.
  Other modules check a reference with `CategoriesService` / `UnitsService` `.assertActive(manager, id, field)` (400 unless it exists and is active).
- Files for download: `toCsv()` / `parseCsv()` (`common/csv.ts`: UTF-8 BOM, formula-injection guard) and `toXlsx()` (`common/xlsx.ts`, one sheet,
  money as `{ decimal }` number cells). Return them as a `StreamableFile` with `disposition: attachment` (see `ProductsController.export`).
- Seeds and scripts: a script that must follow the app's rules boots `NestFactory.createApplicationContext(AppModule)`
  and calls the services (see `import-products.ts`).
- Products: `ProductsService` `create()`, `setImage()`, `findForStockChange()`, `usage(manager, ids)` (what references each product: sales, purchases, transfers, stock) and `remove()` (hard delete, only when unused). Prices change only through it, so `product_price_history` stays complete.
  `ProductsService.applyPurchaseCosts(manager, costs, actorId, purchaseId)` sets buy prices from a purchase (price history + audit); `StockService.stockIn` calls it unless `updateCost: false`.
  `ProductsService.listQuery(filters)` is the product list's query builder (alias `p`, search/category/active filters, order): join onto it instead of copying the filters (see `StockService.findProducts()`).
- Low stock: `SettingsService.getLowStockThreshold(manager)` (the global threshold, `10` while unset) and `stockStatusOf(quantity, threshold)` / `stockStatusSql(expr, status)`
  in `stock/stock-status.ts` (OUT / LOW at or below the threshold / IN_STOCK). The low-stock alert must use these so it agrees with the products page.
- Files: `StorageService` (`modules/storage/`, S3: MinIO locally, R2 in production) with `upload()`, `delete()`
  and `getPublicUrl()`. Never return a storage key or credential: `ProductsService.withImageUrls(product)` adds
  `imageUrl` / `thumbnailUrl` to any product a route returns. See `docs/features/products.md`.
- Logic used by 2+ modules goes in `src/common/` or in the owning module's exported service.
- When you add something reusable, list it above so the next agent finds it.
- In your final summary, say what you reused and what you added to `common/`.

## Code rules
**NestJS**
- ESM only: relative imports end in `.js`, use `import.meta.dirname` (no `__dirname`), never `import type` for an injected class.
- Controllers handle HTTP only. Business logic goes in services.
- A module uses another module's exported service, never its repository.
- Optional DTO fields use `@Optional()`, never `@IsOptional()` or `PartialType()` (they let `null` through).
- List endpoints take `PaginationQueryDto` and return `paginate(await repo.findAndCount(...), query)`.
- Check Nest's first-party packages before adding a library: `@nestjs/throttler`, `@nestjs/schedule`,
  `@nestjs/event-emitter`, `@nestjs/terminus`, `@nestjs/cache-manager`.
- Tests use Vitest: `vi.fn()`, not `jest.fn()`.

**Database**
- The schema source of truth is `database/pos-schema.dbml` (repo root). Update it with every migration. Entities match it exactly: `bigserial` ids, typed `string`,
  plus `created_at` / `updated_at` only where the DBML has them. Columns are snake_case (`SnakeNamingStrategy`).
  Declare each FK as a `bigint` column plus a `@ManyToOne` + `@JoinColumn` on the same name, and wrap relation types in `Relation<T>`.
  Name constraints and indexes explicitly (`PK_`, `UQ_`, `FK_`, `IDX_`, `CHK_` + table + columns).
- Register every entity in its module's `TypeOrmModule.forFeature([...])`. `autoLoadEntities` ignores unregistered ones.
- `synchronize` is off. Every schema change needs a migration, and you must review the generated SQL.
- Wrap every stock, sale, transfer and debt change in one DB transaction.
- Quantities are `decimal(12,3)` (`@QuantityColumn()`). Every decimal is a `string`, never a JS number.
- `exchange_rates`, `stock_movements` and `audit_log` are append-only. A trigger rejects UPDATE and DELETE,
  so corrections are new rows.

**Security**
- **No auth right now** (removed 2026-11-21, to be rebuilt as a whole). Every endpoint is open.
  Don't add guards or role checks to single routes. The Roles rule below is the plan for when auth returns.
- Never commit `.env`.

## Money (no exceptions)
- All money math goes through `src/common/money/money.ts` (decimal.js): `sumMoney`, `lineTotal`,
  `percentDiscount`, `applyPercentDiscount`, `money(x).plus/minus/times`.
- Never use `+ - * /`, `Number()`, `parseFloat()` or `toFixed()` on money.
- Money columns use `@MoneyColumn()` (`decimal(12,2)`) and are typed `string`. DTOs accept money as strings.
- Keep intermediate values unrounded. Round half-up to 2 decimals only at the end with `toMoneyString()`.
  Never round each line and then sum.

## Business rules
- **Stock:** tracked per product per location. Every change is written to stock history.
  Stock in (purchase, adjustment) and stock out (write-off) only at `WH_A`. WH_B and SHOP_C get stock through transfers and lose it through sales.
- **Transfers:** only WH_A → WH_B and WH_B → SHOP_C, through the virtual `IN_TRANSIT` location. Full spec: `docs/features/transfers.md`.
  - **A request ships at once** (since 2026-12-11): it goes straight to `IN_TRANSIT`, the stock leaves the sender, and `qty_requested` = `qty_sent`.
    There is no waiting `REQUESTED` step, no Send and no Cancel for new requests. Direct sends without a request are allowed too.
  - Requests, direct sends and stock out may only use **available** stock (on hand − held). Only requests still `REQUESTED` from before 2026-12-11 hold stock;
    `send` / `cancel` still work for them (`CANCELLED` only from `REQUESTED`). The receiver confirms (`RECEIVED` / `RECEIVED_SHORT` / `RECEIVED_OVER`).
  - Save `qty_requested`, `qty_sent` and `qty_received` (received = arrived in good condition).
  - A shortage needs a `reason`. `OTHER` also needs a `receive_note` on the line. **Since 2026-12-11 it is written off on receipt**
    (`TRANSFER_LOSS` at `IN_TRANSIT`, `resolution` = `LOSS`): nothing waits in transit. `resolve` (`LOSS` / `RETURNED`) remains only for older `PENDING` lines.
  - More than sent is accepted (since 2026-12-31): the extra also leaves the sender (it must be available there, else 409). `qty_short` is then negative.
- **Prices:** each product has a buy and a sell price. A sale saves both at that moment, so old reports don't change.
- **Roles:** only ADMIN changes prices, stock, products, users and settings. CASHIER sells at Shop C,
  adds members, records debt payments, and views stock at all locations (`GET /stock`, `GET /locations`).
  Exception: CASHIER requests, cancels and receives WH_B → SHOP_C transfers. The admin does everything for A and B.
- **Discounts:** none. The schema has no discount fields, and `sales.total` = SUM(line totals).
- **Walk-in buyers:** `sales.member_id` is null. Only members can buy on credit (`CHK_sales_credit_needs_member`).
- **Members:** no discount. After each sale, update `visitCount` and `totalSpend`, then set the level
  (Silver / Gold / Diamond) from `member_levels.min_total_spend`, which the admin sets.
- **Debt:** a credit sale adds to the member's debt. Payments can be partial and are kept in a history. No credit limit.
- **Low stock:** one global threshold in settings, checked per location after each stock change.
- **Telegram:** send every receipt and low-stock alert. If sending fails, the sale still succeeds.
  Never call Telegram in a request: write an outbox row with `TelegramService.enqueue()` in the same transaction.
  Receipts go to the invoice topic, low stock to stock alert, transfers to transfer (`TELEGRAM_TOPIC_*`).

## Feature docs (required)
When you finish a feature, write or update `backend/docs/features/<module>.md` in the same commit,
using the `feature-docs` skill. Project-wide decisions go in `backend/docs/decisions.md`.
