import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

describe('Low-stock alerts (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let adminCookie: string;
  let warehouseId: string;
  let shopId: string;
  let cashierCookie: string;
  let productId: string;
  let shopProductId: string;
  let productCode: string;
  let shopProductCode: string;
  let originalThreshold = '10';
  const run = Date.now();
  const http = () => request(app.getHttpServer());
  const admin = {
    get: (path: string) => http().get(path).set('Cookie', adminCookie),
    post: (path: string) => http().post(path).set('Cookie', adminCookie),
    patch: (path: string) => http().patch(path).set('Cookie', adminCookie),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    db = app.get(DataSource);

    const login = await http()
      .post('/api/auth/login')
      .send({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD })
      .expect(200);
    adminCookie = cookieHeader(login.headers['set-cookie']);

    const threshold = await admin.get('/api/settings/low-stock-threshold').expect(200);
    originalThreshold = threshold.body.threshold as string;
    const locations = (await admin.get('/api/locations').expect(200)).body as Array<{ id: string; code: string }>;
    warehouseId = locations.find((location) => location.code === 'WH_A')!.id;
    shopId = locations.find((location) => location.code === 'SHOP_C')!.id;

    const username = `e2e_low_stock_cashier_${run}`;
    await admin.post('/api/users').send({ username, fullName: 'Low stock cashier', password: 'Cashier123!', role: 'CASHIER' }).expect(201);
    const cashierLogin = await http().post('/api/auth/login').send({ username, password: 'Cashier123!' }).expect(200);
    cashierCookie = cookieHeader(cashierLogin.headers['set-cookie']);

    const [category] = (await db.query('SELECT id FROM categories ORDER BY id LIMIT 1')) as Array<{ id: string }>;
    const [unit] = (await db.query('SELECT id FROM units ORDER BY id LIMIT 1')) as Array<{ id: string }>;
    productCode = `E2E-LOW-${run}`;
    const [product] = (await db.query(
      `INSERT INTO products (code, name_km, name_en, category_id, unit_id, buy_price, sell_price, is_active)
       VALUES ($1, 'ទំនិញសាកល្បង', $2, $3, $4, '1.00', '2.00', true) RETURNING id`,
      [productCode, `Low-stock test ${run}`, category!.id, unit!.id],
    )) as Array<{ id: string }>;
    productId = product!.id;

    shopProductCode = `E2E-LOW-SHOP-${run}`;
    const [shopProduct] = (await db.query(
      `INSERT INTO products (code, name_km, name_en, category_id, unit_id, buy_price, sell_price, is_active)
       VALUES ($1, 'ទំនិញហាងសាកល្បង', $2, $3, $4, '1.00', '2.00', true) RETURNING id`,
      [shopProductCode, `Shop low-stock test ${run}`, category!.id, unit!.id],
    )) as Array<{ id: string }>;
    shopProductId = shopProduct!.id;
  });

  afterAll(async () => {
    if (adminCookie) {
      await admin.patch('/api/settings/low-stock-threshold').send({ threshold: originalThreshold });
      await db.query(
        `UPDATE low_stock_alerts SET cleared_at = COALESCE(cleared_at, now())
         WHERE product_id = ANY($1::bigint[])`,
        [[productId, shopProductId].filter(Boolean)],
      );
    }
    await app.close();
  });

  it('sets a global threshold, queues one alert per low-stock cycle and clears after recovery', async () => {
    await admin.patch('/api/settings/low-stock-threshold').send({ threshold: 10 }).expect(400);
    await admin.patch('/api/settings/low-stock-threshold').send({ threshold: '10' }).expect(200);

    await admin.post('/api/stock/in').send({
      type: 'ADJUSTMENT',
      locationId: warehouseId,
      reason: 'Low stock alert e2e setup',
      lines: [{ productId, quantity: '11' }],
    }).expect(201);
    await admin.post('/api/stock/out').send({
      locationId: warehouseId,
      reason: 'OTHER',
      note: 'Low stock alert e2e',
      lines: [{ productId, quantity: '2' }],
    }).expect(201);

    const [warehouseAlert] = (await db.query(
      `SELECT cleared_at FROM low_stock_alerts
       WHERE location_id = $1 AND product_id = $2`,
      [warehouseId, productId],
    )) as Array<{ cleared_at: Date | null }>;
    expect(warehouseAlert).toMatchObject({ cleared_at: null });
    expect(await latestAlertThreshold(productCode)).toBe('10');
    const [warehouseLevel] = (await db.query(
      'SELECT quantity FROM stock_levels WHERE location_id = $1 AND product_id = $2',
      [warehouseId, productId],
    )) as Array<{ quantity: string }>;
    expect(warehouseLevel?.quantity).toBe('9.000');
    expect(await outboxCount()).toBe(1);

    await admin.post('/api/stock/out').send({ locationId: warehouseId, reason: 'OTHER', note: 'Low stock alert e2e', lines: [{ productId, quantity: '1' }] }).expect(201);
    expect(await outboxCount()).toBe(1);

    await admin.post('/api/stock/in').send({
      type: 'ADJUSTMENT', locationId: warehouseId, reason: 'Restock', lines: [{ productId, quantity: '4' }],
    }).expect(201);
    await expectAlertCleared();

    await admin.post('/api/stock/out').send({ locationId: warehouseId, reason: 'OTHER', note: 'Low stock alert e2e', lines: [{ productId, quantity: '3' }] }).expect(201);
    expect(await outboxCount()).toBe(2);

    await admin.post('/api/stock/in').send({
      type: 'ADJUSTMENT', locationId: warehouseId, reason: 'Restock again', lines: [{ productId, quantity: '2' }],
    }).expect(201);
    await expectAlertCleared();

    await db.query(
      `WITH movement AS (
         INSERT INTO stock_movements(product_id, location_id, qty_change, type, note)
         VALUES ($1, $2, '11', 'ADJUSTMENT', 'Low-stock alert e2e fixture')
       )
       INSERT INTO stock_levels(location_id, product_id, quantity) VALUES ($2, $1, '11')`,
      [shopProductId, shopId],
    );
    await http().post('/api/sales').set('Cookie', cashierCookie).send({
      locationId: shopId,
      customer_name: `Low stock sale ${run}`,
      lines: [{ productId: shopProductId, quantity: '2' }],
      payments: [{ method: 'CASH', currency: 'USD', amount: '4.00' }],
    }).expect(201);
    expect(await outboxCount(shopProductCode)).toBe(1);
    const [shopAlert] = (await db.query(
      `SELECT cleared_at FROM low_stock_alerts
       WHERE location_id = $1 AND product_id = $2`,
      [shopId, shopProductId],
    )) as Array<{ cleared_at: Date | null }>;
    expect(shopAlert).toMatchObject({ cleared_at: null });
    expect(await latestAlertThreshold(shopProductCode)).toBe('10');
    const [shopLevel] = (await db.query(
      'SELECT quantity FROM stock_levels WHERE location_id = $1 AND product_id = $2',
      [shopId, shopProductId],
    )) as Array<{ quantity: string }>;
    expect(shopLevel?.quantity).toBe('9.000');

    await admin.patch('/api/settings/low-stock-threshold').send({ threshold: '12' }).expect(200);
    expect(await outboxCount()).toBe(3);
    const [updatedAlert] = (await db.query(
      `SELECT cleared_at FROM low_stock_alerts
       WHERE location_id = $1 AND product_id = $2`,
      [warehouseId, productId],
    )) as Array<{ cleared_at: Date | null }>;
    expect(updatedAlert).toMatchObject({ cleared_at: null });
    expect(await latestAlertThreshold(productCode)).toBe('12');
    await admin.patch('/api/settings/low-stock-threshold').send({ threshold: '10' }).expect(200);
    await expectAlertCleared();
  });

  async function outboxCount(code = productCode): Promise<number> {
    const [row] = (await db.query(
      `SELECT count(*)::int AS count FROM telegram_outbox WHERE kind = 'LOW_STOCK' AND payload->>'code' = $1`,
      [code],
    )) as Array<{ count: number }>;
    return row!.count;
  }

  /** The threshold lives in settings; each queued LOW_STOCK message records the one it used. */
  async function latestAlertThreshold(code: string): Promise<string | undefined> {
    const [row] = (await db.query(
      `SELECT payload->>'threshold' AS threshold FROM telegram_outbox
       WHERE kind = 'LOW_STOCK' AND payload->>'code' = $1
       ORDER BY id DESC LIMIT 1`,
      [code],
    )) as Array<{ threshold: string }>;
    return row?.threshold;
  }

  async function expectAlertCleared(): Promise<void> {
    const [alert] = (await db.query(
      'SELECT cleared_at FROM low_stock_alerts WHERE location_id = $1 AND product_id = $2',
      [warehouseId, productId],
    )) as Array<{ cleared_at: Date | null }>;
    expect(alert?.cleared_at).toBeInstanceOf(Date);
  }
});
