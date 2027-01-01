import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  Brackets,
  type DataSource,
  type EntityManager,
  In,
  QueryFailedError,
} from 'typeorm';
import { paginate } from '../../common/dto/pagination.dto.js';
import { money } from '../../common/money/money.js';
import { AuditService } from '../audit/audit.service.js';
import { CategoriesService } from '../categories/categories.service.js';
import { StorageService } from '../storage/storage.service.js';
import { UnitsService } from '../units/units.service.js';
import type {
  CreateProductDto,
  MiniUnitDto,
  ProductExportQueryDto,
  ProductFilters,
  ProductListQueryDto,
  UpdateProductDto,
} from './dto/product.dto.js';
import type { ProductImageUrlsDto } from './dto/product-response.dto.js';
import { type ProductExportFile, toProductExport } from './product-export.js';
import { ProductPriceHistory } from './entities/product-price-history.entity.js';
import { Product } from './entities/product.entity.js';
import {
  inUseMessage,
  isInUse,
  type ProductUsage,
  productUsage,
} from './product-usage.js';
import {
  thumbnailKey,
  toProductImages,
  type UploadedImage,
} from './product-image.js';

const WEBP = 'image/webp';
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';

/** Fields PATCH /products/:id can change, split by the audit action they produce. */
const PRICE_FIELDS = ['buyPrice', 'sellPrice', 'miniSellPrice'] as const;
const DETAIL_FIELDS = [
  'code',
  'nameKm',
  'nameEn',
  'categoryId',
  'unitId',
  'miniUnitId',
  'miniPerUnit',
  'note',
] as const;

/** The request's `mini` as columns; null clears all three. */
const miniColumns = (mini: MiniUnitDto | null) => ({
  miniUnitId: mini?.unitId ?? null,
  miniPerUnit: mini?.perUnit ?? null,
  miniSellPrice: mini?.sellPrice ?? null,
});

type ProductChanges = Omit<UpdateProductDto, 'mini'> &
  Partial<ReturnType<typeof miniColumns>>;

/** The ledger's ref_type for the rows that recount stock in a new mini unit. */
export const UNIT_CONVERSION_REF = 'unit_conversion';

