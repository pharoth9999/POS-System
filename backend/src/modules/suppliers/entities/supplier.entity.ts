import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/** Only a code and a name (no contact details). Deleted only while no purchase names it. */
@Entity('suppliers')
@Unique('UQ_suppliers_code', ['code'])
@Unique('UQ_suppliers_name', ['name'])
export class Supplier {
  @PrimaryGeneratedColumn('increment', {
    type: 'bigint',
    primaryKeyConstraintName: 'PK_suppliers',
  })
  id: string;

  /** Typed by the admin, e.g. "ABV". Unique, ignoring case. */
  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
