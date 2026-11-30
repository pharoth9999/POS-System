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

  @QuantityColumn()
  quantity: string;

  /** Snapshot of sell_price. */
  @MoneyColumn()
  unitPrice: string;

  /** Snapshot of buy_price, for profit. */
  @MoneyColumn()
  unitCost: string;

  /** quantity x unit_price. */
  @MoneyColumn()
  lineTotal: string;
}
