import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity.js';

@Entity('settings')
export class Setting {
  /** low_stock_threshold, shop_name, shop_address, telegram_chat_id, khr_rounding_step. */
  @PrimaryColumn({ type: 'varchar', length: 100, primaryKeyConstraintName: 'PK_settings' })
  key: string;

  @Column({ type: 'text' })
  value: string;

  @Column({ type: 'bigint', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'updated_by', foreignKeyConstraintName: 'FK_settings_updated_by' })
  updatedByUser: Relation<User> | null;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
