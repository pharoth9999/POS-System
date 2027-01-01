import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { QuantityColumn } from '../../../common/columns/decimal-column.decorator.js';
import { Product } from '../../products/entities/product.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { Transfer } from './transfer.entity.js';

/** Postgres enum `shortage_reason`. */
export enum ShortageReason {
  DAMAGED = 'DAMAGED',
  MISSING = 'MISSING',
  MISCOUNT = 'MISCOUNT',
  OTHER = 'OTHER',
}

/** Postgres enum `shortage_resolution`. */
export enum ShortageResolution {
  PENDING = 'PENDING',
  LOSS = 'LOSS',
  RETURNED = 'RETURNED',
}

@Entity('transfer_lines')
@Index(
  'UQ_transfer_lines_transfer_id_product_id',
  ['transferId', 'productId'],
  { unique: true },
)
@Index('IDX_transfer_lines_resolution_pending', ['resolution'], {
  where: `"resolution" = 'PENDING'`,
})
@Check('CHK_transfer_lines_qty_requested_positive', '"qty_requested" > 0')
@Check('CHK_transfer_lines_qty_sent_positive', '"qty_sent" > 0')
@Check(
  'CHK_transfer_lines_qty_sent_equals_requested',
  '"qty_requested" IS NULL OR "qty_sent" IS NULL OR "qty_sent" = "qty_requested"',
)
@Check(
  'CHK_transfer_lines_note_when_other',
  `"reason" IS NULL OR "reason" <> 'OTHER' OR length(trim("receive_note")) > 0`,
)
@Check('CHK_transfer_lines_qty_received_non_negative', '"qty_received" >= 0')
// "reason: required when qty_short > 0", written on the base columns
// (qty_short = qty_sent - qty_received).
@Check(
  'CHK_transfer_lines_reason_when_short',
  '"qty_received" IS NULL OR "qty_received" >= "qty_sent" OR "reason" IS NOT NULL',
)
export class TransferLine {
  @PrimaryGeneratedColumn('increment', {
    type: 'bigint',
    primaryKeyConstraintName: 'PK_transfer_lines',
  })
  id: string;

  @Column({ type: 'bigint' })
  transferId: string;

  @ManyToOne(() => Transfer, (transfer) => transfer.lines, { nullable: false })
  @JoinColumn({
    name: 'transfer_id',
    foreignKeyConstraintName: 'FK_transfer_lines_transfer_id',
  })
  transfer: Relation<Transfer>;

  @Column({ type: 'bigint' })
  productId: string;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({
    name: 'product_id',
    foreignKeyConstraintName: 'FK_transfer_lines_product_id',
  })
  product: Relation<Product>;

  /** Set = the quantities count mini units, this many per main unit; null = main units. */
  @Column({ type: 'int', nullable: true })
  miniPerUnit: number | null;

  /** Null for a direct send. */
  @QuantityColumn({ nullable: true })
  qtyRequested: string | null;

  /** Null until sent; then equals qtyRequested when there was a request. */
  @QuantityColumn({ nullable: true })
  qtySent: string | null;

  /** Null until confirmed. */
  @QuantityColumn({ nullable: true })
  qtyReceived: string | null;

  /** GENERATED ALWAYS AS (qty_sent - qty_received) STORED. Read-only. Negative when more arrived. */
  @QuantityColumn({
    nullable: true,
    generatedType: 'STORED',
    asExpression: '"qty_sent" - "qty_received"',
  })
  readonly qtyShort: string | null;

  /** Required when qty_short > 0. */
  @Column({
    type: 'enum',
    enum: ShortageReason,
    enumName: 'shortage_reason',
    nullable: true,
  })
  reason: ShortageReason | null;

  /** The receiver explains the shortage. Required when reason is OTHER. */
  @Column({ type: 'text', nullable: true })
  receiveNote: string | null;

  /** PENDING until an admin decides. */
  @Column({
    type: 'enum',
    enum: ShortageResolution,
    enumName: 'shortage_resolution',
    nullable: true,
  })
  resolution: ShortageResolution | null;

  @Column({ type: 'bigint', nullable: true })
  resolvedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: 'resolved_by',
    foreignKeyConstraintName: 'FK_transfer_lines_resolved_by',
  })
  resolvedByUser: Relation<User> | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;
}
