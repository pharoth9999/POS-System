import { ApiHideProperty } from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import {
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
