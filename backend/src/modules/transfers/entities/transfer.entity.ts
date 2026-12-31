import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Location } from '../../locations/entities/location.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { TransferLine } from './transfer-line.entity.js';

/** Postgres enum `transfer_status`. */
export enum TransferStatus {
  /** Asked for by the receiver; the quantities are held at the sender until sent or cancelled. */
  REQUESTED = 'REQUESTED',
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  RECEIVED_SHORT = 'RECEIVED_SHORT',
  /** More arrived than was sent, and nothing was short. */
  RECEIVED_OVER = 'RECEIVED_OVER',
  /** Only from REQUESTED: the requester cancelled before it was sent. */
  CANCELLED = 'CANCELLED',
}

@Entity('transfers')
@Index('IDX_transfers_status_to_location_id', ['status', 'toLocationId'])
/** Held stock: open REQUESTED transfers per sender. */
@Index('IDX_transfers_status_from_location_id', ['status', 'fromLocationId'])
@Check(
  'CHK_transfers_different_locations',
  '"from_location_id" <> "to_location_id"',
)
@Check(
  'CHK_transfers_sent_at_status',
  `("sent_at" IS NULL) = ("status" IN ('REQUESTED', 'CANCELLED'))`,
)
@Check(
  'CHK_transfers_cancelled_at_status',
  `("cancelled_at" IS NOT NULL) = ("status" = 'CANCELLED')`,
)
export class Transfer {
  @PrimaryGeneratedColumn('increment', {
    type: 'bigint',
    primaryKeyConstraintName: 'PK_transfers',
  })
  id: string;

  @Column({ type: 'bigint' })
  fromLocationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({
    name: 'from_location_id',
    foreignKeyConstraintName: 'FK_transfers_from_location_id',
  })
  fromLocation: Relation<Location>;

  @Column({ type: 'bigint' })
  toLocationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({
    name: 'to_location_id',
    foreignKeyConstraintName: 'FK_transfers_to_location_id',
  })
  toLocation: Relation<Location>;

  @Column({
    type: 'enum',
    enum: TransferStatus,
    enumName: 'transfer_status',
    default: TransferStatus.IN_TRANSIT,
  })
  status: TransferStatus;

  /** The requester, or the sender of a direct send. */
  @Column({ type: 'bigint' })
  createdBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_transfers_created_by',
  })
  createdByUser: Relation<User>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  /** Null until sent. */
  @Column({ type: 'bigint', nullable: true })
  sentBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: 'sent_by',
    foreignKeyConstraintName: 'FK_transfers_sent_by',
  })
  sentByUser: Relation<User> | null;

  @Column({ type: 'bigint', nullable: true })
  receivedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: 'received_by',
    foreignKeyConstraintName: 'FK_transfers_received_by',
  })
  receivedByUser: Relation<User> | null;

  /** Null until sent. */
  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @Column({ type: 'bigint', nullable: true })
  cancelledBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: 'cancelled_by',
    foreignKeyConstraintName: 'FK_transfers_cancelled_by',
  })
  cancelledByUser: Relation<User> | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @OneToMany(() => TransferLine, (line) => line.transfer)
  lines: Relation<TransferLine[]>;
}
