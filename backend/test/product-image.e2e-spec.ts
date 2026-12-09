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

/** A solid-colour test image of the given size and format. */
const image = (
  width: number,
  height: number,
  format: 'png' | 'jpeg' | 'webp' | 'gif',
): Promise<Buffer> =>
  sharp({
    create: { width, height, channels: 3, background: '#2f7d4f' },
  })
    .toFormat(format)
    .toBuffer();

/** GET a public URL without credentials, as a browser would. */
async function fetchPublic(url: string) {
  const response = await fetch(url);
  const body = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    type: response.headers.get('content-type'),
    body,
  };
}

interface ProductBody {
  id: string;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  imageKey?: unknown;
}

// Requires the migrated + seeded database and MinIO with the bucket (npm run db:up).
describe('Product images (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let adminCookie: string;
  let cashierCookie: string;
  let productId: string;
  const run = Date.now();
  const publicUrl = process.env.S3_PUBLIC_URL!.replace(/\/+$/, '');

  const http = () => request(app.getHttpServer());
  const upload = (
    id: string,
    file: Buffer,
    contentType: string,
    cookie = adminCookie,
  ) =>
    http()
      .post(`/api/products/${id}/image`)
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'photo', contentType });
  const imageKey = async (id: string): Promise<string | null> => {
    const [row] = (await db.query(
      `SELECT image_key FROM products WHERE id = $1`,
      [id],
    )) as Array<{ image_key: string | null }>;
    return row!.image_key;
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
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    adminCookie = cookieHeader(login.headers['set-cookie']);

    const username = `e2e_image_cashier_${run}`;
    await http()
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        username,
        fullName: 'Image Cashier',
        password: 'Cashier123!',
        role: 'CASHIER',
      })
      .expect(201);
    const cashierLogin = await http()
      .post('/api/auth/login')
      .send({ username, password: 'Cashier123!' })
      .expect(200);
    cashierCookie = cookieHeader(cashierLogin.headers['set-cookie']);

    const [row] = (await db.query(
      `INSERT INTO products (code, name_km, name_en, category_id, unit_id, buy_price, sell_price)
       VALUES ($1, 'រូបភាព', 'Image product', (SELECT min(id) FROM categories), (SELECT min(id) FROM units), '1.00', '2.00')
       RETURNING id`,
      [`E2E-IMG-${run}`],
    )) as Array<{ id: string }>;
    productId = row!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('access', () => {
    it('needs a login', async () => {
      await http().post(`/api/products/${productId}/image`).expect(401);
      await http().delete(`/api/products/${productId}/image`).expect(401);
    });

    it('is ADMIN only', async () => {
      await upload(
        productId,
        await image(10, 10, 'png'),
        'image/png',
        cashierCookie,
      ).expect(403);
      await http()
        .delete(`/api/products/${productId}/image`)
        .set('Cookie', cashierCookie)
        .expect(403);
      expect(await imageKey(productId)).toBeNull();
    });
  });

  describe('rejected uploads change nothing', () => {
    it('rejects a type that is not JPEG, PNG or WebP (415)', async () => {
      const res = await upload(
        productId,
        await image(10, 10, 'gif'),
        'image/gif',
      ).expect(415);
      expect(res.body).toMatchObject({
        statusCode: 415,
        path: `/api/products/${productId}/image`,
      });
    });

    it('rejects a file whose content is not an image, whatever its declared type (415)', async () => {
      await upload(
        productId,
        Buffer.from('not really a png'),
        'image/png',
      ).expect(415);
    });

    it('rejects a file over 2 MB (413)', async () => {
      const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1, 1);
      const res = await upload(productId, tooBig, 'image/png').expect(413);
      expect(res.body.statusCode).toBe(413);
    });

    it('needs a file (400)', async () => {
      await http()
        .post(`/api/products/${productId}/image`)
        .set('Cookie', adminCookie)
        .field('note', 'no file')
        .expect(400);
    });

    it('returns 404 for an unknown product', async () => {
      await upload('999999999', await image(10, 10, 'png'), 'image/png').expect(
        404,
      );
    });

    afterAll(async () => {
      expect(await imageKey(productId)).toBeNull();
    });
  });

  describe('upload, replace and remove', () => {
    let firstUrls: { imageUrl: string; thumbnailUrl: string };

    it('converts to WebP, stores a 1024px image and a 256px thumbnail, and returns public URLs', async () => {
      const res = await upload(
        productId,
        await image(2000, 1500, 'png'),
        'image/png',
      ).expect(200);
      const body = res.body as ProductBody;

      expect(body.id).toBe(productId);
      expect(body).not.toHaveProperty('imageKey');
      const key = await imageKey(productId);
      expect(key).toMatch(
        new RegExp(`^products/${productId}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(body.imageUrl).toBe(`${publicUrl}/${key}`);
      expect(body.thumbnailUrl).toBe(
        `${publicUrl}/${key!.replace('.webp', '-thumb.webp')}`,
      );

      const main = await fetchPublic(body.imageUrl!);
      expect(main).toMatchObject({ status: 200, type: 'image/webp' });
      expect(await sharp(main.body).metadata()).toMatchObject({
        format: 'webp',
        width: 1024,
        height: 768,
      });
      const thumb = await fetchPublic(body.thumbnailUrl!);
      expect(await sharp(thumb.body).metadata()).toMatchObject({
        width: 256,
        height: 192,
      });

      firstUrls = {
        imageUrl: body.imageUrl!,
        thumbnailUrl: body.thumbnailUrl!,
      };
    });

    it('writes an audit row', async () => {
      const rows = (await db.query(
        `SELECT action, before, after FROM audit_log
         WHERE entity = 'product' AND entity_id = $1 ORDER BY id`,
        [productId],
      )) as Array<{
        action: string;
        before: unknown;
        after: { imageKey: string };
      }>;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        action: 'SET_IMAGE',
        before: { imageKey: null },
      });
      expect(rows[0]!.after.imageKey).toBe(await imageKey(productId));
    });

    it('never enlarges a small image', async () => {
      const res = await upload(
        productId,
        await image(100, 50, 'webp'),
        'image/webp',
      ).expect(200);
      const main = await fetchPublic((res.body as ProductBody).imageUrl!);
      expect(await sharp(main.body).metadata()).toMatchObject({
        width: 100,
        height: 50,
      });
    });

    it('replacing the image deletes the old files', async () => {
      const res = await upload(
        productId,
        await image(300, 300, 'jpeg'),
        'image/jpeg',
      ).expect(200);
      const body = res.body as ProductBody;
      expect(body.imageUrl).not.toBe(firstUrls.imageUrl);

      expect((await fetchPublic(firstUrls.imageUrl)).status).toBe(404);
      expect((await fetchPublic(firstUrls.thumbnailUrl)).status).toBe(404);
      expect((await fetchPublic(body.imageUrl!)).status).toBe(200);
    });

    it('GET /stock includes the image URLs on its products', async () => {
      const [location] = (await db.query(
        `SELECT id FROM locations WHERE code = 'WH_A'`,
      )) as Array<{ id: string }>;
      await http()
        .post('/api/stock/in')
        .set('Cookie', adminCookie)
        .send({
          type: 'ADJUSTMENT',
          locationId: location!.id,
          reason: 'Image e2e',
          lines: [{ productId, quantity: '1' }],
        })
        .expect(201);

      const res = await http()
        .get(`/api/stock?search=E2E-IMG-${run}`)
        .set('Cookie', adminCookie)
        .expect(200);
      const product = (res.body as { items: Array<{ product: ProductBody }> })
        .items[0]!.product;
      expect(product.imageUrl).toBe(
        `${publicUrl}/${await imageKey(productId)}`,
      );
      expect(product.thumbnailUrl).toMatch(/-thumb\.webp$/);
      expect(product).not.toHaveProperty('imageKey');
    });

    it('DELETE clears image_key and deletes the files', async () => {
      const before = await imageKey(productId);
      const res = await http()
        .delete(`/api/products/${productId}/image`)
        .set('Cookie', adminCookie)
        .expect(200);

      expect(res.body).toMatchObject({
        id: productId,
        imageUrl: null,
        thumbnailUrl: null,
      });
      expect(await imageKey(productId)).toBeNull();
      expect((await fetchPublic(`${publicUrl}/${before}`)).status).toBe(404);
      expect(
        (
          await fetchPublic(
            `${publicUrl}/${before!.replace('.webp', '-thumb.webp')}`,
          )
        ).status,
      ).toBe(404);
    });

    it('DELETE on a product without an image is a no-op', async () => {
      await http()
        .delete(`/api/products/${productId}/image`)
        .set('Cookie', adminCookie)
        .expect(200)
        .expect(({ body }) =>
          expect((body as ProductBody).imageUrl).toBeNull(),
        );
    });
  });

  it('deleting a product removes its image files from storage', async () => {
    const [row] = (await db.query(
      `INSERT INTO products (code, name_km, category_id, unit_id, buy_price, sell_price)
       VALUES ($1, 'លុប', (SELECT min(id) FROM categories), (SELECT min(id) FROM units), '1.00', '2.00')
       RETURNING id`,
      [`E2E-IMG-DEL-${run}`],
    )) as Array<{ id: string }>;
    const { body } = (await upload(row!.id, await image(400, 400, 'png'), 'image/png').expect(
      200,
    )) as { body: ProductBody };
    expect((await fetchPublic(body.imageUrl!)).status).toBe(200);

    await http().delete(`/api/products/${row!.id}`).set('Cookie', adminCookie).expect(204);

    expect((await fetchPublic(body.imageUrl!)).status).toBe(404);
    expect((await fetchPublic(body.thumbnailUrl!)).status).toBe(404);
  });
});
