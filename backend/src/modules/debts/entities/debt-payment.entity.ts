import {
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
import { PaymentMethod } from '../../../common/enums/payment-method.enum.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Member } from '../../members/entities/member.entity.js';
import { ExchangeRate } from '../../settings/entities/exchange-rate.entity.js';
import { User } from '../../users/entities/user.entity.js';

@Entity('debt_payments')
@Index('IDX_debt_payments_member_id_created_at', ['memberId', 'createdAt'])
export class DebtPayment {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_debt_payments' })
  id: string;

  @Column({ type: 'bigint' })
  memberId: string;

  @ManyToOne(() => Member, (member) => member.debtPayments, { nullable: false })
  @JoinColumn({ name: 'member_id', foreignKeyConstraintName: 'FK_debt_payments_member_id' })
  member: Relation<Member>;

  @Column({ type: 'enum', enum: PaymentMethod, enumName: 'payment_method' })
  method: PaymentMethod;

  @Column({ type: 'enum', enum: CurrencyCode, enumName: 'currency_code' })
  currency: CurrencyCode;

  @MoneyColumn({ precision: 14 })
  amount: string;

  @Column({ type: 'bigint' })
  exchangeRateId: string;

  @ManyToOne(() => ExchangeRate, { nullable: false })
  @JoinColumn({ name: 'exchange_rate_id', foreignKeyConstraintName: 'FK_debt_payments_exchange_rate_id' })
  exchangeRate: Relation<ExchangeRate>;

  @RateColumn()
  rate: string;

  @MoneyColumn()
  amountUsd: string;

  @Column({ type: 'bigint' })
  receivedBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'received_by', foreignKeyConstraintName: 'FK_debt_payments_received_by' })
  receivedByUser: Relation<User>;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
