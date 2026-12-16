import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

describe('Manual exchange rates (e2e)', () => {
  let app: INestApplication<App>;
  let admin: string;
  let cashier: string;
  let before: { rate: string };
  const run = Date.now();
  const http = () => request(app.getHttpServer());
  const current = async () =>
    (
      await http()
        .get('/api/exchange-rates/current')
        .set('Cookie', admin)
        .expect(200)
    ).body as { rate: string; source: string; sourceRate: string | null };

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
    // Rates are append-only: put the rate other suites expect back as the current one.
    await http()
      .post('/api/exchange-rates')
      .set('Cookie', admin)
      .send({ rate: before.rate })
      .expect(201);
    expect((await current()).rate).toBe(before.rate);
    await app.close();
  });

  it('lets a cashier save a manual rate for checkout', async () => {
    const saved = await http()
      .post('/api/exchange-rates')
      .set('Cookie', cashier)
      .send({ rate: '4071.25' })
      .expect(201);
    expect(saved.body).toMatchObject({ rate: '4071.2500', source: 'MANUAL' });
    expect((await current()).rate).toBe('4071.2500');

    const forCashier = await http()
      .get('/api/exchange-rates/current')
      .set('Cookie', cashier)
      .expect(200);
    expect(forCashier.body).toMatchObject({
      rate: '4071.2500',
      source: 'MANUAL',
      sourceRate: null,
    });
  });

  it('rejects invalid manual input and preserves the current rate', async () => {
    const kept = await current();
    await http()
      .post('/api/exchange-rates')
      .set('Cookie', cashier)
      .send({ rate: '0' })
      .expect(400);
    expect(await current()).toEqual(kept);
  });

  it('keeps dated entries and history admin-only', async () => {
    await http()
      .post('/api/exchange-rates')
      .set('Cookie', cashier)
      .send({ rate: '4000', effectiveFrom: '2026-12-01T00:00:00.000Z' })
      .expect(403);
    await http().get('/api/exchange-rates').set('Cookie', cashier).expect(403);
  });

  it('has no external sync endpoint', async () => {
    await http()
      .post('/api/exchange-rates/sync-nbc')
      .set('Cookie', admin)
      .expect(404);
  });
});
