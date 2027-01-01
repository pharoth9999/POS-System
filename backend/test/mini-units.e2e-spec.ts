import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/** A product sold by the case (main unit) and by the can (mini unit, 24 per case). */
describe('Mini units (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: ReturnType<typeof request.agent>;
  const loc: Record<string, string> = {};
  let categoryId: string;
  let caseId: string;
  let canId: string;
  let supplierId: string;
  const run = Date.now();
  let count = 0;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(module.createNestApplication());
    await app.init();
    db = app.get(DataSource);
    admin = request.agent(app.getHttpServer());
    await admin
      .post('/api/auth/login')
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    for (const l of (await admin.get('/api/locations').expect(200)).body as {
      id: string;
      code: string;
    }[])
      loc[l.code] = l.id;
    [{ id: categoryId }] = await db.query('SELECT min(id) id FROM categories');
    [{ id: caseId }] = await db.query(
      `SELECT id FROM units WHERE name_en = 'Case'`,
    );
    [{ id: canId }] = await db.query(
      `SELECT id FROM units WHERE name_en = 'Each'`,
    );
    supplierId = (
      await admin
        .post('/api/suppliers')
        .send({ code: `MINI-${run}`, name: `Mini supplier ${run}` })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  const mini = (perUnit: unknown = 24, sellPrice = '0.50') => ({
    unitId: canId,
    perUnit,
    sellPrice,
  });
  const productBody = (extra: object = {}) => ({
    code: `MINI-${run}-${++count}`,
    nameKm: `Drink ${run} ${count}`,
    categoryId,
    unitId: caseId,
    buyPrice: '7.80',
    sellPrice: '9.60',
    ...extra,
  });
  const create = async (extra: object = {}) =>
    (await admin.post('/api/products').send(productBody(extra)).expect(201))
      .body as { id: string; code: string };
  /** Stock the shop directly, as StockService.move() would. */
  const fill = async (productId: string, code: string, quantity: string) => {
    await db.query(
      `WITH movement AS (
         INSERT INTO stock_movements(product_id, location_id, qty_change, mini_per_unit, type, note)
         SELECT $1, $2, $3, mini_per_unit, 'ADJUSTMENT', 'fixture' FROM products WHERE id = $1
       )
       INSERT INTO stock_levels(location_id, product_id, quantity) VALUES ($2, $1, $3)`,
      [productId, loc[code], quantity],
    );
  };
  const onHand = async (productId: string, code: string) => {
    const [row] = await db.query(
      'SELECT quantity FROM stock_levels WHERE product_id = $1 AND location_id = $2',
      [productId, loc[code]],
    );
    return row?.quantity as string | undefined;
  };
  const ledgerMatches = async (productId: string) => {
    const rows = await db.query(
      `SELECT l.location_id FROM stock_levels l
       JOIN stock_movements m ON m.location_id = l.location_id AND m.product_id = l.product_id
       WHERE l.product_id = $1
       GROUP BY l.location_id, l.quantity HAVING sum(m.qty_change) <> l.quantity`,
      [productId],
    );
    expect(rows).toEqual([]);
  };
  const sell = (lines: object[], amount = '500.00') =>
    admin.post('/api/sales').send({
      locationId: loc.SHOP_C,
      lines,
      payments: [{ method: 'CASH', currency: 'USD', amount }],
    });

  it('saves, returns and validates the mini unit', async () => {
    const created = await admin
      .post('/api/products')
      .send(productBody({ mini: mini() }))
      .expect(201);
    expect(created.body).toMatchObject({
      miniUnitId: canId,
      miniPerUnit: 24,
      miniSellPrice: '0.50',
      miniUnit: { nameEn: 'Each' },
    });
    const plain = await admin
      .post('/api/products')
      .send(productBody())
      .expect(201);
    expect(plain.body).toMatchObject({ miniUnit: null, miniPerUnit: null });
    for (const bad of [
      mini(1),
      mini('24'),
      mini(2.5),
      { ...mini(), unitId: caseId },
      { unitId: canId, perUnit: 24 },
    ])
      await admin
        .post('/api/products')
        .send(productBody({ mini: bad }))
        .expect(400);
  });

  it('records a mini price change, and removes the mini unit of an unused product', async () => {
    const { id } = await create({ mini: mini() });
    await admin
      .patch(`/api/products/${id}`)
      .send({ mini: mini(24, '0.60') })
      .expect(200);
    const history = await db.query(
      'SELECT mini_sell_price FROM product_price_history WHERE product_id = $1 ORDER BY id',
      [id],
    );
    expect(history.map((r: { mini_sell_price: string }) => r.mini_sell_price)).toEqual(['0.50', '0.60']);
    const cleared = await admin
      .patch(`/api/products/${id}`)
      .send({ mini: null })
      .expect(200);
    expect(cleared.body).toMatchObject({
      miniUnitId: null,
      miniPerUnit: null,
      miniSellPrice: null,
    });
  });

  it('sells a case and cans on one receipt, each at its own price, and voids both', async () => {
    const { id } = await create({ mini: mini() });
    await fill(id, 'SHOP_C', '120');
    const sale = (
      await sell([
        { productId: id, quantity: '1' },
        { productId: id, quantity: '3', mini: true },
      ]).expect(201)
    ).body;
    expect(sale.total).toBe('11.10');
    expect(sale.items).toMatchObject([
      { quantity: '1.000', unitPrice: '9.60', lineTotal: '9.60', miniPerUnit: null, unitName: 'កេស' },
      { quantity: '3.000', unitPrice: '0.50', lineTotal: '1.50', miniPerUnit: 24, unitName: 'គ្រាប់' },
    ]);
    expect(await onHand(id, 'SHOP_C')).toBe('93.000');
    const [outbox] = await db.query(
      `SELECT payload FROM telegram_outbox WHERE payload->>'receiptNo' = $1`,
      [sale.receiptNo],
    );
    expect(outbox.payload.lines.map((l: { unit: string }) => l.unit)).toEqual(['កេស', 'គ្រាប់']);

    await admin.post(`/api/sales/${sale.id}/void`).expect((r) => {
      if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    });
    expect(await onHand(id, 'SHOP_C')).toBe('120.000');
    await ledgerMatches(id);
  });

  it('checks the case and can lines against one stock', async () => {
    const { id } = await create({ mini: mini() });
    await fill(id, 'SHOP_C', '26');
    const tooMany = [
      { productId: id, quantity: '1' },
      { productId: id, quantity: '3', mini: true },
    ];
    await sell(tooMany).expect(409);
    expect(await onHand(id, 'SHOP_C')).toBe('26.000');
    const can = { productId: id, quantity: '1', mini: true };
    await sell([can, can]).expect(400);
    await sell([{ ...can, mini: 'true' }]).expect(400);
    const plain = await create();
    await fill(plain.id, 'SHOP_C', '5');
    await sell([{ productId: plain.id, quantity: '1', mini: true }]).expect(400);
  });

  it('keeps profit exact: a can costs 7.80 / 24 = 0.325, not 0.33', async () => {
    const { id } = await create({ mini: mini() });
    await fill(id, 'SHOP_C', '48');
    const profit = async () =>
      Number(
        (await admin.get('/api/reports/dashboard').expect(200)).body.profitUsd,
      );
    const before = await profit();
    await sell([{ productId: id, quantity: '24', mini: true }]).expect(201);
    expect((await profit()) - before).toBeCloseTo(12 - 7.8, 5);
  });

  it('buys by the case: cost per case, quantity in cans, and deletes the stock in', async () => {
    const { id } = await create({ mini: mini() });
    const result = await admin
      .post('/api/stock/in')
      .send({
        type: 'PURCHASE',
        locationId: loc.WH_A,
        supplierId,
        lines: [{ productId: id, quantity: '126', unitCost: '8.00' }],
      })
      .expect(201);
    const [purchase] = await db.query(
      'SELECT total FROM purchases WHERE id = $1',
      [result.body.purchaseId],
    );
    expect(purchase.total).toBe('42.00'); // 5.25 cases
    const entryId = result.body.movements[0].id as string;
    const entry = await admin
      .get(`/api/stock/in-history/${entryId}`)
      .expect(200);
    expect(entry.body.totalCost).toBe('42.00');
    expect(entry.body.lines[0]).toMatchObject({
      quantity: '126.000',
      miniPerUnit: 24,
      unitCost: '8.00',
      lineTotal: '42.00',
    });
    const product = await admin.get(`/api/products/${id}`).expect(200);
    expect(product.body.buyPrice).toBe('8.00');
    await admin.delete(`/api/stock/in-history/${entryId}`).expect((r) => {
      if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    });
    expect(await onHand(id, 'WH_A')).toBe('0.000');
  });

  it('recounts the stock of a used product when it gets a mini unit', async () => {
    const { id } = await create();
    await fill(id, 'WH_A', '5');
    await fill(id, 'SHOP_C', '3');
    const old = (await sell([{ productId: id, quantity: '2' }]).expect(201)).body;
    await admin.patch(`/api/products/${id}`).send({ mini: mini() }).expect(200);
    expect(await onHand(id, 'WH_A')).toBe('120.000');
    expect(await onHand(id, 'SHOP_C')).toBe('24.000');
    await ledgerMatches(id);

    // The recount isn't listed as a stock in.
    const history = await admin
      .get(`/api/stock/in-history?search=MINI-${run}-${count}`)
      .expect(200);
    for (const item of history.body.items as { reason: string }[])
      expect(item.reason).not.toContain('mini unit');

    // A sale from before is 2 cases, so voiding it returns 48 cans.
    await admin.post(`/api/sales/${old.id}/void`);
    expect(await onHand(id, 'SHOP_C')).toBe('72.000');
    await ledgerMatches(id);

    // Fixed from now on, except its price.
    await admin.patch(`/api/products/${id}`).send({ mini: mini(12) }).expect(409);
    await admin.patch(`/api/products/${id}`).send({ mini: null }).expect(409);
    await admin
      .patch(`/api/products/${id}`)
      .send({ mini: mini(24, '0.55') })
      .expect(200);
  });

  it('refuses a mini unit while the product is in an open transfer', async () => {
    const { id } = await create();
    await fill(id, 'WH_A', '5');
    const transfer = await admin
      .post('/api/transfers')
      .send({
        fromLocationId: loc.WH_A,
        toLocationId: loc.WH_B,
        lines: [{ productId: id, quantity: '2' }],
      })
      .expect(201);
    await admin.patch(`/api/products/${id}`).send({ mini: mini() }).expect(409);
    await admin
      .post(`/api/transfers/${transfer.body.id}/receive`)
      .send({ lines: [{ productId: id, qtyReceived: '2' }] })
      .expect((r) => {
        if (r.status >= 300) throw new Error(JSON.stringify(r.body));
      });
    await admin.patch(`/api/products/${id}`).send({ mini: mini() }).expect(200);
    expect(await onHand(id, 'WH_B')).toBe('48.000');
    // The old transfer still reads 2 cases.
    const after = await admin
      .get(`/api/transfers/${transfer.body.id}`)
      .expect(200);
    expect(after.body.lines[0]).toMatchObject({
      qtyReceived: '2.000',
      miniPerUnit: null,
      product: { miniPerUnit: 24 },
    });
  });

  it('compares the low-stock threshold with cases, not cans', async () => {
    const { id, code } = await create({ mini: mini() });
    await fill(id, 'SHOP_C', '240'); // 10 cases, the default threshold
    const status = async () =>
      (
        await admin
          .get(`/api/stock/products?locationId=${loc.SHOP_C}&search=${code}`)
          .expect(200)
      ).body.items[0].stockStatus as string;
    expect(await status()).toBe('LOW');
    const inStock = await admin
      .get(
        `/api/stock/products?locationId=${loc.SHOP_C}&search=${code}&stockStatus=IN_STOCK`,
      )
      .expect(200);
    expect(inStock.body.items).toEqual([]);
  });
});
