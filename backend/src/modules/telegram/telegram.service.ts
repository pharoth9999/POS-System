import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  type OutboxKind,
  TelegramOutbox,
} from './entities/telegram-outbox.entity.js';

@Injectable()
export class TelegramService {
  /**
   * Queues a message in telegram_outbox. Pass the transaction's manager: the row commits or
   * rolls back with the change it reports, and the change never waits for Telegram.
   * A job (not built yet) sends PENDING rows and retries failures.
   */
  async enqueue(
    manager: EntityManager,
    kind: OutboxKind,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await manager.save(manager.create(TelegramOutbox, { kind, payload }));
  }
}
