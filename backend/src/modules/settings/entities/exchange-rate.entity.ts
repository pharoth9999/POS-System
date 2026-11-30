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
import { RateColumn } from '../../../common/columns/decimal-column.decorator.js';
import { CurrencyCode } from '../../../common/enums/currency-code.enum.js';
import { User } from '../../users/entities/user.entity.js';

/** Postgres enum `rate_source`. */
export enum RateSource {
  MANUAL = 'MANUAL',
  NBC = 'NBC',
}

/**
 * Append-only: never UPDATE or DELETE (a trigger enforces this).
 * Current rate = newest row with effective_from <= now().
 */
@Entity('exchange_rates')
@Index('UQ_exchange_rates_pair_effective_from', ['fromCurrency', 'toCurrency', 'effectiveFrom'], {
  unique: true,
})
@Check('CHK_exchange_rates_rate_positive', '"rate" > 0')
export class ExchangeRate {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_exchange_rates' })
  id: string;

  @Column({ type: 'enum', enum: CurrencyCode, enumName: 'currency_code', default: CurrencyCode.USD })
  fromCurrency: CurrencyCode;

  @Column({ type: 'enum', enum: CurrencyCode, enumName: 'currency_code', default: CurrencyCode.KHR })
  toCurrency: CurrencyCode;

  /** e.g. 4100 riel per dollar. */
  @RateColumn()
  rate: string;

  @Column({ type: 'enum', enum: RateSource, enumName: 'rate_source', default: RateSource.MANUAL })
  source: RateSource;

  /** Raw NBC rate before rounding. */
  @RateColumn({ nullable: true })
  sourceRate: string | null;

  @Column({ type: 'timestamptz' })
  effectiveFrom: Date;

  @Column({ type: 'bigint' })
  createdBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'FK_exchange_rates_created_by' })
  createdByUser: Relation<User>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
