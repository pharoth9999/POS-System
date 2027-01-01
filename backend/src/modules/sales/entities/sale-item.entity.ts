import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { QuantityColumn } from '../../../common/columns/decimal-column.decorator.js';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Product } from '../../products/entities/product.entity.js';
import { Sale } from './sale.entity.js';

@Entity('sale_items')
@Index('IDX_sale_items_sale_id', ['saleId'])
@Index('IDX_sale_items_product_id', ['productId'])
export class SaleItem {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_sale_items' })
  id: string;

  @Column({ type: 'bigint' })
  saleId: string;

  @ManyToOne(() => Sale, (sale) => sale.items, { nullable: false })
  @JoinColumn({ name: 'sale_id', foreignKeyConstraintName: 'FK_sale_items_sale_id' })
  sale: Relation<Sale>;

  @Column({ type: 'bigint' })
  productId: string;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_sale_items_product_id' })
  product: Relation<Product>;

  /** Snapshot. */
  @Column({ type: 'varchar', length: 200 })
  productName: string;

  /** In the unit it was sold in. */
  @QuantityColumn()
  quantity: string;

  /** Set = sold by the mini unit, this many per main unit; null = sold by the main unit. */
  @Column({ type: 'int', nullable: true })
  miniPerUnit: number | null;

  /** Snapshot of the sold unit's Khmer name. Null when the product had only one unit. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  unitName: string | null;

  /** Snapshot of the sell price of the sold unit (sell_price or mini_sell_price). */
  @MoneyColumn()
  unitPrice: string;

  /** Snapshot of buy_price (per main unit), for profit. */
  @MoneyColumn()
  unitCost: string;

  /** quantity x unit_price. */
  @MoneyColumn()
  lineTotal: string;
}
