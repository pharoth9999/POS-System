import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';

/** Levels are labels only: no member discount. */
@Entity('member_levels')
@Unique('UQ_member_levels_name', ['name'])
export class MemberLevel {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_member_levels' })
  id: string;

  /** Silver, Gold, Diamond. */
  @Column({ type: 'varchar', length: 50 })
  name: string;

  /** Threshold set by the admin. */
  @MoneyColumn()
  minTotalSpend: string;

  @Column({ type: 'int' })
  sortOrder: number;
}
