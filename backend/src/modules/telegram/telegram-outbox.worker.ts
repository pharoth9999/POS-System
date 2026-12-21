import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { OutboxKind } from './entities/telegram-outbox.entity.js';
import { TelegramApi, TelegramError } from './telegram-api.js';
import { outboxMessage } from './telegram-messages.js';

/** Rows taken per tick. Telegram allows about 20 messages a minute in one group. */
const BATCH_SIZE = 10;
/** A claimed row is hidden from other ticks or instances this long, even if this one crashes. */
const LEASE_SECONDS = 120;
/** After this many failed attempts (about 9 hours of retries) the row becomes FAILED. */
export const MAX_ATTEMPTS = 10;

/** Seconds to wait before attempt `attempts + 1`: 30 s, 1 min, 2 min, … capped at 1 hour. */
export function retryDelaySeconds(
  attempts: number,
  retryAfter: number | null = null,
): number {
  if (retryAfter) return retryAfter;
  return Math.min(30 * 2 ** (attempts - 1), 3600);
}

interface ClaimedRow {
  id: string;
  kind: OutboxKind;
  payload: Record<string, unknown>;
  /** Including this attempt. */
  attempts: number;
}

/**
 * Sends telegram_outbox rows. Sales and transfers only insert rows (TelegramService.enqueue),
 * so they never wait for Telegram; this worker delivers them in order and retries failures.
 */
@Injectable()
export class TelegramOutboxWorker {
  private readonly logger = new Logger(TelegramOutboxWorker.name);
  private running = false;
  private readonly topics: Record<OutboxKind, number | null>;
  private readonly isTest: boolean;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly api: TelegramApi,
    config: ConfigService,
  ) {
    this.topics = {
      [OutboxKind.RECEIPT]:
        config.get<number | null>('telegram.topics.invoice') ?? null,
      [OutboxKind.LOW_STOCK]:
        config.get<number | null>('telegram.topics.stockAlert') ?? null,
      [OutboxKind.STOCK_TRANSFER]:
        config.get<number | null>('telegram.topics.transfer') ?? null,
      [OutboxKind.DEBT_PAYMENT]:
        config.get<number | null>('telegram.topics.debtPayment') ?? 301,
    };
    this.isTest = config.get<string>('nodeEnv') === 'test';
  }

  /**
   * Sending runs when the token and chat id are set, and never under tests (NODE_ENV=test), so
   * a local e2e run with a real token in .env doesn't post to the group.
   */
  get enabled(): boolean {
    return this.api.configured && !this.isTest;
  }

  /** The forum topic for each kind of message. */
  topicFor(kind: OutboxKind): number | null {
    return this.topics[kind];
  }

  @Interval('telegram-outbox', 5000)
  async tick(): Promise<void> {
    if (!this.enabled || this.running) return;
    this.running = true;
    try {
      await this.processBatch();
    } catch (error) {
      this.logger.error(`Outbox tick failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /**
   * Claims up to BATCH_SIZE due PENDING rows and sends them, oldest first. Returns how many
   * were claimed. Public so tests can run one batch without the timer.
   *
   * Claiming bumps `attempts` and pushes `next_attempt_at` past a lease in one UPDATE, using
   * FOR UPDATE SKIP LOCKED: two instances (or a slow tick) never take the same row, and a row
   * whose sender crashed is retried after the lease.
   */
  async processBatch(limit = BATCH_SIZE): Promise<number> {
    const [rows] = (await this.dataSource.query(
      `UPDATE "telegram_outbox" o
       SET "attempts" = o."attempts" + 1, "next_attempt_at" = now() + make_interval(secs => $2)
       FROM (
         SELECT "id" FROM "telegram_outbox"
         WHERE "status" = 'PENDING' AND "next_attempt_at" <= now()
         ORDER BY "id" LIMIT $1
         FOR UPDATE SKIP LOCKED
       ) due
       WHERE o."id" = due."id"
       RETURNING o."id", o."kind", o."payload", o."attempts"`,
      [limit, LEASE_SECONDS],
    )) as [ClaimedRow[], number];
    const claimed = [...rows].sort((a, b) =>
      BigInt(a.id) < BigInt(b.id) ? -1 : 1,
    );

    for (const row of claimed) await this.deliver(row);
    return claimed.length;
  }

  private async deliver(row: ClaimedRow): Promise<void> {
    try {
      await this.api.sendMessage(
        this.topicFor(row.kind),
        outboxMessage(row.kind, row.payload),
      );
      await this.dataSource.query(
        `UPDATE "telegram_outbox" SET "status" = 'SENT', "sent_at" = now(), "last_error" = NULL WHERE "id" = $1`,
        [row.id],
      );
    } catch (error) {
      const message =
        error instanceof TelegramError
          ? `${error.status || 'network'}: ${error.message}`
          : `format: ${(error as Error).message}`;
      const retryAfter =
        error instanceof TelegramError ? error.retryAfter : null;
      const failed = row.attempts >= MAX_ATTEMPTS;
      await this.dataSource.query(
        `UPDATE "telegram_outbox"
         SET "status" = $2, "last_error" = $3, "next_attempt_at" = now() + make_interval(secs => $4)
         WHERE "id" = $1`,
        [
          row.id,
          failed ? 'FAILED' : 'PENDING',
          message.slice(0, 1000),
          retryDelaySeconds(row.attempts, retryAfter),
        ],
      );
      this.logger.warn(
        `Outbox row ${row.id} (${row.kind}) attempt ${row.attempts} failed${failed ? ', giving up' : ''}: ${message}`,
      );
    }
  }
}
