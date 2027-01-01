import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Decimal } from 'decimal.js';
import { Brackets, type DataSource, type EntityManager } from 'typeorm';
import { paginate } from '../../common/dto/pagination.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.service.js';
import type { Location } from '../locations/entities/location.entity.js';
import { LocationsService } from '../locations/locations.service.js';
import type { Product } from '../products/entities/product.entity.js';
import { ProductsService } from '../products/products.service.js';
import { MovementType } from '../stock/entities/stock-movement.entity.js';
import { StockService, sortIds } from '../stock/stock.service.js';
import { OutboxKind } from '../telegram/entities/telegram-outbox.entity.js';
import { TelegramService } from '../telegram/telegram.service.js';
import type {
  CreateTransferDto,
  ReceiveTransferDto,
  ResolveShortageDto,
  TransferListQueryDto,
} from './dto/transfer.dto.js';
import {
  ShortageReason,
  ShortageResolution,
  TransferLine,
} from './entities/transfer-line.entity.js';
import { Transfer, TransferStatus } from './entities/transfer.entity.js';

/** The only two routes (docs/features/transfers.md). Keyed `FROM>TO` by location code. */
const ROUTES = new Set(['WH_A>WH_B', 'WH_B>SHOP_C']);
/** The one route where the cashier requests, cancels and receives (for Shop C). */
const CASHIER_ROUTE = 'WH_B>SHOP_C';
const REF_TYPE = 'transfer';
const NOTE_REQUIRED = new Set([ShortageReason.OTHER]);

type TelegramEvent =
  | 'REQUESTED'
  | 'CANCELLED'
  | 'SENT'
  | 'RECEIVED'
  | 'RECEIVED_SHORT'
  | 'RECEIVED_OVER';

/**
 * Stock transfers WH_A → WH_B → SHOP_C: request (stock held at the sender), send (sender →
 * IN_TRANSIT), receive (IN_TRANSIT → receiver, shortages stay in IN_TRANSIT), resolve a shortage
 * (LOSS or RETURNED). Every action is one transaction: stock movements through StockService,
 * an audit_log row and a telegram_outbox row.
 */
