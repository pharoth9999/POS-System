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
  Unique,
} from 'typeorm';
import { DecimalColumn, RateColumn } from '../../../common/columns/decimal-column.decorator.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Location } from '../../locations/entities/location.entity.js';
import { Member } from '../../members/entities/member.entity.js';
import { ExchangeRate } from '../../settings/entities/exchange-rate.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { SaleItem } from './sale-item.entity.js';
import { SalePayment } from './sale-payment.entity.js';

/** Postgres enum `sale_status`. */
export enum SaleStatus {
  COMPLETED = 'COMPLETED',
  VOIDED = 'VOIDED',
}

/** Postgres sequence for receipt numbers, created in the migration. */
export const RECEIPT_NO_SEQUENCE = 'receipt_no_seq';

@Entity('sales')
@Unique('UQ_sales_receipt_no', ['receiptNo'])
@Index('IDX_sales_created_at', ['createdAt'])
@Index('IDX_sales_member_id', ['memberId'])
@Index('IDX_sales_cashier_id', ['cashierId'])
// Only members can buy on credit.
@Check('CHK_sales_credit_needs_member', '"credit_amount" = 0 OR "member_id" IS NOT NULL')
export class Sale {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_sales' })
  id: string;

  /** From the receipt_no_seq sequence. */
  @Column({ type: 'varchar', length: 30 })
  receiptNo: string;

  /** Must have can_sell = true (checked in the sales service). */
  @Column({ type: 'bigint' })
  locationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'location_id', foreignKeyConstraintName: 'FK_sales_location_id' })
  location: Relation<Location>;

  @Column({ type: 'bigint' })
  cashierId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'cashier_id', foreignKeyConstraintName: 'FK_sales_cashier_id' })
  cashier: Relation<User>;

  /** Null for walk-in (non-member) customers. */
  @Column({ type: 'bigint', nullable: true })
  memberId: string | null;

  @ManyToOne(() => Member, (member) => member.sales, { nullable: true })
  @JoinColumn({ name: 'member_id', foreignKeyConstraintName: 'FK_sales_member_id' })
  member: Relation<Member> | null;

  /** Optional, for non-members. */
  @Column({ type: 'varchar', length: 150, nullable: true })
  customerName: string | null;

  /** Optional, for non-members. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  customerPhone: string | null;

  /** USD. SUM(sale_items.line_total); no discounts. */
  @MoneyColumn()
  total: string;

  /** USD. */
  @MoneyColumn({ default: 0 })
  paidAmount: string;

  @MoneyColumn({ default: 0 })
  creditAmount: string;

  @Column({ type: 'bigint' })
  exchangeRateId: string;

  @ManyToOne(() => ExchangeRate, { nullable: false })
  @JoinColumn({ name: 'exchange_rate_id', foreignKeyConstraintName: 'FK_sales_exchange_rate_id' })
  exchangeRate: Relation<ExchangeRate>;

  /** Copy of the rate used. */
  @RateColumn()
  rate: string;

  /** total x rate, rounded to the KHR step. */
  @DecimalColumn(14, 0)
  totalKhr: string;

  @MoneyColumn({ default: 0 })
  roundingUsd: string;

  @Column({ type: 'enum', enum: SaleStatus, enumName: 'sale_status', default: SaleStatus.COMPLETED })
  status: SaleStatus;

  @Column({ type: 'bigint', nullable: true })
  voidedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'voided_by', foreignKeyConstraintName: 'FK_sales_voided_by' })
  voidedByUser: Relation<User> | null;

  @Column({ type: 'timestamptz', nullable: true })
  voidedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => SaleItem, (item) => item.sale)
  items: Relation<SaleItem[]>;

  @OneToMany(() => SalePayment, (payment) => payment.sale)
  payments: Relation<SalePayment[]>;
}
