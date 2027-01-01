import type { SalesSummaryDto } from './dto/sale-response.dto.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { paginate } from '../../common/dto/pagination.dto.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import {
  lineTotal,
  money,
  sumMoney,
  toMoneyString,
} from '../../common/money/money.js';
import { toStockQuantity } from '../../common/mini-unit.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.service.js';
import { LocationsService } from '../locations/locations.service.js';
import { MembersService } from '../members/members.service.js';
import { ProductsService } from '../products/products.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { MovementType } from '../stock/entities/stock-movement.entity.js';
import { StockService } from '../stock/stock.service.js';
import { OutboxKind } from '../telegram/entities/telegram-outbox.entity.js';
import type { ReceiptPayload } from '../telegram/telegram-messages.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { allocateCents, settle } from './checkout.js';
import type {
  CreateSaleDto,
  SaleLineDto,
  SalesQueryDto,
} from './dto/sale.dto.js';
import { SaleItem } from './entities/sale-item.entity.js';
import { SalePayment } from './entities/sale-payment.entity.js';
import {
  RECEIPT_NO_SEQUENCE,
  Sale,
  SaleStatus,
} from './entities/sale.entity.js';

/** A sale as the API returns it: the cashier's name instead of the joined user row (no password hash). */
function withCashierName({ cashier, ...sale }: Sale) {
  return { ...sale, cashierName: cashier.fullName };
}

/** Each product once per unit (a case line and a can line); returns the product ids, unrepeated. */
function saleProductIds(lines: SaleLineDto[]): string[] {
  const keys = lines.map((line) => `${line.productId}:${line.mini === true}`);
  const repeated = lines.filter((_, i) => keys.indexOf(keys[i]!) !== i);
  if (repeated.length)
    throw new BadRequestException(
      `Each product may appear once per unit; repeated: ${[...new Set(repeated.map((line) => line.productId))].join(', ')}`,
    );
  return [...new Set(lines.map((line) => line.productId))];
}

