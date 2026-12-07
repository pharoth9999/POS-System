import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogService } from '../../common/catalog.service.js';
import type { CreateCategoryDto } from './dto/category.dto.js';
import { Category } from './entities/category.entity.js';

@Injectable()
export class CategoriesService extends CatalogService<CreateCategoryDto> {
  constructor(db: DataSource) {
    super(db, Category, { label: 'category', productColumn: 'category_id' });
  }
}