/** `%` and `_` in a search are literal characters, not LIKE wildcards. */
const likeContains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly categories: CategoriesService,
    private readonly units: UnitsService,
  ) {}

  /**
   * One page of products with category, unit and image URLs. `search` matches the Khmer
   * name, English name or code anywhere (ILIKE, served by the pg_trgm GIN indexes on the
   * names). An exact code match (a scanned barcode) is listed first, then by Khmer name.
   */
  async findAll(query: ProductListQueryDto) {
    // Both joins are many-to-one (one row per product), so plain OFFSET/LIMIT is safe.
    const [items, total] = await this.listQuery(query)
      .offset(query.skip)
      .limit(query.limit)
      .getManyAndCount();
    return paginate(
      [items.map((product) => this.withImageUrls(product)), total],
      query,
    );
  }

  /** Every product matching the list filters, in list order, as a CSV or Excel file. */
  async export(query: ProductExportQueryDto): Promise<ProductExportFile> {
    const products = (await this.listQuery(query).getMany()).map((product) =>
      this.withImageUrls(product),
    );
    return toProductExport(products, query.format, new Date());
  }

  /**
   * The list query: filters and order shared by GET /products, the export and
   * GET /stock/products (which joins the stock at one location onto it). Alias `p`.
   */
  listQuery(filters: ProductFilters) {
    const qb = this.dataSource.manager
      .createQueryBuilder(Product, 'p')
      .innerJoinAndSelect('p.category', 'category')
      .innerJoinAndSelect('p.unit', 'unit')
      .leftJoinAndSelect('p.miniUnit', 'miniUnit');

    const search = filters.search?.trim();
    if (search) {
      qb.andWhere(
        new Brackets((where) =>
          where
            .where('p.nameKm ILIKE :term')
            .orWhere('p.nameEn ILIKE :term')
            .orWhere('p.code ILIKE :term'),
        ),
        { term: likeContains(search) },
      )
        .addSelect('(p.code = :exact)', 'exact_code')
        .setParameter('exact', search)
        .orderBy('exact_code', 'DESC');
    }
    if (filters.categoryId)
      qb.andWhere('p.categoryId = :categoryId', {
        categoryId: filters.categoryId,
      });
    if (filters.isActive !== undefined)
      qb.andWhere('p.isActive = :isActive', { isActive: filters.isActive });
    return qb.addOrderBy('p.nameKm', 'ASC').addOrderBy('p.id', 'ASC');
  }

  async findOne(id: string) {
    return this.withImageUrls(
      await this.loadForResponse(this.dataSource.manager, id),
    );
  }

  /**
   * Creates a product with a first price-history row and an audit row, in one transaction.
   * 400 for an unknown or inactive category/unit, 409 for a code that already exists.
   * `actorId` is null for the CSV import.
   */
  async create(dto: CreateProductDto, actorId: string | null) {
    const product = await this.onDuplicateCode(dto.code, () =>
      this.dataSource.transaction(async (manager) => {
        await this.categories.assertActive(
          manager,
          dto.categoryId,
          'categoryId',
        );
        await this.units.assertActive(manager, dto.unitId, 'unitId');
        const fields = {
          code: dto.code,
          nameKm: dto.nameKm,
          nameEn: dto.nameEn ?? null,
          categoryId: dto.categoryId,
          unitId: dto.unitId,
          buyPrice: dto.buyPrice,
          sellPrice: dto.sellPrice,
          ...miniColumns(dto.mini ?? null),
          note: dto.note?.trim() || null,
        };
        if (dto.mini)
          await this.assertMiniUnit(manager, dto.mini.unitId, dto.unitId);
        const { id } = await manager.save(manager.create(Product, fields));
        await manager.insert(ProductPriceHistory, {
          productId: id,
          buyPrice: dto.buyPrice,
          sellPrice: dto.sellPrice,
          miniSellPrice: fields.miniSellPrice,
          changedBy: actorId,
        });
        await this.audit.record(manager, {
          userId: actorId,
          action: 'CREATE',
          entity: 'product',
          entityId: id,
          after: fields,
        });
        return this.loadForResponse(manager, id);
      }),
    );
    return this.withImageUrls(product);
  }

  /**
   * Changes the sent fields. A price change writes a product_price_history row and a
   * CHANGE_PRICE audit row; other changes write an UPDATE audit row. Fields sent with
   * their current value change nothing, and a request that changes nothing writes nothing.
   */
  async update(
    id: string,
    { mini, ...sent }: UpdateProductDto,
    actorId: string,
  ) {
    const dto: ProductChanges = {
      ...sent,
      ...(mini === undefined ? {} : miniColumns(mini)),
    };
    if (Object.values(dto).every((value) => value === undefined))
      throw new BadRequestException('Provide at least one field');

    const product = await this.onDuplicateCode(dto.code, () =>
      this.dataSource.transaction(async (manager) => {
        // Balances before the product, the order sales and stock changes lock them in.
        if (mini)
          await manager.query(
            `SELECT 1 FROM "stock_levels" WHERE "product_id" = $1 ORDER BY "location_id" FOR UPDATE`,
            [id],
          );
        const current = await this.lockById(manager, id);
        const changed = (field: keyof ProductChanges) => {
          const next = dto[field];
          if (next === undefined) return false;
          const now = current[field];
          // A mini price can appear or go (null), unlike the other prices.
          return PRICE_FIELDS.includes(field as (typeof PRICE_FIELDS)[number]) &&
            next !== null &&
            now !== null
            ? !money(next as string).eq(now as string)
            : next !== now;
        };
        const prices = PRICE_FIELDS.filter(changed);
        const details = DETAIL_FIELDS.filter(changed);
        if (!prices.length && !details.length)
          return this.loadForResponse(manager, id);

        if (details.includes('categoryId'))
          await this.categories.assertActive(
            manager,
            dto.categoryId!,
            'categoryId',
          );
        if (details.includes('unitId'))
          await this.units.assertActive(manager, dto.unitId!, 'unitId');
        const miniUnitId =
          dto.miniUnitId === undefined ? current.miniUnitId : dto.miniUnitId;
        if (
          miniUnitId &&
          (details.includes('miniUnitId') || details.includes('unitId'))
        )
          await this.assertMiniUnit(
            manager,
            miniUnitId,
            dto.unitId ?? current.unitId,
            details.includes('miniUnitId'),
          );
        if (details.includes('miniPerUnit'))
          await this.changeMiniPerUnit(
            manager,
            current,
            dto.miniPerUnit!,
            actorId,
          );

        const pick = (from: object, fields: readonly string[]) =>
          Object.fromEntries(
            fields.map((field) => [
              field,
              (from as Record<string, unknown>)[field],
            ]),
          );
        await manager.update(
          Product,
          { id },
          pick(dto, [...prices, ...details]),
        );

        if (details.length)
          await this.audit.record(manager, {
            userId: actorId,
            action: 'UPDATE',
            entity: 'product',
            entityId: id,
            before: pick(current, details),
            after: pick(dto, details),
          });
        if (prices.length) {
          const updated = await manager.findOneByOrFail(Product, { id });
          // The mini price only where there is one.
          const priced = PRICE_FIELDS.filter(
            (field) => current[field] !== null || updated[field] !== null,
          );
          await manager.insert(ProductPriceHistory, {
            productId: id,
            buyPrice: updated.buyPrice,
            sellPrice: updated.sellPrice,
            miniSellPrice: updated.miniSellPrice,
            changedBy: actorId,
          });
          await this.audit.record(manager, {
            userId: actorId,
            action: 'CHANGE_PRICE',
            entity: 'product',
            entityId: id,
            before: pick(current, priced),
            after: pick(updated, priced),
          });
        }
        return this.loadForResponse(manager, id);
      }),
    );
    return this.withImageUrls(product);
  }

  /** Deactivate (hidden from the POS, old sales keep working) or reactivate. Never deletes. */
  async setActive(id: string, isActive: boolean, actorId: string) {
    const product = await this.dataSource.transaction(async (manager) => {
      const current = await this.lockById(manager, id);
      if (current.isActive !== isActive) {
        await manager.update(Product, { id }, { isActive });
        await this.audit.record(manager, {
          userId: actorId,
          action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
          entity: 'product',
          entityId: id,
          before: { isActive: current.isActive },
          after: { isActive },
        });
      }
      return this.loadForResponse(manager, id);
    });
    return this.withImageUrls(product);
  }

  /** 400 unless the mini unit differs from the main one and (when it is new) is active. */
  private async assertMiniUnit(
    manager: EntityManager,
    miniUnitId: string,
    unitId: string,
    checkActive = true,
  ): Promise<void> {
    if (miniUnitId === unitId)
      throw new BadRequestException(
        'mini.unitId must be a different unit from unitId',
      );
    if (checkActive)
      await this.units.assertActive(manager, miniUnitId, 'mini.unitId');
  }

  /**
   * Checks a new `mini_per_unit` and, when a used product gets its first mini unit, recounts
   * its stock: 5 cases become 120 cans at every location, each with a ledger row (+115), so the
   * balance stays the sum of the movements. Sales, purchases and transfers keep the unit they
   * were saved with. 409 when the number would change or go on a used product (its stock is
   * already counted in that unit), or while a transfer with the product is open.
   * The caller holds the balances and the product row locked.
   */
  private async changeMiniPerUnit(
    manager: EntityManager,
    product: Product,
    next: number | null,
    actorId: string,
  ): Promise<void> {
    const usage = (await productUsage(manager, [product.id])).get(product.id);
    if (!usage || !isInUse(usage)) return;
    if (product.miniPerUnit !== null || next === null)
      throw new ConflictException(
        'The mini unit is fixed once the product has stock or sales. Only its name and price can change.',
      );
    const [open] = (await manager.query(
      `SELECT 1 FROM "transfer_lines" l JOIN "transfers" t ON t."id" = l."transfer_id"
       WHERE l."product_id" = $1
         AND (t."status" IN ('REQUESTED', 'IN_TRANSIT') OR l."resolution" = 'PENDING') LIMIT 1`,
      [product.id],
    )) as unknown[];
    if (open)
      throw new ConflictException(
        'This product is in an open transfer. Receive it first, then add the mini unit.',
      );
    await manager.query(
      `INSERT INTO "stock_movements"
         ("product_id", "location_id", "qty_change", "mini_per_unit", "type", "ref_type", "unit_cost", "user_id", "note")
       SELECT "product_id", "location_id", "quantity" * ($2::int - 1), $2::int, 'ADJUSTMENT', $3, $4, $5,
              'Counted in the mini unit: ' || $2::int || ' per unit'
       FROM "stock_levels" WHERE "product_id" = $1 AND "quantity" > 0`,
      [product.id, next, UNIT_CONVERSION_REF, product.buyPrice, actorId],
    );
    await manager.query(
      `UPDATE "stock_levels" SET "quantity" = "quantity" * $2::int, "updated_at" = now()
       WHERE "product_id" = $1`,
      [product.id, next],
    );
  }

  /** Sales, purchases, transfers and stock rows per product (see product-usage.ts). */
  usage(
    manager: EntityManager,
    ids: string[],
  ): Promise<Map<string, ProductUsage>> {
    return productUsage(manager, ids);
  }

  /**
   * Deletes a product nothing uses, with its own rows (price history, low-stock alerts) and,
   * after the commit, its image files. 409 with the counts if anything uses it: mark it inactive
   * instead. The product row is locked FOR UPDATE first, so a sale or stock change for it waits
   * (its foreign-key check needs a KEY SHARE lock) and then fails, instead of slipping in
   * between the check and the delete.
   */
  async remove(id: string, actorId: string): Promise<void> {
    let imageKey: string | null = null;
    try {
      await this.dataSource.transaction(async (manager) => {
        const product = await this.lockById(manager, id);
        const usage = (await productUsage(manager, [id])).get(id);
        const message = usage && inUseMessage(usage);
        if (message) throw new ConflictException(message);

        imageKey = product.imageKey;
        await manager.query(
          `DELETE FROM "low_stock_alerts" WHERE "product_id" = $1`,
          [id],
        );
        await manager.delete(ProductPriceHistory, { productId: id });
        await manager.delete(Product, { id });
        await this.audit.record(manager, {
          userId: actorId,
          action: 'DELETE',
          entity: 'product',
          entityId: id,
          before: {
            code: product.code,
            nameKm: product.nameKm,
            nameEn: product.nameEn,
            categoryId: product.categoryId,
            unitId: product.unitId,
            buyPrice: product.buyPrice,
            sellPrice: product.sellPrice,
            miniUnitId: product.miniUnitId,
            miniPerUnit: product.miniPerUnit,
            miniSellPrice: product.miniSellPrice,
            isActive: product.isActive,
            imageKey: product.imageKey,
          },
          after: null,
        });
      });
    } catch (error) {
      // A table added later that points at products, not counted above.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code ===
          PG_FOREIGN_KEY_VIOLATION
      )
        throw new ConflictException(
          'This product is still in use. Mark it inactive instead.',
        );
      throw error;
    }
    await this.deleteImageFiles(imageKey);
  }

  /**
   * Loads the products for a stock change, keyed by id. Every id must exist;
   * with `activeOnly`, every product must also be active. Call it after locking the balances
   * (StockService.lockAvailable), so a mini unit added meanwhile is seen.
   */
  async findForStockChange(
    manager: EntityManager,
    ids: string[],
    { activeOnly }: { activeOnly: boolean },
  ): Promise<Map<string, Product>> {
    const products = await manager.find(Product, {
      where: { id: In(ids) },
      relations: { unit: true, miniUnit: true },
    });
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
   * A purchase sets each product's buy price to the line's USD unit cost, inside the
   * purchase's transaction. Rows are locked FOR UPDATE in id order (like a manual price edit),
   * and only real changes are written: the product, a product_price_history row and a
   * CHANGE_PRICE audit row that names the purchase. Sell prices never change here.
   * Returns the products whose cost changed.
   */
  async applyPurchaseCosts(
    manager: EntityManager,
    costs: Array<{ productId: string; buyPrice: string }>,
    actorId: string,
    purchaseId: string,
  ): Promise<Array<{ productId: string; before: string; after: string }>> {
    const changes: Array<{ productId: string; before: string; after: string }> =
      [];
    const sorted = [...costs].sort((a, b) =>
      BigInt(a.productId) < BigInt(b.productId) ? -1 : 1,
    );
    for (const { productId, buyPrice } of sorted) {
      const current = await this.lockById(manager, productId);
      if (money(buyPrice).eq(current.buyPrice)) continue;
      await manager.update(Product, { id: productId }, { buyPrice });
      await manager.insert(ProductPriceHistory, {
        productId,
        buyPrice,
        sellPrice: current.sellPrice,
        miniSellPrice: current.miniSellPrice,
        changedBy: actorId,
      });
      await this.audit.record(manager, {
        userId: actorId,
        action: 'CHANGE_PRICE',
        entity: 'product',
        entityId: productId,
        before: { buyPrice: current.buyPrice, sellPrice: current.sellPrice },
        after: { buyPrice, sellPrice: current.sellPrice, purchaseId },
      });
      changes.push({ productId, before: current.buyPrice, after: buyPrice });
    }
    return changes;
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
    actorId: string | null,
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
        return this.loadForResponse(manager, productId);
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
      if (!oldKey) return this.loadForResponse(manager, productId);
      await manager.update(Product, { id: productId }, { imageKey: null });
      await this.audit.record(manager, {
        userId: actorId,
        action: 'REMOVE_IMAGE',
        entity: 'product',
        entityId: productId,
        before: { imageKey: oldKey },
        after: { imageKey: null },
      });
      return this.loadForResponse(manager, productId);
    });

    await this.deleteImageFiles(oldKey);
    return this.withImageUrls(product);
  }

  private async findById(id: string): Promise<Product> {
    const product = await this.dataSource.manager.findOneBy(Product, { id });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  /** The product with its category and unit, as every /products route returns it. 404 if unknown. */
  private async loadForResponse(manager: EntityManager, id: string) {
    const product = await manager.findOne(Product, {
      where: { id },
      relations: { category: true, unit: true, miniUnit: true },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  /** Turns the UQ_products_code violation into a 409 that names the code. */
  private async onDuplicateCode<T>(
    code: string | undefined,
    write: () => Promise<T>,
  ): Promise<T> {
    try {
      return await write();
    } catch (error) {
      const driverError =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string; constraint?: string })
          : undefined;
      if (
        driverError?.code === PG_UNIQUE_VIOLATION &&
        driverError.constraint === 'UQ_products_code'
      )
        throw new ConflictException(`Product code ${code} already exists`);
      throw error;
    }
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
