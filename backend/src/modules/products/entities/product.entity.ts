import { ApiHideProperty } from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { MoneyColumn } from '../../../common/money/money-column.decorator.js';
import { Category } from '../../categories/entities/category.entity.js';
import { Unit } from '../../units/entities/unit.entity.js';

/** Deactivate, never delete. */
@Entity('products')
@Unique('UQ_products_code', ['code'])
@Index('IDX_products_category_id', ['categoryId'])
@Index('IDX_products_is_active', ['isActive'])
// The mini unit is all there (unit, how many per main unit, price) or not at all.
@Check(
  'CHK_products_mini_unit',
  `num_nulls("mini_unit_id", "mini_per_unit", "mini_sell_price") IN (0, 3)`,
)
@Check('CHK_products_mini_per_unit_min', '"mini_per_unit" >= 2')
export class Product {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_products' })
  id: string;

  /** Code or barcode. */
  @Column({ type: 'varchar', length: 50 })
  code: string;

  /** pg_trgm GIN index, created by hand in the migration. */
  @Index('IDX_products_name_km_trgm', { synchronize: false })
  @Column({ type: 'varchar', length: 200 })
  nameKm: string;

  /** pg_trgm GIN index, created by hand in the migration. */
  @Index('IDX_products_name_en_trgm', { synchronize: false })
  @Column({ type: 'varchar', length: 200, nullable: true })
  nameEn: string | null;

  @Column({ type: 'bigint' })
  categoryId: string;

  @ManyToOne(() => Category, { nullable: false })
  @JoinColumn({ name: 'category_id', foreignKeyConstraintName: 'FK_products_category_id' })
  category: Relation<Category>;

  @Column({ type: 'bigint' })
  unitId: string;

  @ManyToOne(() => Unit, { nullable: false })
  @JoinColumn({ name: 'unit_id', foreignKeyConstraintName: 'FK_products_unit_id' })
  unit: Relation<Unit>;

  /** USD. */
  @MoneyColumn()
  buyPrice: string;

  /** USD. */
  @MoneyColumn()
  sellPrice: string;

  /** The smaller unit it is also sold in (a can from a case); null = sold in one unit only. */
  @Column({ type: 'bigint', nullable: true })
  miniUnitId: string | null;

  @ManyToOne(() => Unit, { nullable: true })
  @JoinColumn({ name: 'mini_unit_id', foreignKeyConstraintName: 'FK_products_mini_unit_id' })
  miniUnit: Relation<Unit> | null;

  /** Mini units in one main unit, e.g. 24. When set, stock is counted in mini units. */
  @Column({ type: 'int', nullable: true })
  miniPerUnit: number | null;

  /** USD per mini unit, set by the admin (not sell_price / mini_per_unit). */
  @MoneyColumn({ nullable: true })
  miniSellPrice: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /**
   * Storage key of the main image, `products/{id}/{uuid}.webp`; the thumbnail is the same key
   * ending in `-thumb.webp`. Never sent to clients: responses carry `imageUrl` / `thumbnailUrl`
   * (ProductsService.withImageUrls). Added after the original DBML (migration ProductImageKey).
   */
  @ApiHideProperty()
  @Exclude()
  @Column({ type: 'varchar', length: 255, nullable: true })
  imageKey: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