@Injectable()
export class SalesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly locations: LocationsService,
    private readonly products: ProductsService,
    private readonly settings: SettingsService,
    private readonly stock: StockService,
    private readonly members: MembersService,
    private readonly telegram: TelegramService,
    private readonly audit: AuditService,
  ) {}

  create(dto: CreateSaleDto, cashier: AuthUser) {
    const ids = saleProductIds(dto.lines);
    const memberId = dto.memberId ?? dto.member_id;
    const customerName = dto.customerName ?? dto.customer_name;
    const customerPhone = dto.customerPhone ?? dto.customer_phone;
    if (
      (dto.member_id && dto.member_id !== memberId) ||
      (dto.customer_name && dto.customer_name !== customerName) ||
      (dto.customer_phone && dto.customer_phone !== customerPhone)
    )
      throw new BadRequestException('Conflicting customer fields');
    if (memberId && (customerName || customerPhone))
      throw new BadRequestException(
        'Walk-in customer details may only be supplied without a member',
      );

    return this.db.transaction(async (manager) => {
      const location = await this.locations.getForStockChange(
        manager,
        dto.locationId,
      );
      if (!location.canSell)
        throw new BadRequestException('This location cannot sell');
      const stock = await this.stock.lockAvailable(manager, location.id, ids);
      const products = await this.products.findForStockChange(manager, ids, {
        activeOnly: true,
      });
      const lines = dto.lines.map((line) => {
        const product = products.get(line.productId)!;
        if (line.mini && product.miniPerUnit === null)
          throw new BadRequestException(
            `${product.code} has no mini unit to sell by`,
          );
        const miniPerUnit = line.mini ? product.miniPerUnit : null;
        return {
          productId: product.id,
          product,
          quantity: line.quantity,
          miniPerUnit,
          unitPrice: line.mini ? product.miniSellPrice! : product.sellPrice,
          /** What leaves the shelf, in the unit stock is counted in. */
          stockQuantity: toStockQuantity(line.quantity, miniPerUnit, product),
        };
      });
      // A case line and a can line of one product share the same stock.
      for (const id of ids) {
        const wanted = sumMoney(
          lines
            .filter((line) => line.productId === id)
            .map((line) => line.stockQuantity),
        );
        if (money(stock.get(id)!.available).lt(wanted))
          throw new ConflictException(
            `Not enough available stock for ${products.get(id)!.code}`,
          );
      }

      const lineAmounts = lines.map((line) =>
        lineTotal(line.unitPrice, line.quantity),
      );
      const total = toMoneyString(sumMoney(lineAmounts));
      const lineTotals = allocateCents(lineAmounts);
      const rate = await this.settings.getCurrentRate(manager);
      const step = await this.settings.getKhrRoundingStep(manager);
      const { payments, ...totals } = settle(
        total,
        dto.payments,
        rate.rate,
        step,
        !!memberId,
      );
      const member = memberId
        ? await this.members.recordSale(
            manager,
            memberId,
            total,
            totals.creditAmount,
          )
        : null;
      const [receipt] = await manager.query<Array<{ seq: string }>>(
        `SELECT nextval('${RECEIPT_NO_SEQUENCE}')::text AS seq`,
      );
      const rateSnapshot = { exchangeRateId: rate.id, rate: rate.rate };
      const sale = await manager.save(
        manager.create(Sale, {
          receiptNo: `RC-${receipt!.seq.padStart(6, '0')}`,
          locationId: location.id,
          cashierId: cashier.id,
          memberId: member?.id ?? null,
          customerName: customerName ?? null,
          customerPhone: customerPhone ?? null,
          total,
          ...totals,
          ...rateSnapshot,
        }),
      );
      const items = lines.map(({ product, ...line }, i) => ({
        saleId: sale.id,
        productId: line.productId,
        quantity: line.quantity,
        miniPerUnit: line.miniPerUnit,
        // The unit only matters on a receipt when there are two to tell apart.
        unitName: product.miniUnit
          ? (line.miniPerUnit ? product.miniUnit : product.unit).nameKm
          : null,
        productName: product.nameKm,
        unitCost: product.buyPrice,
        unitPrice: line.unitPrice,
        lineTotal: lineTotals[i]!,
      }));
      await manager.insert(SaleItem, items);
      if (payments.length)
        await manager.insert(
          SalePayment,
          payments.map((p) => ({ ...p, ...rateSnapshot, saleId: sale.id })),
        );
      for (const line of lines) {
        await this.stock.move(manager, {
          locationId: location.id,
          product: line.product,
          qtyChange: `-${line.stockQuantity}`,
          type: MovementType.SALE,
          refType: 'sale',
          refId: sale.id,
          userId: cashier.id,
        });
      }
      await this.telegram.enqueue(manager, OutboxKind.RECEIPT, {
        receiptNo: sale.receiptNo,
        cashier: cashier.full_name,
        location: location.name,
        member: member?.name,
        credit: money(sale.creditAmount).gt(0),
        currency: CurrencyCode.USD,
        total,
        payments: payments
          .filter((payment) => payment.direction === 'IN')
          .map((payment) => ({
            method: payment.method,
            currency: payment.currency,
            amount: toMoneyString(payment.amount),
          })),
        lines: items.map((i) => ({
          name: i.productName,
          qty: i.quantity,
          ...(i.unitName ? { unit: i.unitName } : {}),
          amount: i.lineTotal,
        })),
        time: sale.createdAt.toISOString(),
      } satisfies ReceiptPayload);
      return this.detail(sale.id, manager);
    });
  }

  /** Sales matching the list filters (without pagination). */
  private filtered(query: SalesQueryDto) {
    const qb = this.db.manager.createQueryBuilder(Sale, 'sale');
    if (query.memberId)
      qb.andWhere('sale.memberId = :memberId', { memberId: query.memberId });
    if (query.cashierId)
      qb.andWhere('sale.cashierId = :cashierId', {
        cashierId: query.cashierId,
      });
    if (query.date) {
      const start = new Date(`${query.date}T00:00:00+07:00`);
      const end = new Date(start.getTime() + 86_400_000);
      qb.andWhere('sale.createdAt >= :start AND sale.createdAt < :end', {
        start,
        end,
      });
    }
    if (query.from)
      qb.andWhere('sale.createdAt >= :fromStart', {
        fromStart: new Date(`${query.from}T00:00:00+07:00`),
      });
    if (query.to)
      qb.andWhere('sale.createdAt < :toEnd', {
        toEnd: new Date(
          new Date(`${query.to}T00:00:00+07:00`).getTime() + 86_400_000,
        ),
      });
    if (query.search)
      qb.andWhere('sale.receiptNo = :receiptNo', {
        receiptNo: query.search.trim(),
      });
    return qb;
  }

  /** Totals of the filtered sales, voided ones excluded (like the reports). */
  async summary(query: SalesQueryDto) {
    const row = await this.filtered(query)
      .andWhere('sale.status = :completed', { completed: SaleStatus.COMPLETED })
      .select('COALESCE(SUM(sale.total), 0)::numeric(14,2)::text', 'totalUsd')
      .addSelect(
        'COALESCE(SUM(sale.paidAmount), 0)::numeric(14,2)::text',
        'paidUsd',
      )
      .addSelect(
        'COALESCE(SUM(sale.creditAmount), 0)::numeric(14,2)::text',
        'creditUsd',
      )
      .addSelect('COUNT(*)::int', 'count')
      .getRawOne<SalesSummaryDto>();
    return row!;
  }

  async list(query: SalesQueryDto) {
    const qb = this.filtered(query)
      .innerJoin('sale.cashier', 'cashier')
      .addSelect('cashier.fullName');
    const [sales, total] = await qb
      .orderBy('sale.createdAt', 'DESC')
      .addOrderBy('sale.id', 'DESC')
      .take(query.limit)
      .skip(query.skip)
      .getManyAndCount();
    return paginate([sales.map(withCashierName), total], query);
  }

  async detail(id: string, manager = this.db.manager) {
    const found = await manager.findOne(Sale, {
      where: { id },
      relations: { cashier: true, member: true },
    });
    if (!found) throw new NotFoundException(`Sale ${id} not found`);
    const { member, ...rest } = found;
    const sale = {
      ...withCashierName(rest as Sale),
      memberName: member?.name ?? null,
    };
    const items = await manager.find(SaleItem, {
      where: { saleId: id },
      relations: { product: true },
      order: { id: 'ASC' },
    });
    // Only the code leaves the joined product (it also holds the buy price).
    sale.items = items.map(({ product, ...item }) => ({
      ...item,
      productCode: product.code,
    })) as unknown as SaleItem[];
    sale.payments = await manager.find(SalePayment, {
      where: { saleId: id },
      order: { id: 'ASC' },
    });
    return sale;
  }

  void(id: string, actorId: string) {
    return this.db.transaction(async (manager: EntityManager) => {
      const sale = await manager.findOne(Sale, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!sale) throw new NotFoundException(`Sale ${id} not found`);
      if (sale.status === SaleStatus.VOIDED)
        throw new ConflictException('Sale already voided');

      // Increase balances in the same product lock order used by checkout.
      const items = await manager.find(SaleItem, {
        where: { saleId: id },
        order: { productId: 'ASC' },
      });
      const ids = [...new Set(items.map((i) => i.productId))];
      await this.stock.lockAvailable(manager, sale.locationId, ids);
      const products = await this.products.findForStockChange(manager, ids, {
        activeOnly: false,
      });
      for (const item of items) {
        const product = products.get(item.productId)!;
        await this.stock.move(manager, {
          locationId: sale.locationId,
          product: {
            id: item.productId,
            code: product.code,
            buyPrice: item.unitCost,
            miniPerUnit: product.miniPerUnit,
          },
          qtyChange: toStockQuantity(item.quantity, item.miniPerUnit, product),
          type: MovementType.VOID,
          refType: 'sale',
          refId: id,
          userId: actorId,
        });
      }
      if (sale.memberId)
        await this.members.reverseSale(
          manager,
          sale.memberId,
          sale.total,
          sale.creditAmount,
        );
      const reversal = {
        status: SaleStatus.VOIDED,
        voidedAt: new Date(),
        voidedBy: actorId,
      };
      await manager.update(Sale, id, reversal);
      await this.audit.record(manager, {
        userId: actorId,
        entity: 'sale',
        entityId: id,
        action: 'VOID',
        before: { status: sale.status },
        after: reversal,
      });
      return this.detail(id, manager);
    });
  }
}
