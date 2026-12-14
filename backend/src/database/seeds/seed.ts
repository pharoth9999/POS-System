import bcrypt from 'bcrypt';
import type { EntityManager, ObjectLiteral, EntityTarget } from 'typeorm';
import { BCRYPT_ROUNDS } from '../../common/constants.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../common/enums/payment-method.enum.js';
import { Role } from '../../common/enums/role.enum.js';
import { money, toMoneyString } from '../../common/money/money.js';
import { AuditLog } from '../../modules/audit/entities/audit-log.entity.js';
import { Category } from '../../modules/categories/entities/category.entity.js';
import { DebtPayment } from '../../modules/debts/entities/debt-payment.entity.js';
import { Location, LocationType } from '../../modules/locations/entities/location.entity.js';
import { MemberLevel } from '../../modules/members/entities/member-level.entity.js';
import {
  formatMemberCode,
  MEMBER_CODE_SEQUENCE,
  Member,
} from '../../modules/members/entities/member.entity.js';
import { Product } from '../../modules/products/entities/product.entity.js';
import { ProductPriceHistory } from '../../modules/products/entities/product-price-history.entity.js';
import { PaymentDirection, SalePayment } from '../../modules/sales/entities/sale-payment.entity.js';
import { RECEIPT_NO_SEQUENCE, Sale, SaleStatus } from '../../modules/sales/entities/sale.entity.js';
import { ExchangeRate, RateSource } from '../../modules/settings/entities/exchange-rate.entity.js';
import { MovementType, StockMovement } from '../../modules/stock/entities/stock-movement.entity.js';
import { Unit } from '../../modules/units/entities/unit.entity.js';
import { User } from '../../modules/users/entities/user.entity.js';
import { AppDataSource } from '../data-source.js';

/**
 * Idempotent seed: safe to run repeatedly. It creates missing rows and never
 * overwrites existing ones (including the admin's password and level thresholds).
 */
const LOCATIONS: Array<Pick<Location, 'code' | 'name' | 'type' | 'canSell'>> = [
  { code: 'WH_A', name: 'ឃ្លាំងពូជា', type: LocationType.WAREHOUSE, canSell: false },
  { code: 'WH_B', name: 'ផ្ទះ', type: LocationType.WAREHOUSE, canSell: false },
  { code: 'SHOP_C', name: 'ផ្សារ', type: LocationType.SHOP, canSell: true },
  // Virtual location that holds stock while a transfer is on the road.
  { code: 'IN_TRANSIT', name: 'In Transit', type: LocationType.TRANSIT, canSell: false },
];