@Injectable()
export class TransfersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly stock: StockService,
    private readonly products: ProductsService,
    private readonly locations: LocationsService,
    private readonly audit: AuditService,
    private readonly telegram: TelegramService,
  ) {}

  /** Newest first, with locations, lines, products and who did what. */
  async findAll(query: TransferListQueryDto) {
    // Order by the transfer only: with a line column here, TypeORM's paging counts lines, so one
    // transfer with many products fills the page and hides the others. Lines are sorted below.
    const qb = this.detailQuery(this.dataSource.manager)
      .orderBy('t.id', 'DESC')
      .skip(query.skip)
      .take(query.limit);
    if (query.status)
      qb.andWhere('t.status = :status', { status: query.status });
    if (query.fromLocationId)
      qb.andWhere('t.fromLocationId = :from', { from: query.fromLocationId });
    if (query.toLocationId)
      qb.andWhere('t.toLocationId = :to', { to: query.toLocationId });

    // search: the transfer's code ("TRF-2026-0012", "TRF-0012", "12") or any line's product code / name.
    // EXISTS keeps every line of a matching transfer in the result, not only the matching one.
    const search = query.search?.trim();
    if (search) {
      const [, year, id] =
        /^(?:TRF-?)?(?:(\d{4})-)?0*(\d{1,18})$/i.exec(search) ?? [];
      qb.andWhere(
        new Brackets((where) => {
          if (id && year)
            where.orWhere(
              `(t.id = :searchId AND EXTRACT(YEAR FROM t.createdAt AT TIME ZONE 'Asia/Phnom_Penh') = :year)`,
              { searchId: id, year },
            );
          else if (id) where.orWhere('t.id = :searchId', { searchId: id });
          where.orWhere(
            `EXISTS (SELECT 1 FROM "transfer_lines" sl JOIN "products" sp ON sp."id" = sl."product_id"
              WHERE sl."transfer_id" = "t"."id"
              AND (sp."code" ILIKE :term OR sp."name_km" ILIKE :term OR sp."name_en" ILIKE :term))`,
            { term: `%${search.replace(/[\\%_]/g, '\\$&')}%` },
          );
        }),
      );
    }
    const [items, total] = await qb.getManyAndCount();
    for (const item of items) item.lines = sortByProduct(item.lines);
    return paginate(
      [items.map((item) => this.withProductImages(item)), total],
      query,
    );
  }

  findOne(id: string): Promise<Transfer> {
    return this.load(this.dataSource.manager, id);
  }

  /** Short lines waiting for an admin (resolution PENDING), oldest first. */
  async findPendingShortages(query: TransferListQueryDto) {
    return paginate(
      await this.dataSource.manager
        .createQueryBuilder(TransferLine, 'line')
        .innerJoinAndSelect('line.product', 'product')
        .innerJoinAndSelect('line.transfer', 't')
        .innerJoinAndSelect('t.fromLocation', 'fromLocation')
        .innerJoinAndSelect('t.toLocation', 'toLocation')
        .where('line.resolution = :pending', {
          pending: ShortageResolution.PENDING,
        })
        .orderBy('t.receivedAt', 'ASC')
        .addOrderBy('line.id', 'ASC')
        .skip(query.skip)
        .take(query.limit)
        .getManyAndCount(),
      query,
    );
  }

  /**
   * The receiver asks the sender for stock, and it ships at once (since 2026-12-11 there is no
   * waiting REQUESTED step): each quantity must fit the sender's available stock, then moves
   * sender → IN_TRANSIT. qty_requested = qty_sent; the requester is also the sender. Status
   * IN_TRANSIT, so the receiver confirms what arrived next.
   */
  request(dto: CreateTransferDto, actor: AuthUser): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const { from, to } = await this.route(manager, dto, actor, 'request');
      return this.shipNow(manager, dto, actor, from, to, true);
    });
  }

  /** The sender ships without a request (e.g. a regular refill), from available stock. */
  sendDirect(dto: CreateTransferDto, actor: AuthUser): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const { from, to } = await this.route(manager, dto, actor, 'send');
      return this.shipNow(manager, dto, actor, from, to, false);
    });
  }

  /**
   * Sends a request: exactly the requested quantities move sender → IN_TRANSIT.
   * Can't fail for lack of stock, because the quantities were held. Only for requests made
   * before 2026-12-11, which waited as REQUESTED; new requests ship when they are made.
   */
  send(id: string, actor: AuthUser): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.lock(manager, id, TransferStatus.REQUESTED);
      const from = transfer.fromLocation;
      const lines = await manager.findBy(TransferLine, { transferId: id });
      const products = await this.products.findForStockChange(
        manager,
        lines.map((line) => line.productId),
        { activeOnly: false },
      );
      // Lock the sender's rows like every other stock change, in product order.
      await this.stock.lockAvailable(
        manager,
        from.id,
        lines.map((line) => line.productId),
      );
      for (const line of lines)
        await manager.update(TransferLine, line.id, {
          qtySent: line.qtyRequested,
        });
      await manager.update(Transfer, id, {
        status: TransferStatus.IN_TRANSIT,
        sentBy: actor.id,
        sentAt: new Date(),
      });
      await this.moveToTransit(
        manager,
        id,
        from,
        lines.map((line) => ({
          productId: line.productId,
          qtySent: line.qtyRequested!,
        })),
        products,
        actor,
      );
      return this.finish(manager, id, actor, 'SENT', 'TRANSFER_SEND');
    });
  }

  /**
   * The requester takes a request back before it's sent. The hold is released; no stock moves.
   * Only for requests still REQUESTED from before 2026-12-11.
   */
  cancel(id: string, actor: AuthUser): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.lock(manager, id, TransferStatus.REQUESTED);
      this.assertCashierRoute(transfer, actor);
      await manager.update(Transfer, id, {
        status: TransferStatus.CANCELLED,
        cancelledBy: actor.id,
        cancelledAt: new Date(),
      });
      return this.finish(manager, id, actor, 'CANCELLED', 'TRANSFER_CANCEL');
    });
  }

  /**
   * The receiver confirms what arrived in good condition, per line. qty_received moves
   * IN_TRANSIT → receiver; a shortage is written off. A short line needs a reason; OTHER also
   * needs a note. More than sent means the sender miscounted: the extra leaves the sender now
   * (409 if it isn't available there), so both balances match the real goods.
   */
  receive(
    id: string,
    dto: ReceiveTransferDto,
    actor: AuthUser,
  ): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await this.lock(manager, id, TransferStatus.IN_TRANSIT);
      this.assertCashierRoute(transfer, actor);
      const lines = await manager.findBy(TransferLine, { transferId: id });
      const byProduct = new Map(
        dto.lines.map((line) => [line.productId, line]),
      );
      const expected = lines.map((line) => line.productId);
      if (
        byProduct.size !== dto.lines.length ||
        dto.lines.length !== lines.length ||
        expected.some((productId) => !byProduct.has(productId))
      )
        throw new BadRequestException(
          `Send every line of the transfer once (products: ${sortIds(expected).join(', ')})`,
        );

      const problems: string[] = [];
      const received = lines.map((line) => {
        const input = byProduct.get(line.productId)!;
        const short = new Decimal(line.qtySent!).minus(input.qtyReceived);
        if (short.lte(0) && (input.reason || input.receiveNote))
          problems.push(
            `product ${line.productId}: reason and receiveNote are only for short lines`,
          );
        else if (short.gt(0) && !input.reason)
          problems.push(
            `product ${line.productId}: a short line needs a reason`,
          );
        else if (
          short.gt(0) &&
          NOTE_REQUIRED.has(input.reason!) &&
          !input.receiveNote
        )
          problems.push(
            `product ${line.productId}: ${input.reason} needs a receiveNote saying what happened`,
          );
        return { line, input, short };
      });
      if (problems.length) throw new BadRequestException(problems);

      const products = await this.products.findForStockChange(
        manager,
        expected,
        {
          activeOnly: false,
        },
      );
      const extras = received
        .filter(({ short }) => short.isNegative())
        .map(({ line, short }) => ({
          productId: line.productId,
          quantity: short.negated().toFixed(),
        }));
      if (extras.length) {
        await this.checkAvailable(manager, transfer.fromLocation, extras, {
          activeOnly: false,
        });
        await this.moveToTransit(
          manager,
          id,
          transfer.fromLocation,
          extras.map(({ productId, quantity }) => ({
            productId,
            qtySent: quantity,
          })),
          products,
          actor,
        );
      }
      const transit = await this.transitLocation(manager);
      const now = new Date();
      // Since 2026-12-11 a shortage is written off on receipt (LOSS): nothing waits in IN_TRANSIT
      // for an admin. Older lines still PENDING can be resolved with resolveShortage().
      for (const { line, input, short } of received) {
        await manager.update(TransferLine, line.id, {
          qtyReceived: input.qtyReceived,
          reason: short.gt(0) ? input.reason! : null,
          receiveNote: short.gt(0) ? (input.receiveNote ?? null) : null,
          resolution: short.gt(0) ? ShortageResolution.LOSS : null,
          resolvedBy: short.gt(0) ? actor.id : null,
          resolvedAt: short.gt(0) ? now : null,
        });
      }
      for (const { line, input, short } of sortByProduct(received)) {
        const product = products.get(line.productId)!;
        const move = {
          product,
          refType: REF_TYPE,
          refId: id,
          userId: actor.id,
        };
        if (short.gt(0))
          await this.stock.move(manager, {
            ...move,
            locationId: transit.id,
            qtyChange: short.negated().toFixed(),
            type: MovementType.TRANSFER_LOSS,
          });
        if (new Decimal(input.qtyReceived).isZero()) continue;
        await this.stock.move(manager, {
          ...move,
          locationId: transit.id,
          qtyChange: new Decimal(input.qtyReceived).negated().toFixed(),
          type: MovementType.TRANSFER_OUT,
        });
        await this.stock.move(manager, {
          ...move,
          locationId: transfer.toLocationId,
          qtyChange: input.qtyReceived,
          type: MovementType.TRANSFER_IN,
        });
      }

      // A transfer with both short and extra lines counts as short: that's the loss to look at.
      const status = received.some(({ short }) => short.gt(0))
        ? TransferStatus.RECEIVED_SHORT
        : extras.length
          ? TransferStatus.RECEIVED_OVER
          : TransferStatus.RECEIVED;
      await manager.update(Transfer, id, {
        status,
        receivedBy: actor.id,
        receivedAt: new Date(),
      });
      return this.finish(manager, id, actor, status, 'TRANSFER_RECEIVE');
    });
  }

  /**
   * The admin decides what happens to one short line, which sits in IN_TRANSIT:
   * LOSS writes it off (TRANSFER_LOSS); RETURNED puts it back at the sender (TRANSFER_RETURN).
   */
  resolveShortage(
    lineId: string,
    dto: ResolveShortageDto,
    actor: AuthUser,
  ): Promise<Transfer> {
    return this.dataSource.transaction(async (manager) => {
      const line = await manager.findOne(TransferLine, {
        where: { id: lineId },
        relations: { transfer: true, product: true },
        lock: { mode: 'pessimistic_write', tables: ['transfer_lines'] },
      });
      if (!line)
        throw new NotFoundException(`Transfer line ${lineId} not found`);
      if (line.resolution !== ShortageResolution.PENDING)
        throw new ConflictException(
          `Transfer line ${lineId} has no pending shortage (resolution: ${line.resolution ?? 'none'})`,
        );

      const transit = await this.transitLocation(manager);
      const short = line.qtyShort!;
      const move = {
        product: line.product,
        refType: REF_TYPE,
        refId: line.transferId,
        userId: actor.id,
      };
      if (dto.resolution === ShortageResolution.LOSS) {
        await this.stock.move(manager, {
          ...move,
          locationId: transit.id,
          qtyChange: new Decimal(short).negated().toFixed(),
          type: MovementType.TRANSFER_LOSS,
        });
      } else {
        await this.stock.move(manager, {
          ...move,
          locationId: transit.id,
          qtyChange: new Decimal(short).negated().toFixed(),
          type: MovementType.TRANSFER_RETURN,
        });
        await this.stock.move(manager, {
          ...move,
          locationId: line.transfer.fromLocationId,
          qtyChange: short,
          type: MovementType.TRANSFER_RETURN,
        });
      }
      await manager.update(TransferLine, line.id, {
        resolution: dto.resolution,
        resolvedBy: actor.id,
        resolvedAt: new Date(),
      });
      await this.audit.record(manager, {
        userId: actor.id,
        action: 'TRANSFER_RESOLVE',
        entity: 'transfer_line',
        entityId: line.id,
        before: { resolution: ShortageResolution.PENDING },
        after: {
          transferId: line.transferId,
          productId: line.productId,
          qtyShort: short,
          resolution: dto.resolution,
        },
      });
      return this.load(manager, line.transferId);
    });
  }

  // ---------------------------------------------------------------------------------------

  /** Checks the route (400) and who may use it (403), and returns both locations. */
  private async route(
    manager: EntityManager,
    dto: CreateTransferDto,
    actor: AuthUser,
    action: 'request' | 'send',
  ): Promise<{ from: Location; to: Location }> {
    const ids = dto.lines.map((line) => line.productId);
    const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
    if (repeated.length)
      throw new BadRequestException(
        `Each product may appear once; repeated: ${[...new Set(repeated)].join(', ')}`,
      );
    const from = await this.locations.getForStockChange(
      manager,
      dto.fromLocationId,
    );
    const to = await this.locations.getForStockChange(
      manager,
      dto.toLocationId,
    );
    const key = `${from.code}>${to.code}`;
    if (!ROUTES.has(key))
      throw new BadRequestException(
        `Transfers go only WH_A → WH_B and WH_B → SHOP_C, not ${from.code} → ${to.code}`,
      );
    if (
      action === 'request' &&
      actor.role !== Role.ADMIN &&
      key !== CASHIER_ROUTE
    )
      throw new ForbiddenException(
        'A cashier can only request transfers from WH_B to SHOP_C',
      );
    return { from, to };
  }

  /** A cashier may cancel and receive only WH_B → SHOP_C transfers. */
  private assertCashierRoute(
    transfer: Transfer & { fromLocation: Location; toLocation: Location },
    actor: AuthUser,
  ): void {
    if (actor.role === Role.ADMIN) return;
    if (
      `${transfer.fromLocation.code}>${transfer.toLocation.code}` !==
      CASHIER_ROUTE
    )
      throw new ForbiddenException(
        'A cashier can only act on transfers from WH_B to SHOP_C',
      );
  }

  /**
   * Locks the sender's stock rows and checks every line fits its available stock (409 with
   * the amount otherwise). Returns the products (active ones only, unless `activeOnly` is false).
   */
  private async checkAvailable(
    manager: EntityManager,
    from: Location,
    lines: CreateTransferDto['lines'],
    { activeOnly = true } = {},
  ): Promise<Map<string, Product>> {
    const stock = await this.stock.lockAvailable(
      manager,
      from.id,
      lines.map((line) => line.productId),
    );
    const products = await this.products.findForStockChange(
      manager,
      lines.map((line) => line.productId),
      { activeOnly },
    );
    const problems = lines.flatMap((line) => {
      const { available } = stock.get(line.productId)!;
      return new Decimal(available).lt(line.quantity)
        ? [
            `${from.code} has only ${available} ${products.get(line.productId)!.code} available, ${line.quantity} asked`,
          ]
        : [];
    });
    if (problems.length) throw new ConflictException(problems);
    return products;
  }

  /**
   * Creates an IN_TRANSIT transfer and moves its lines sender → IN_TRANSIT. A request also
   * records the asked amounts (`qty_requested` = `qty_sent`) and is audited as TRANSFER_REQUEST.
   */
  private async shipNow(
    manager: EntityManager,
    dto: CreateTransferDto,
    actor: AuthUser,
    from: Location,
    to: Location,
    requested: boolean,
  ): Promise<Transfer> {
    const products = await this.checkAvailable(manager, from, dto.lines);
    const transfer = await manager.save(
      manager.create(Transfer, {
        fromLocationId: from.id,
        toLocationId: to.id,
        status: TransferStatus.IN_TRANSIT,
        createdBy: actor.id,
        sentBy: actor.id,
        sentAt: new Date(),
        note: dto.note ?? null,
      }),
    );
    const lines = dto.lines.map((line) => ({
      productId: line.productId,
      qtySent: line.quantity,
    }));
    await manager.insert(
      TransferLine,
      lines.map((line) => ({
        transferId: transfer.id,
        ...line,
        miniPerUnit: products.get(line.productId)!.miniPerUnit,
        ...(requested ? { qtyRequested: line.qtySent } : {}),
      })),
    );
    await this.moveToTransit(
      manager,
      transfer.id,
      from,
      lines,
      products,
      actor,
    );
    return requested
      ? this.finish(
          manager,
          transfer.id,
          actor,
          'REQUESTED',
          'TRANSFER_REQUEST',
        )
      : this.finish(manager, transfer.id, actor, 'SENT', 'TRANSFER_SEND');
  }

  /** TRANSFER_OUT at the sender, TRANSFER_IN at IN_TRANSIT, per line in product order. */
  private async moveToTransit(
    manager: EntityManager,
    transferId: string,
    from: Location,
    lines: Array<{ productId: string; qtySent: string }>,
    products: Map<string, Product>,
    actor: AuthUser,
  ): Promise<void> {
    const transit = await this.transitLocation(manager);
    for (const line of sortByProduct(lines)) {
      const move = {
        product: products.get(line.productId)!,
        refType: REF_TYPE,
        refId: transferId,
        userId: actor.id,
      };
      await this.stock.move(manager, {
        ...move,
        locationId: from.id,
        qtyChange: new Decimal(line.qtySent).negated().toFixed(),
        type: MovementType.TRANSFER_OUT,
      });
      await this.stock.move(manager, {
        ...move,
        locationId: transit.id,
        qtyChange: line.qtySent,
        type: MovementType.TRANSFER_IN,
      });
    }
  }

  /** Audit row + Telegram outbox row, then the transfer as the API returns it. */
  private async finish(
    manager: EntityManager,
    id: string,
    actor: AuthUser,
    event: TelegramEvent,
    action: string,
  ): Promise<Transfer> {
    const transfer = await this.load(manager, id);
    const lines = transfer.lines.map((line) => ({
      productId: line.productId,
      product: line.product.code,
      nameKm: line.product.nameKm,
      qtyRequested: line.qtyRequested,
      qtySent: line.qtySent,
      qtyReceived: line.qtyReceived,
      qtyShort: line.qtyShort,
      reason: line.reason,
      receiveNote: line.receiveNote,
      ...(line.miniPerUnit && line.product.miniUnit
        ? {
            miniPerUnit: line.miniPerUnit,
            unit: line.product.unit.nameKm,
            miniUnit: line.product.miniUnit.nameKm,
          }
        : {}),
    }));
    await this.audit.record(manager, {
      userId: actor.id,
      action,
      entity: 'transfer',
      entityId: id,
      after: { status: transfer.status, lines },
    });
    await this.telegram.enqueue(manager, OutboxKind.STOCK_TRANSFER, {
      transferId: id,
      event,
      from: transfer.fromLocation.code,
      to: transfer.toLocation.code,
      fromName: transfer.fromLocation.name,
      toName: transfer.toLocation.name,
      lines,
      user: actor.username,
      userName: actor.full_name,
      time: new Date().toISOString(),
    });
    return transfer;
  }

  /** SELECT ... FOR UPDATE on the transfer, then checks its status (409 otherwise). */
  private async lock(
    manager: EntityManager,
    id: string,
    status: TransferStatus,
  ): Promise<Transfer & { fromLocation: Location; toLocation: Location }> {
    const transfer = await manager.findOne(Transfer, {
      where: { id },
      relations: { fromLocation: true, toLocation: true },
      lock: { mode: 'pessimistic_write', tables: ['transfers'] },
    });
    if (!transfer) throw new NotFoundException(`Transfer ${id} not found`);
    if (transfer.status !== status)
      throw new ConflictException(
        `Transfer ${id} is ${transfer.status}; this needs ${status}`,
      );
    return transfer;
  }

  private async load(manager: EntityManager, id: string): Promise<Transfer> {
    const transfer = await this.detailQuery(manager)
      .where('t.id = :id', { id })
      .orderBy('line.productId', 'ASC')
      .getOne();
    if (!transfer) throw new NotFoundException(`Transfer ${id} not found`);
    return this.withProductImages(transfer);
  }

  /** Adds `imageUrl` / `thumbnailUrl` to each line's product (`imageKey` itself is never sent). */
  private withProductImages(transfer: Transfer): Transfer {
    for (const line of transfer.lines ?? [])
      if (line.product) this.products.withImageUrls(line.product);
    return transfer;
  }

  /** Transfer with locations, lines + products, and the people (id, username, full name only). */
  private detailQuery(manager: EntityManager) {
    const qb = manager
      .createQueryBuilder(Transfer, 't')
      .innerJoinAndSelect('t.fromLocation', 'fromLocation')
      .innerJoinAndSelect('t.toLocation', 'toLocation')
      .innerJoinAndSelect('t.lines', 'line')
      .innerJoinAndSelect('line.product', 'product')
      // The unit goes with each quantity in the transfer details ("4 គ្រឿង").
      .leftJoinAndSelect('product.unit', 'unit')
      .leftJoinAndSelect('product.miniUnit', 'miniUnit');
    for (const [relation, alias] of [
      ['createdByUser', 'creator'],
      ['sentByUser', 'sender'],
      ['receivedByUser', 'receiver'],
      ['cancelledByUser', 'canceller'],
    ] as const)
      qb.leftJoin(`t.${relation}`, alias).addSelect([
        `${alias}.id`,
        `${alias}.username`,
        `${alias}.fullName`,
      ]);
    return qb;
  }

  private transitLocation(manager: EntityManager): Promise<Location> {
    return this.locations.getTransit(manager);
  }
}

function sortByProduct<
  T extends { productId: string } | { line: { productId: string } },
>(items: T[]): T[] {
  const id = (item: T) =>
    'line' in item ? item.line.productId : item.productId;
  const order = sortIds(items.map(id));
  return [...items].sort((a, b) => order.indexOf(id(a)) - order.indexOf(id(b)));
}
