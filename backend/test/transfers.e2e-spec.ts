import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

const cookieHeader = (setCookie: string | string[] | undefined): string =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [])
    .map((cookie) => cookie.split(';')[0]!)
    .join('; ');

interface LineBody {
  id: string;
  productId: string;
  qtyRequested: string | null;
  qtySent: string | null;
  qtyReceived: string | null;
  qtyShort: string | null;
  reason: string | null;
  receiveNote: string | null;
  resolution: string | null;
  product: {
    code: string;
    unit?: { nameKm: string; abbreviation: string | null };
  };
}
interface TransferBody {
  id: string;
  status: string;
  sentAt: string | null;
  cancelledAt: string | null;
  fromLocation: { code: string };
  toLocation: { code: string };
  lines: LineBody[];
  createdByUser: { username: string; passwordHash?: unknown };
}

type Code = 'WH_A' | 'WH_B' | 'SHOP_C' | 'IN_TRANSIT';

// Requires the migrated + seeded database (npm run db:up, migration:run, seed).
describe('Transfers (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: string;
  let cashier: string;
  const loc = {} as Record<Code, string>;
  let p1: string;
  let p2: string;
  const run = Date.now();

  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}, cookie = admin) =>
    http().post(`/api/transfers${path}`).set('Cookie', cookie).send(body);
  const lines = (...pairs: Array<[string, string]>) =>
    pairs.map(([productId, quantity]) => ({ productId, quantity }));
  const req = (from: Code, to: Code, ...pairs: Array<[string, string]>) => ({
    fromLocationId: loc[from],
    toLocationId: loc[to],
    lines: lines(...pairs),
  });
  const qty = async (code: Code, productId: string): Promise<string> => {
    const [row] = (await db.query(
      `SELECT quantity FROM stock_levels WHERE location_id = $1 AND product_id = $2`,
      [loc[code], productId],
    )) as Array<{ quantity: string }>;
    return row?.quantity ?? '0';
  };
  const stockRow = async (code: Code, productId: string) => {
    const { body } = (await http()
      .get('/api/stock')
      .query({ location_id: loc[code], search: `TRF-${run}` })
      .set('Cookie', admin)
      .expect(200)) as {
      body: {
        items: Array<{
          productId: string;
          quantity: string;
          held: string;
          available: string;
        }>;
      };
    };
    return body.items.find((item) => item.productId === productId);
  };
  /**
   * A request made before 2026-12-11, still waiting as REQUESTED (new requests ship at once,
   * so the API can't make one any more). Inserted directly; nothing moves, the amounts are held.
   */
  const legacyRequest = async (
    from: Code,
    to: Code,
    ...pairs: Array<[string, string]>
  ): Promise<string> => {
    const [transfer] = (await db.query(
      `INSERT INTO transfers (from_location_id, to_location_id, status, created_by)
       VALUES ($1, $2, 'REQUESTED', (SELECT id FROM users WHERE username = $3))
       RETURNING id`,
      [loc[from], loc[to], process.env.ADMIN_USERNAME],
    )) as Array<{ id: string }>;
    for (const [productId, quantity] of pairs)
      await db.query(
        `INSERT INTO transfer_lines (transfer_id, product_id, qty_requested) VALUES ($1, $2, $3)`,
        [transfer!.id, productId, quantity],
      );
    return transfer!.id;
  };
  /**
   * Turns a short line back into one written before 2026-12-11, still waiting in IN_TRANSIT for an
   * admin: puts the shortage back in transit (with its movement, so the ledger stays consistent).
   */
  const legacyPending = async (
    lineId: string,
    productId: string,
    short: string,
  ) => {
    await db.query(
      `INSERT INTO stock_movements (product_id, location_id, qty_change, type, ref_type)
       VALUES ($1, $2, $3, 'TRANSFER_RETURN', 'transfer')`,
      [productId, loc.IN_TRANSIT, short],
    );
    await db.query(
      `UPDATE stock_levels SET quantity = quantity + $3 WHERE product_id = $1 AND location_id = $2`,
      [productId, loc.IN_TRANSIT, short],
    );
    await db.query(
      `UPDATE transfer_lines SET resolution = 'PENDING', resolved_by = NULL, resolved_at = NULL WHERE id = $1`,
      [lineId],
    );
  };
  /** Every location's balance equals the sum of its movements (the ledger rule). */
  const expectLedgerConsistent = async (productId: string) => {
    const rows = (await db.query(
      `SELECT l.location_id, l.quantity, COALESCE(SUM(m.qty_change), 0) AS moved
       FROM stock_levels l
       LEFT JOIN stock_movements m ON m.location_id = l.location_id AND m.product_id = l.product_id
       WHERE l.product_id = $1
       GROUP BY l.location_id, l.quantity`,
      [productId],
    )) as Array<{ quantity: string; moved: string }>;
    for (const row of rows)
      expect(Number(row.moved)).toBe(Number(row.quantity));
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
    admin = cookieHeader(login.headers['set-cookie']);
    const username = `e2e_transfer_cashier_${run}`;
    await http()
      .post('/api/users')
      .set('Cookie', admin)
      .send({
        username,
        fullName: 'Shop C',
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

    for (const row of (await db.query(
      `SELECT id, code FROM locations`,
    )) as Array<{
      id: string;
      code: Code;
    }>)
      loc[row.code] = row.id;

    const product = async (name: string) => {
      const [row] = (await db.query(
        `INSERT INTO products (code, name_km, name_en, category_id, unit_id, buy_price, sell_price)
         VALUES ($1, $2, $3, (SELECT min(id) FROM categories), (SELECT min(id) FROM units), '1.00', '2.00')
         RETURNING id`,
        [`TRF-${run}-${name}`, `ផ្ទេរ ${name}`, `Transfer ${name}`],
      )) as Array<{ id: string }>;
      return row!.id;
    };
    p1 = await product('one');
    p2 = await product('two');
    // Opening stock at WH_A: 100 of p1, 50 of p2.
    await http()
      .post('/api/stock/in')
      .set('Cookie', admin)
      .send({
        type: 'ADJUSTMENT',
        locationId: loc.WH_A,
        reason: 'e2e opening stock',
        lines: lines([p1, '100'], [p2, '50']),
      })
      .expect(201);
  });

  afterAll(async () => {
    // These test messages must never reach the real group when the backend later runs with a token.
    await db.query(
      `DELETE FROM telegram_outbox WHERE kind = 'STOCK_TRANSFER'
       AND (payload->'lines' @> $1::jsonb OR payload->'lines' @> $2::jsonb)`,
      [
        JSON.stringify([{ productId: p1 }]),
        JSON.stringify([{ productId: p2 }]),
      ],
    );
    await app.close();
  });

  describe('access and routes', () => {
    it('needs a login', async () => {
      await http().get('/api/transfers').expect(401);
      await http().post('/api/transfers/requests').send({}).expect(401);
    });

    it('allows only WH_A → WH_B and WH_B → SHOP_C (400)', async () => {
      const { body } = await post(
        '/requests',
        req('WH_A', 'SHOP_C', [p1, '1']),
      ).expect(400);
      expect(body).toMatchObject({
        message:
          'Transfers go only WH_A → WH_B and WH_B → SHOP_C, not WH_A → SHOP_C',
      });
      await post('/requests', req('WH_B', 'WH_A', [p1, '1'])).expect(400);
      await post('/requests', req('WH_A', 'IN_TRANSIT', [p1, '1'])).expect(400);
    });

    it('lets a cashier act only on WH_B → SHOP_C, and never send', async () => {
      await post('/requests', req('WH_A', 'WH_B', [p1, '1']), cashier).expect(
        403,
      );
      await post('', req('WH_B', 'SHOP_C', [p1, '1']), cashier).expect(403);
      await http()
        .get('/api/transfers/shortages')
        .set('Cookie', cashier)
        .expect(403);
      await http().get('/api/transfers').set('Cookie', cashier).expect(200);
    });

    it('rejects a product listed twice and a JSON-number quantity (400)', async () => {
      await post('/requests', req('WH_A', 'WH_B', [p1, '1'], [p1, '2'])).expect(
        400,
      );
      await post('/requests', {
        ...req('WH_A', 'WH_B'),
        lines: [{ productId: p1, quantity: 1 }],
      }).expect(400);
    });
  });

  describe('request → receive (A → B)', () => {
    let transfer: TransferBody;

    it('ships a request at once: IN_TRANSIT, the stock leaves the sender', async () => {
      const transitBefore = await qty('IN_TRANSIT', p1);
      transfer = (
        await post(
          '/requests',
          req('WH_A', 'WH_B', [p1, '30'], [p2, '10']),
        ).expect(201)
      ).body as TransferBody;
      expect(transfer).toMatchObject({
        status: 'IN_TRANSIT',
        fromLocation: { code: 'WH_A' },
        toLocation: { code: 'WH_B' },
      });
      expect(transfer.sentAt).not.toBeNull();
      expect(transfer.createdByUser).not.toHaveProperty('passwordHash');
      expect(transfer.lines.map((l) => [l.qtyRequested, l.qtySent])).toEqual([
        ['30.000', '30.000'],
        ['10.000', '10.000'],
      ]);
      // Each line carries its product's unit, for "30 គ្រឿង" in the details.
      for (const line of transfer.lines)
        expect(line.product.unit).toMatchObject({ nameKm: expect.any(String) });
      expect(await qty('WH_A', p1)).toBe('70.000');
      expect(Number(await qty('IN_TRANSIT', p1)) - Number(transitBefore)).toBe(
        30,
      );
      expect(await stockRow('WH_A', p1)).toMatchObject({
        quantity: '70.000',
        held: '0.000',
        available: '70.000',
      });
      // There is no waiting step to send or cancel.
      await post(`/${transfer.id}/send`).expect(409);
      await post(`/${transfer.id}/cancel`).expect(409);
    });

    it('refuses to request or direct-send more than is available (409)', async () => {
      const over = await post(
        '/requests',
        req('WH_A', 'WH_B', [p1, '71']),
      ).expect(409);
      expect(over.body.message).toEqual([
        `WH_A has only 70.000 TRF-${run}-one available, 71 asked`,
      ]);
      await post('', req('WH_A', 'WH_B', [p1, '71'])).expect(409);
      expect(await qty('WH_A', p1)).toBe('70.000');
    });

    it('receives in full: IN_TRANSIT → WH_B, status RECEIVED', async () => {
      const transitBefore = await qty('IN_TRANSIT', p1);
      const { body } = (await post(`/${transfer.id}/receive`, {
        lines: [
          { productId: p1, qtyReceived: '30' },
          { productId: p2, qtyReceived: '10' },
        ],
      }).expect(200)) as { body: TransferBody };
      expect(body.status).toBe('RECEIVED');
      expect(
        body.lines.map((l) => [l.qtyReceived, l.qtyShort, l.resolution]),
      ).toEqual([
        ['30.000', '0.000', null],
        ['10.000', '0.000', null],
      ]);
      expect(await qty('WH_B', p1)).toBe('30.000');
      expect(await qty('WH_B', p2)).toBe('10.000');
      expect(Number(transitBefore) - Number(await qty('IN_TRANSIT', p1))).toBe(
        30,
      );
      await post(`/${transfer.id}/receive`, { lines: [] }).expect(400);
    });
  });

  describe('requests from before 2026-12-11 (still REQUESTED)', () => {
    it('holds their stock: nothing else may take it', async () => {
      const id = await legacyRequest('WH_A', 'WH_B', [p1, '20']);
      expect(await stockRow('WH_A', p1)).toMatchObject({
        quantity: '70.000',
        held: '20.000',
        available: '50.000',
      });
      await post('/requests', req('WH_A', 'WH_B', [p1, '51'])).expect(409);
      const out = await http()
        .post('/api/stock/out')
        .set('Cookie', admin)
        .send({
          locationId: loc.WH_A,
          reason: 'DAMAGED',
          lines: lines([p1, '51']),
        })
        .expect(409);
      expect(out.body.message).toContain('20.000 held for transfer requests');

      // Cancel releases the hold without moving stock; only while REQUESTED.
      const cancelled = (await post(`/${id}/cancel`).expect(200))
        .body as TransferBody;
      expect(cancelled.status).toBe('CANCELLED');
      expect(cancelled.cancelledAt).not.toBeNull();
      expect(await stockRow('WH_A', p1)).toMatchObject({
        quantity: '70.000',
        held: '0.000',
        available: '70.000',
      });
      await post(`/${id}/cancel`).expect(409);
      await post(`/${id}/send`).expect(409);
    });

    it('sends exactly the requested amounts and releases the hold', async () => {
      const id = await legacyRequest('WH_A', 'WH_B', [p2, '5']);
      const { body } = (await post(`/${id}/send`).expect(200)) as {
        body: TransferBody;
      };
      expect(body.status).toBe('IN_TRANSIT');
      expect(body.sentAt).not.toBeNull();
      expect(body.lines.map((l) => l.qtySent)).toEqual(['5.000']);
      expect(await stockRow('WH_A', p2)).toMatchObject({
        quantity: '35.000',
        held: '0.000',
      });
      await post(`/${id}/receive`, {
        lines: [{ productId: p2, qtyReceived: '5' }],
      }).expect(200);
    });

    it('the cashier can cancel a B → C request but not an A → B one', async () => {
      const ab = await legacyRequest('WH_A', 'WH_B', [p1, '1']);
      await post(`/${ab}/cancel`, {}, cashier).expect(403);
      await post(`/${ab}/cancel`).expect(200);
      const bc = await legacyRequest('WH_B', 'SHOP_C', [p1, '1']);
      await post(`/${bc}/cancel`, {}, cashier).expect(200);
    });
  });

  describe('concurrent requests', () => {
    it('lets only one of two requests take the same last stock', async () => {
      const available = (await stockRow('WH_A', p2))!.available; // 35
      const both = await Promise.all([
        post('/requests', req('WH_A', 'WH_B', [p2, available])),
        post('/requests', req('WH_A', 'WH_B', [p2, available])),
      ]);
      expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      const winner = both.find((r) => r.status === 201)!.body as TransferBody;
      await post(`/${winner.id}/receive`, {
        lines: [{ productId: p2, qtyReceived: available }],
      }).expect(200);
    });
  });

  describe('short receive and shortages (B → C by the cashier)', () => {
    let transfer: TransferBody;
    let damagedLine: LineBody;
    let missingLine: LineBody;

    it("the cashier's request leaves WH_B at once", async () => {
      transfer = (
        await post(
          '/requests',
          req('WH_B', 'SHOP_C', [p1, '20'], [p2, '5']),
          cashier,
        ).expect(201)
      ).body as TransferBody;
      expect(transfer.status).toBe('IN_TRANSIT');
      expect(await qty('WH_B', p1)).toBe('10.000');
    });

    it('checks the receive body (400)', async () => {
      const receive = (body: object) =>
        post(`/${transfer.id}/receive`, body, cashier);
      await receive({ lines: [{ productId: p1, qtyReceived: '20' }] }).expect(
        400,
      ); // p2 missing
      await receive({
        lines: [
          { productId: p1, qtyReceived: '21', reason: 'MISCOUNT' },
          { productId: p2, qtyReceived: '5' },
        ],
      }).expect(400); // a reason is only for short lines
      await receive({
        lines: [
          { productId: p1, qtyReceived: '17' },
          { productId: p2, qtyReceived: '5' },
        ],
      }).expect(400); // short without reason
      const noNote = await receive({
        lines: [
          { productId: p1, qtyReceived: '17', reason: 'OTHER' },
          { productId: p2, qtyReceived: '5' },
        ],
      }).expect(400);
      expect(noNote.body.message).toEqual([
        `product ${p1}: OTHER needs a receiveNote saying what happened`,
      ]);
      await receive({
        lines: [
          { productId: p1, qtyReceived: '20', reason: 'MISSING' },
          { productId: p2, qtyReceived: '5' },
        ],
      }).expect(400); // reason on a full line
    });

    it('receives short: good items to SHOP_C, the shortage is written off at once', async () => {
      const transitBefore = Number(await qty('IN_TRANSIT', p1));
      const { body } = (await post(
        `/${transfer.id}/receive`,
        {
          lines: [
            {
              productId: p1,
              qtyReceived: '17',
              reason: 'DAMAGED',
              receiveNote: '  Box crushed in transport, 3 bottles broken ',
            },
            { productId: p2, qtyReceived: '3', reason: 'MISSING' },
          ],
        },
        cashier,
      ).expect(200)) as { body: TransferBody };
      expect(body.status).toBe('RECEIVED_SHORT');
      [damagedLine, missingLine] = body.lines;
      expect(damagedLine).toMatchObject({
        qtySent: '20.000',
        qtyReceived: '17.000',
        qtyShort: '3.000',
        reason: 'DAMAGED',
        receiveNote: 'Box crushed in transport, 3 bottles broken',
        resolution: 'LOSS',
        resolvedAt: expect.any(String),
      });
      expect(missingLine).toMatchObject({
        qtyShort: '2.000',
        reason: 'MISSING',
        receiveNote: null,
        resolution: 'LOSS',
      });
      expect(await qty('SHOP_C', p1)).toBe('17.000');
      expect(await qty('WH_B', p1)).toBe('10.000');
      // All 20 leave IN_TRANSIT: 17 to SHOP_C, 3 written off. Nothing waits for an admin.
      expect(transitBefore - Number(await qty('IN_TRANSIT', p1))).toBe(20);

      const { body: pending } = (await http()
        .get('/api/transfers/shortages')
        .query({ limit: 100 })
        .set('Cookie', admin)
        .expect(200)) as { body: { items: Array<{ id: string }> } };
      expect(pending.items.map((l) => l.id)).not.toContain(damagedLine.id);
      expect(pending.items.map((l) => l.id)).not.toContain(missingLine.id);
      await post(`/lines/${damagedLine.id}/resolve`, {
        resolution: 'LOSS',
      }).expect(409);
    });

    it('still resolves an older line waiting in IN_TRANSIT: LOSS and RETURNED, once each', async () => {
      await legacyPending(damagedLine.id, p1, '3');
      await legacyPending(missingLine.id, p2, '2');
      const transit = Number(await qty('IN_TRANSIT', p1));
      await post(
        `/lines/${damagedLine.id}/resolve`,
        { resolution: 'LOSS' },
        cashier,
      ).expect(403);
      await post(`/lines/${damagedLine.id}/resolve`, {
        resolution: 'PENDING',
      }).expect(400);
      await post(`/lines/${damagedLine.id}/resolve`, {
        resolution: 'LOSS',
      }).expect(200);
      expect(transit - Number(await qty('IN_TRANSIT', p1))).toBe(3);
      expect(await qty('WH_B', p1)).toBe('10.000');

      const whB = Number(await qty('WH_B', p2));
      const { body } = (await post(`/lines/${missingLine.id}/resolve`, {
        resolution: 'RETURNED',
      }).expect(200)) as { body: TransferBody };
      expect(body.lines.map((l) => l.resolution)).toEqual(['LOSS', 'RETURNED']);
      expect(Number(await qty('WH_B', p2)) - whB).toBe(2);

      await post(`/lines/${missingLine.id}/resolve`, {
        resolution: 'LOSS',
      }).expect(409);
      await post('/lines/999999999/resolve', { resolution: 'LOSS' }).expect(
        404,
      );
    });
  });

  describe('direct send, ledger, lists and Telegram', () => {
    it('sends directly from available stock', async () => {
      const { body } = (await post('', req('WH_A', 'WH_B', [p1, '5'])).expect(
        201,
      )) as {
        body: TransferBody;
      };
      expect(body.status).toBe('IN_TRANSIT');
      expect(body.lines[0]).toMatchObject({
        qtyRequested: null,
        qtySent: '5.000',
      });
      await post(`/${body.id}/receive`, {
        lines: [{ productId: p1, qtyReceived: '5' }],
      }).expect(200);
      expect(await qty('WH_A', p1)).toBe('65.000');
    });

    it('counts a transfer with both short and extra lines as short', async () => {
      // The tests above used up p2 at WH_A.
      await http()
        .post('/api/stock/in')
        .set('Cookie', admin)
        .send({
          type: 'ADJUSTMENT',
          locationId: loc.WH_A,
          reason: 'e2e more stock',
          lines: lines([p2, '30']),
        })
        .expect(201);
      const { body: sent } = (await post(
        '',
        req('WH_A', 'WH_B', [p1, '3'], [p2, '3']),
      ).expect(201)) as { body: TransferBody };
      const { body } = (await post(`/${sent.id}/receive`, {
        lines: [
          { productId: p1, qtyReceived: '2', reason: 'MISCOUNT' },
          { productId: p2, qtyReceived: '4' },
        ],
      }).expect(200)) as { body: TransferBody };
      expect(body.status).toBe('RECEIVED_SHORT');
      expect(body.lines.map((l) => l.qtyShort)).toEqual(['1.000', '-1.000']);
    });

    it('receives more than sent: the extra also leaves the sender', async () => {
      const send = async (quantity: string) =>
        (
          (await post('', req('WH_A', 'WH_B', [p2, quantity])).expect(201)) as {
            body: TransferBody;
          }
        ).body.id;
      const receive = (id: string, qtyReceived: string) =>
        post(`/${id}/receive`, { lines: [{ productId: p2, qtyReceived }] });
      const [a, b, transit] = [
        Number(await qty('WH_A', p2)),
        Number(await qty('WH_B', p2)),
        Number(await qty('IN_TRANSIT', p2)),
      ];

      const { body } = (await receive(await send('10'), '11').expect(200)) as {
        body: TransferBody;
      };
      expect(body.status).toBe('RECEIVED_OVER');
      expect(body.lines[0]).toMatchObject({
        qtySent: '10.000',
        qtyReceived: '11.000',
        qtyShort: '-1.000',
        reason: null,
        resolution: null,
      });
      expect(Number(await qty('WH_A', p2))).toBe(a - 11);
      expect(Number(await qty('WH_B', p2))).toBe(b + 11);
      expect(Number(await qty('IN_TRANSIT', p2))).toBe(transit);

      // The sender has nothing left for the extra: refused, and nothing changes.
      const all = await send(String(a - 11));
      const refused = await receive(all, String(a - 10)).expect(409);
      expect(refused.body.message[0]).toContain('WH_A has only 0.000');
      expect(Number(await qty('WH_B', p2))).toBe(b + 11);
      await receive(all, String(a - 11)).expect(200);
      expect(Number(await qty('WH_B', p2))).toBe(b + a);
    });

    it('keeps every balance equal to its movements', async () => {
      await expectLedgerConsistent(p1);
      await expectLedgerConsistent(p2);
      // Everything sent has been received or resolved: nothing of ours is left on the road.
      const [row] = (await db.query(
        `SELECT COALESCE(SUM(qty_change), 0) AS left FROM stock_movements
         WHERE location_id = $1 AND product_id IN ($2, $3)`,
        [loc.IN_TRANSIT, p1, p2],
      )) as Array<{ left: string }>;
      expect(Number(row!.left)).toBe(0);
    });

    it('searches by product code or name and by transfer code', async () => {
      const list = async (search: string) =>
        (
          (await http()
            .get('/api/transfers')
            .query({ search, limit: 100 })
            .set('Cookie', admin)
            .expect(200)) as { body: { items: TransferBody[] } }
        ).body.items;

      const byProduct = await list(`TRF-${run}-two`);
      expect(byProduct.length).toBeGreaterThan(0);
      for (const transfer of byProduct)
        expect(transfer.lines.map((l) => l.productId)).toContain(p2);
      // A matching transfer comes back with all its lines, not only the matching one.
      expect(
        byProduct.some((t) => t.lines.some((l) => l.productId === p1)),
      ).toBe(true);
      // Names aren't unique across test runs, so earlier runs' transfers may match too.
      expect((await list('ផ្ទេរ two')).map((t) => t.id)).toEqual(
        expect.arrayContaining(byProduct.map((t) => t.id)),
      );

      const id = byProduct[0]!.id;
      expect(
        (await list(`TRF-${id.padStart(4, '0')}`)).map((t) => t.id),
      ).toContain(id);
      expect((await list(`trf${id}`)).map((t) => t.id)).toContain(id);
      expect((await list(id)).map((t) => t.id)).toContain(id);
      const year = new Intl.DateTimeFormat('en-GB', {
        year: 'numeric',
        timeZone: 'Asia/Phnom_Penh',
      }).format(new Date());
      const code = `TRF-${year}-${id.padStart(4, '0')}`;
      expect((await list(code)).map((t) => t.id)).toContain(id);
      expect(await list(`TRF-2000-${id}`)).toEqual([]);
      expect(await list(`no-such-product-${run}`)).toEqual([]);
    });

    it('pages by transfer, not by product line', async () => {
      const older = await legacyRequest('WH_A', 'WH_B', [p1, '1'], [p2, '1']);
      const newer = await legacyRequest('WH_A', 'WH_B', [p2, '1'], [p1, '1']);
      try {
        const { body } = (await http()
          .get('/api/transfers')
          .query({ page: 1, limit: 2 })
          .set('Cookie', admin)
          .expect(200)) as {
          body: { items: TransferBody[]; meta: { total: number } };
        };
        expect(body.items.map((t) => t.id)).toEqual([newer, older]);
        const [row] = (await db.query(
          `SELECT count(*)::int AS total FROM transfers`,
        )) as Array<{ total: number }>;
        expect(body.meta.total).toBe(row!.total);
        // Each transfer keeps all its lines, in product order.
        for (const transfer of body.items)
          expect(transfer.lines.map((l) => l.productId)).toEqual([p1, p2]);
      } finally {
        await db.query(
          `DELETE FROM transfer_lines WHERE transfer_id = ANY($1)`,
          [[older, newer]],
        );
        await db.query(`DELETE FROM transfers WHERE id = ANY($1)`, [
          [older, newer],
        ]);
      }
    });

    it('lists by status and location', async () => {
      const { body } = (await http()
        .get('/api/transfers')
        .query({ status: 'RECEIVED_SHORT', toLocationId: loc.SHOP_C })
        .set('Cookie', cashier)
        .expect(200)) as { body: { items: TransferBody[] } };
      expect(body.items.length).toBeGreaterThan(0);
      expect(body.items.every((t) => t.status === 'RECEIVED_SHORT')).toBe(true);
      await http()
        .get('/api/transfers')
        .query({ status: 'NOPE' })
        .set('Cookie', admin)
        .expect(400);
      await http()
        .get('/api/transfers/999999999')
        .set('Cookie', admin)
        .expect(404);
    });

    it('queues a Telegram message for every event', async () => {
      const rows = (await db.query(
        `SELECT payload->>'event' AS event FROM telegram_outbox
         WHERE kind = 'STOCK_TRANSFER'
         AND (payload->'lines' @> $1::jsonb OR payload->'lines' @> $2::jsonb)`,
        [
          JSON.stringify([{ productId: p1 }]),
          JSON.stringify([{ productId: p2 }]),
        ],
      )) as Array<{ event: string }>;
      expect(new Set(rows.map((r) => r.event))).toEqual(
        new Set([
          'REQUESTED',
          'CANCELLED',
          'SENT',
          'RECEIVED',
          'RECEIVED_SHORT',
          'RECEIVED_OVER',
        ]),
      );
    });
  });
});
