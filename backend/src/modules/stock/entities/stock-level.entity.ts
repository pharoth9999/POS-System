import {
  Check,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { QuantityColumn } from '../../../common/columns/decimal-column.decorator.js';
import { Location } from '../../locations/entities/location.entity.js';
import { Product } from '../../products/entities/product.entity.js';

/** Cached balance = SUM(stock_movements.qty_change). Updated in the same transaction. */
@Entity('stock_levels')
@Check('CHK_stock_levels_quantity_non_negative', '"quantity" >= 0')
export class StockLevel {
  @PrimaryColumn({ type: 'bigint', primaryKeyConstraintName: 'PK_stock_levels' })
  locationId: string;

  @PrimaryColumn({ type: 'bigint', primaryKeyConstraintName: 'PK_stock_levels' })
  productId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'location_id', foreignKeyConstraintName: 'FK_stock_levels_location_id' })
  location: Relation<Location>;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_stock_levels_product_id' })
  product: Relation<Product>;

  @QuantityColumn({ default: 0 })
  quantity: string;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