/** Labels only, no discounts. Starting thresholds (USD); the admin changes them later. */
const MEMBER_LEVELS: Array<Pick<MemberLevel, 'name' | 'minTotalSpend' | 'sortOrder'>> = [
  { name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  { name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 },
  { name: 'Diamond', minTotalSpend: '100000.00', sortOrder: 3 },
];

const UNITS: Array<Pick<Unit, 'nameKm' | 'nameEn' | 'abbreviation'>> = [
  { nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' },
  { nameKm: 'គ្រាប់', nameEn: 'Each', abbreviation: 'ea' },
  { nameKm: 'ដុំ', nameEn: 'Piece', abbreviation: 'pc' },
  { nameKm: 'ប្រអប់', nameEn: 'Box', abbreviation: 'box' },
  { nameKm: 'កេស', nameEn: 'Case', abbreviation: 'cs' },
];

const CATEGORIES: Array<Pick<Category, 'nameKm' | 'nameEn'>> = [
  { nameKm: 'ឆ្នាំងបាយ', nameEn: 'Rice cookers' },
  { nameKm: 'កង្ហារ', nameEn: 'Fans' },
  { nameKm: 'សោរ', nameEn: 'Locks' },
  { nameKm: 'ខ្សែរភ្លើង', nameEn: 'Electrical wires' },
  { nameKm: 'ភេសជ្ជៈ', nameEn: 'Drinks' },
];

const SAMPLE_PRODUCTS = [
  {
    code: '8851234500017',
    nameKm: 'ឆ្នាំងបាយ Sharp 1.8L',
    nameEn: 'Sharp rice cooker 1.8L',
    category: 'Rice cookers',
    unit: 'Piece',
    buyPrice: '18.50',
    sellPrice: '24.00',
  },
  {
    code: '8851234500024',
    nameKm: 'កង្ហារឈរ Hatari 16"',
    nameEn: 'Hatari stand fan 16"',
    category: 'Fans',
    unit: 'Piece',
    buyPrice: '21.00',
    sellPrice: '27.50',
  },
  {
    code: 'SL-001',
    nameKm: 'សោរទ្វារ Solex',
    nameEn: 'Solex door lock, brass',
    category: 'Locks',
    unit: 'Piece',
    buyPrice: '6.20',
    sellPrice: '9.00',
  },
  {
    code: 'EW-2.5',
    nameKm: 'ខ្សែរភ្លើង 2.5mm (100m)',
    nameEn: 'Electrical wire 2.5mm (100m)',
    category: 'Electrical wires',
    unit: 'Box',
    buyPrice: '32.00',
    sellPrice: '39.90',
  },
  {
    code: '8850999320014',
    nameKm: 'ទឹកក្រូច',
    nameEn: null,
    category: 'Drinks',
    unit: 'Case',
    buyPrice: '7.80',
    sellPrice: '9.60',
  },
] as const;

const SAMPLE_OPENING_STOCK = [
  { locationCode: 'WH_A', quantity: '20.000' },
  { locationCode: 'SHOP_C', quantity: '4.000' },
] as const;

/** Starting USD -> KHR rate (riel per dollar). */
const USD_KHR_RATE = '4100.0000';

const TEST_DEBT_MEMBER_PHONE = '099887766';
const SAMPLE_STOCK_REF_TYPE = 'seed';
const SAMPLE_STOCK_NOTE = 'Sample opening stock';
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const SAMPLE_DEBT_MEMBER_SALES = [
  { total: '70.00', paidAmount: '50.00', creditAmount: '20.00', ageMs: 5 * DAY_MS },
  { total: '50.00', paidAmount: '0.00', creditAmount: '50.00', ageMs: 2 * DAY_MS },
] as const;

const SAMPLE_DEBT_PAYMENTS = [
  {
    method: PaymentMethod.CASH,
    currency: CurrencyCode.USD,
    amountUsd: '15.00',
    note: 'Partial cash repayment',
    ageMs: DAY_MS,
  },
  {
    method: PaymentMethod.KHQR,
    currency: CurrencyCode.KHR,
    amountUsd: '10.00',
    note: 'Paid via KHQR',
    ageMs: 6 * HOUR_MS,
  },
] as const;

const SAMPLE_MEMBERS: Array<
  Pick<Member, 'name' | 'phone'> &
    Partial<Pick<Member, 'visitCount' | 'totalSpend' | 'debtBalance'>>
> = [
  { name: 'សុខ ដារ៉ា', phone: '012345678' },
  { name: 'ចាន់ សុភា', phone: '015223344' },
  { name: 'លី វិសាល', phone: '077889900' },
  {
    name: 'Test Debt Member',
    phone: TEST_DEBT_MEMBER_PHONE,
    visitCount: 2,
    totalSpend: '120.00',
    debtBalance: '45.00',
  },
];

/** Seeds sample purchases and debt payments for the test debt member if none exist yet. */
async function seedTestDebtMemberHistory(
  manager: EntityManager,
  member: Member,
  adminId: string,
  rate: ExchangeRate,
): Promise<{ sales: number; debtPayments: number }> {
  const salesRepo = manager.getRepository(Sale);
  const debtPaymentsRepo = manager.getRepository(DebtPayment);
  const now = Date.now();
  let newSales = 0;
  let newDebtPayments = 0;

  if (!(await salesRepo.existsBy({ memberId: member.id }))) {
    const shop = await manager.getRepository(Location).findOneByOrFail({ canSell: true });
    for (const sample of SAMPLE_DEBT_MEMBER_SALES) {
      const [receipt] = (await manager.query(
        `SELECT nextval('${RECEIPT_NO_SEQUENCE}')::text AS seq`,
      )) as Array<{ seq: string }>;
      const sale = await salesRepo.save(
        salesRepo.create({
          receiptNo: `RC-${receipt!.seq.padStart(6, '0')}`,
          locationId: shop.id,
          cashierId: adminId,
          memberId: member.id,
          total: sample.total,
          paidAmount: sample.paidAmount,
          creditAmount: sample.creditAmount,
          exchangeRateId: rate.id,
          rate: rate.rate,
          totalKhr: money(sample.total).times(rate.rate).round().toFixed(0),
          roundingUsd: '0.00',
          status: SaleStatus.COMPLETED,
          createdAt: new Date(now - sample.ageMs),
        }),
      );
      if (money(sample.paidAmount).gt(0)) {
        await manager.insert(SalePayment, {
          saleId: sale.id,
          method: PaymentMethod.CASH,
          direction: PaymentDirection.IN,
          currency: CurrencyCode.USD,
          amount: sample.paidAmount,
          exchangeRateId: rate.id,
          rate: rate.rate,
          amountUsd: sample.paidAmount,
        });
      }
      newSales += 1;
    }
  }

  if (!(await debtPaymentsRepo.existsBy({ memberId: member.id }))) {
    for (const payment of SAMPLE_DEBT_PAYMENTS) {
      const amount =
        payment.currency === CurrencyCode.KHR
          ? toMoneyString(money(payment.amountUsd).times(rate.rate))
          : payment.amountUsd;
      await debtPaymentsRepo.insert({
        memberId: member.id,
        method: payment.method,
        currency: payment.currency,
        amount,
        exchangeRateId: rate.id,
        rate: rate.rate,
        amountUsd: payment.amountUsd,
        receivedBy: adminId,
        note: payment.note,
        createdAt: new Date(now - payment.ageMs),
      });
      newDebtPayments += 1;
    }
  }

  return { sales: newSales, debtPayments: newDebtPayments };
}

/** INSERT ... ON CONFLICT DO NOTHING on the table's unique key. Returns how many were new. */
async function insertMissing<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  rows: T[],
): Promise<number> {
  const result = await manager
    .createQueryBuilder()
    .insert()
    .into(entity)
    .values(rows)
    .orIgnore()
    .returning('*')
    .execute();
  return (result.raw as unknown[]).length;
}

async function seed(): Promise<void> {
  const adminUsername = (process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 8) {
    throw new Error('Set ADMIN_PASSWORD (min 8 chars) in .env before seeding');
  }

  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (manager) => {
      console.log(`Locations: ${await insertMissing(manager, Location, LOCATIONS)} new`);
      console.log(`Member levels: ${await insertMissing(manager, MemberLevel, MEMBER_LEVELS)} new`);
      console.log(`Units: ${await insertMissing(manager, Unit, UNITS)} new`);
      console.log(`Categories: ${await insertMissing(manager, Category, CATEGORIES)} new`);

      const users = manager.getRepository(User);
      let admin = await users.findOneBy({ username: adminUsername });
      if (admin) {
        console.log(`Admin "${adminUsername}" already exists, skipped`);
      } else {
        admin = await users.save(
          users.create({
            username: adminUsername,
            fullName: 'Administrator',
            role: Role.ADMIN,
            passwordHash: await bcrypt.hash(adminPassword, BCRYPT_ROUNDS),
          }),
        );
        console.log(`Admin "${adminUsername}" created (id ${admin.id})`);
      }

      const cashierPassword = process.env.SEED_CASHIER_PASSWORD;
      if (cashierPassword) {
        const cashierUsername = (process.env.SEED_CASHIER_USERNAME ?? 'cashier')
          .trim()
          .toLowerCase();
        if (cashierPassword.length < 8) {
          throw new Error(
            'SEED_CASHIER_PASSWORD must be at least 8 characters',
          );
        }
        if (!cashierUsername || cashierUsername.length > 50) {
          throw new Error(
            'SEED_CASHIER_USERNAME must be between 1 and 50 characters',
          );
        }
        if (cashierUsername === adminUsername) {
          throw new Error(
            'SEED_CASHIER_USERNAME must differ from ADMIN_USERNAME',
          );
        }
        const cashier = await users.findOneBy({ username: cashierUsername });
        if (cashier) {
          console.log(`Cashier "${cashierUsername}" already exists, skipped`);
        } else {
          const createdCashier = await users.save(
            users.create({
              username: cashierUsername,
              fullName: 'Test Cashier',
              role: Role.CASHIER,
              passwordHash: await bcrypt.hash(cashierPassword, BCRYPT_ROUNDS),
            }),
          );
          console.log(
            `Cashier "${cashierUsername}" created (id ${createdCashier.id})`,
          );
        }
      } else {
        console.log(
          'Cashier user skipped (set SEED_CASHIER_PASSWORD to create one)',
        );
      }

      // exchange_rates is append-only, so only add the first rate if none exists yet.
      const rates = manager.getRepository(ExchangeRate);
      const pair = { fromCurrency: CurrencyCode.USD, toCurrency: CurrencyCode.KHR };
      let currentRate = await rates.findOne({
        where: pair,
        order: { effectiveFrom: 'DESC', id: 'DESC' },
      });
      if (currentRate) {
        console.log('USD/KHR exchange rate already exists, skipped');
      } else {
        currentRate = await rates.save(
          rates.create({
            ...pair,
            rate: USD_KHR_RATE,
            source: RateSource.MANUAL,
            effectiveFrom: new Date(),
            createdBy: admin.id,
          }),
        );
        console.log(`USD/KHR exchange rate ${USD_KHR_RATE} created`);
      }

      const members = manager.getRepository(Member);
      let newMembers = 0;
      for (const sample of SAMPLE_MEMBERS) {
        if (sample.phone && (await members.existsBy({ phone: sample.phone }))) {
          continue;
        }
        const [row] = (await manager.query(
          `SELECT nextval('${MEMBER_CODE_SEQUENCE}')::text AS seq`,
        )) as Array<{ seq: string }>;
        await members.insert({
          code: formatMemberCode(row!.seq),
          name: sample.name,
          phone: sample.phone,
          visitCount: sample.visitCount ?? 0,
          totalSpend: sample.totalSpend ?? '0.00',
          debtBalance: sample.debtBalance ?? '0.00',
          createdBy: admin.id,
        });
        newMembers += 1;
      }
      console.log(`Members: ${newMembers} new`);

      const categoryRepo = manager.getRepository(Category);
      const unitRepo = manager.getRepository(Unit);
      const productRepo = manager.getRepository(Product);
      const priceHistoryRepo = manager.getRepository(ProductPriceHistory);
      const auditRepo = manager.getRepository(AuditLog);
      const categories = new Map(
        (await categoryRepo.findBy({ isActive: true })).map((category) => [
          category.nameEn,
          category,
        ]),
      );
      const units = new Map(
        (await unitRepo.findBy({ isActive: true })).map((unit) => [
          unit.nameEn,
          unit,
        ]),
      );
      const sampleProducts: Product[] = [];
      let newProducts = 0;

      for (const sample of SAMPLE_PRODUCTS) {
        let product = await productRepo.findOneBy({ code: sample.code });
        if (!product) {
          const category = categories.get(sample.category);
          const unit = units.get(sample.unit);
          if (!category || !unit) {
            throw new Error(
              `Missing sample product category or unit for ${sample.code}`,
            );
          }
          const fields = {
            code: sample.code,
            nameKm: sample.nameKm,
            nameEn: sample.nameEn,
            categoryId: category.id,
            unitId: unit.id,
            buyPrice: sample.buyPrice,
            sellPrice: sample.sellPrice,
          };
          product = await productRepo.save(productRepo.create(fields));
          await priceHistoryRepo.insert({
            productId: product.id,
            buyPrice: product.buyPrice,
            sellPrice: product.sellPrice,
            changedBy: admin.id,
          });
          await auditRepo.save(
            auditRepo.create({
              userId: admin.id,
              action: 'CREATE',
              entity: 'product',
              entityId: product.id,
              after: fields,
            }),
          );
          newProducts += 1;
        }
        sampleProducts.push(product);
      }
      console.log(`Products: ${newProducts} new`);

      const locationRepo = manager.getRepository(Location);
      const locationsByCode = new Map(
        (await locationRepo.find()).map((location) => [
          location.code,
          location,
        ]),
      );
      const stockMovements = manager.getRepository(StockMovement);
      let newStockEntries = 0;
      for (const product of sampleProducts) {
        for (const opening of SAMPLE_OPENING_STOCK) {
          const location = locationsByCode.get(opening.locationCode);
          if (!location) {
            throw new Error(
              `Missing sample stock location ${opening.locationCode}`,
            );
          }
          if (
            await stockMovements.existsBy({
              productId: product.id,
              locationId: location.id,
              type: MovementType.STOCK_IN,
              refType: SAMPLE_STOCK_REF_TYPE,
              note: SAMPLE_STOCK_NOTE,
            })
          ) {
            continue;
          }

          await manager.query(
            `INSERT INTO "stock_levels" ("location_id", "product_id", "quantity")
             VALUES ($1, $2, $3)
             ON CONFLICT ("location_id", "product_id")
             DO UPDATE SET "quantity" = "stock_levels"."quantity" + EXCLUDED."quantity",
               "updated_at" = now()`,
            [location.id, product.id, opening.quantity],
          );
          await stockMovements.insert({
            productId: product.id,
            locationId: location.id,
            qtyChange: opening.quantity,
            type: MovementType.STOCK_IN,
            refType: SAMPLE_STOCK_REF_TYPE,
            refId: null,
            unitCost: product.buyPrice,
            userId: admin.id,
            note: SAMPLE_STOCK_NOTE,
          });
          newStockEntries += 1;
        }
      }
      console.log(`Sample stock entries: ${newStockEntries} new`);

      const debtMember = await members.findOneBy({ phone: TEST_DEBT_MEMBER_PHONE });
      if (debtMember) {
        const seeded = await seedTestDebtMemberHistory(manager, debtMember, admin.id, currentRate);
        console.log(
          `Test debt member history: ${seeded.sales} sales, ${seeded.debtPayments} debt payments`,
        );
      }
    });

    const locations = await AppDataSource.getRepository(Location).find({ order: { id: 'ASC' } });
    console.log(`Locations: ${locations.map((l) => `${l.code} (${l.name})`).join(', ')}`);
  } finally {
    await AppDataSource.destroy();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
