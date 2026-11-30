import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

/** Deactivate, never delete. */
@Entity('suppliers')
@Unique('UQ_suppliers_name', ['name'])
@Index('IDX_suppliers_phone', ['phone'])
export class Supplier {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_suppliers' })
  id: string;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  /** Contact person. */
  @Column({ type: 'varchar', length: 150, nullable: true })
  contactName: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  /** Telegram username or number. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  telegram: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
