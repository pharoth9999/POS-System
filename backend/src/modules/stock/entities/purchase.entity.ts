import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { RateColumn } from '../../../common/columns/decimal-column.decorator.js';
import { CurrencyCode } from '../../../common/enums/currency-code.enum.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Location } from '../../locations/entities/location.entity.js';
import { ExchangeRate } from '../../settings/entities/exchange-rate.entity.js';
import { Supplier } from '../../suppliers/entities/supplier.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { PurchaseLine } from './purchase-line.entity.js';

/** Stock in from a supplier. Matching STOCK_IN movements point here. */
@Entity('purchases')
export class Purchase {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_purchases' })
  id: string;

  @Column({ type: 'bigint' })
  locationId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'location_id', foreignKeyConstraintName: 'FK_purchases_location_id' })
  location: Relation<Location>;

  @Column({ type: 'bigint', nullable: true })
  supplierId: string | null;

  @ManyToOne(() => Supplier, { nullable: true })
  @JoinColumn({ name: 'supplier_id', foreignKeyConstraintName: 'FK_purchases_supplier_id' })
  supplier: Relation<Supplier> | null;

  @Column({ type: 'enum', enum: CurrencyCode, enumName: 'currency_code' })
  currency: CurrencyCode;

  /** In the purchase currency. */
  @MoneyColumn({ precision: 14 })
  total: string;

  @Column({ type: 'bigint' })
  exchangeRateId: string;

  @ManyToOne(() => ExchangeRate, { nullable: false })
  @JoinColumn({ name: 'exchange_rate_id', foreignKeyConstraintName: 'FK_purchases_exchange_rate_id' })
  exchangeRate: Relation<ExchangeRate>;

  /** Copy of the rate used. */
  @RateColumn()
  rate: string;

  @MoneyColumn()
  totalUsd: string;

  @Column({ type: 'bigint' })
  createdBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'FK_purchases_created_by' })
  createdByUser: Relation<User>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => PurchaseLine, (line) => line.purchase)
  lines: Relation<PurchaseLine[]>;
}
