import {
  Check,
  Column,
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
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  RECEIVED_SHORT = 'RECEIVED_SHORT',
  CANCELLED = 'CANCELLED',
}

@Entity('transfers')
@Index('IDX_transfers_status_to_location_id', ['status', 'toLocationId'])
@Check('CHK_transfers_different_locations', '"from_location_id" <> "to_location_id"')
export class Transfer {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_transfers' })
  id: string;

  @Column({ type: 'bigint' })
  fromLocationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'from_location_id', foreignKeyConstraintName: 'FK_transfers_from_location_id' })
  fromLocation: Relation<Location>;

  @Column({ type: 'bigint' })
  toLocationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'to_location_id', foreignKeyConstraintName: 'FK_transfers_to_location_id' })
  toLocation: Relation<Location>;

  @Column({
    type: 'enum',
    enum: TransferStatus,
    enumName: 'transfer_status',
    default: TransferStatus.IN_TRANSIT,
  })
  status: TransferStatus;

  @Column({ type: 'bigint' })
  createdBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'FK_transfers_created_by' })
  createdByUser: Relation<User>;

  @Column({ type: 'bigint', nullable: true })
  receivedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'received_by', foreignKeyConstraintName: 'FK_transfers_received_by' })
  receivedByUser: Relation<User> | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  sentAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @OneToMany(() => TransferLine, (line) => line.transfer)
  lines: Relation<TransferLine[]>;
}
