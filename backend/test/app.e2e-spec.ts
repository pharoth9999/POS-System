import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

// Requires the migrated + seeded database: npm run db:up && npm run migration:run && npm run seed.
// The admin/CASHIER access test creates one disposable CASHIER user.
describe('App (e2e)', () => {
  let app: INestApplication<App>;
  let userId: string;
  let adminId: string;
  let adminCookie: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    // Same HTTP setup as main.ts: prefix, CORS, validation, error filter, serializer.
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD })
      .expect(200);
    expect(login.body).toMatchObject({ username: process.env.ADMIN_USERNAME, role: 'ADMIN' });
    adminId = login.body.id as string;
    adminCookie = cookieHeader(login.headers['set-cookie']);

    const { body } = await request(app.getHttpServer())
      .get('/api/users?limit=1')
      .set('Cookie', adminCookie);
    const first = (body as { items?: Array<{ id: string }> }).items?.[0];
    if (!first) throw new Error('No users found; run npm run seed');
    userId = first.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /api/health answers', () => {
    return http().get('/api/health').expect(200);
  });

  it('sends helmet security headers and hides X-Powered-By', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('requires auth for protected routes and returns no password hash', async () => {
    await http().get('/api/users?page=1&limit=5').expect(401);
    const res = await http().get('/api/users?page=1&limit=5').set('Cookie', adminCookie).expect(200);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 5 });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('does not return password hashes from create or update responses', async () => {
    const created = await http()
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({ username: `e2e_response_${Date.now()}`, fullName: 'Response Check', password: 'Cashier123!' })
      .expect(201);
    expect(JSON.stringify(created.body)).not.toMatch(/password(?:Hash|_hash)/i);

    const updated = await http()
      .post(`/api/users/${created.body.id}/reset-password`)
      .set('Cookie', adminCookie)
      .send({ newPassword: 'Updated123!' })
      .expect(201);
    expect(JSON.stringify(updated.body)).not.toMatch(/password(?:Hash|_hash)/i);
  });

  it('does not expose password hashes in error responses', async () => {
    const invalidLogin = await http()
      .post('/api/auth/login')
      .send({ username: 'unknown-user', password: 'WrongPassword123!' })
      .expect(401);
    expect(JSON.stringify(invalidLogin.body)).not.toMatch(/password(?:Hash|_hash)/i);

    const invalidUpdate = await http()
      .patch(`/api/users/${userId}`)
      .set('Cookie', adminCookie)
      .send({ fullName: null })
      .expect(400);
    expect(JSON.stringify(invalidUpdate.body)).not.toMatch(/password(?:Hash|_hash)/i);
  });

  it('denies CASHIER access to admin user management', async () => {
    const created = await http()
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({ username: `e2e_cashier_${Date.now()}`, fullName: 'E2E Cashier', password: 'Cashier123!' })
      .expect(201);
    expect(JSON.stringify(created.body)).not.toMatch(/password(?:Hash|_hash)/i);
    const login = await http()
      .post('/api/auth/login')
      .send({ username: created.body.username, password: 'Cashier123!' })
      .expect(200);
    const cashierCookie = cookieHeader(login.headers['set-cookie']);
    await http().get('/api/users').set('Cookie', cashierCookie).expect(403);
  });

  describe.each(['categories', 'units'])('%s catalog', (collection) => {
    const path = `/api/${collection}`;
    const suffix = `${Date.now()}-${collection}`;
    const payload = {
      nameKm: `សាកល្បង-${suffix}`,
      nameEn: `Test-${suffix}`,
      ...(collection === 'units' ? { abbreviation: 'ea' } : {}),
    };

    it('requires a session and limits all writes to admins', async () => {
      await http().get(path).expect(401);
      const username = `cashier_${suffix}`;
      const password = 'Cashier123!';
      await http().post('/api/users').set('Cookie', adminCookie)
        .send({ username, fullName: 'Catalog Cashier', password }).expect(201);
      const login = await http().post('/api/auth/login').send({ username, password }).expect(200);
      const cookie = cookieHeader(login.headers['set-cookie']);
      await http().get(path).set('Cookie', cookie).expect(200);
      await http().post(path).set('Cookie', cookie).send(payload).expect(403);
      await http().patch(`${path}/1`).set('Cookie', cookie).send(payload).expect(403);
      await http().patch(`${path}/1/active`).set('Cookie', cookie).send({ isActive: false }).expect(403);
      await http().delete(`${path}/1`).set('Cookie', cookie).expect(403);
    });

    it('creates, renames and deactivates while keeping both names unique', async () => {
      const create = (body: object) => http().post(path).set('Cookie', adminCookie).send(body);
      const res = await create(payload).expect(201);
      expect(res.body).toMatchObject({ ...payload, isActive: true });
      if (collection === 'categories') expect(res.body).toMatchObject({
        createdAt: expect.any(String), updatedAt: expect.any(String),
      });
      const entry = `${path}/${res.body.id}`;
      const patch = (url: string, body: object) => http().patch(url).set('Cookie', adminCookie).send(body);
      const other = await create({ ...payload, nameKm: payload.nameKm + '2', nameEn: payload.nameEn + '2' }).expect(201);
      await patch(entry, {}).expect(400);
      await patch(entry, { nameEn: other.body.nameEn }).expect(409);
      const renamed = payload.nameEn + '-new';
      await patch(entry, { nameEn: renamed }).expect(200);
      await patch(entry + '/active', { isActive: 'false' }).expect(400);
      await patch(entry + '/active', { isActive: false }).expect(200);
      await create({ ...payload, nameEn: 'unused-' + suffix }).expect(409);
      if (collection === 'units') {
        const plain = await create({ nameKm: `គ្មានអក្សរកាត់-${suffix}` }).expect(201);
        expect(plain.body.abbreviation).toBeNull();
      }
      await create({ ...payload, nameKm: 'unused-' + suffix, nameEn: renamed }).expect(409);
      const list = await http().get(path).query({ search: renamed }).set('Cookie', adminCookie).expect(200);
      expect(list.body.items).toMatchObject([{ id: res.body.id, nameEn: renamed, isActive: false }]);
      const byStatus = (isActive: string) =>
        http().get(path).query({ search: renamed, isActive }).set('Cookie', adminCookie);
      expect((await byStatus('false').expect(200)).body.items).toHaveLength(1);
      expect((await byStatus('true').expect(200)).body.items).toHaveLength(0);
      await byStatus('yes').expect(400);
      await patch(entry + '/active', { isActive: true }).expect(200);

      // In use by a product: 409, and it stays. Unused: deleted (204), then gone (404).
      const otherCatalog = collection === 'categories' ? 'units' : 'categories';
      const otherId = (
        await http().get(`/api/${otherCatalog}`).query({ isActive: 'true', limit: 1 }).set('Cookie', adminCookie).expect(200)
      ).body.items[0].id as string;
      await http().post('/api/products').set('Cookie', adminCookie).send({
        code: `DEL-${suffix}`, nameKm: `លុប ${suffix}`, buyPrice: '1.00', sellPrice: '2.00',
        categoryId: collection === 'categories' ? res.body.id : otherId,
        unitId: collection === 'units' ? res.body.id : otherId,
      }).expect(201);
      const label = collection === 'categories' ? 'category' : 'unit';
      const inUse = await http().delete(entry).set('Cookie', adminCookie).expect(409);
      expect(inUse.body.message).toBe(`This ${label} is used by 1 product. Deactivate it instead.`);

      // The list tells the client up front: productCount 1 (Delete blocked) and 0 (Delete allowed).
      const counts = await http().get(path).query({ search: suffix, limit: 100 }).set('Cookie', adminCookie).expect(200);
      const countOf = (id: string) =>
        (counts.body.items as Array<{ id: string; productCount: number }>).find((item) => item.id === id)?.productCount;
      expect(countOf(res.body.id)).toBe(1);
      expect(countOf(other.body.id)).toBe(0);

      await http().delete(`${path}/${other.body.id}`).set('Cookie', adminCookie).expect(204);
      await http().delete(`${path}/${other.body.id}`).set('Cookie', adminCookie).expect(404);
      await http().delete(`${path}/abc`).set('Cookie', adminCookie).expect(400);
    });
  });

  it('rejects duplicate usernames', async () => {
    const username = `e2e_duplicate_${Date.now()}`;
    const payload = { username, fullName: 'Duplicate Check', password: 'Cashier123!' };
    await http().post('/api/users').set('Cookie', adminCookie).send(payload).expect(201);
    await http().post('/api/users').set('Cookie', adminCookie).send(payload).expect(409);
  });

  it('blocks an admin from deactivating their own account', async () => {
    await http()
      .patch(`/api/users/${adminId}/active`)
      .set('Cookie', adminCookie)
      .send({ isActive: false })
      .expect(400);
  });

  // A wrong old password is a 400, not a 401: the frontend treats any 401 as an
  // expired session and logs the user out, which a typo in this form must not do.
  it('requires the old password to change a password', async () => {
    const response = await http()
      .patch('/api/auth/password')
      .set('Cookie', adminCookie)
      .send({ oldPassword: 'not-the-current-password', newPassword: 'NewPassword123!' })
      .expect(400);
    expect(JSON.stringify(response.body)).toContain('Current password is incorrect');
  });

  it('answers unknown routes with the standard error shape', async () => {
    const res = await http().get('/api/nope').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, path: '/api/nope' });
  });

  it('PATCH /api/users/:id rejects null editable fields with 400, not 500', async () => {
    for (const field of ['fullName', 'role']) {
      const res = await http()
        .patch(`/api/users/${userId}`)
        .set('Cookie', adminCookie)
        .send({ [field]: null })
        .expect(400);
      expect(JSON.stringify(res.body.message)).toContain(field);
    }
    await http()
      .patch(`/api/users/${userId}/active`)
      .set('Cookie', adminCookie)
      .send({ isActive: null })
      .expect(400);
  });

  describe('CORS', () => {
    it('allows a configured origin', async () => {
      const res = await http()
        .options('/api/users')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET')
        .expect(204);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    });

    it('lets the browser read a download file name', async () => {
      const res = await http()
        .get('/api/health')
        .set('Origin', 'http://localhost:5173');
      expect(res.headers['access-control-expose-headers']).toBe('Content-Disposition');
    });

    it('does not allow other origins', async () => {
      const res = await http()
        .options('/api/users')
        .set('Origin', 'https://evil.example.com')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
