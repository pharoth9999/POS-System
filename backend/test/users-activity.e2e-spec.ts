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

interface Entry {
  action: string;
  entity: string;
  entityId: string | null;
  actor: { id: string; username: string; fullName: string } | null;
  target: { code: string | null; name: string | null } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

// Requires the migrated + seeded database (see backend/db/README.md).
describe('User activity (e2e)', () => {
  let app: INestApplication<App>;
  let adminCookie: string;
  let adminId: string;
  let userId: string;
  const run = Date.now();
  const username = `e2e_activity_${run}`;

  const http = () => request(app.getHttpServer());
  const asAdmin = {
    get: (url: string) => http().get(url).set('Cookie', adminCookie),
    post: (url: string) => http().post(url).set('Cookie', adminCookie),
    patch: (url: string) => http().patch(url).set('Cookie', adminCookie),
  };
  const activity = async (id: string, params = '') =>
    (
      await asAdmin
        .get(`/api/users/${id}/activity?limit=100${params}`)
        .expect(200)
    ).body as { items: Entry[]; meta: { total: number } };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();

    const login = await http()
      .post('/api/auth/login')
      .send({
        username: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      })
      .expect(200);
    adminCookie = cookieHeader(login.headers['set-cookie']);
    const { body: me } = await asAdmin.get('/api/auth/me').expect(200);
    adminId = me.id as string;

    // The admin creates a cashier, renames them and resets their password; the cashier signs in.
    const { body: created } = await asAdmin
      .post('/api/users')
      .send({
        username,
        fullName: 'Activity Cashier',
        password: 'Cashier123!',
        role: 'CASHIER',
      })
      .expect(201);
    userId = created.id as string;
    await asAdmin
      .patch(`/api/users/${userId}`)
      .send({ fullName: 'Activity Cashier 2' })
      .expect(200);
    await asAdmin
      .post(`/api/users/${userId}/reset-password`)
      .send({ newPassword: 'Cashier456!' })
      .expect((res) => expect([200, 201, 204]).toContain(res.status));
    await http()
      .post('/api/auth/login')
      .send({ username, password: 'Cashier456!' })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('on: what was done to the account, newest first, with who did it and a readable target', async () => {
    const { items } = await activity(userId, '&direction=on');

    expect(items.map((entry) => entry.action)).toEqual([
      'RESET_PASSWORD',
      'UPDATE',
      'CREATE',
    ]);
    for (const entry of items) {
      expect(entry.entity).toBe('user');
      expect(entry.actor).toMatchObject({ id: adminId });
      expect(entry.target).toMatchObject({
        code: username,
        name: 'Activity Cashier 2',
      });
    }
    const [reset, update] = items;
    expect(update!.before).toMatchObject({ fullName: 'Activity Cashier' });
    expect(update!.after).toMatchObject({ fullName: 'Activity Cashier 2' });
    // The reset flag stays; nothing secret is ever returned.
    expect(reset!.after).toEqual({ passwordReset: true });
    expect(JSON.stringify(items)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('by (the default): what the user did, e.g. signing in, filtered by area', async () => {
    const { items } = await activity(userId);
    expect(items.map((entry) => entry.action)).toEqual(['LOGIN']);
    expect(items[0]).toMatchObject({
      entity: 'auth',
      actor: { id: userId, username },
    });

    const { items: signIns } = await activity(userId, '&area=signIn');
    expect(signIns).toHaveLength(1);
    const { items: none } = await activity(userId, '&area=products');
    expect(none).toEqual([]);
  });

  it("lists the admin's own changes to other records, e.g. creating this user", async () => {
    const { items } = await activity(adminId, '&area=users');
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'CREATE',
          entity: 'user',
          entityId: userId,
          target: expect.objectContaining({ code: username }),
        }),
      ]),
    );
  });

  it('filters by time and pages the results', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    expect(
      (await activity(userId, `&direction=on&from=${future}`)).items,
    ).toEqual([]);

    const { body } = await asAdmin
      .get(`/api/users/${userId}/activity?direction=on&page=2&limit=2`)
      .expect(200);
    expect(body.meta).toMatchObject({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(body.items.map((entry: Entry) => entry.action)).toEqual(['CREATE']);
  });

  it('rejects bad input, unknown users, and cashiers', async () => {
    await asAdmin
      .get(`/api/users/${userId}/activity?direction=sideways`)
      .expect(400);
    await asAdmin
      .get(`/api/users/${userId}/activity?area=everything`)
      .expect(400);
    await asAdmin
      .get(`/api/users/${userId}/activity?from=yesterday`)
      .expect(400);
    await asAdmin.get('/api/users/abc/activity').expect(400);
    await asAdmin.get('/api/users/999999999/activity').expect(404);

    const login = await http()
      .post('/api/auth/login')
      .send({ username, password: 'Cashier456!' })
      .expect(200);
    await http()
      .get(`/api/users/${userId}/activity`)
      .set('Cookie', cookieHeader(login.headers['set-cookie']))
      .expect(403);
  });
});
