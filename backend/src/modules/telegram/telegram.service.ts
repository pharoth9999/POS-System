import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import type { TelegramStatusDto, TelegramTopic } from './dto/telegram.dto.js';
import {
  OutboxKind,
  OutboxStatus,
  TelegramOutbox,
} from './entities/telegram-outbox.entity.js';
import { TelegramApi, TelegramError } from './telegram-api.js';
import { escapeHtml, phnomPenhTime } from './telegram-messages.js';
import { TelegramOutboxWorker } from './telegram-outbox.worker.js';

const KIND_BY_TOPIC: Record<TelegramTopic, OutboxKind> = {
  INVOICE: OutboxKind.RECEIPT,
  STOCK_ALERT: OutboxKind.LOW_STOCK,
  TRANSFER: OutboxKind.STOCK_TRANSFER,
  DEBT_PAYMENT: OutboxKind.DEBT_PAYMENT,
};
const TOPIC_NAME: Partial<Record<TelegramTopic, string>> = {
  INVOICE: 'វិក្កយបត្រ (invoice)',
  STOCK_ALERT: 'ស្តុកជិតអស់ (stock alert)',
  TRANSFER: 'ផ្ទេរស្តុក (transfer)',
};

@Injectable()
export class TelegramService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly api: TelegramApi,
    private readonly worker: TelegramOutboxWorker,
  ) {}

  /**
   * Queues a message in telegram_outbox. Pass the transaction's manager: the row commits or
   * rolls back with the change it reports, and the change never waits for Telegram.
   * TelegramOutboxWorker sends it.
   */
  async enqueue(
    manager: EntityManager,
    kind: OutboxKind,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await manager.save(manager.create(TelegramOutbox, { kind, payload }));
  }

  /** What the admin needs to check the setup: config, topics, queue counts, last error. */
  async status(): Promise<TelegramStatusDto> {
    const counts = (await this.dataSource.query(
      `SELECT "status", count(*)::int AS "count" FROM "telegram_outbox" GROUP BY "status"`,
    )) as Array<{ status: OutboxStatus; count: number }>;
    const [last] = (await this.dataSource.query(
      `SELECT "last_error", "kind", "id" FROM "telegram_outbox"
       WHERE "last_error" IS NOT NULL ORDER BY "next_attempt_at" DESC LIMIT 1`,
    )) as Array<{ last_error: string; kind: OutboxKind; id: string }>;
    const outbox = { PENDING: 0, SENT: 0, FAILED: 0 };
    for (const row of counts) outbox[row.status] = row.count;
    return {
      configured: this.api.configured,
      sending: this.worker.enabled,
      topics: {
        INVOICE: this.worker.topicFor(OutboxKind.RECEIPT),
        STOCK_ALERT: this.worker.topicFor(OutboxKind.LOW_STOCK),
        TRANSFER: this.worker.topicFor(OutboxKind.STOCK_TRANSFER),
        DEBT_PAYMENT: this.worker.topicFor(OutboxKind.DEBT_PAYMENT),
      },
      outbox,
      lastError: last ? `#${last.id} ${last.kind}: ${last.last_error}` : null,
    };
  }

  /**
   * Sends a test message to one topic right away (not through the outbox), so the admin sees
   * at once whether the token, chat id and topic id work. 503 if not configured, 502 if
   * Telegram refuses (its reason is in the message).
   */
  async sendTest(topic: TelegramTopic): Promise<{ sent: true }> {
    if (!this.api.configured)
      throw new ServiceUnavailableException(
        'Telegram is not configured: set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID',
      );
    try {
      await this.api.sendMessage(
        this.worker.topicFor(KIND_BY_TOPIC[topic]),
        `✅ <b>សារសាកល្បងពី POS</b>\n${escapeHtml(TOPIC_NAME[topic] ?? topic)}\n${phnomPenhTime(new Date().toISOString())}`,
      );
    } catch (error) {
      if (error instanceof TelegramError)
        throw new BadGatewayException(`Telegram refused: ${error.message}`);
      throw error;
    }
    return { sent: true };
  }

  /** FAILED rows go back to PENDING with a fresh attempt count, e.g. after fixing the config. */
  async retryFailed(): Promise<{ requeued: number }> {
    const [, count] = (await this.dataSource.query(
      `UPDATE "telegram_outbox" SET "status" = 'PENDING', "attempts" = 0, "next_attempt_at" = now()
       WHERE "status" = 'FAILED'`,
    )) as [unknown, number];
    return { requeued: count };
  }
}
