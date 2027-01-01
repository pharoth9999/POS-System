import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { User } from '../../users/entities/user.entity.js';
import { Product } from './product.entity.js';

@Entity('product_price_history')
@Index('IDX_product_price_history_product_id_changed_at', ['productId', 'changedAt'])
export class ProductPriceHistory {
  @PrimaryGeneratedColumn('increment', {
    type: 'bigint',
    primaryKeyConstraintName: 'PK_product_price_history',
  })
  id: string;

  @Column({ type: 'bigint' })
  productId: string;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_product_price_history_product_id' })
  product: Relation<Product>;

  @MoneyColumn()
  buyPrice: string;

  @MoneyColumn()
  sellPrice: string;

  /** Null when the product had no mini unit. */
  @MoneyColumn({ nullable: true })
  miniSellPrice: string | null;

  @Column({ type: 'bigint', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'changed_by', foreignKeyConstraintName: 'FK_product_price_history_changed_by' })
  changedByUser: Relation<User> | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  changedAt: Date;
}
