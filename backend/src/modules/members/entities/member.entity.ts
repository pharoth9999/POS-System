import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { DebtPayment } from '../../debts/entities/debt-payment.entity.js';
import { Sale } from '../../sales/entities/sale.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { MemberLevel } from './member-level.entity.js';

/** Postgres sequence for member codes, created in migration MembersCodeSeqAndSoftDelete. */
export const MEMBER_CODE_SEQUENCE = 'member_code_seq';

export function formatMemberCode(sequenceValue: string | number): string {
  return `MBR-${String(sequenceValue).padStart(5, '0')}`;
}

/** visit_count, total_spend, debt_balance are cached and updated in the sale transaction. */
@Entity('members')
@Unique('UQ_members_code', ['code'])
@Unique('UQ_members_phone', ['phone'])
export class Member {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_members' })
  id: string;

  @Column({ type: 'varchar', length: 30 })
  code: string;

  /** pg_trgm GIN index, created by hand in the migration. */
  @Index('IDX_members_name_trgm', { synchronize: false })
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  @Column({ type: 'bigint', nullable: true })
  levelId: string | null;

  @ManyToOne(() => MemberLevel, { nullable: true })
  @JoinColumn({ name: 'level_id', foreignKeyConstraintName: 'FK_members_level_id' })
  level: Relation<MemberLevel> | null;

  @Column({ type: 'int', default: 0 })
  visitCount: number;

  /** USD. Sum of completed sale totals; recomputed on void. */
  @MoneyColumn({ default: 0 })
  totalSpend: string;

  @MoneyColumn({ default: 0 })
  debtBalance: string;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ type: 'bigint', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'FK_members_created_by' })
  createdByUser: Relation<User> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => Sale, (sale) => sale.member)
  sales: Relation<Sale[]>;

  @OneToMany(() => DebtPayment, (payment) => payment.member)
  debtPayments: Relation<DebtPayment[]>;
}
