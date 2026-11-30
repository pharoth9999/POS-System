import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, type Relation } from 'typeorm';
import { Location } from '../../locations/entities/location.entity.js';
import { Product } from '../../products/entities/product.entity.js';

/** Stops repeat alerts for the same product and location. */
@Entity('low_stock_alerts')
export class LowStockAlert {
  @PrimaryColumn({ type: 'bigint', primaryKeyConstraintName: 'PK_low_stock_alerts' })
  locationId: string;

  @PrimaryColumn({ type: 'bigint', primaryKeyConstraintName: 'PK_low_stock_alerts' })
  productId: string;

  @ManyToOne(() => Location, { nullable: false })
  @JoinColumn({ name: 'location_id', foreignKeyConstraintName: 'FK_low_stock_alerts_location_id' })
  location: Relation<Location>;

  @ManyToOne(() => Product, { nullable: false })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_low_stock_alerts_product_id' })
  product: Relation<Product>;

  @Column({ type: 'timestamptz' })
  alertedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  clearedAt: Date | null;
}
