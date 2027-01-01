import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

interface ProductBody {
  id: string;
  code: string;
  nameKm: string;
  nameEn: string | null;
  categoryId: string;
  buyPrice: string;
  sellPrice: string;
  isActive: boolean;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  category: { id: string };
  unit: { id: string };
  imageKey?: unknown;
}
interface ListBody {
  items: ProductBody[];
  meta: { total: number };
}

// Requires the migrated + seeded database and MinIO with the bucket (npm run db:up).
describe('Products (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let adminCookie: string;
  let cashierCookie: string;
  let categoryId: string;
  let inactiveCategoryId: string;
  let unitId: string;
  const run = Date.now();
  const code = (name: string) => `E2E-${run}-${name}`;

  const http = () => request(app.getHttpServer());
  const create = (body: Record<string, unknown>, cookie = adminCookie) =>
    http().post('/api/products').set('Cookie', cookie).send(body);
  const valid = (name: string, extra: Record<string, unknown> = {}) => ({
    code: code(name),
    nameKm: `ផលិតផល ${name}`,
    nameEn: `Product ${name}`,
    categoryId,
    unitId,
    buyPrice: '1.00',
    sellPrice: '2.00',
    ...extra,
  });
  const list = async (query: Record<string, string>) =>
    (
      await http()
        .get('/api/products')
        .query(query)
        .set('Cookie', cashierCookie)
        .expect(200)
    ).body as ListBody;
  const audits = (id: string) =>
    db.query(
      `SELECT action, before, after FROM audit_log
       WHERE entity = 'product' AND entity_id = $1 ORDER BY id`,
      [id],
    ) as Promise<
      Array<{
        action: string;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
      }>
    >;
  const priceHistory = (id: string) =>
    db.query(
      `SELECT buy_price, sell_price FROM product_price_history WHERE product_id = $1 ORDER BY id`,
      [id],
    ) as Promise<Array<{ buy_price: string; sell_price: string }>>;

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

    const username = `e2e_products_cashier_${run}`;
    await http()
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        username,
        fullName: 'Products Cashier',
        password: 'Cashier123!',
        role: 'CASHIER',
      })
      .expect(201);
    const cashierLogin = await http()
      .post('/api/auth/login')
      .send({ username, password: 'Cashier123!' })
      .expect(200);
    cashierCookie = cookieHeader(cashierLogin.headers['set-cookie']);

    // A fresh category per run keeps list assertions independent of other data.
    const [category] = (await db.query(
      `INSERT INTO categories (name_km, name_en) VALUES ($1, $2) RETURNING id`,
      [`ប្រភេទ ${run}`, `E2E category ${run}`],
    )) as Array<{ id: string }>;
    categoryId = category!.id;
    const [inactive] = (await db.query(
      `INSERT INTO categories (name_km, name_en, is_active) VALUES ($1, $2, false) RETURNING id`,
      [`ប្រភេទបិទ ${run}`, `E2E inactive ${run}`],
    )) as Array<{ id: string }>;
    inactiveCategoryId = inactive!.id;
    const [unit] = (await db.query(
      `SELECT min(id) AS id FROM units WHERE is_active`,
    )) as Array<{ id: string }>;
    unitId = unit!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('access', () => {
    it('needs a login, even to read', async () => {
      await http().get('/api/products').expect(401);
      await http().post('/api/products').send(valid('anon')).expect(401);
    });

    it('lets a cashier read but not write', async () => {
      const { body } = (await create(valid('cashier')).expect(201)) as {
        body: ProductBody;
      };
      await http()
        .get(`/api/products/${body.id}`)
        .set('Cookie', cashierCookie)
        .expect(200);
      await create(valid('by-cashier'), cashierCookie).expect(403);
      await http()
        .patch(`/api/products/${body.id}`)
        .set('Cookie', cashierCookie)
        .send({ sellPrice: '9.00' })
        .expect(403);
      await http()
        .patch(`/api/products/${body.id}/active`)
        .set('Cookie', cashierCookie)
        .send({ isActive: false })
        .expect(403);
      const png = await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#000' },
      })
        .png()
        .toBuffer();
      await http()
        .post(`/api/products/${body.id}/image`)
        .set('Cookie', cashierCookie)
        .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
        .expect(403);
    });
  });

  describe('create', () => {
    it('creates a product with a first price-history row and an audit row', async () => {
      const { body } = (await create(
        valid('new', { code: `  ${code('new')}  `, buyPrice: '1.5' }),
      ).expect(201)) as { body: ProductBody };
      expect(body).toMatchObject({
        code: code('new'),
        buyPrice: '1.50',
        sellPrice: '2.00',
        isActive: true,
        imageUrl: null,
        thumbnailUrl: null,
        category: { id: categoryId },
        unit: { id: unitId },
      });
      expect(body).not.toHaveProperty('imageKey');
      expect(await priceHistory(body.id)).toEqual([
        { buy_price: '1.50', sell_price: '2.00' },
      ]);
      expect((await audits(body.id)).map((row) => row.action)).toEqual([
        'CREATE',
      ]);
    });

    it.each([
      ['a JSON number price', { sellPrice: 2 }],
      ['a negative price', { buyPrice: '-1.00' }],
      ['3 decimals', { sellPrice: '1.005' }],
      ['a price too large for decimal(12,2)', { sellPrice: '12345678901.00' }],
      ['an empty code', { code: '   ' }],
      ['a code over 50 characters', { code: 'x'.repeat(51) }],
      ['an unknown field', { stock: '5' }],
      ['a null English name', { nameEn: null }],
      ['a bad category id', { categoryId: 'abc' }],
    ])('rejects %s (400)', async (_case, extra) => {
      await create(
        valid(`bad-${Math.random().toString(36).slice(2, 8)}`, extra),
      ).expect(400);
    });

    it('rejects an unknown or inactive category, and an unknown unit (400)', async () => {
      await create(valid('no-cat', { categoryId: '999999999' })).expect(400);
      const inactive = await create(
        valid('off-cat', { categoryId: inactiveCategoryId }),
      ).expect(400);
      expect(inactive.body).toMatchObject({
        message: `categoryId ${inactiveCategoryId} doesn't exist or is inactive`,
      });
      await create(valid('no-unit', { unitId: '999999999' })).expect(400);
    });

    it('rejects a duplicate code (409)', async () => {
      await create(valid('dup')).expect(201);
      const { body } = await create(valid('dup', { nameKm: 'ផ្សេង' })).expect(
        409,
      );
      expect(body).toMatchObject({
        statusCode: 409,
        message: `Product code ${code('dup')} already exists`,
      });
    });
  });

  describe('update', () => {
    let product: ProductBody;
    beforeAll(async () => {
      product = (await create(valid('edit')).expect(201)).body as ProductBody;
    });
    const patch = (body: Record<string, unknown>) =>
      http()
        .patch(`/api/products/${product.id}`)
        .set('Cookie', adminCookie)
        .send(body);

    it('records a price change in price history and audit_log', async () => {
      const { body } = (await patch({ sellPrice: '2.75' }).expect(200)) as {
        body: ProductBody;
      };
      expect(body).toMatchObject({ buyPrice: '1.00', sellPrice: '2.75' });
      expect((await priceHistory(product.id)).at(-1)).toEqual({
        buy_price: '1.00',
        sell_price: '2.75',
      });
      expect((await audits(product.id)).at(-1)).toEqual({
        action: 'CHANGE_PRICE',
        before: { buyPrice: '1.00', sellPrice: '2.00' },
        after: { buyPrice: '1.00', sellPrice: '2.75' },
      });
    });

    it('records a name change as UPDATE, without a price-history row', async () => {
      const historyBefore = (await priceHistory(product.id)).length;
      await patch({ nameEn: 'Renamed' }).expect(200);
      expect(await priceHistory(product.id)).toHaveLength(historyBefore);
      expect((await audits(product.id)).at(-1)).toEqual({
        action: 'UPDATE',
        before: { nameEn: `Product edit` },
        after: { nameEn: 'Renamed' },
      });
    });

    it('writes nothing when the values are unchanged ("2.7" = "2.70")', async () => {
      const auditCount = (await audits(product.id)).length;
      await patch({ sellPrice: '2.7', nameEn: 'Renamed' }).expect(200);
      expect((await audits(product.id)).length).toBe(auditCount + 1); // 2.7 is a change
      await patch({ sellPrice: '2.70', nameEn: 'Renamed' }).expect(200);
      expect((await audits(product.id)).length).toBe(auditCount + 1);
    });

    it('rejects an empty body, a taken code and an inactive category', async () => {
      await patch({}).expect(400);
      await create(valid('taken')).expect(201);
      await patch({ code: code('taken') }).expect(409);
      await patch({ categoryId: inactiveCategoryId }).expect(400);
      await patch({ isActive: false }).expect(400); // status has its own route
    });

    it('404s for an unknown product', async () => {
      await http()
        .patch('/api/products/999999999')
        .set('Cookie', adminCookie)
        .send({ sellPrice: '1.00' })
        .expect(404);
      await http()
        .get('/api/products/999999999')
        .set('Cookie', adminCookie)
        .expect(404);
    });
  });

  describe('deactivate', () => {
    it('hides the product from active lists and audits it, keeping the row', async () => {
      const product = (await create(valid('off')).expect(201))
        .body as ProductBody;
      const { body } = (await http()
        .patch(`/api/products/${product.id}/active`)
        .set('Cookie', adminCookie)
        .send({ isActive: false })
        .expect(200)) as { body: ProductBody };
      expect(body.isActive).toBe(false);
      expect((await audits(product.id)).at(-1)?.action).toBe('DEACTIVATE');

      const active = await list({ categoryId, isActive: 'true' });
      expect(active.items.map((p) => p.id)).not.toContain(product.id);
      const inactive = await list({ categoryId, isActive: 'false' });
      expect(inactive.items.map((p) => p.id)).toEqual([product.id]);

      await http()
        .patch(`/api/products/${product.id}/active`)
        .set('Cookie', adminCookie)
        .send({ isActive: true })
        .expect(200);
      expect((await audits(product.id)).at(-1)?.action).toBe('ACTIVATE');
    });
  });

  describe('delete', () => {
    const remove = (id: string, cookie = adminCookie) =>
      http().delete(`/api/products/${id}`).set('Cookie', cookie);
    const exists = async (id: string) =>
      ((await db.query(`SELECT 1 FROM products WHERE id = $1`, [id])) as unknown[])
        .length > 0;

    it('deletes an unused product with its price history and low-stock alerts, and audits it', async () => {
      const product = (await create(valid('del-free')).expect(201)).body as ProductBody;
      await http()
        .patch(`/api/products/${product.id}`)
        .set('Cookie', adminCookie)
        .send({ sellPrice: '2.50' })
        .expect(200);
      expect(await priceHistory(product.id)).toHaveLength(2);
      await db.query(
        `INSERT INTO low_stock_alerts (location_id, product_id, alerted_at)
         VALUES ((SELECT min(id) FROM locations), $1, now())`,
        [product.id],
      );

      await remove(product.id).expect(204);

      expect(await exists(product.id)).toBe(false);
      expect(await priceHistory(product.id)).toEqual([]);
      expect(
        await db.query(`SELECT 1 FROM low_stock_alerts WHERE product_id = $1`, [product.id]),
      ).toEqual([]);
      expect((await audits(product.id)).at(-1)).toMatchObject({
        action: 'DELETE',
        before: { code: code('del-free'), sellPrice: '2.50' },
        after: null,
      });
      await remove(product.id).expect(404);
    });

    it('refuses a product with stock history (an adjustment), names it, and changes nothing', async () => {
      const product = (await create(valid('del-used')).expect(201)).body as ProductBody;
      const [warehouse] = (await db.query(
        `SELECT id FROM locations WHERE code = 'WH_A'`,
      )) as Array<{ id: string }>;
      await http()
        .post('/api/stock/in')
        .set('Cookie', adminCookie)
        .send({
          type: 'ADJUSTMENT',
          locationId: warehouse!.id,
          reason: 'Count',
          lines: [{ productId: product.id, quantity: '3' }],
        })
        .expect(201);

      const res = await remove(product.id).expect(409);
      expect(res.body.message).toBe(
        'This product has stock history. Mark it inactive instead.',
      );
      expect(await exists(product.id)).toBe(true);
      expect(await priceHistory(product.id)).toHaveLength(1);
      expect((await audits(product.id)).at(-1)?.action).not.toBe('DELETE');
    });

    it('counts sales in the message', async () => {
      const product = (await create(valid('del-sold')).expect(201)).body as ProductBody;
      // Written directly (the sales module isn't built yet; only the reference matters),
      // and removed again afterwards so no fake sale stays in the database.
      const [sale] = (await db.query(
        `INSERT INTO sales (receipt_no, location_id, cashier_id, total, paid_amount, exchange_rate_id, rate, total_khr)
         SELECT $1, (SELECT id FROM locations WHERE code = 'SHOP_C'), (SELECT min(id) FROM users),
                '2.00', '2.00', r.id, r.rate, 8200
         FROM exchange_rates r ORDER BY r.id LIMIT 1
         RETURNING id`,
        [`E2E-${run}`],
      )) as Array<{ id: string }>;
      try {
        await db.query(
          `INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
           VALUES ($1, $2, 'E2E', '1', '2.00', '1.00', '2.00')`,
          [sale!.id, product.id],
        );
        const res = await remove(product.id).expect(409);
        expect(res.body.message).toBe('This product has 1 sale. Mark it inactive instead.');
      } finally {
        await db.query(`DELETE FROM sale_items WHERE sale_id = $1`, [sale!.id]);
        await db.query(`DELETE FROM sales WHERE id = $1`, [sale!.id]);
      }
      await remove(product.id).expect(204);
    });

    it('is admin only, and 404 for an unknown product', async () => {
      const product = (await create(valid('del-cashier')).expect(201)).body as ProductBody;
      await remove(product.id, cashierCookie).expect(403);
      await remove('999999999').expect(404);
      await remove(product.id).expect(204);
    });
  });

  describe('list and search', () => {
    beforeAll(async () => {
      await create(
        valid('juice', { nameKm: 'ទឹកក្រូចស្រស់', nameEn: 'Fresh orange juice' }),
      ).expect(201);
      await create(
        valid('rice', { nameKm: 'អង្ករផ្ការំដួល', nameEn: 'Jasmine rice 50%' }),
      ).expect(201);
    });

    it('finds Khmer names', async () => {
      const { items } = await list({ categoryId, search: 'ក្រូច' });
      expect(items.map((p) => p.code)).toEqual([code('juice')]);
    });

    it('finds English names, case-insensitive', async () => {
      const { items } = await list({ categoryId, search: 'ORANGE' });
      expect(items.map((p) => p.code)).toEqual([code('juice')]);
    });

    it('finds a code, exact match first', async () => {
      const { items } = await list({ categoryId, search: code('rice') });
      expect(items[0]?.code).toBe(code('rice'));
    });

    it('treats % and _ as plain characters', async () => {
      const { items } = await list({ categoryId, search: '50%' });
      expect(items.map((p) => p.code)).toEqual([code('rice')]);
      expect((await list({ categoryId, search: '_' })).items).toEqual([]);
    });

    it('pages, and returns image URLs and relations', async () => {
      const page = await list({ categoryId, limit: '2', page: '1' });
      expect(page.items).toHaveLength(2);
      expect(page.meta.total).toBeGreaterThan(2);
      expect(page.items[0]).toHaveProperty('thumbnailUrl');
      expect(page.items[0]).toHaveProperty('category.id', categoryId);
      expect(page.items[0]).not.toHaveProperty('imageKey');
    });

    it('rejects a bad filter (400)', async () => {
      await http()
        .get('/api/products')
        .query({ isActive: 'yes' })
        .set('Cookie', adminCookie)
        .expect(400);
      await http()
        .get('/api/products')
        .query({ categoryId: '0' })
        .set('Cookie', adminCookie)
        .expect(400);
    });
  });

  describe('export', () => {
    const exportFile = (query: Record<string, string>, cookie = adminCookie) =>
      http()
        .get('/api/products/export')
        .query(query)
        .set('Cookie', cookie)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        });

    beforeAll(async () => {
      await create(
        valid('formula', {
          nameEn: '=HYPERLINK("http://x")',
          sellPrice: '3.5',
        }),
      ).expect(201);
    });

    it('is ADMIN only and needs a valid format', async () => {
      await exportFile({ format: 'csv' }, cashierCookie).expect(403);
      await exportFile({}).expect(400);
      await exportFile({ format: 'pdf' }).expect(400);
      await exportFile({ format: 'csv', page: '2' }).expect(400);
    });

    it('exports the filtered products as CSV that Excel and the import can read', async () => {
      const response = await exportFile({ format: 'csv', categoryId }).expect(
        200,
      );
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="products-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      const text = (response.body as Buffer).toString('utf8');
      expect(
        text.startsWith(
          '\uFEFFcode,name_km,name_en,category,unit,buy_price,sell_price,is_active,image_url,mini_unit,mini_per_unit,mini_sell_price\r\n',
        ),
      ).toBe(true);
      const lines = text.trim().split('\r\n');
      const { meta } = await list({ categoryId });
      expect(lines).toHaveLength(meta.total + 1);
      // Formula-like text is made safe for spreadsheets.
      expect(text).toContain(
        `${code('formula')},ផលិតផល formula,"'=HYPERLINK(""http://x"")",ប្រភេទ ${run},`,
      );
      expect(text).toContain(',1.00,3.50,true,,,,\r\n');
    });

    it('applies the search and isActive filters', async () => {
      const response = await exportFile({
        format: 'csv',
        categoryId,
        search: 'ក្រូច',
        isActive: 'true',
      }).expect(200);
      const lines = (response.body as Buffer)
        .toString('utf8')
        .trim()
        .split('\r\n');
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain(code('juice'));
    });

    it('exports Excel', async () => {
      const response = await exportFile({ format: 'xlsx', categoryId }).expect(
        200,
      );
      expect(response.headers['content-type']).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(response.headers['content-disposition']).toMatch(/\.xlsx"$/);
      const body = response.body as Buffer;
      expect(body.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');
      expect(Number(response.headers['content-length'])).toBe(body.length);
    });
  });
});
