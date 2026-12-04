import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('units')
@Unique('UQ_units_name_en', ['nameEn'])
@Unique('UQ_units_name_km', ['nameKm'])
export class Unit {
  @PrimaryGeneratedColumn('increment', {
    type: 'bigint',
    primaryKeyConstraintName: 'PK_units',
  })
  id: string;

  @Column({ type: 'varchar', length: 50 })
  nameKm: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  nameEn: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  abbreviation: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
