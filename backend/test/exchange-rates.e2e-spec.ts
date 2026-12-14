import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

/** A Frankfurter-style answer for USD→KHR on one day. */
const nbcAnswer = (rate: number | string, date = '2026-12-11') =>
  new Response(JSON.stringify([{ date, base: 'USD', quote: 'KHR', rate }]), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

// The real fetch is stubbed: the test never calls Frankfurter (NBC_RATE_SYNC=false also stops the schedule).
describe('Exchange rate from NBC (e2e)', () => {
  let app: INestApplication<App>;
  let admin: string;
  let cashier: string;
  let before: { rate: string };
  const run = Date.now();
  const http = () => request(app.getHttpServer());
  const sync = (cookie = admin) =>
    http().post('/api/exchange-rates/sync-nbc').set('Cookie', cookie);
  const current = async () =>
    (
      await http()
        .get('/api/exchange-rates/current')
        .set('Cookie', admin)
        .expect(200)
    ).body as { rate: string; source: string; sourceRate: string | null };
  const fetchSpy = vi.spyOn(globalThis, 'fetch');

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    admin = cookieHeader(
      (
        await http()
          .post('/api/auth/login')
          .send({
            username: process.env.ADMIN_USERNAME,
            password: process.env.ADMIN_PASSWORD,
          })
          .expect(200)
      ).headers['set-cookie'],
    );
    const username = `e2e_rate_cashier_${run}`;
    await http()
      .post('/api/users')
      .set('Cookie', admin)
      .send({
        username,
        fullName: 'Rate cashier',
        password: 'Cashier123!',
        role: 'CASHIER',
      })
      .expect(201);
    cashier = cookieHeader(
      (
        await http()
          .post('/api/auth/login')
          .send({ username, password: 'Cashier123!' })
          .expect(200)
      ).headers['set-cookie'],
    );
    before = await current();
  });

  afterAll(async () => {
    fetchSpy.mockRestore();
    // Rates are append-only: put the rate other suites expect back as the current one.
    await http()
      .post('/api/exchange-rates')
      .set('Cookie', admin)
      .send({ rate: before.rate })
      .expect(201);
    expect((await current()).rate).toBe(before.rate);
    await app.close();
  });

  it('only an admin can update the rate from NBC', async () => {
    await sync(cashier).expect(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses the NBC rate exactly, as an NBC rate, and saves it once', async () => {
    const nbc = before.rate === '4073.5000' ? '4072.5' : '4073.5';
    fetchSpy.mockResolvedValueOnce(nbcAnswer(Number(nbc)));
    const { body } = await sync().expect(200);
    expect(body).toMatchObject({
      status: 'saved',
      nbcDate: '2026-12-11',
      current: { rate: `${nbc}000`, source: 'NBC', sourceRate: `${nbc}000` },
    });
    expect(fetchSpy.mock.calls[0]![0]).toContain('providers=nbc');
    // The cashier's checkout reads the same rate.
    const forCashier = await http()
      .get('/api/exchange-rates/current')
      .set('Cookie', cashier)
      .expect(200);
    expect(forCashier.body.rate).toBe(`${nbc}000`);

    fetchSpy.mockResolvedValueOnce(nbcAnswer(Number(nbc)));
    expect((await sync().expect(200)).body.status).toBe('unchanged');
  });

  it('keeps a rate set by hand until NBC publishes a new figure', async () => {
    const lastNbc = (await current()).sourceRate as string; // from the test above
    const manual = await http()
      .post('/api/exchange-rates')
      .set('Cookie', admin)
      .send({ rate: '4071' })
      .expect(201);
    expect(manual.body).toMatchObject({ rate: '4071.0000', source: 'MANUAL' });
    await http().post('/api/exchange-rates').set('Cookie', cashier).send({ rate: '4000' }).expect(403);

    // NBC still answers its older figure: the hand-set rate stays.
    fetchSpy.mockResolvedValueOnce(nbcAnswer(Number(lastNbc)));
    expect((await sync().expect(200)).body).toMatchObject({
      status: 'unchanged',
      current: { rate: '4071.0000', source: 'MANUAL' },
    });
    // NBC publishes a new figure: it replaces the hand-set rate.
    fetchSpy.mockResolvedValueOnce(nbcAnswer(4070));
    expect((await sync().expect(200)).body).toMatchObject({
      status: 'saved',
      current: { rate: '4070.0000', source: 'NBC' },
    });
  });

  it('keeps the current rate when NBC is down or answers nonsense (502)', async () => {
    const kept = await current();
    fetchSpy.mockResolvedValueOnce(new Response('down', { status: 503 }));
    expect((await sync().expect(502)).body.message).toContain('HTTP 503');
    fetchSpy.mockResolvedValueOnce(nbcAnswer(41));
    await sync().expect(502);
    fetchSpy.mockRejectedValueOnce(new Error('network unreachable'));
    await sync().expect(502);
    expect(await current()).toEqual(kept);
  });
});
