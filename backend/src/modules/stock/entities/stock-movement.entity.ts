import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { QuantityColumn } from '../../../common/columns/decimal-column.decorator.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Location } from '../../locations/entities/location.entity.js';
import { Product } from '../../products/entities/product.entity.js';
import { User } from '../../users/entities/user.entity.js';

/** Postgres enum `movement_type`. */
export enum MovementType {
  STOCK_IN = 'STOCK_IN',
  STOCK_OUT = 'STOCK_OUT',
  SALE = 'SALE',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_LOSS = 'TRANSFER_LOSS',
  TRANSFER_RETURN = 'TRANSFER_RETURN',
  ADJUSTMENT = 'ADJUSTMENT',
  RETURN = 'RETURN',
  VOID = 'VOID',
}

/** Postgres enum `stock_out_reason`. Not in the original DBML (added 2026-12-02). */
export enum StockOutReason {
  DAMAGED = 'DAMAGED',
  LOST = 'LOST',
  OTHER = 'OTHER',
}

/** Append-only ledger (a trigger blocks UPDATE and DELETE). */
@Entity('stock_movements')
@Index('IDX_stock_movements_product_location_created_at', ['productId', 'locationId', 'createdAt'])
@Index('IDX_stock_movements_ref_type_ref_id', ['refType', 'refId'])
// A STOCK_OUT always has a reason, and only a STOCK_OUT has one.
@Check('CHK_stock_movements_reason_only_stock_out', `("type" = 'STOCK_OUT') = ("reason" IS NOT NULL)`)
export class StockMovement {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_stock_movements' })
  id: string;

  @Column({ type: 'bigint' })
  productId: string;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_stock_movements_product_id' })
  product: Relation<Product>;

  @Column({ type: 'bigint' })
  locationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'location_id', foreignKeyConstraintName: 'FK_stock_movements_location_id' })
  location: Relation<Location>;

  /** Signed: + in, - out. */
  @QuantityColumn()
  qtyChange: string;

  /** Set = the quantities count mini units, this many per main unit; null = main units. */
  @Column({ type: 'int', nullable: true })
  miniPerUnit: number | null;

  @Column({ type: 'enum', enum: MovementType, enumName: 'movement_type' })
  type: MovementType;

  /** sale, transfer, purchase, adjustment (no FK: polymorphic). */
  @Column({ type: 'varchar', length: 30, nullable: true })
  refType: string | null;

  @Column({ type: 'bigint', nullable: true })
  refId: string | null;

  /** USD per main unit. */
  @MoneyColumn({ nullable: true })
  unitCost: string | null;

  @Column({ type: 'bigint', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_stock_movements_user_id' })
  user: Relation<User> | null;

  /** Why stock was written off. Set on STOCK_OUT only. */
  @Column({ type: 'enum', enum: StockOutReason, enumName: 'stock_out_reason', nullable: true })
  reason: StockOutReason | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
