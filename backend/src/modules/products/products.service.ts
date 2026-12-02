import { BadRequestException, Injectable } from '@nestjs/common';
import { type EntityManager, In } from 'typeorm';
import { Product } from './entities/product.entity.js';

@Injectable()
export class ProductsService {
  /**
   * Loads the products for a stock change, keyed by id. Every id must exist;
   * with `activeOnly`, every product must also be active.
   */
  async findForStockChange(
    manager: EntityManager,
    ids: string[],
    { activeOnly }: { activeOnly: boolean },
  ): Promise<Map<string, Product>> {
    const products = await manager.findBy(Product, { id: In(ids) });
    const byId = new Map(products.map((product) => [product.id, product]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length)
      throw new BadRequestException(
        `Products not found: ${missing.join(', ')}`,
      );
    if (activeOnly) {
      const inactive = products
        .filter((product) => !product.isActive)
        .map((product) => product.code);
      if (inactive.length)
        throw new BadRequestException(
          `Products are inactive: ${inactive.join(', ')}`,
        );
    }
    return byId;
  }
}
