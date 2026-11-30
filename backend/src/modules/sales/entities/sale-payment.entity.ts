import {
  Column,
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
import { ExchangeRate } from '../../settings/entities/exchange-rate.entity.js';
import { Sale } from './sale.entity.js';

/** Postgres enum `payment_direction`. */
export enum PaymentDirection {
  IN = 'IN',
  CHANGE = 'CHANGE',
}

@Entity('sale_payments')
@Index('IDX_sale_payments_sale_id', ['saleId'])
@Index('IDX_sale_payments_currency_direction', ['currency', 'direction'])
export class SalePayment {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_sale_payments' })
  id: string;

  @Column({ type: 'bigint' })
  saleId: string;

  @ManyToOne(() => Sale, (sale) => sale.payments, { nullable: false })
  @JoinColumn({ name: 'sale_id', foreignKeyConstraintName: 'FK_sale_payments_sale_id' })
  sale: Relation<Sale>;

  @Column({ type: 'enum', enum: PaymentMethod, enumName: 'payment_method' })
  method: PaymentMethod;

  @Column({
    type: 'enum',
    enum: PaymentDirection,
    enumName: 'payment_direction',
    default: PaymentDirection.IN,
  })
  direction: PaymentDirection;

  @Column({ type: 'enum', enum: CurrencyCode, enumName: 'currency_code' })
  currency: CurrencyCode;

  /** In the payment currency. */
  @MoneyColumn({ precision: 14 })
  amount: string;

  @Column({ type: 'bigint' })
  exchangeRateId: string;

  @ManyToOne(() => ExchangeRate, { nullable: false })
  @JoinColumn({ name: 'exchange_rate_id', foreignKeyConstraintName: 'FK_sale_payments_exchange_rate_id' })
  exchangeRate: Relation<ExchangeRate>;

  @RateColumn()
  rate: string;

  @MoneyColumn()
  amountUsd: string;
}
