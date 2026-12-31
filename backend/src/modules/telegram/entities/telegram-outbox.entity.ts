import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Postgres enum `outbox_kind`. */
export enum OutboxKind {
  RECEIPT = 'RECEIPT',
  LOW_STOCK = 'LOW_STOCK',
  /** Written when a transfer is requested, cancelled, sent or received (in full or short). */
  STOCK_TRANSFER = 'STOCK_TRANSFER',
  DEBT_PAYMENT = 'DEBT_PAYMENT',
}

/** Postgres enum `outbox_status`. */
export enum OutboxStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

/** A sale writes here and never waits for Telegram. A job sends and retries. */
@Entity('telegram_outbox')
@Index('IDX_telegram_outbox_status_next_attempt_at', ['status', 'nextAttemptAt'])
export class TelegramOutbox {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_telegram_outbox' })
  id: string;

  @Column({ type: 'enum', enum: OutboxKind, enumName: 'outbox_kind' })
  kind: OutboxKind;

  /**
   * STOCK_TRANSFER: transfer_id, event (REQUESTED/CANCELLED/SENT/RECEIVED/RECEIVED_SHORT/RECEIVED_OVER),
   * from/to location, lines (product, qty_sent, qty_received, qty_short), user, time.
   */
  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'enum', enum: OutboxStatus, enumName: 'outbox_status', default: OutboxStatus.PENDING })
  status: OutboxStatus;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
