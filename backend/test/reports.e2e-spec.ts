import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { money, toMoneyString } from '../src/common/money/money.js';

describe('Reports (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: ReturnType<typeof request.agent>;
  let cashier: ReturnType<typeof request.agent>;
  let memberId: string;
  let productId: string;
  let shopId: string;
  const run = Date.now();
  const reportDate = '2001-03-04';

  let fixtureNumber = 0;

  async function createProductFixture(cost: string) {
    const [product] = await db.query<{ id: string }[]>(
      `INSERT INTO products(code, name_km, category_id, unit_id, buy_price, sell_price)
       VALUES ($1, $1, (SELECT min(id) FROM categories), (SELECT min(id) FROM units), $2, '5.00')
       RETURNING id`,
      [`REP-${run}-${++fixtureNumber}`, cost],
    );
    const id = product!.id;
    // Shop C is replenished by transfers in production. Set up only this
    // isolated report fixture, keeping its opening ledger and balance aligned.
    await db.query(
      `WITH movement AS (
         INSERT INTO stock_movements(product_id, location_id, qty_change, type, note)
         VALUES ($1, $2, '10', 'ADJUSTMENT', 'Report test fixture')
       )
       INSERT INTO stock_levels(location_id, product_id, quantity) VALUES ($2, $1, '10')`,
      [id, shopId],
    );
    return id;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(module.createNestApplication());
    await app.init();
    db = app.get(DataSource);
    admin = request.agent(app.getHttpServer());
    cashier = request.agent(app.getHttpServer());
    await admin
      .post('/api/auth/login')
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    const locations = (await admin.get('/api/locations').expect(200))
      .body as Array<{
      id: string;
      code: string;
    }>;
    shopId = locations.find((location) => location.code === 'SHOP_C')!.id;
    await db.query(
      `INSERT INTO settings(key, value) VALUES ('low_stock_threshold', '10')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    );
    const username = `report_cashier_${run}`;
    await admin
      .post('/api/users')
      .send({
        username,
        password: 'Cashier123!',
        fullName: 'Report cashier',
        role: 'CASHIER',
      })
      .expect(201);
    await cashier
      .post('/api/auth/login')
      .send({ username, password: 'Cashier123!' })
      .expect(200);
    memberId = (
      await cashier
        .post('/api/members')
        .send({ name: `Report member ${run}` })
        .expect(201)
    ).body.id as string;
    // The roster includes members with no purchases in the selected period.
    // Exercise that case regardless of the order of the other E2E suites.
    const existing = await cashier
      .post('/api/members')
      .send({ name: `Existing report member ${run}` })
      .expect(201);
    await db.query(
      `UPDATE members SET level_id = (SELECT id FROM member_levels WHERE name = 'Silver')
       WHERE id = $1`,
      [existing.body.id],
    );
    productId = await createProductFixture('2.00');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('reports known revenue, credit, historical cost and void reversal', async () => {
    const baseline = await admin
      .get('/api/reports/members')
      .query({ from: reportDate, to: reportDate })
      .expect(200);
    const silverBefore = baseline.body.byLevel.find(
      (row: { level: string | null }) => row.level === 'Silver',
    );
    expect(silverBefore.memberCount).toBeGreaterThanOrEqual(1);
    expect(silverBefore.spendUsd).toBe('0.00');
    const sale = await cashier
      .post('/api/sales')
      .send({
        locationId: shopId,
        memberId,
        lines: [{ productId, quantity: '2' }],
        payments: [{ method: 'CASH', currency: 'USD', amount: '6.00' }],
      })
      .expect(201);

    // Keep the fixture on an isolated calendar date while retaining the real sale snapshot.
    await db.query(
      'UPDATE sales SET created_at = $2::date::timestamp AT TIME ZONE $3 WHERE id = $1',
      [sale.body.id, reportDate, 'Asia/Phnom_Penh'],
    );
    const [exchangeRate] = await db.query<{ rate: string }[]>(
      `SELECT rate FROM exchange_rates WHERE from_currency = 'USD' AND to_currency = 'KHR'
       AND effective_from <= now() ORDER BY effective_from DESC LIMIT 1`,
    );
    const mixedSale = await cashier
      .post('/api/sales')
      .send({
        locationId: shopId,
        lines: [{ productId, quantity: '1' }],
        payments: [
          { method: 'CASH', currency: 'USD', amount: '2.00' },
          {
            method: 'KHQR',
            currency: 'KHR',
            amount: toMoneyString(money(exchangeRate!.rate).times('3')),
          },
        ],
      })
      .expect(201);
    await db.query(
      'UPDATE sales SET created_at = $2::date::timestamp AT TIME ZONE $3 WHERE id = $1',
      [mixedSale.body.id, reportDate, 'Asia/Phnom_Penh'],
    );
    const changeSale = await cashier
      .post('/api/sales')
      .send({
        locationId: shopId,
        lines: [{ productId, quantity: '1' }],
        payments: [{ method: 'CASH', currency: 'USD', amount: '6.00' }],
      })
      .expect(201);
    await db.query(
      'UPDATE sales SET created_at = $2::date::timestamp AT TIME ZONE $3 WHERE id = $1',
      [changeSale.body.id, reportDate, 'Asia/Phnom_Penh'],
    );
    // Current catalog cost can change after checkout; reports use the sale item snapshot.
    await db.query("UPDATE products SET buy_price = '99.00' WHERE id = $1", [
      productId,
    ]);
    await db.query(
      `UPDATE members SET level_id = (SELECT id FROM member_levels WHERE name = 'Silver')
       WHERE id = $1`,
      [memberId],
    );
    const [change] = await db.query<
      { direction: string; amount_usd: string }[]
    >(
      'SELECT direction, amount_usd FROM sale_payments WHERE sale_id = $1 AND direction = $2',
      [changeSale.body.id, 'CHANGE'],
    );
    expect(change).toMatchObject({ direction: 'CHANGE', amount_usd: '1.00' });
    const filter = { from: reportDate, to: reportDate };
    const [rateRow] = await db.query<{ id: string; rate: string }[]>(
      `SELECT id, rate FROM exchange_rates WHERE effective_from <= now() ORDER BY effective_from DESC LIMIT 1`,
    );
    // Independent repayment fixture; this collection is not new revenue.
    await db.query(
      `INSERT INTO debt_payments(member_id, method, currency, amount, exchange_rate_id, rate, amount_usd, received_by, created_at)
      VALUES ($1, 'CASH', 'USD', '7.00', $2, $3, '7.00', (SELECT min(id) FROM users), $4::date::timestamp AT TIME ZONE 'Asia/Phnom_Penh')`,
      [memberId, rateRow!.id, rateRow!.rate, reportDate],
    );
    // Two purchases on the report date: the dashboard's Total expenditure adds their USD totals.
    for (const totalUsd of ['30.00', '12.50']) {
      await db.query(
        `INSERT INTO purchases(location_id, currency, total, exchange_rate_id, rate, total_usd, created_by, created_at)
         VALUES ((SELECT id FROM locations WHERE code = 'WH_A'), 'USD', $1, $2, $3, $1, (SELECT min(id) FROM users),
                 $4::date::timestamp AT TIME ZONE 'Asia/Phnom_Penh')`,
        [totalUsd, rateRow!.id, rateRow!.rate, reportDate],
      );
    }
    const dashboard = await admin
      .get('/api/reports/dashboard')
      .query({ ...filter, limit: 2 })
      .expect(200);
    expect(dashboard.body).toMatchObject({
      salesCount: 3,
      salesUsd: '20.00',
      profitUsd: '12.00',
      cashUsd: '13.00',
      khqrUsd: '3.00',
      salesPaymentsUsd: '16.00',
      debtRepaymentsUsd: '7.00',
      collectedUsd: '23.00',
      newCreditUsd: '4.00',
      expenditureUsd: '42.50',
    });
    expect(dashboard.body.customers).toHaveLength(2);
    expect(dashboard.body.performance).toHaveLength(7);
    expect(dashboard.body.performance.at(-1)).toMatchObject({
      period: reportDate,
      salesUsd: '20.00',
      profitUsd: '12.00',
    });
    expect(dashboard.body.performance[0]).toMatchObject({
      salesUsd: '0.00',
      profitUsd: '0.00',
    });
    const secondPage = await admin
      .get('/api/reports/dashboard')
      .query({ ...filter, page: 2, limit: 2 })
      .expect(200);
    expect(secondPage.body.customers).toHaveLength(1);
    const emptyDay = await admin
      .get('/api/reports/dashboard')
      .query({ date: '2001-03-03' })
      .expect(200);
    expect(emptyDay.body).toMatchObject({
      salesCount: 0,
      salesUsd: '0.00',
      collectedUsd: '0.00',
      expenditureUsd: '0.00',
      debtUsd: dashboard.body.debtUsd,
    });

    const sales = await admin
      .get('/api/reports/sales')
      .query(filter)
      .expect(200);
    expect(sales.body.rows).toEqual([
      {
        period: reportDate,
        salesCount: 3,
        salesUsd: '20.00',
        paidUsd: '16.00',
        creditUsd: '4.00',
      },
    ]);
    const profit = await admin
      .get('/api/reports/profit')
      .query(filter)
      .expect(200);
    expect(profit.body.rows).toEqual([
      {
        period: reportDate,
        salesUsd: '20.00',
        costUsd: '8.00',
        profitUsd: '12.00',
      },
    ]);
    const debts = await admin
      .get('/api/reports/debts')
      .query(filter)
      .expect(200);
    expect(
      debts.body.rows.find((row: { id: string }) => row.id === memberId),
    ).toMatchObject({
      balanceUsd: '4.00',
      creditUsd: '4.00',
      repaidUsd: '7.00',
    });
    const members = await admin
      .get('/api/reports/members')
      .query(filter)
      .expect(200);
    expect(
      members.body.rows.find((row: { id: string }) => row.id === memberId),
    ).toMatchObject({
      level: 'Silver',
      salesCount: 1,
      spendUsd: '10.00',
    });
    expect(members.body.topSpenders[0].id).toBe(memberId);
    expect(
      members.body.byLevel.find(
        (row: { level: string | null }) => row.level === 'Silver',
      ),
    ).toMatchObject({
      memberCount: silverBefore.memberCount + 1,
      spendUsd: '10.00',
    });
    const monthly = await admin
      .get('/api/reports/sales')
      .query({ ...filter, groupBy: 'month' })
      .expect(200);
    expect(monthly.body.rows[0].period).toBe('2001-03-01');
    const hourly = await admin
      .get('/api/reports/sales')
      .query({ ...filter, groupBy: 'hour' })
      .expect(200);
    expect(hourly.body.rows.map((r: { period: string }) => r.period)).toEqual([
      `${reportDate}T00:00`,
    ]);

    await admin.post(`/api/sales/${sale.body.id}/void`).expect(200);
    expect(
      (await admin.get('/api/reports/sales').query(filter).expect(200)).body
        .rows,
    ).toEqual([
      {
        period: reportDate,
        salesCount: 2,
        salesUsd: '10.00',
        paidUsd: '10.00',
        creditUsd: '0.00',
      },
    ]);
    expect(
      (await admin.get('/api/reports/profit').query(filter).expect(200)).body
        .rows,
    ).toEqual([
      {
        period: reportDate,
        salesUsd: '10.00',
        costUsd: '4.00',
        profitUsd: '6.00',
      },
    ]);
    await admin.post(`/api/sales/${mixedSale.body.id}/void`).expect(200);
    expect(
      (await admin.get('/api/reports/sales').query(filter).expect(200)).body
        .rows,
    ).toEqual([
      {
        period: reportDate,
        salesCount: 1,
        salesUsd: '5.00',
        paidUsd: '5.00',
        creditUsd: '0.00',
      },
    ]);
    await admin.post(`/api/sales/${changeSale.body.id}/void`).expect(200);
    expect(
      (await admin.get('/api/reports/sales').query(filter).expect(200)).body
        .rows,
    ).toEqual([]);
    expect(
      (await admin.get('/api/reports/profit').query(filter).expect(200)).body
        .rows,
    ).toEqual([]);
    const stock = await admin
      .get('/api/reports/stock')
      .query({ locationId: shopId })
      .expect(200);
    expect(
      stock.body.rows.find(
        (row: { productId: string }) => row.productId === productId,
      ).quantity,
    ).toBe('10.000');
    expect(
      stock.body.rows.find(
        (row: { productId: string }) => row.productId === productId,
      ).status,
    ).toBe('LOW');
    const allLocations = await admin.get('/api/reports/stock').expect(200);
    expect(
      allLocations.body.rows.find(
        (row: { productId: string; locationCode: string }) =>
          row.productId === productId && row.locationCode === 'WH_A',
      ),
    ).toMatchObject({ quantity: '0.000', status: 'OUT' });
  });

  it('uses Cambodia midnight, preserves negative historical profit and excludes inactive stock alerts', async () => {
    // Own cost snapshot and dates: no dependency on the previous test's voids.
    const boundaryProductId = await createProductFixture('99.00');
    const sale = await cashier
      .post('/api/sales')
      .send({
        locationId: shopId,
        lines: [{ productId: boundaryProductId, quantity: '1' }],
        payments: [{ method: 'KHQR', currency: 'USD', amount: '5.00' }],
      })
      .expect(201);
    await db.query(
      "UPDATE sales SET created_at = '2001-04-04T17:00:00Z'::timestamptz WHERE id = $1",
      [sale.body.id],
    );
    const before = await admin
      .get('/api/reports/dashboard')
      .query({ date: '2001-04-04' })
      .expect(200);
    expect(before.body.salesCount).toBe(0);
    const after = await admin
      .get('/api/reports/dashboard')
      .query({ date: '2001-04-05' })
      .expect(200);
    expect(after.body).toMatchObject({
      salesCount: 1,
      salesUsd: '5.00',
      profitUsd: '-94.00',
      cashUsd: '0.00',
      khqrUsd: '5.00',
    });
    expect(after.body.performance.at(-1)).toMatchObject({
      profitUsd: '-94.00',
    });
    await db.query('UPDATE products SET is_active = false WHERE id = $1', [
      boundaryProductId,
    ]);
    const inactive = await admin
      .get('/api/reports/dashboard')
      .query({ date: '2001-04-05' })
      .expect(200);
    expect(
      inactive.body.lowStock.some(
        (row: { productId: string }) => row.productId === boundaryProductId,
      ),
    ).toBe(false);
    await admin
      .get('/api/reports/dashboard')
      .query({ from: '2026-02-30', to: '2026-03-01' })
      .expect(400);
  });

  it('restricts every report to admins and rejects invalid calendar dates', async () => {
    for (const path of [
      '/sales',
      '/profit',
      '/stock',
      '/debts',
      '/members',
      '/dashboard',
    ]) {
      await cashier.get(`/api/reports${path}`).expect(403);
    }
    await admin
      .get('/api/reports/sales')
      .query({ from: '2026-02-30', to: '2026-03-01' })
      .expect(400);
    await admin
      .get('/api/reports/sales')
      .query({ from: '2026-03-02', to: '2026-03-01' })
      .expect(400);
  });

  it('serves the report collections and CSV exports', async () => {
    for (const path of [
      '/debts',
      '/members',
      '/dashboard',
      '/sales.csv',
      '/profit.csv',
      '/stock.csv',
      '/debts.csv',
      '/members.csv',
    ]) {
      await admin.get(`/api/reports${path}`).expect(200);
    }
  });
});
