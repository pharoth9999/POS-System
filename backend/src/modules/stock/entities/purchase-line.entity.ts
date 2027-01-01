import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { QuantityColumn } from '../../../common/columns/decimal-column.decorator.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Product } from '../../products/entities/product.entity.js';
import { Purchase } from './purchase.entity.js';

@Entity('purchase_lines')
export class PurchaseLine {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_purchase_lines' })
  id: string;

  @Column({ type: 'bigint' })
  purchaseId: string;

  @ManyToOne(() => Purchase, (purchase) => purchase.lines, { nullable: false })
  @JoinColumn({ name: 'purchase_id', foreignKeyConstraintName: 'FK_purchase_lines_purchase_id' })
  purchase: Relation<Purchase>;

  @Column({ type: 'bigint' })
  productId: string;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_purchase_lines_product_id' })
  product: Relation<Product>;

  @QuantityColumn()
  quantity: string;

  /** Set = the quantities count mini units, this many per main unit; null = main units. */
  @Column({ type: 'int', nullable: true })
  miniPerUnit: number | null;

  /** Per main unit. */
  @MoneyColumn()
  unitCostUsd: string;
}
