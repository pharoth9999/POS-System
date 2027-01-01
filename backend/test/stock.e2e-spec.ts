import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Decimal } from 'decimal.js';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

interface Location {
  id: string;
  code: string;
  isActive: boolean;
}

// Requires the migrated + seeded database (see backend/db/README.md).
// Each run creates its own products and supplier, so runs never collide.
describe('Stock (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let adminCookie: string;
  let warehouseA: Location;
  let inTransit: Location;
  let locations: Location[];
  const run = Date.now();

  const http = () => request(app.getHttpServer());
  const asAdmin = {
    get: (url: string) => http().get(url).set('Cookie', adminCookie),
    post: (url: string) => http().post(url).set('Cookie', adminCookie),
    patch: (url: string) => http().patch(url).set('Cookie', adminCookie),
    delete: (url: string) => http().delete(url).set('Cookie', adminCookie),
  };

  /** A fresh active product, so balances start at nothing. */
  async function createProduct(
    suffix: string,
    isActive = true,
  ): Promise<string> {
    const [category] = (await db.query(
      `SELECT id FROM categories ORDER BY id LIMIT 1`,
    )) as Array<{ id: string }>;
    const [unit] = (await db.query(
      `SELECT id FROM units ORDER BY id LIMIT 1`,
    )) as Array<{ id: string }>;
    const [row] = (await db.query(
      `INSERT INTO products (code, name_km, name_en, category_id, unit_id, buy_price, sell_price, is_active)
       VALUES ($1, $2, $3, $4, $5, '1.50', '2.00', $6) RETURNING id`,
      [
        `E2E-${run}-${suffix}`,
        `ផលិតផល ${suffix}`,
        `E2E product ${suffix}`,
        category!.id,
        unit!.id,
        isActive,
      ],
    )) as Array<{ id: string }>;
    return row!.id;
  }

  const balance = async (
    locationId: string,
    productId: string,
  ): Promise<string | null> => {
    const rows = (await db.query(
      `SELECT quantity FROM stock_levels WHERE location_id = $1 AND product_id = $2`,
      [locationId, productId],
    )) as Array<{ quantity: string }>;
    return rows[0]?.quantity ?? null;
  };

  const movements = (productId: string) =>
    db.query(
      `SELECT type, qty_change, ref_type, ref_id, reason, note, unit_cost, user_id
       FROM stock_movements WHERE product_id = $1 ORDER BY id`,
      [productId],
    ) as Promise<
      Array<{
        type: string;
        qty_change: string;
        ref_type: string | null;
        ref_id: string | null;
        reason: string | null;
        note: string | null;
        unit_cost: string | null;
        user_id: string | null;
      }>
    >;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    db = app.get(DataSource);

    const login = await http()
      .post('/api/auth/login')
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    adminCookie = cookieHeader(login.headers['set-cookie']);

    const { body } = await asAdmin.get('/api/locations').expect(200);
    locations = body as Location[];
    warehouseA = locations.find((location) => location.code === 'WH_A')!;
    inTransit = locations.find((location) => location.code === 'IN_TRANSIT')!;
    expect(warehouseA).toBeDefined();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('access', () => {
    it('needs a login', async () => {
      await http().get('/api/stock').expect(401);
      await http().post('/api/stock/in').send({}).expect(401);
    });

    it('is ADMIN only', async () => {
      const username = `e2e_stock_cashier_${run}`;
      await asAdmin
        .post('/api/users')
        .send({
          username,
          fullName: 'Stock Cashier',
          password: 'Cashier123!',
          role: 'CASHIER',
        })
        .expect(201);
      const login = await http()
        .post('/api/auth/login')
        .send({ username, password: 'Cashier123!' })
        .expect(200);
      const cashier = cookieHeader(login.headers['set-cookie']);

      // Reading is open to the cashier (views stock at all locations); changes are ADMIN only.
      await http().get('/api/stock').set('Cookie', cashier).expect(200);
      await http()
        .post('/api/stock/in')
        .set('Cookie', cashier)
        .send({})
        .expect(403);
      await http()
        .post('/api/stock/out')
        .set('Cookie', cashier)
        .send({})
        .expect(403);
      await http().get('/api/suppliers').set('Cookie', cashier).expect(403);
      await http()
        .delete('/api/suppliers/1')
        .set('Cookie', cashier)
        .expect(403);
    });
  });

  describe('stock in, stock out and balances', () => {
    let productId: string;
    let supplierId: string;

    beforeAll(async () => {
      productId = await createProduct('main');
      const { body } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-SUP-${run}`, name: `E2E Supplier ${run}` })
        .expect(201);
      supplierId = body.id as string;
    });

    it('enters opening stock at Warehouse A as an ADJUSTMENT', async () => {
      const res = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Opening stock',
          lines: [{ productId, quantity: '10' }],
        })
        .expect(201);

      expect(res.body).toMatchObject({
        locationId: warehouseA.id,
        purchaseId: null,
      });
      expect(res.body.movements).toEqual([
        expect.objectContaining({
          productId,
          qtyChange: '10.000',
          balance: '10.000',
        }),
      ]);
      expect(await balance(warehouseA.id, productId)).toBe('10.000');
      expect(await movements(productId)).toEqual([
        expect.objectContaining({
          type: 'ADJUSTMENT',
          qty_change: '10.000',
          ref_type: 'adjustment',
          reason: null,
          note: 'Opening stock',
          unit_cost: '1.50', // the product's buy price when no cost is given
        }),
      ]);
    });

    it('buys from a supplier in KHR: purchase saved, balance raised, costs converted to USD', async () => {
      const [rate] = (await db.query(
        `SELECT id, rate FROM exchange_rates WHERE from_currency = 'USD' AND to_currency = 'KHR'
         AND effective_from <= now() ORDER BY effective_from DESC LIMIT 1`,
      )) as Array<{ id: string; rate: string }>;

      const res = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId,
          currency: 'KHR',
          lines: [{ productId, quantity: '2', unitCost: '4100' }],
        })
        .expect(201);

      const purchaseId = res.body.purchaseId as string;
      expect(purchaseId).toMatch(/^\d+$/);
      expect(await balance(warehouseA.id, productId)).toBe('12.000');

      const [purchase] = (await db.query(
        `SELECT * FROM purchases WHERE id = $1`,
        [purchaseId],
      )) as Array<Record<string, string>>;
      const expectedUsd = new Decimal('8200')
        .dividedBy(rate!.rate)
        .toFixed(2, Decimal.ROUND_HALF_UP);
      expect(purchase).toMatchObject({
        supplier_id: supplierId,
        currency: 'KHR',
        total: '8200.00',
        exchange_rate_id: rate!.id,
        rate: rate!.rate,
        total_usd: expectedUsd,
      });

      const lines = (await db.query(
        `SELECT product_id, quantity, unit_cost_usd FROM purchase_lines WHERE purchase_id = $1`,
        [purchaseId],
      )) as Array<Record<string, string>>;
      const unitUsd = new Decimal('4100')
        .dividedBy(rate!.rate)
        .toFixed(2, Decimal.ROUND_HALF_UP);
      expect(lines).toEqual([
        { product_id: productId, quantity: '2.000', unit_cost_usd: unitUsd },
      ]);

      expect((await movements(productId)).at(-1)).toMatchObject({
        type: 'STOCK_IN',
        qty_change: '2.000',
        ref_type: 'purchase',
        ref_id: purchaseId,
        unit_cost: unitUsd,
      });
    });

    it('stock out lowers the balance and records the reason', async () => {
      const res = await asAdmin
        .post('/api/stock/out')
        .send({
          locationId: warehouseA.id,
          reason: 'DAMAGED',
          note: 'Crushed box',
          lines: [{ productId, quantity: '3' }],
        })
        .expect(201);

      expect(res.body.movements[0]).toMatchObject({
        qtyChange: '-3.000',
        balance: '9.000',
      });
      expect(await balance(warehouseA.id, productId)).toBe('9.000');
      expect((await movements(productId)).at(-1)).toMatchObject({
        type: 'STOCK_OUT',
        qty_change: '-3.000',
        reason: 'DAMAGED',
        note: 'Crushed box',
      });
    });

    it('rejects a stock out over the balance and changes nothing', async () => {
      const before = await movements(productId);
      const res = await asAdmin
        .post('/api/stock/out')
        .send({
          locationId: warehouseA.id,
          reason: 'LOST',
          lines: [{ productId, quantity: '9.001' }],
        })
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('9.000 available');
      expect(await balance(warehouseA.id, productId)).toBe('9.000');
      expect(await movements(productId)).toHaveLength(before.length);
    });

    it('rolls back every line when one line is short', async () => {
      const other = await createProduct('rollback');
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Opening stock',
          lines: [{ productId: other, quantity: '5' }],
        })
        .expect(201);

      await asAdmin
        .post('/api/stock/out')
        .send({
          locationId: warehouseA.id,
          reason: 'OTHER',
          note: 'Given away',
          lines: [
            { productId: other, quantity: '1' },
            { productId, quantity: '1000' },
          ],
        })
        .expect(409);

      expect(await balance(warehouseA.id, other)).toBe('5.000');
      expect(await balance(warehouseA.id, productId)).toBe('9.000');
    });

    it('writes an audit_log row for each change', async () => {
      const rows = (await db.query(
        `SELECT action, entity FROM audit_log WHERE after::text LIKE $1 ORDER BY id`,
        [`%"productId": "${productId}"%`],
      )) as Array<{ action: string; entity: string }>;
      expect(rows).toEqual([
        { action: 'STOCK_IN', entity: 'stock_movement' },
        { action: 'STOCK_IN', entity: 'purchase' },
        { action: 'STOCK_OUT', entity: 'stock_movement' },
      ]);
    });

    it('GET /stock filters by location and search', async () => {
      const res = await asAdmin
        .get(`/api/stock?location_id=${warehouseA.id}&search=E2E-${run}-main`)
        .expect(200);
      expect(res.body.meta.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({
        locationId: warehouseA.id,
        productId,
        quantity: '9.000',
        product: { code: `E2E-${run}-main` },
        location: { code: 'WH_A' },
      });

      const elsewhere = await asAdmin
        .get(`/api/stock?location_id=${inTransit.id}&search=E2E-${run}-main`)
        .expect(200);
      expect(elsewhere.body.meta.total).toBe(0);
    });
  });

  describe('DELETE /stock/in-history/:id', () => {
    const stockIn = async (productId: string, quantity: string) => {
      const response = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: `delete test ${run}`,
          lines: [{ productId, quantity }],
        })
        .expect(201);
      return (response.body as { movements: Array<{ id: string }> })
        .movements[0]!.id;
    };

    it('takes the stock back out and hides the entry', async () => {
      const productId = await createProduct('del');
      const id = await stockIn(productId, '5');

      await asAdmin.delete(`/api/stock/in-history/${id}`).expect(204);
      expect(await balance(warehouseA.id, productId)).toBe('0.000');
      await asAdmin.get(`/api/stock/in-history/${id}`).expect(404);
      await asAdmin.delete(`/api/stock/in-history/${id}`).expect(404);
      const history = await asAdmin
        .get(`/api/stock/in-history?search=E2E-${run}-del`)
        .expect(200);
      expect((history.body as { items: unknown[] }).items).toEqual([]);
    });

    it('removes a purchase too, so its supplier can be deleted', async () => {
      const productId = await createProduct('bought');
      const supplier = await asAdmin
        .post('/api/suppliers')
        .send({ code: `DEL-${run}`, name: `Delete test ${run}` })
        .expect(201);
      const supplierId = (supplier.body as { id: string }).id;
      const response = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId,
          updateCost: false,
          lines: [{ productId, quantity: '3', unitCost: '2.00' }],
        })
        .expect(201);
      const id = (response.body as { movements: Array<{ id: string }> })
        .movements[0]!.id;

      await asAdmin.delete(`/api/stock/in-history/${id}`).expect(204);
      await asAdmin.delete(`/api/suppliers/${supplierId}`).expect(204);
    });

    it('refuses with 409, changing nothing, once some of the stock has left', async () => {
      const productId = await createProduct('used');
      const id = await stockIn(productId, '5');
      await asAdmin
        .post('/api/stock/out')
        .send({
          locationId: warehouseA.id,
          reason: 'LOST',
          lines: [{ productId: productId, quantity: '1' }],
        })
        .expect(201);

      await asAdmin.delete(`/api/stock/in-history/${id}`).expect(409);
      expect(await balance(warehouseA.id, productId)).toBe('4.000');
      await asAdmin.get(`/api/stock/in-history/${id}`).expect(200);
    });
  });

  describe('GET /stock/products', () => {
    const ids: Record<'out' | 'low' | 'plenty', string> = {
      out: '',
      low: '',
      plenty: '',
    };
    const search = `E2E-${run}-ps-`;
    const list = (params: string) =>
      asAdmin.get(
        `/api/stock/products?locationId=${warehouseA.id}&search=${search}${params}`,
      );

    beforeAll(async () => {
      ids.out = await createProduct('ps-out');
      ids.low = await createProduct('ps-low');
      ids.plenty = await createProduct('ps-plenty');
      // LOW for any threshold above 0.001, IN_STOCK for any threshold below 1,000,000.
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Opening stock',
          lines: [
            { productId: ids.low, quantity: '0.001' },
            { productId: ids.plenty, quantity: '1000000' },
          ],
        })
        .expect(201);
    });

    it('lists every product with its stock at the location, 0 when it has none', async () => {
      const res = await list('').expect(200);
      expect(res.body.meta.total).toBe(3);
      const byId = new Map(
        (res.body.items as Array<{ id: string }>).map((item) => [
          item.id,
          item,
        ]),
      );
      expect(byId.get(ids.out)).toMatchObject({
        quantity: '0.000',
        held: '0.000',
        available: '0.000',
        stockStatus: 'OUT',
        category: expect.any(Object),
        unit: expect.any(Object),
        imageUrl: null,
        usage: {
          sales: 0,
          purchases: 0,
          transfers: 0,
          stockMovements: 0,
          stockLevels: 0,
        },
      });
      expect(byId.get(ids.low)).toMatchObject({
        quantity: '0.001',
        stockStatus: 'LOW',
      });
      expect(byId.get(ids.plenty)).toMatchObject({
        quantity: '1000000.000',
        available: '1000000.000',
        stockStatus: 'IN_STOCK',
        // The opening-stock adjustment: one ledger row and one balance row.
        usage: {
          sales: 0,
          purchases: 0,
          transfers: 0,
          stockMovements: 1,
          stockLevels: 1,
        },
      });
    });

    it('stocked=true lists only what the location holds, stocked=false only the rest', async () => {
      const held = await list('&stocked=true').expect(200);
      expect(held.body.meta.total).toBe(2);
      expect(
        (held.body.items as Array<{ id: string }>)
          .map((item) => item.id)
          .sort(),
      ).toEqual([ids.low, ids.plenty].sort());

      const notHeld = await list('&stocked=false').expect(200);
      expect(notHeld.body.meta.total).toBe(1);
      expect(notHeld.body.items[0].id).toBe(ids.out);

      // Another location holds none of them.
      const shop = locations.find((l) => l.code === 'SHOP_C')!;
      const atShop = await asAdmin
        .get(
          `/api/stock/products?locationId=${shop.id}&search=${search}&stocked=true`,
        )
        .expect(200);
      expect(atShop.body.meta.total).toBe(0);

      await list('&stocked=maybe').expect(400);
    });

    it('filters by stock status in SQL, so the total counts only matches', async () => {
      for (const [status, id] of [
        ['OUT', ids.out],
        ['LOW', ids.low],
        ['IN_STOCK', ids.plenty],
      ] as const) {
        const res = await list(`&stockStatus=${status}`).expect(200);
        expect(res.body.meta.total).toBe(1);
        expect(res.body.items[0].id).toBe(id);
      }
    });

    it('rejects a missing location, IN_TRANSIT and an unknown status', async () => {
      await asAdmin.get('/api/stock/products').expect(400);
      await asAdmin
        .get(`/api/stock/products?locationId=${inTransit.id}`)
        .expect(400);
      await list('&stockStatus=EMPTY').expect(400);
      await asAdmin.get('/api/stock/products?locationId=999999').expect(404);
    });
  });

  describe('GET /stock/summary', () => {
    type Summary = { locationId: string; products: number; quantity: string };
    const summary = async () =>
      (await asAdmin.get('/api/stock/summary').expect(200)).body as Summary[];
    const at = (rows: Summary[], id: string) =>
      rows.find((row) => row.locationId === id)!;

    it('lists every active location, with 0 where nothing is stocked', async () => {
      const rows = await summary();
      expect(rows.map((row) => row.locationId).sort()).toEqual(
        locations
          .filter((l) => l.isActive)
          .map((l) => l.id)
          .sort(),
      );
      for (const row of rows) {
        expect(row.products).toEqual(expect.any(Number));
        expect(row.quantity).toMatch(/^\d+\.\d{3}$/);
      }
    });

    it('counts a newly stocked product and adds its units, only at that location', async () => {
      const shop = locations.find((l) => l.code === 'SHOP_C')!;
      const before = await summary();
      const productId = await createProduct('summary');
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Summary e2e',
          lines: [{ productId, quantity: '7.5' }],
        })
        .expect(201);

      const after = await summary();
      expect(at(after, warehouseA.id).products).toBe(
        at(before, warehouseA.id).products + 1,
      );
      expect(at(after, warehouseA.id).quantity).toBe(
        new Decimal(at(before, warehouseA.id).quantity).plus('7.5').toFixed(3),
      );
      expect(at(after, shop.id)).toEqual(at(before, shop.id));
    });
  });

  describe('validation', () => {
    let productId: string;

    beforeAll(async () => {
      productId = await createProduct('validation');
    });

    const adjustment = (overrides: Record<string, unknown> = {}) => ({
      type: 'ADJUSTMENT',
      locationId: warehouseA.id,
      reason: 'Count correction',
      lines: [{ productId, quantity: '1' }],
      ...overrides,
    });

    it.each([
      ['a zero quantity', { lines: [{ productId: '1', quantity: '0' }] }],
      ['a numeric quantity', { lines: [{ productId: '1', quantity: 1 }] }],
      ['4 decimals', { lines: [{ productId: '1', quantity: '1.0001' }] }],
      ['no lines', { lines: [] }],
      ['an adjustment without a reason', { reason: undefined }],
      [
        'a purchase without a supplier',
        { type: 'PURCHASE', reason: undefined },
      ],
      ['an unknown type', { type: 'GIFT' }],
    ])('rejects %s with 400', async (_name, overrides) => {
      await asAdmin
        .post('/api/stock/in')
        .send(adjustment(overrides))
        .expect(400);
    });

    it('rejects the same product twice in one request', async () => {
      await asAdmin
        .post('/api/stock/in')
        .send(
          adjustment({
            lines: [
              { productId, quantity: '1' },
              { productId, quantity: '2' },
            ],
          }),
        )
        .expect(400);
    });

    it.each(['WH_B', 'SHOP_C'])(
      'allows stock in and stock out only at WH_A, not %s',
      async (code) => {
        const location = locations.find((l) => l.code === code)!;
        const before = (await db.query(
          'SELECT count(*)::int AS n FROM stock_movements WHERE product_id = $1',
          [productId],
        )) as Array<{ n: number }>;

        const stockIn = await asAdmin
          .post('/api/stock/in')
          .send(adjustment({ locationId: location.id }))
          .expect(400);
        expect(stockIn.body.message).toBe(
          `Stock in is only allowed at WH_A, not ${code}. Other locations get stock through transfers.`,
        );
        const stockOut = await asAdmin
          .post('/api/stock/out')
          .send({
            locationId: location.id,
            reason: 'DAMAGED',
            lines: [{ productId, quantity: '1' }],
          })
          .expect(400);
        expect(stockOut.body.message).toBe(
          `Stock out is only allowed at WH_A, not ${code}. Other locations get stock through transfers.`,
        );

        const after = (await db.query(
          'SELECT count(*)::int AS n FROM stock_movements WHERE product_id = $1',
          [productId],
        )) as Array<{ n: number }>;
        expect(after[0]!.n).toBe(before[0]!.n);
      },
    );

    it('rejects stock changes at the virtual IN_TRANSIT location', async () => {
      await asAdmin
        .post('/api/stock/in')
        .send(adjustment({ locationId: inTransit.id }))
        .expect(400);
    });

    it('rejects stock in for an inactive product', async () => {
      const inactive = await createProduct('inactive', false);
      await asAdmin
        .post('/api/stock/in')
        .send(adjustment({ lines: [{ productId: inactive, quantity: '1' }] }))
        .expect(400);
    });

    it('rejects a stock out reason outside DAMAGED, LOST, OTHER', async () => {
      await asAdmin
        .post('/api/stock/out')
        .send({
          locationId: warehouseA.id,
          reason: 'EXPIRED',
          lines: [{ productId, quantity: '1' }],
        })
        .expect(400);
    });

    it('rejects an OTHER stock out without a note', async () => {
      for (const note of [undefined, '   ']) {
        await asAdmin
          .post('/api/stock/out')
          .send({
            locationId: warehouseA.id,
            reason: 'OTHER',
            note,
            lines: [{ productId, quantity: '1' }],
          })
          .expect(400);
      }
    });

    it('rejects a purchase without unit costs', async () => {
      const { body } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-NOCOST-${run}`, name: `E2E No Cost ${run}` })
        .expect(201);
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId: body.id,
          lines: [{ productId, quantity: '1' }],
        })
        .expect(400);
    });
  });

  describe('suppliers', () => {
    it('creates, lists, updates and deactivates a supplier: code and name only', async () => {
      const code = `E2E-CRUD-${run}`;
      const name = `E2E Crud Supplier ${run}`;
      const created = await asAdmin
        .post('/api/suppliers')
        .send({ code: `  ${code} `, name })
        .expect(201);
      expect(created.body).toMatchObject({ code, name, isActive: true });
      expect(Object.keys(created.body).sort()).toEqual([
        'code',
        'createdAt',
        'id',
        'isActive',
        'name',
      ]);

      const byCode = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(code.toLowerCase())}`)
        .expect(200);
      expect(byCode.body.items).toEqual([
        expect.objectContaining({ id: created.body.id }),
      ]);
      const byName = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(name)}`)
        .expect(200);
      expect(byName.body.items).toEqual([
        expect.objectContaining({ id: created.body.id }),
      ]);

      const updated = await asAdmin
        .patch(`/api/suppliers/${created.body.id}`)
        .send({ code: `${code}-2`, isActive: false })
        .expect(200);
      expect(updated.body).toMatchObject({
        code: `${code}-2`,
        name,
        isActive: false,
      });

      await asAdmin.get(`/api/suppliers/${created.body.id}`).expect(200);

      const inactive = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(name)}&isActive=false`)
        .expect(200);
      expect(inactive.body.items).toHaveLength(1);
      const active = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(name)}&isActive=true`)
        .expect(200);
      expect(active.body.items).toHaveLength(0);
    });

    it('deletes a supplier no purchase names, and refuses one that a purchase names', async () => {
      const unused = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-DEL-${run}`, name: `E2E Delete ${run}` })
        .expect(201);
      const listed = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(`E2E-DEL-${run}`)}`)
        .expect(200);
      expect(listed.body.items).toEqual([
        expect.objectContaining({ id: unused.body.id, purchaseCount: 0 }),
      ]);
      await asAdmin.delete(`/api/suppliers/${unused.body.id}`).expect(204);
      await asAdmin.get(`/api/suppliers/${unused.body.id}`).expect(404);
      await asAdmin.delete(`/api/suppliers/${unused.body.id}`).expect(404);

      const used = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-USED-${run}`, name: `E2E Used ${run}` })
        .expect(201);
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId: used.body.id,
          currency: 'USD',
          lines: [
            {
              productId: await createProduct('supplier-delete'),
              quantity: '1',
              unitCost: '1.00',
            },
          ],
        })
        .expect(201);
      const usedRow = await asAdmin
        .get(`/api/suppliers?search=${encodeURIComponent(`E2E-USED-${run}`)}`)
        .expect(200);
      expect(usedRow.body.items[0]).toMatchObject({ purchaseCount: 1 });
      const refused = await asAdmin
        .delete(`/api/suppliers/${used.body.id}`)
        .expect(409);
      expect(refused.body.message).toContain('used by 1 purchase');
      await asAdmin.get(`/api/suppliers/${used.body.id}`).expect(200);
    });

    it('rejects isActive sent as a string', async () => {
      const { body } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-STR-${run}`, name: `E2E Str ${run}` })
        .expect(201);
      await asAdmin
        .patch(`/api/suppliers/${body.id}`)
        .send({ isActive: 'false' })
        .expect(400);
    });

    it('rejects the removed contact fields', async () => {
      await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-OLD-${run}`, name: `E2E Old ${run}`, phone: '012' })
        .expect(400);
    });

    it('requires a code and a name', async () => {
      await asAdmin
        .post('/api/suppliers')
        .send({ name: `E2E No Code ${run}` })
        .expect(400);
      await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-NONAME-${run}` })
        .expect(400);
      await asAdmin
        .post('/api/suppliers')
        .send({ code: '   ', name: `E2E Blank Code ${run}` })
        .expect(400);
    });

    it('rejects a duplicate name with 409, ignoring case', async () => {
      const name = `E2E Dup Supplier ${run}`;
      await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-DUP-${run}`, name })
        .expect(201);
      await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-DUP2-${run}`, name: name.toUpperCase() })
        .expect(409);
    });

    it('rejects a duplicate code with 409, ignoring case, on create and on rename', async () => {
      const code = `E2E-DUPCODE-${run}`;
      await asAdmin
        .post('/api/suppliers')
        .send({ code, name: `E2E Dup Code A ${run}` })
        .expect(201);
      const res = await asAdmin
        .post('/api/suppliers')
        .send({ code: code.toLowerCase(), name: `E2E Dup Code B ${run}` })
        .expect(409);
      expect(res.body.message).toContain('already used');

      const other = await asAdmin
        .post('/api/suppliers')
        .send({ code: `${code}-B`, name: `E2E Dup Code C ${run}` })
        .expect(201);
      await asAdmin
        .patch(`/api/suppliers/${other.body.id}`)
        .send({ code })
        .expect(409);
    });

    it('refuses purchases from an inactive supplier', async () => {
      const productId = await createProduct('inactive-supplier');
      const { body } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-INACT-${run}`, name: `E2E Inactive ${run}` })
        .expect(201);
      await asAdmin
        .patch(`/api/suppliers/${body.id}`)
        .send({ isActive: false })
        .expect(200);
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId: body.id,
          lines: [{ productId, quantity: '1', unitCost: '1.00' }],
        })
        .expect(400);
    });
  });

  describe('last supplier on GET /stock/products', () => {
    it('shows who the product was last bought from at that location, and filters by it', async () => {
      const shop = locations.find((l) => l.code === 'SHOP_C')!;
      const bought = await createProduct('last-supplier');
      const adjusted = await createProduct('no-supplier');
      const [first, second] = await Promise.all(
        ['FIRST', 'SECOND'].map(async (tag) => {
          const { body } = await asAdmin
            .post('/api/suppliers')
            .send({ code: `E2E-${tag}-${run}`, name: `E2E ${tag} ${run}` })
            .expect(201);
          return body as { id: string; code: string; name: string };
        }),
      );
      const purchase = (supplierId: string) =>
        asAdmin
          .post('/api/stock/in')
          .send({
            type: 'PURCHASE',
            locationId: warehouseA.id,
            supplierId,
            currency: 'USD',
            lines: [{ productId: bought, quantity: '1', unitCost: '1.00' }],
          })
          .expect(201);
      await purchase(first!.id);
      await purchase(second!.id);
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Opening stock',
          lines: [{ productId: adjusted, quantity: '1' }],
        })
        .expect(201);

      const list = (params = '') =>
        asAdmin
          .get(
            `/api/stock/products?locationId=${warehouseA.id}&search=${encodeURIComponent(`E2E-${run}-`)}${params}`,
          )
          .expect(200);
      const rows = (await list()).body.items as Array<{
        id: string;
        lastSupplier: unknown;
      }>;
      expect(rows.find((row) => row.id === bought)?.lastSupplier).toEqual({
        id: second!.id,
        code: second!.code,
        name: second!.name,
      });
      expect(rows.find((row) => row.id === adjusted)?.lastSupplier).toBeNull();

      const ids = async (supplierId: string) =>
        (
          (await list(`&supplierId=${supplierId}`)).body.items as Array<{
            id: string;
          }>
        ).map((row) => row.id);
      expect(await ids(second!.id)).toEqual([bought]);
      expect(await ids(first!.id)).toEqual([]);

      // Another location never bought it: no supplier there.
      const shopRows = (
        await asAdmin
          .get(
            `/api/stock/products?locationId=${shop.id}&search=${encodeURIComponent(`E2E-${run}-last-supplier`)}`,
          )
          .expect(200)
      ).body.items as Array<{ lastSupplier: unknown }>;
      expect(shopRows[0]?.lastSupplier).toBeNull();

      await asAdmin
        .get(`/api/stock/products?locationId=${warehouseA.id}&supplierId=abc`)
        .expect(400);
    });
  });

  describe('GET /stock/in-history', () => {
    it('lists one entry per purchase or adjustment, newest first, and opens it with all its lines', async () => {
      const bought = await createProduct('history-bought');
      const second = await createProduct('history-second');
      const adjusted = await createProduct('history-adjusted');
      const { body: supplier } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-HIST-${run}`, name: `E2E History ${run}` })
        .expect(201);
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Opening stock',
          lines: [{ productId: adjusted, quantity: '4' }],
        })
        .expect(201);
      const { body: purchase } = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId: supplier.id,
          currency: 'USD',
          updateCost: false,
          lines: [
            { productId: bought, quantity: '3', unitCost: '2.25' },
            { productId: second, quantity: '2', unitCost: '1.10' },
          ],
        })
        .expect(201);

      const history = (params: string) =>
        asAdmin
          .get(
            `/api/stock/in-history?locationId=${warehouseA.id}&search=${encodeURIComponent(`E2E-${run}-history`)}${params}`,
          )
          .expect(200);

      const all = (await history('')).body;
      expect(all.meta.total).toBe(2);
      // 3 × 2.25 + 2 × 1.10 = 6.75 + 2.20
      expect(all.items).toEqual([
        expect.objectContaining({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          purchaseId: purchase.purchaseId,
          supplier: {
            id: supplier.id,
            code: supplier.code,
            name: supplier.name,
          },
          reason: null,
          user: expect.objectContaining({ fullName: expect.any(String) }),
          lineCount: 2,
          totalCost: '8.95',
          products: [
            expect.objectContaining({
              id: bought,
              code: `E2E-${run}-history-bought`,
            }),
            expect.objectContaining({ id: second }),
          ],
        }),
        expect.objectContaining({
          type: 'ADJUSTMENT',
          purchaseId: null,
          supplier: null,
          reason: 'Opening stock',
          lineCount: 1,
          totalCost: '6.00',
          products: [expect.objectContaining({ id: adjusted })],
        }),
      ]);
      expect(all.items[0].user).not.toHaveProperty('passwordHash');

      // One entry opens with every line.
      const { body: detail } = await asAdmin
        .get(`/api/stock/in-history/${all.items[0].id}`)
        .expect(200);
      expect(detail).toMatchObject({
        id: all.items[0].id,
        type: 'PURCHASE',
        lineCount: 2,
        totalCost: all.items[0].totalCost,
      });
      expect(detail.lines).toEqual([
        expect.objectContaining({
          product: expect.objectContaining({
            id: bought,
            unit: expect.any(Object),
          }),
          quantity: '3.000',
          unitCost: '2.25',
          lineTotal: '6.75',
        }),
        expect.objectContaining({
          product: expect.objectContaining({ id: second }),
          quantity: '2.000',
        }),
      ]);
      // Any line id of the entry opens the same entry.
      const { body: sameEntry } = await asAdmin
        .get(`/api/stock/in-history/${detail.lines[1].id}`)
        .expect(200);
      expect(sameEntry.lines).toHaveLength(2);

      const types = async (params: string) =>
        ((await history(params)).body.items as Array<{ type: string }>).map(
          (row) => row.type,
        );
      expect(await types('&type=ADJUSTMENT')).toEqual(['ADJUSTMENT']);
      expect(await types('&type=PURCHASE')).toEqual(['PURCHASE']);
      expect(await types(`&supplierId=${supplier.id}`)).toEqual(['PURCHASE']);
      // Searching for one product of a purchase finds the whole purchase.
      const { body: searched } = await asAdmin
        .get(
          `/api/stock/in-history?search=${encodeURIComponent(`E2E-${run}-history-second`)}`,
        )
        .expect(200);
      expect(searched.items).toEqual([
        expect.objectContaining({
          purchaseId: purchase.purchaseId,
          lineCount: 2,
        }),
      ]);

      await asAdmin.get('/api/stock/in-history?type=SALE').expect(400);
      await asAdmin.get('/api/stock/in-history?supplierId=abc').expect(400);
      await asAdmin.get('/api/stock/in-history/abc').expect(400);
      await asAdmin.get('/api/stock/in-history/999999999').expect(404);
    });
  });

  describe('a purchase updates the product cost', () => {
    let supplierId: string;
    const product = async (id: string) =>
      (
        (await db.query(
          `SELECT buy_price, sell_price FROM products WHERE id = $1`,
          [id],
        )) as Array<{ buy_price: string; sell_price: string }>
      )[0]!;
    const history = async (id: string) =>
      (await db.query(
        `SELECT buy_price, sell_price FROM product_price_history WHERE product_id = $1 ORDER BY id`,
        [id],
      )) as Array<{ buy_price: string; sell_price: string }>;
    const purchase = (
      productId: string,
      unitCost: string,
      extra: Record<string, unknown> = {},
    ) =>
      asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId,
          lines: [{ productId, quantity: '1', unitCost }],
          ...extra,
        })
        .expect(201);

    beforeAll(async () => {
      const { body } = await asAdmin
        .post('/api/suppliers')
        .send({ code: `E2E-COST-${run}`, name: `E2E Cost ${run}` })
        .expect(201);
      supplierId = body.id as string;
    });

    it('sets the buy price to the purchase cost, keeps the sell price, and records it', async () => {
      const productId = await createProduct('cost-update');
      const res = await purchase(productId, '60.00');

      expect(res.body.costUpdates).toEqual([
        { productId, before: '1.50', after: '60.00' },
      ]);
      expect(await product(productId)).toEqual({
        buy_price: '60.00',
        sell_price: '2.00',
      });
      expect(await history(productId)).toEqual([
        { buy_price: '60.00', sell_price: '2.00' },
      ]);
      const [audit] = (await db.query(
        `SELECT before, after FROM audit_log
         WHERE entity = 'product' AND entity_id = $1 AND action = 'CHANGE_PRICE'`,
        [productId],
      )) as Array<{ before: unknown; after: unknown }>;
      expect(audit).toEqual({
        before: { buyPrice: '1.50', sellPrice: '2.00' },
        after: {
          buyPrice: '60.00',
          sellPrice: '2.00',
          purchaseId: res.body.purchaseId,
        },
      });

      // The products and stock lists show the new cost.
      const list = await asAdmin
        .get(
          `/api/stock/products?locationId=${warehouseA.id}&search=${encodeURIComponent(`E2E-${run}-cost-update`)}`,
        )
        .expect(200);
      expect(list.body.items[0].buyPrice).toBe('60.00');
    });

    it('writes nothing when the cost is unchanged', async () => {
      const productId = await createProduct('cost-same');
      const res = await purchase(productId, '1.5');
      expect(res.body.costUpdates).toEqual([]);
      expect(await history(productId)).toEqual([]);
    });

    it('leaves the product alone with updateCost: false', async () => {
      const productId = await createProduct('cost-oneoff');
      const res = await purchase(productId, '99.00', { updateCost: false });
      expect(res.body.costUpdates).toEqual([]);
      expect((await product(productId)).buy_price).toBe('1.50');
      expect(await history(productId)).toEqual([]);
    });

    it('uses the USD cost of a KHR purchase', async () => {
      const productId = await createProduct('cost-khr');
      const res = await purchase(productId, '41000', { currency: 'KHR' });
      const [line] = (await db.query(
        `SELECT unit_cost_usd FROM purchase_lines WHERE purchase_id = $1`,
        [res.body.purchaseId],
      )) as Array<{ unit_cost_usd: string }>;
      expect((await product(productId)).buy_price).toBe(line!.unit_cost_usd);
    });

    it('never changes the cost on an adjustment', async () => {
      const productId = await createProduct('cost-adjust');
      const res = await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouseA.id,
          reason: 'Count',
          lines: [{ productId, quantity: '1', unitCost: '80.00' }],
        })
        .expect(201);
      expect(res.body.costUpdates).toEqual([]);
      expect((await product(productId)).buy_price).toBe('1.50');
    });

    it('rejects a non-boolean updateCost', async () => {
      const productId = await createProduct('cost-bad');
      await asAdmin
        .post('/api/stock/in')
        .send({
          type: 'PURCHASE',
          locationId: warehouseA.id,
          supplierId,
          updateCost: 'no',
          lines: [{ productId, quantity: '1', unitCost: '1.00' }],
        })
        .expect(400);
    });
  });
});
