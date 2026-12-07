import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogService } from '../../common/catalog.service.js';
import type { CreateUnitDto } from './dto/unit.dto.js';
import { Unit } from './entities/unit.entity.js';

@Injectable()
export class UnitsService extends CatalogService<CreateUnitDto> {
  constructor(db: DataSource) {
    super(db, Unit, { label: 'unit', productColumn: 'unit_id' });
  }
}
