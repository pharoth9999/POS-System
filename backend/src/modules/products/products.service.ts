import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type DataSource, type EntityManager, In } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { StorageService } from '../storage/storage.service.js';
import type { ProductImageUrlsDto } from './dto/product-response.dto.js';
import { Product } from './entities/product.entity.js';
import {
  thumbnailKey,
  toProductImages,
  type UploadedImage,
} from './product-image.js';

const WEBP = 'image/webp';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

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

  /**
   * Adds `imageUrl` and `thumbnailUrl` to a loaded product. Call it on every product a route
   * returns. `imageKey` itself is @Exclude()d, so clients only ever see the public URLs.
   */
  withImageUrls<T extends Product>(product: T): T & ProductImageUrlsDto {
    const key = product.imageKey;
    return Object.assign(product, {
      imageUrl: key ? this.storage.getPublicUrl(key) : null,
      thumbnailUrl: key ? this.storage.getPublicUrl(thumbnailKey(key)) : null,
    });
  }

  /**
   * Sets or replaces the product's image. Order matters, so the database never points at
   * files that don't exist:
   * 1. convert, then upload the new files under a new uuid key;
   * 2. in one transaction, lock the product row, swap image_key and write the audit row;
   * 3. after the commit, delete the old files.
   * If step 2 fails, the new files are deleted again.
   */
  async setImage(
    productId: string,
    file: UploadedImage | undefined,
    actorId: string,
  ): Promise<Product & ProductImageUrlsDto> {
    await this.findById(productId);
    const images = await toProductImages(file);

    const key = `products/${productId}/${randomUUID()}.webp`;
    try {
      await Promise.all([
        this.storage.upload(key, images.main, WEBP),
        this.storage.upload(thumbnailKey(key), images.thumbnail, WEBP),
      ]);
    } catch (error) {
      await this.deleteImageFiles(key);
      this.logger.error(`Image upload failed for product ${productId}`, error);
      throw new ServiceUnavailableException(
        'Image storage is not available. Try again later.',
      );
    }

    let oldKey: string | null = null;
    let product: Product;
    try {
      product = await this.dataSource.transaction(async (manager) => {
        const locked = await this.lockById(manager, productId);
        oldKey = locked.imageKey;
        await manager.update(Product, { id: productId }, { imageKey: key });
        await this.audit.record(manager, {
          userId: actorId,
          action: 'SET_IMAGE',
          entity: 'product',
          entityId: productId,
          before: { imageKey: oldKey },
          after: { imageKey: key },
        });
        return manager.findOneByOrFail(Product, { id: productId });
      });
    } catch (error) {
      await this.deleteImageFiles(key);
      throw error;
    }

    await this.deleteImageFiles(oldKey);
    return this.withImageUrls(product);
  }

  /**
   * Clears image_key, then deletes the files. Removing an image from a product that has
   * none is not an error: the product comes back unchanged.
   */
  async removeImage(
    productId: string,
    actorId: string,
  ): Promise<Product & ProductImageUrlsDto> {
    let oldKey: string | null = null;
    const product = await this.dataSource.transaction(async (manager) => {
      const locked = await this.lockById(manager, productId);
      oldKey = locked.imageKey;
      if (!oldKey) return locked;
      await manager.update(Product, { id: productId }, { imageKey: null });
      await this.audit.record(manager, {
        userId: actorId,
        action: 'REMOVE_IMAGE',
        entity: 'product',
        entityId: productId,
        before: { imageKey: oldKey },
        after: { imageKey: null },
      });
      return manager.findOneByOrFail(Product, { id: productId });
    });

    await this.deleteImageFiles(oldKey);
    return this.withImageUrls(product);
  }

  private async findById(id: string): Promise<Product> {
    const product = await this.dataSource.manager.findOneBy(Product, { id });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  /** SELECT ... FOR UPDATE: two image changes to one product run one after the other. */
  private async lockById(manager: EntityManager, id: string): Promise<Product> {
    const product = await manager.findOne(Product, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  /**
   * Best effort: the database no longer points at these files, so a failed delete only
   * leaves an orphan file behind. It's logged, and the request still succeeds.
   */
  private async deleteImageFiles(key: string | null): Promise<void> {
    if (!key) return;
    const results = await Promise.allSettled([
      this.storage.delete(key),
      this.storage.delete(thumbnailKey(key)),
    ]);
    for (const result of results) {
      if (result.status === 'rejected')
        this.logger.warn(
          `Could not delete image files for ${key}: ${String(result.reason)}`,
        );
    }
  }
}
