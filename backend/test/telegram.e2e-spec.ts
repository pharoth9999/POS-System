import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { OutboxKind } from './../src/modules/telegram/entities/telegram-outbox.entity.js';
import {
  TelegramApi,
  TelegramError,
} from './../src/modules/telegram/telegram-api.js';
import {
  MAX_ATTEMPTS,
  TelegramOutboxWorker,
} from './../src/modules/telegram/telegram-outbox.worker.js';

interface Row {
  id: string;
  status: string;
  attempts: number;
  last_error: string | null;
  sent_at: Date | null;
  wait_seconds: number;
}

// Telegram itself is replaced by a fake: nothing is posted. Requires the migrated + seeded database.
describe('Telegram outbox (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let worker: TelegramOutboxWorker;
  let parked: string[] = [];
  const mine: string[] = [];
  const run = Date.now();
  const send =
    vi.fn<(threadId: number | null, html: string) => Promise<void>>();

  const enqueue = async (kind: OutboxKind, extra = '') => {
    const payload =
      kind === OutboxKind.LOW_STOCK
        ? {
            location: 'ផ្សារ',
            product: `E2E ${run}${extra}`,
            code: 'X',
            quantity: '1',
            threshold: '5',
            time: new Date().toISOString(),
          }
        : kind === OutboxKind.RECEIPT
          ? {
              receiptNo: `E2E-${run}${extra}`,
              cashier: 'e2e',
              currency: 'USD',
              total: '1',
              lines: [],
              time: new Date().toISOString(),
            }
          : {
              transferId: `${run}${extra}`,
              event: 'SENT',
              from: 'WH_A',
              to: 'WH_B',
              user: 'e2e',
              time: new Date().toISOString(),
              lines: [],
            };
    const [row] = (await db.query(
      `INSERT INTO telegram_outbox (kind, payload) VALUES ($1, $2) RETURNING id`,
      [kind, JSON.stringify(payload)],
    )) as Array<{ id: string }>;
    mine.push(row!.id);
    return row!.id;
  };
  const row = async (id: string) => {
    const [found] = (await db.query(
      `SELECT id, status, attempts, last_error, sent_at,
              round(extract(epoch FROM next_attempt_at - now()))::int AS wait_seconds
       FROM telegram_outbox WHERE id = $1`,
      [id],
    )) as Row[];
    return found!;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(TelegramApi)
      .useValue({ configured: true, sendMessage: send })
      .compile();
    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    db = app.get(DataSource);
    worker = app.get(TelegramOutboxWorker);

    // Set aside rows that are already queued, so this test only sends its own. Restored in afterAll.
    parked = (
      (await db.query(
        `UPDATE telegram_outbox SET next_attempt_at = next_attempt_at + interval '100 years'
         WHERE status = 'PENDING' RETURNING id`,
      )) as [Array<{ id: string }>, number]
    )[0].map((r) => r.id);
  });

  afterAll(async () => {
    if (mine.length)
      await db.query(
        `DELETE FROM telegram_outbox WHERE id = ANY($1::bigint[])`,
        [mine],
      );
    if (parked.length)
      await db.query(
        `UPDATE telegram_outbox SET next_attempt_at = next_attempt_at - interval '100 years'
         WHERE id = ANY($1::bigint[])`,
        [parked],
      );
    await app.close();
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue(undefined);
  });

  it('never sends on its own under tests', () => {
    expect(worker.enabled).toBe(false);
  });

  it('sends due rows oldest first, each to its topic, and marks them SENT', async () => {
    const transfer = await enqueue(OutboxKind.STOCK_TRANSFER);
    const receipt = await enqueue(OutboxKind.RECEIPT);
    const lowStock = await enqueue(OutboxKind.LOW_STOCK);

    expect(await worker.processBatch()).toBe(3);
    expect(send.mock.calls.map(([topic]) => topic)).toEqual([
      worker.topicFor(OutboxKind.STOCK_TRANSFER),
      worker.topicFor(OutboxKind.RECEIPT),
      worker.topicFor(OutboxKind.LOW_STOCK),
    ]);
    expect(send.mock.calls[0]![1]).toContain('🚚 បានផ្ញើស្តុក');
    expect(send.mock.calls[1]![1]).toContain(`🧾 វិក្កយបត្រ E2E-${run}`);
    for (const id of [transfer, receipt, lowStock])
      expect(await row(id)).toMatchObject({
        status: 'SENT',
        attempts: 1,
        last_error: null,
      });
    expect(await worker.processBatch()).toBe(0);
  });

  it('retries a failure later with a growing delay, and follows retry_after', async () => {
    const id = await enqueue(OutboxKind.STOCK_TRANSFER, '-retry');
    send.mockRejectedValueOnce(
      new TelegramError(400, 'Bad Request: message thread not found'),
    );
    await worker.processBatch();
    let current = await row(id);
    expect(current).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      last_error: '400: Bad Request: message thread not found',
    });
    expect(current.wait_seconds).toBeGreaterThanOrEqual(28);
    expect(current.wait_seconds).toBeLessThanOrEqual(30);
    expect(await worker.processBatch()).toBe(0); // not due yet

    await db.query(
      `UPDATE telegram_outbox SET next_attempt_at = now() WHERE id = $1`,
      [id],
    );
    send.mockRejectedValueOnce(new TelegramError(429, 'Too Many Requests', 17));
    await worker.processBatch();
    current = await row(id);
    expect(current.attempts).toBe(2);
    expect(current.wait_seconds).toBeGreaterThanOrEqual(15);
    expect(current.wait_seconds).toBeLessThanOrEqual(17);

    await db.query(
      `UPDATE telegram_outbox SET next_attempt_at = now() WHERE id = $1`,
      [id],
    );
    await worker.processBatch();
    expect(await row(id)).toMatchObject({
      status: 'SENT',
      attempts: 3,
      last_error: null,
    });
  });

  it(`gives up after ${MAX_ATTEMPTS} attempts (FAILED)`, async () => {
    const id = await enqueue(OutboxKind.LOW_STOCK, '-fail');
    await db.query(`UPDATE telegram_outbox SET attempts = $2 WHERE id = $1`, [
      id,
      MAX_ATTEMPTS - 1,
    ]);
    send.mockRejectedValueOnce(
      new TelegramError(0, 'Telegram unreachable: ENOTFOUND'),
    );
    await worker.processBatch();
    expect(await row(id)).toMatchObject({
      status: 'FAILED',
      attempts: MAX_ATTEMPTS,
      last_error: 'network: Telegram unreachable: ENOTFOUND',
    });
  });

  it('never sends a row twice when two batches run at once', async () => {
    const ids = await Promise.all(
      [1, 2, 3, 4].map((n) => enqueue(OutboxKind.RECEIPT, `-race${n}`)),
    );
    send.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 50)),
    );
    const [a, b] = await Promise.all([
      worker.processBatch(),
      worker.processBatch(),
    ]);
    expect(a + b).toBe(4);
    expect(send).toHaveBeenCalledTimes(4);
    for (const id of ids) expect((await row(id)).attempts).toBe(1);
  });
});
