import { ConflictException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/app.setup.js';
import { AppModule } from '../src/app.module.js';
import { money, toMoneyString } from '../src/common/money/money.js';
import { TelegramService } from '../src/modules/telegram/telegram.service.js';
import { readMemberTiers } from './member-tiers.js';

describe('Sales (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: ReturnType<typeof request.agent>;
  let cashier: ReturnType<typeof request.agent>;
  let cashierId: string;
  let shop: string;
  let warehouse: string;
  const run = Date.now();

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
    const username = `sale_e2e_${run}`;
    const account = await admin
      .post('/api/users')
      .send({
        username,
        password: 'Cashier123!',
        fullName: 'Sales test cashier',
        role: 'CASHIER',
      })
      .expect(201);
    cashierId = account.body.id as string;
    await cashier
      .post('/api/auth/login')
      .send({ username, password: 'Cashier123!' })
      .expect(200);
    const locations = (await cashier.get('/api/locations').expect(200))
      .body as { id: string; code: string }[];
    shop = locations.find((l) => l.code === 'SHOP_C')!.id;
    warehouse = locations.find((l) => l.code === 'WH_A')!.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  async function stock(suffix: string, sellPrice = '2.50', quantity = '5') {
    const [product] = await db.query<{ id: string }[]>(
      `INSERT INTO products(code, name_km, category_id, unit_id, buy_price, sell_price)
       VALUES ($1, $1, (SELECT min(id) FROM categories), (SELECT min(id) FROM units), 1, $2)
       RETURNING id`,
      [`SALE-${run}-${suffix}`, sellPrice],
    );
    const productId = product!.id;
    // Stock in is only allowed at WH_A, and the shop gets stock through transfers. Walking a
    // transfer through WH_B for every fixture would be slow, so write the ledger row and the
    // balance directly, as StockService.move() would.
    await db.query(
      `WITH movement AS (
         INSERT INTO stock_movements(product_id, location_id, qty_change, type, note)
         VALUES ($1, $2, $3, 'ADJUSTMENT', 'Sales test fixture')
       )
       INSERT INTO stock_levels(location_id, product_id, quantity) VALUES ($2, $1, $3)`,
      [productId, shop, quantity],
    );
    return productId;
  }

  async function createMember() {
    const member = await cashier
      .post('/api/members')
      .send({ name: `Checkout member ${run}` })
      .expect(201);
    return member.body.id as string;
  }

  const cash = (amount: string) => ({
    method: 'CASH',
    currency: 'USD',
    amount,
  });
  const memberTotals = async (id: string) =>
    (await cashier.get(`/api/members/${id}`).expect(200)).body;
  const sell = (body: object) =>
    cashier.post('/api/sales').send({ locationId: shop, ...body });
  const getStock = async (productId: string) => {
    const [row] = await db.query<{ quantity: string }[]>(
      'SELECT quantity FROM stock_levels WHERE product_id = $1 AND location_id = $2',
      [productId, shop],
    );
    return row!.quantity;
  };

  it('applies the current rate to split tender, records outgoing change and queues one receipt', async () => {
    const first = await stock('split');
    const second = await stock('split2', '3.00');
    const [rate] = await db.query<{ id: string; rate: string }[]>(
      `SELECT id, rate FROM exchange_rates WHERE from_currency = 'USD' AND to_currency = 'KHR'
       AND effective_from <= now() ORDER BY effective_from DESC LIMIT 1`,
    );
    const khr = toMoneyString(money(rate!.rate).times('2'));
    const sale = (
      await sell({
        lines: [
          { productId: first, quantity: '2' },
          { productId: second, quantity: '0.5' },
        ],
        customer_name: 'Walk-in',
        customer_phone: '010000000',
        payments: [cash('5'), { method: 'KHQR', currency: 'KHR', amount: khr }],
      }).expect(201)
    ).body;
    expect(sale).toMatchObject({
      receiptNo: expect.stringMatching(/^RC-\d{6,}$/),
      cashierId,
      locationId: shop,
      memberId: null,
      customerName: 'Walk-in',
      customerPhone: '010000000',
      total: '6.50',
      paidAmount: '6.50',
      creditAmount: '0.00',
      rate: rate!.rate,
      exchangeRateId: rate!.id,
      items: [
        {
          productId: first,
          quantity: '2.000',
          unitPrice: '2.50',
          unitCost: '1.00',
          lineTotal: '5.00',
        },
        {
          productId: second,
          quantity: '0.500',
          unitPrice: '3.00',
          lineTotal: '1.50',
        },
      ],
      payments: [
        { currency: 'USD', method: 'CASH', direction: 'IN', amountUsd: '5.00' },
        {
          currency: 'KHR',
          method: 'KHQR',
          direction: 'IN',
          amount: khr,
          amountUsd: '2.00',
          exchangeRateId: rate!.id,
        },
        {
          currency: 'USD',
          method: 'CASH',
          direction: 'CHANGE',
          amount: '0.50',
          amountUsd: '0.50',
        },
      ],
    });
    expect(await getStock(first)).toBe('3.000');
    expect(await getStock(second)).toBe('4.500');
    expect(
      await db.query(
        "SELECT product_id, qty_change, type, location_id FROM stock_movements WHERE ref_type = 'sale' AND ref_id = $1 ORDER BY product_id",
        [sale.id],
      ),
    ).toEqual([
      {
        product_id: first,
        qty_change: '-2.000',
        type: 'SALE',
        location_id: shop,
      },
      {
        product_id: second,
        qty_change: '-0.500',
        type: 'SALE',
        location_id: shop,
      },
    ]);
    expect(
      await db.query(
        "SELECT payload FROM telegram_outbox WHERE kind = 'RECEIPT' AND payload->>'receiptNo' = $1",
        [sale.receiptNo],
      ),
    ).toMatchObject([
      {
        payload: {
          receiptNo: sale.receiptNo,
          total: '6.50',
          cashier: 'Sales test cashier',
          // Each incoming tender is listed as paid; outgoing change is not.
          payments: [
            { method: 'CASH', currency: 'USD', amount: '5.00' },
            { method: 'KHQR', currency: 'KHR', amount: khr },
          ],
        },
      },
    ]);
    await admin
      .patch(`/api/products/${first}`)
      .send({ sellPrice: '4.50' })
      .expect(200);
    expect(
      (await cashier.get(`/api/sales/${sale.id}`).expect(200)).body,
    ).toEqual(sale);
    // Each line carries the product code, never the joined product.
    const [line] = sale.items as Record<string, unknown>[];
    expect(line!.productCode).toEqual(expect.stringContaining(`SALE-${run}`));
    expect(line).not.toHaveProperty('product');
  });

  it('reverses member credit, spending, visits, tier and stock once across concurrent admin voids', async () => {
    const { silver, gold } = await readMemberTiers(db);
    // Keep both a payment and credit even when Silver starts at zero.
    const total = money(silver.minTotalSpend).gte('0.02')
      ? silver.minTotalSpend
      : '0.02';
    expect(money(total).lt(gold.minTotalSpend)).toBe(true);
    const paid = '0.01';
    const credit = toMoneyString(money(total).minus(paid));
    const memberId = await createMember();
    const productId = await stock('credit', total);
    const sale = (
      await sell({
        member_id: memberId,
        lines: [{ productId, quantity: '1' }],
        payments: [cash(paid)],
      }).expect(201)
    ).body;
    expect(sale).toMatchObject({
      total,
      paidAmount: paid,
      creditAmount: credit,
    });
    expect(await memberTotals(memberId)).toMatchObject({
      visitCount: 1,
      totalSpend: total,
      debtBalance: credit,
      level: { name: 'Silver' },
    });
    const date = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Phnom_Penh',
    }).format(new Date(sale.createdAt as string));
    const filter = { memberId, cashierId, date };
    expect(
      (await cashier.get('/api/sales').query(filter).expect(200)).body,
    ).toMatchObject({
      items: [{ id: sale.id, cashierName: 'Sales test cashier' }],
      meta: { total: 1 },
    });
    expect(
      (await cashier.get('/api/sales/summary').query(filter).expect(200)).body,
    ).toEqual({ totalUsd: total, paidUsd: paid, creditUsd: credit, count: 1 });
    // The row names the cashier, never the joined user (no password hash).
    const [row] = (await cashier.get('/api/sales').query(filter).expect(200))
      .body.items as Record<string, unknown>[];
    expect(row).not.toHaveProperty('cashier');
    expect(sale.cashierName).toBe('Sales test cashier');
    expect(sale.memberName).toEqual(expect.any(String));
    expect(sale).not.toHaveProperty('member');
    expect(
      (
        await cashier
          .get('/api/sales')
          .query({ memberId, cashierId, from: date, to: date })
          .expect(200)
      ).body.meta.total,
    ).toBe(1);
    for (const miss of [
      { memberId: '9000000000000000000' },
      { cashierId: '9000000000000000000' },
      { date: '2000-01-01' },
      { from: '2000-01-01', to: '2000-01-31' },
      { to: '2000-01-01' },
    ]) {
      expect(
        (
          await cashier
            .get('/api/sales')
            .query({ ...filter, ...miss })
            .expect(200)
        ).body.items,
      ).toEqual([]);
    }

    const path = `/api/sales/${sale.id}/void`;
    await cashier.post(path).expect(403);
    const voids = await Promise.all([admin.post(path), admin.post(path)]);
    expect(voids.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    expect(voids.find((r) => r.status === 200)!.body).toMatchObject({
      status: 'VOIDED',
      voidedAt: expect.any(String),
      voidedBy: expect.any(String),
    });
    // A voided sale counts for nothing.
    expect(
      (await cashier.get('/api/sales/summary').query(filter).expect(200)).body,
    ).toEqual({
      totalUsd: '0.00',
      paidUsd: '0.00',
      creditUsd: '0.00',
      count: 0,
    });
    expect(await getStock(productId)).toBe('5.000');
    expect(await memberTotals(memberId)).toMatchObject({
      visitCount: 0,
      totalSpend: '0.00',
      debtBalance: '0.00',
      levelId: money(silver.minTotalSpend).isZero() ? silver.id : null,
    });
    expect(
      await db.query(
        "SELECT type, qty_change FROM stock_movements WHERE ref_type = 'sale' AND ref_id = $1 ORDER BY id",
        [sale.id],
      ),
    ).toEqual([
      { type: 'SALE', qty_change: '-1.000' },
      { type: 'VOID', qty_change: '1.000' },
    ]);
    expect(
      await db.query(
        "SELECT action, before, after FROM audit_log WHERE entity = 'sale' AND entity_id = $1 AND action = 'VOID'",
        [sale.id],
      ),
    ).toMatchObject([
      {
        action: 'VOID',
        before: { status: 'COMPLETED' },
        after: { status: 'VOIDED' },
      },
    ]);
  });

  it('records partial debt payments, updates the balance and rejects overpayment', async () => {
    const memberId = await createMember();
    const productId = await stock('debt-payment', '2.50');
    await sell({
      member_id: memberId,
      lines: [{ productId, quantity: '1' }],
      payments: [cash('1.00')],
    }).expect(201);
    expect(await memberTotals(memberId)).toMatchObject({ debtBalance: '1.50' });
    const debtors = await cashier
      .get('/api/debts')
      .query({ search: `Checkout member ${run}` })
      .expect(200);
    expect(debtors.body).toMatchObject({
      meta: { total: 1 },
      items: [{ id: memberId, debtBalance: '1.50' }],
    });

    const first = await cashier
      .post(`/api/members/${memberId}/debt-payments`)
      .send({
        method: 'CASH',
        currency: 'USD',
        amount: '0.50',
        note: 'Part payment',
      })
      .expect(201);
    expect(first.body).toMatchObject({
      balanceBefore: '1.50',
      member: { id: memberId, debtBalance: '1.00' },
      payment: {
        amount: '0.50',
        amountUsd: '0.50',
        note: 'Part payment',
        receivedBy: cashierId,
      },
    });
    await cashier
      .post(`/api/members/${memberId}/debt-payments`)
      .send({ method: 'KHQR', currency: 'USD', amount: '1.01' })
      .expect(409);
    expect(await memberTotals(memberId)).toMatchObject({ debtBalance: '1.00' });

    await cashier
      .post(`/api/members/${memberId}/debt-payments`)
      .send({ method: 'CASH', currency: 'USD', amount: '1.00' })
      .expect(201);
    expect(await memberTotals(memberId)).toMatchObject({ debtBalance: '0.00' });
    const history = await cashier
      .get(`/api/members/${memberId}/debts`)
      .expect(200);
    expect(history.body).toMatchObject({
      meta: { total: 2 },
      items: [
        { amount: '1.00', amountUsd: '1.00' },
        { amount: '0.50', amountUsd: '0.50', note: 'Part payment' },
      ],
    });
  });

  it('rejects unauthenticated checkout, edited prices, walk-in credit, warehouses and insufficient stock', async () => {
    const productId = await stock('reject');
    const lines = [{ productId, quantity: '1' }];
    const payments = [cash('2.50')];
    await request(app.getHttpServer())
      .post('/api/sales')
      .send({ locationId: shop, lines, payments })
      .expect(401);
    await sell({
      lines: [{ ...lines[0], unitPrice: '0.01' }],
      payments,
    }).expect(400);
    await sell({ lines, payments: [cash('1.00')] }).expect(400);
    await sell({
      lines,
      payments,
      customerName: 'A',
      customer_name: 'B',
    }).expect(400);
    await sell({ lines, payments, member_id: '9223372036854775808' }).expect(
      400,
    );
    await sell({ lines, payments, locationId: warehouse }).expect(400);
    await sell({
      lines: [{ productId, quantity: '6' }],
      payments: [cash('15')],
    }).expect(409);
    expect(await getStock(productId)).toBe('5.000');
    expect(
      await db.query('SELECT id FROM sale_items WHERE product_id = $1', [
        productId,
      ]),
    ).toEqual([]);
  });

  it('allows only one simultaneous checkout of the final unit', async () => {
    const productId = await stock('race', '2.50', '1');
    const checkout = {
      lines: [{ productId, quantity: '1' }],
      payments: [cash('2.50')],
    };
    const attempts = await Promise.all([sell(checkout), sell(checkout)]);
    expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    expect(await getStock(productId)).toBe('0.000');
    expect(
      await db.query('SELECT id FROM sale_items WHERE product_id = $1', [
        productId,
      ]),
    ).toHaveLength(1);
  });

  it('rolls back the entire checkout if queuing its receipt fails', async () => {
    const productId = await stock('rollback');
    const memberId = await createMember();
    const telegram = app.get(TelegramService);
    const enqueue = telegram.enqueue.bind(telegram);
    const fail = vi
      .spyOn(telegram, 'enqueue')
      .mockImplementationOnce(async (...args) => {
        await enqueue(...args);
        throw new ConflictException('Simulated receipt failure');
      });
    try {
      await sell({
        memberId,
        lines: [{ productId, quantity: '1' }],
        payments: [cash('1.00')],
      }).expect(409);
      const receiptNo = fail.mock.calls[0]![2].receiptNo;
      expect(
        await db.query('SELECT id FROM sales WHERE receipt_no = $1', [
          receiptNo,
        ]),
      ).toEqual([]);
      expect(
        await db.query(
          "SELECT id FROM telegram_outbox WHERE payload->>'receiptNo' = $1",
          [receiptNo],
        ),
      ).toEqual([]);
    } finally {
      fail.mockRestore();
    }
    expect(await getStock(productId)).toBe('5.000');
    expect(
      await db.query(
        "SELECT id FROM stock_movements WHERE product_id = $1 AND type = 'SALE'",
        [productId],
      ),
    ).toEqual([]);
    expect(await memberTotals(memberId)).toMatchObject({
      visitCount: 0,
      totalSpend: '0.00',
      debtBalance: '0.00',
    });
  });

  it('allows only admins to append and list rates, and preserves old rates', async () => {
    const path = '/api/exchange-rates';
    // A historical fixture keeps the shop's current and scheduled exchange rates intact.
    const historical = new Date(run);
    historical.setUTCFullYear(2001);
    const effectiveFrom = historical.toISOString();
    const input = { rate: '4088.0000', effectiveFrom };
    await cashier.get(path).expect(403);
    await cashier.post(path).send(input).expect(403);
    await admin.post(path).send({ rate: '0' }).expect(400);
    await admin
      .post(path)
      .send({ rate: '4100', effectiveFrom: '2026-02-31T00:00:00Z' })
      .expect(400);
    const rate = (await admin.post(path).send(input).expect(201)).body;
    expect(rate).toMatchObject({
      ...input,
      fromCurrency: 'USD',
      toCurrency: 'KHR',
      source: 'MANUAL',
    });
    await admin.post(path).send(input).expect(409);
    await admin.patch(`${path}/${rate.id}`).send({ rate: '4100' }).expect(404);
    await admin.delete(`${path}/${rate.id}`).expect(404);
    const [position] = await db.query<{ page: number }[]>(
      `SELECT count(*)::int + 1 AS page FROM exchange_rates
       WHERE from_currency = 'USD' AND to_currency = 'KHR' AND effective_from > $1`,
      [effectiveFrom],
    );
    const history = (
      await admin
        .get(path)
        .query({ limit: 1, page: position!.page })
        .expect(200)
    ).body;
    expect(history.items).toContainEqual(rate);
    expect(history.meta.total).toBeGreaterThan(1);
  });
});
