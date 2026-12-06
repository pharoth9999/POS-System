import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

/** Postgres enum `location_type`. */
export enum LocationType {
  WAREHOUSE = 'WAREHOUSE',
  SHOP = 'SHOP',
  /** Virtual In Transit location. */
  TRANSIT = 'TRANSIT',
}

@Entity('locations')
@Unique('UQ_locations_code', ['code'])
export class Location {
  @PrimaryGeneratedColumn('increment', { type: 'bigint', primaryKeyConstraintName: 'PK_locations' })
  id: string;

  /** WH_A, WH_B, SHOP_C, IN_TRANSIT. */
  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'enum', enum: LocationType, enumName: 'location_type' })
  type: LocationType;

  /** True only for Shop C. */
  @Column({ type: 'boolean', default: false })
  canSell: boolean;

  /** Inactive locations take no stock in or out. Not in the original DBML (added 2026-12-02). */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
